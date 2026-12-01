// check.test.js — testes da verificação de respostas escritas.

import { teste, igual } from './harness.js';
import { verificarResposta, normalizar, diferencas, distancia } from '../js/check.js';

const res = (resposta, aceites) => verificarResposta(resposta, aceites).resultado;
const motivo = (resposta, aceites) => verificarResposta(resposta, aceites).motivo;

teste('resposta exata está certa', () => {
  igual(res('das Haus', ['das Haus']), 'certo');
});

teste('maiúscula no início da frase não conta (o telemóvel põe-na sozinho)', () => {
  igual(res('Das Haus', ['das Haus']), 'certo');
  igual(res('hallo', ['Hallo']), 'certo');
});

teste('pontuação, espaços e apóstrofos não contam', () => {
  igual(res('  wie gehts  ', ["Wie geht's?"]), 'certo');
  igual(res('Gut danke', ['Gut, danke.']), 'certo');
});

teste('substantivo em minúscula é "quase certo"', () => {
  igual(res('das haus', ['das Haus']), 'quase');
  igual(motivo('das haus', ['das Haus']), 'maiusculas');
});

teste('ae/oe/ue em vez de ä/ö/ü é "quase certo"', () => {
  igual(res('das Maedchen', ['das Mädchen']), 'quase');
  igual(res('fuenf', ['fünf']), 'quase');
  igual(motivo('zwoelf', ['zwölf']), 'tremas');
});

teste('esquecer os tremas é "quase certo"', () => {
  igual(res('das Madchen', ['das Mädchen']), 'quase');
  igual(res('Tschuss', ['Tschüss', 'Tschüs']), 'quase');
});

teste('ss em vez de ß é "quase certo" com explicação do ß', () => {
  igual(res('Ich heisse Ana', ['Ich heiße Ana.']), 'quase');
  igual(motivo('Ich heisse Ana', ['Ich heiße Ana.']), 'eszett');
});

teste('sem artigo está errado e diz porquê', () => {
  igual(res('Haus', ['das Haus']), 'errado');
  igual(motivo('Haus', ['das Haus']), 'falta-artigo');
});

teste('artigo errado está errado e diz porquê', () => {
  igual(res('der Haus', ['das Haus']), 'errado');
  igual(motivo('die Mädchen', ['das Mädchen']), 'artigo-errado');
});

teste('respostas alternativas também contam', () => {
  igual(res('Tschüs', ['Tschüss', 'Tschüs']), 'certo');
  igual(res('Wie geht es dir', ["Wie geht's?", 'Wie geht es dir?']), 'certo');
});

teste('a forma mostrada quando erras é a mais parecida', () => {
  const r = verificarResposta('Danke schon', ['Danke', 'Danke schön']);
  igual(r.resultado, 'quase');
  igual(r.esperado, 'Danke schön');
});

teste('palavra diferente está errada', () => {
  igual(res('Hallo', ['Tschüss']), 'errado');
  igual(res('', ['Hallo']), 'errado');
});

teste('normalizar limpa a frase', () => {
  igual(normalizar('  „Hallo!“  '), 'Hallo');
});

teste('distância conta letras diferentes', () => {
  igual(distancia('haus', 'haus'), 0);
  igual(distancia('hause', 'haus'), 1);
  igual(distancia('mann', 'frau'), 4);
});

teste('diferenças mostram letras a mais e em falta', () => {
  // Com as partes, tem de dar para reconstruir o que escreveste e o certo.
  for (const [escrito, certo] of [['Hasu', 'Haus'], ['das Mädhcen', 'das Mädchen'], ['Flugzeg', 'Flugzeug']]) {
    const partes = diferencas(escrito, certo);
    const juntar = (tipos) => partes.filter((p) => tipos.includes(p.tipo)).map((p) => p.texto).join('');
    igual(juntar(['igual', 'aMais']), escrito, 'escrito:');
    igual(juntar(['igual', 'emFalta']), certo, 'certo:');
  }
  igual(diferencas('Flugzeg', 'Flugzeug'), [
    { tipo: 'igual', texto: 'Flugze' },
    { tipo: 'emFalta', texto: 'u' },
    { tipo: 'igual', texto: 'g' },
  ]);
  igual(diferencas('Mann', 'Man'), [
    { tipo: 'igual', texto: 'Man' },
    { tipo: 'aMais', texto: 'n' },
  ]);
});
