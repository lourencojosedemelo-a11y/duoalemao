// check.js — compara a resposta escrita com as respostas aceites.
// Não toca no ecrã nem na base de dados: são só funções "puras",
// por isso é fácil testá-las (ver tests/check.test.js).

// Pontuação que não conta para a correção.
const PONTUACAO = /[.,!?¿¡;:"“”„«»()…]/g;

/** Limpa a frase: tira pontuação, apóstrofos e espaços a mais. Mantém maiúsculas. */
export function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFC')
    .replace(/[’‘`´']/g, '')    // "geht's" e "gehts" contam igual
    .replace(PONTUACAO, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** ä→ae, ö→oe, ü→ue, ß→ss (em minúsculas). Serve para detetar "Maedchen". */
export function trocarTremas(texto) {
  return texto.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
}

/** ä→a, ö→o, ü→u, ß→ss (em minúsculas). Serve para detetar "Madchen". */
export function tirarTremas(texto) {
  return texto.toLowerCase()
    .replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');
}

const ARTIGOS = ['der', 'die', 'das'];

/** Separa "das Haus" em { artigo: 'das', resto: 'Haus' }. */
function separarArtigo(frase) {
  const [primeira, ...resto] = frase.split(' ');
  if (ARTIGOS.includes(primeira.toLowerCase()) && resto.length) {
    return { artigo: primeira.toLowerCase(), resto: resto.join(' ') };
  }
  return { artigo: null, resto: frase };
}

/** Compara a resposta com UMA resposta aceite. */
function compararUma(resposta, aceite) {
  const r = normalizar(resposta);
  const a = normalizar(aceite);

  if (r === a) return { resultado: 'certo' };

  // Só difere em maiúsculas/minúsculas
  if (r.toLowerCase() === a.toLowerCase()) {
    // A 1.ª letra da frase não conta (o telemóvel põe maiúscula sozinho).
    if (r.slice(1) === a.slice(1)) return { resultado: 'certo' };
    return { resultado: 'quase', motivo: 'maiusculas' };
  }

  // Escreveu ae/oe/ue/ss ou esqueceu os tremas
  if (trocarTremas(r) === trocarTremas(a) || tirarTremas(r) === tirarTremas(a)) {
    return { resultado: 'quase', motivo: a.includes('ß') && !r.includes('ß') && !/[äöü]/i.test(a) ? 'eszett' : 'tremas' };
  }

  // Problemas com o artigo (der/die/das)
  const ra = separarArtigo(r);
  const aa = separarArtigo(a);
  if (aa.artigo) {
    const mesmoNome = trocarTremas(ra.resto) === trocarTremas(aa.resto);
    if (!ra.artigo && trocarTremas(r) === trocarTremas(aa.resto)) {
      return { resultado: 'errado', motivo: 'falta-artigo' };
    }
    if (ra.artigo && ra.artigo !== aa.artigo && mesmoNome) {
      return { resultado: 'errado', motivo: 'artigo-errado' };
    }
  }

  return { resultado: 'errado' };
}

const ORDEM = { certo: 0, quase: 1, errado: 2 };

/**
 * Verifica uma resposta contra a lista de respostas aceites.
 * A primeira da lista é a forma principal (a que se mostra).
 * Devolve { resultado: 'certo'|'quase'|'errado', motivo?, esperado, diff? }
 */
export function verificarResposta(resposta, aceites) {
  let melhor = null;
  for (const aceite of aceites) {
    const c = { ...compararUma(resposta, aceite), esperado: aceite };
    if (!melhor || ORDEM[c.resultado] < ORDEM[melhor.resultado]) melhor = c;
    if (melhor.resultado === 'certo') break;
  }
  if (melhor.resultado !== 'certo') {
    // Para mostrar a diferença, escolhe a resposta aceite mais parecida.
    const r = normalizar(resposta);
    let maisParecida = aceites[0];
    let menorDist = Infinity;
    for (const aceite of aceites) {
      const d = distancia(r.toLowerCase(), normalizar(aceite).toLowerCase());
      if (d < menorDist) { menorDist = d; maisParecida = aceite; }
    }
    if (melhor.resultado === 'errado') melhor.esperado = maisParecida;
    melhor.diff = diferencas(r, normalizar(melhor.esperado));
  }
  return melhor;
}

/** Distância de Levenshtein: quantas letras é preciso mudar. */
export function distancia(a, b) {
  const linha = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let anterior = linha[0];
    linha[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = linha[j];
      linha[j] = Math.min(
        linha[j] + 1,
        linha[j - 1] + 1,
        anterior + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      anterior = temp;
    }
  }
  return linha[b.length];
}

/**
 * Diferenças letra a letra entre o que escreveste e o certo.
 * Devolve uma lista de { tipo: 'igual'|'aMais'|'emFalta', texto }.
 *  - aMais:   letras que escreveste mas não deviam estar lá
 *  - emFalta: letras que faltaram
 */
export function diferencas(escrito, certo) {
  const n = escrito.length, m = certo.length;
  // Tabela da maior subsequência comum (LCS)
  const t = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i][j] = escrito[i] === certo[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    }
  }
  const partes = [];
  const juntar = (tipo, ch) => {
    const ult = partes[partes.length - 1];
    if (ult && ult.tipo === tipo) ult.texto += ch; else partes.push({ tipo, texto: ch });
  };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (escrito[i] === certo[j]) { juntar('igual', escrito[i]); i++; j++; }
    else if (t[i + 1][j] >= t[i][j + 1]) { juntar('aMais', escrito[i]); i++; }
    else { juntar('emFalta', certo[j]); j++; }
  }
  while (i < n) juntar('aMais', escrito[i++]);
  while (j < m) juntar('emFalta', certo[j++]);
  return partes;
}

/** Texto curto a explicar o motivo do "quase" ou do erro. */
export const MOTIVOS = {
  maiusculas: 'Atenção às maiúsculas: em alemão, todos os substantivos começam com maiúscula.',
  tremas: 'Faltam os tremas (ä, ö, ü) ou o ß. Usa as teclas por baixo da caixa.',
  eszett: 'Em alemão padrão escreve-se ß. (Na Suíça escreve-se «ss». Curiosidade!)',
  'falta-artigo': 'Falta o artigo! Aprende sempre a palavra com der, die ou das.',
  'artigo-errado': 'A palavra está certa, mas o artigo não.',
};
