// content.js — carrega o conteúdo das lições (ficheiros JSON na pasta content/).

const memoria = new Map();

async function lerJSON(caminho) {
  if (memoria.has(caminho)) return memoria.get(caminho);
  const resposta = await fetch(caminho);
  if (!resposta.ok) throw new Error(`Não consegui abrir ${caminho} (${resposta.status})`);
  const dados = await resposta.json();
  memoria.set(caminho, dados);
  return dados;
}

/** Lista de níveis e lições. */
export const carregarIndice = () => lerJSON('./content/index.json');

/** Uma lição completa. Cada item fica com a lista de respostas aceites. */
export async function carregarLicao(ficheiro) {
  const licao = await lerJSON(`./content/${ficheiro}`);
  for (const item of licao.itens) {
    item.aceites = [item.de, ...(item.alternativas || [])];
  }
  return licao;
}

/** Conselhos do comandante e regras de género. */
export const carregarConselhos = () => lerJSON('./content/conselhos.json');

/** Todas as palavras de todas as lições: Map id → item (com o id da lição). */
export async function todosItens() {
  const indice = await carregarIndice();
  const mapa = new Map();
  for (const nivel of indice.niveis) {
    for (const l of nivel.licoes) {
      const licao = await carregarLicao(l.ficheiro);
      for (const item of licao.itens) mapa.set(item.id, { ...item, licao: l.id });
    }
  }
  return mapa;
}

/** Encontra a informação de uma lição no índice. */
export async function infoLicao(id) {
  const indice = await carregarIndice();
  for (const nivel of indice.niveis) {
    const l = nivel.licoes.find((x) => x.id === id);
    if (l) return { ...l, nivel: nivel.id };
  }
  return null;
}
