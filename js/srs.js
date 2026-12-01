// srs.js — repetição espaçada (sistema de Leitner com 6 caixas).
// Funções puras (sem ecrã nem base de dados), testadas em tests/srs.test.js.
//
// Cada palavra está numa "caixa". Quanto maior a caixa, mais tempo até voltar:
//   caixa 0 → nova, 1 → 1 dia, 2 → 3 dias, 3 → 7 dias, 4 → 14 dias, 5 → 30 dias
// Acertar (e estar na hora) → sobe uma caixa. Errar → volta à caixa 1 (amanhã).
// "Quase certo" → fica na mesma caixa e volta amanhã.

export const INTERVALOS = [0, 1, 3, 7, 14, 30];
export const CAIXA_MAX = INTERVALOS.length - 1;

// Modos que contam como "recordação de memória" (a escolha múltipla não conta).
export const MODOS_MEMORIA = ['escrita', 'ditado'];
export const MODOS_AUDIO = ['ditado'];

/** Data local no formato 'AAAA-MM-DD' (fácil de comparar como texto). */
export function dia(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Soma n dias a uma data 'AAAA-MM-DD'. */
export function somarDias(diaTexto, n) {
  const [a, m, d] = diaTexto.split('-').map(Number);
  return dia(new Date(a, m - 1, d + n).getTime());
}

/** Está na hora de rever esta palavra? (palavra sem data = sim) */
export function estaDevida(ficha, hoje) {
  return !ficha.proxima || ficha.proxima <= hoje;
}

/**
 * Atualiza a caixa depois de uma resposta.
 * Devolve { caixa, proxima } (não altera a ficha original).
 */
export function atualizar(ficha, resultado, agoraMs) {
  const hoje = dia(agoraMs);
  const caixa = ficha.caixa ?? 0;

  if (resultado === 'errado') {
    return { caixa: 1, proxima: somarDias(hoje, 1) };
  }
  if (resultado === 'quase') {
    return { caixa, proxima: somarDias(hoje, 1) };
  }
  // certo: só sobe se estava na hora (não vale "empinar" a mesma palavra no mesmo dia)
  if (!estaDevida(ficha, hoje)) {
    return { caixa, proxima: ficha.proxima };
  }
  const nova = Math.min(caixa + 1, CAIXA_MAX);
  return { caixa: nova, proxima: somarDias(hoje, INTERVALOS[nova]) };
}

/** Palavras para rever hoje, das mais atrasadas para as menos. */
export function devidas(fichas, hoje) {
  return fichas
    .filter((f) => estaDevida(f, hoje))
    .sort((a, b) => (a.proxima || '').localeCompare(b.proxima || ''));
}

/**
 * Uma palavra está "dominada" quando, DEPOIS do último erro, acertaste de memória
 * em pelo menos 3 dias diferentes, e pelo menos uma vez a escrever e uma vez de ouvido.
 */
export function dominada(ficha) {
  const tent = ficha.tentativas || [];
  let ultimoErro = -1;
  tent.forEach((t, i) => { if (t.resultado === 'errado') ultimoErro = i; });
  const certas = tent.slice(ultimoErro + 1)
    .filter((t) => t.resultado === 'certo' && MODOS_MEMORIA.includes(t.modo));
  const dias = new Set(certas.map((t) => dia(t.t)));
  const modos = new Set(certas.map((t) => t.modo));
  return dias.size >= 3 && modos.has('escrita') && MODOS_AUDIO.some((m) => modos.has(m));
}

/** Que modo usar a seguir: o que ainda falta para "dominada". */
export function proximoModo(ficha, temVoz) {
  if (!temVoz) return 'escrita';
  const certas = (ficha.tentativas || []).filter((t) => t.resultado === 'certo');
  const modos = new Set(certas.map((t) => t.modo));
  if (!modos.has('escrita')) return 'escrita';
  if (!modos.has('ditado')) return 'ditado';
  return Math.random() < 0.5 ? 'escrita' : 'ditado';
}
