// backup.js — exportar e importar o progresso num ficheiro JSON.

import { todasPalavras, todaMeta, substituirTudo, guardarMeta } from './db.js';
import { eIOS } from './install.js';

const APP = 'duoalemao';
const ESQUEMA = 1; // sobe se o formato do ficheiro mudar

export async function exportarProgresso() {
  const dados = {
    app: APP,
    esquema: ESQUEMA,
    exportadoEm: new Date().toISOString(),
    palavras: await todasPalavras(),
    meta: await todaMeta(),
  };
  const texto = JSON.stringify(dados, null, 2);
  const nome = `duoalemao-progresso-${new Date().toISOString().slice(0, 10)}.json`;
  const ficheiro = new File([texto], nome, { type: 'application/json' });

  // No iPhone, a folha "Partilhar" deixa escolher "Guardar em Ficheiros".
  if (eIOS() && navigator.canShare && navigator.canShare({ files: [ficheiro] })) {
    try {
      await navigator.share({ files: [ficheiro], title: 'Cópia de segurança DuoAlemão' });
      await guardarMeta('ultimaCopia', Date.now());
      return 'ok';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelado';
      // se falhar por outro motivo, tenta a descarga normal em baixo
    }
  }

  const url = URL.createObjectURL(ficheiro);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  await guardarMeta('ultimaCopia', Date.now());
  return 'ok';
}

/** Lê um ficheiro escolhido pelo utilizador e valida-o. Lança erro se for inválido. */
export async function lerCopia(ficheiro) {
  let dados;
  try {
    dados = JSON.parse(await ficheiro.text());
  } catch {
    throw new Error('Este ficheiro não é um JSON válido.');
  }
  if (dados?.app !== APP) throw new Error('Este ficheiro não é uma cópia do DuoAlemão.');
  if (dados.esquema > ESQUEMA) throw new Error('Esta cópia foi feita numa versão mais recente da app. Atualiza a app primeiro.');
  if (!Array.isArray(dados.palavras) || !Array.isArray(dados.meta)) throw new Error('A cópia está incompleta.');
  if (!dados.palavras.every((p) => typeof p.id === 'string' && Array.isArray(p.tentativas))) throw new Error('A cópia tem palavras com formato errado.');
  if (!dados.meta.every((m) => typeof m.key === 'string')) throw new Error('A cópia tem dados com formato errado.');
  return dados;
}

export async function importarProgresso(dados) {
  await substituirTudo(dados.palavras, dados.meta);
}
