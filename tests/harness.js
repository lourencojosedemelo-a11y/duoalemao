// harness.js — um mini "sistema de testes" sem instalar nada.
// Funciona no browser (tests/testes.html) e no Node (tests/correr-node.mjs).

const testes = [];

export function teste(nome, fn) {
  testes.push({ nome, fn });
}

export function igual(obtido, esperado, mensagem = '') {
  const a = JSON.stringify(obtido);
  const b = JSON.stringify(esperado);
  if (a !== b) throw new Error(`${mensagem} esperado ${b}, obtido ${a}`.trim());
}

/** Corre todos os testes. escrever(linha, passou) mostra o resultado. */
export async function correrTodos(escrever) {
  let falhas = 0;
  for (const t of testes) {
    try {
      await t.fn();
      escrever(`✓ ${t.nome}`, true);
    } catch (e) {
      falhas++;
      escrever(`✗ ${t.nome}\n    ${e.message}`, false);
    }
  }
  escrever(`\n${testes.length - falhas} de ${testes.length} testes passaram.`, falhas === 0);
  return falhas;
}
