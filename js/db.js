// db.js — guarda o progresso no próprio dispositivo (IndexedDB).
// Não há servidor nem contas: se apagares os dados do browser, o progresso
// desaparece. Por isso existe a cópia de segurança em JSON (backup.js).
//
// Duas "gavetas" (object stores):
//   progress → uma ficha por palavra: { id, primeiraVez, tentativas: [...] }
//   meta     → tudo o resto: { key, value } (lições feitas, definições, etc.)

const NOME_BD = 'duoalemao';
const VERSAO_BD = 1;
const MAX_TENTATIVAS = 100; // por palavra, para a base de dados não crescer sem fim

let promessaBD;

export function abrirBD() {
  if (!promessaBD) {
    promessaBD = new Promise((resolve, reject) => {
      const pedido = indexedDB.open(NOME_BD, VERSAO_BD);
      pedido.onupgradeneeded = () => {
        const bd = pedido.result;
        if (!bd.objectStoreNames.contains('progress')) bd.createObjectStore('progress', { keyPath: 'id' });
        if (!bd.objectStoreNames.contains('meta')) bd.createObjectStore('meta', { keyPath: 'key' });
      };
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error);
    });
  }
  return promessaBD;
}

/** Executa uma operação numa gaveta e espera que a transação termine. */
async function executar(gaveta, modo, acao) {
  const bd = await abrirBD();
  return new Promise((resolve, reject) => {
    const t = bd.transaction(gaveta, modo);
    const pedido = acao(t.objectStore(gaveta));
    t.oncomplete = () => resolve(pedido ? pedido.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

// ---------- palavras ----------
export const lerPalavra = (id) => executar('progress', 'readonly', (g) => g.get(id));
export const guardarPalavra = (ficha) => executar('progress', 'readwrite', (g) => g.put(ficha));
export const todasPalavras = () => executar('progress', 'readonly', (g) => g.getAll());

/** Marca uma palavra como "vista" (só cria a ficha se ainda não existir). */
export async function marcarVista(id) {
  const ficha = await lerPalavra(id);
  if (!ficha) await guardarPalavra({ id, primeiraVez: Date.now(), tentativas: [] });
}

/**
 * Regista uma tentativa.
 * tentativa = { t: Date.now(), modo: 'escrita', sentido: 'pt-de', resultado: 'certo'|'quase'|'errado' }
 */
export async function registarTentativa(id, tentativa, alterar = null) {
  const ficha = (await lerPalavra(id)) || { id, primeiraVez: tentativa.t, tentativas: [] };
  // alterar(ficha) devolve campos novos (por exemplo a caixa da repetição espaçada)
  if (alterar) Object.assign(ficha, alterar(ficha));
  ficha.tentativas.push(tentativa);
  if (ficha.tentativas.length > MAX_TENTATIVAS) ficha.tentativas = ficha.tentativas.slice(-MAX_TENTATIVAS);
  await guardarPalavra(ficha);
  return ficha;
}

// ---------- meta ----------
export async function lerMeta(chave, valorPorDefeito) {
  const r = await executar('meta', 'readonly', (g) => g.get(chave));
  return r ? r.value : valorPorDefeito;
}
export const guardarMeta = (chave, valor) => executar('meta', 'readwrite', (g) => g.put({ key: chave, value: valor }));
export const todaMeta = () => executar('meta', 'readonly', (g) => g.getAll());

/** Substitui TUDO (usado ao importar uma cópia de segurança). */
export async function substituirTudo(palavras, meta) {
  const bd = await abrirBD();
  return new Promise((resolve, reject) => {
    const t = bd.transaction(['progress', 'meta'], 'readwrite');
    const p = t.objectStore('progress');
    const m = t.objectStore('meta');
    p.clear();
    m.clear();
    palavras.forEach((r) => p.put(r));
    meta.forEach((r) => m.put(r));
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

/** Pede ao browser para não apagar os dados sozinho (importante no iPhone). */
export async function pedirArmazenamentoPersistente() {
  if (!navigator.storage || !navigator.storage.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export async function armazenamentoPersistente() {
  if (!navigator.storage || !navigator.storage.persisted) return false;
  return navigator.storage.persisted();
}
