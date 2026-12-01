// plano.js — o "plano de voo": estás adiantado ou atrasado para o exame B2?
// Funções puras, testadas em tests/plano.test.js.
//
// ⚠ ESTIMATIVA. Os números de palavras por nível são aproximados (não há uma lista
// oficial única). Medimos vocabulário DOMINADO, que é só uma parte do exame:
// o exame B2 também mede ler, ouvir, escrever e falar.

export const ESCALAS = [
  // palavras: vocabulário aproximado acumulado no fim do nível
  // tempo: fração do tempo total até ao exame em que devias acabar o nível
  { nivel: 'A1', cidade: 'Lisboa', palavras: 650, tempo: 0.15 },
  { nivel: 'A2', cidade: 'Madrid', palavras: 1300, tempo: 0.35 },
  { nivel: 'B1', cidade: 'Genebra', palavras: 2400, tempo: 0.65 },
  { nivel: 'B2', cidade: 'Zurique', palavras: 4000, tempo: 1 },
];

const DIA_MS = 864e5;

/** Quantas palavras dominadas devias ter nesta data (interpolação entre escalas). */
export function palavrasEsperadas(inicioMs, exameMs, agoraMs) {
  const total = exameMs - inicioMs;
  if (total <= 0) return ESCALAS[ESCALAS.length - 1].palavras;
  const f = Math.min(1, Math.max(0, (agoraMs - inicioMs) / total));
  let antesT = 0;
  let antesP = 0;
  for (const e of ESCALAS) {
    if (f <= e.tempo) {
      const parte = (f - antesT) / (e.tempo - antesT);
      return Math.round(antesP + parte * (e.palavras - antesP));
    }
    antesT = e.tempo;
    antesP = e.palavras;
  }
  return ESCALAS[ESCALAS.length - 1].palavras;
}

/** Data em que devias chegar a cada escala. */
export function datasEscalas(inicioMs, exameMs) {
  return ESCALAS.map((e) => ({ ...e, data: inicioMs + e.tempo * (exameMs - inicioMs) }));
}

/** Nível em que estás, pelo vocabulário dominado. */
export function nivelAtual(dominadas) {
  const e = ESCALAS.find((x) => dominadas < x.palavras);
  return e ? e.nivel : 'B2';
}

/**
 * Resumo do plano.
 * ritmo: 'adiantado' | 'em-dia' | 'atrasado' | 'muito-atrasado'
 * porSemana: palavras novas dominadas por semana para chegares a tempo à próxima escala
 */
export function estadoPlano({ dominadas, inicioMs, exameMs, agoraMs }) {
  const esperadas = palavrasEsperadas(inicioMs, exameMs, agoraMs);
  const diferenca = dominadas - esperadas;
  const folga = Math.max(10, esperadas * 0.1); // margem para não stressar

  let ritmo = 'em-dia';
  if (diferenca > folga * 2) ritmo = 'adiantado';
  else if (diferenca < -Math.max(30, esperadas * 0.3)) ritmo = 'muito-atrasado';
  else if (diferenca < -folga) ritmo = 'atrasado';

  // Próxima escala ainda por alcançar
  const datas = datasEscalas(inicioMs, exameMs);
  const proxima = datas.find((e) => dominadas < e.palavras) || null;
  let porSemana = 0;
  if (proxima) {
    const semanas = Math.max(1, (proxima.data - agoraMs) / (7 * DIA_MS));
    porSemana = Math.ceil((proxima.palavras - dominadas) / semanas);
  }

  return {
    esperadas,
    diferenca,
    ritmo,
    proxima,
    porSemana,
    diasAteExame: Math.ceil((exameMs - agoraMs) / DIA_MS),
  };
}

/** Sequência de dias seguidos de estudo (a contar de hoje ou de ontem). */
export function diasSeguidos(diasEstudados, hojeTexto, ontemTexto) {
  const set = new Set(diasEstudados);
  let atual = set.has(hojeTexto) ? hojeTexto : set.has(ontemTexto) ? ontemTexto : null;
  if (!atual) return 0;
  let n = 0;
  const [a, m, d] = atual.split('-').map(Number);
  for (let i = 0; ; i++) {
    const data = new Date(a, m - 1, d - i);
    const p = (x) => String(x).padStart(2, '0');
    const t = `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}`;
    if (!set.has(t)) break;
    n++;
  }
  return n;
}
