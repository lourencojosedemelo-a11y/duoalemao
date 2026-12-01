// speech.js — texto para voz em alemão (Web Speech API).
// As vozes disponíveis dependem do dispositivo. No iPhone pode ser preciso
// descarregar uma voz alemã nas Definições (ver ecrã de Definições da app).

const suportado = typeof window !== 'undefined' && 'speechSynthesis' in window;
let vozes = [];

function carregarVozes() {
  vozes = speechSynthesis.getVoices();
}

export function iniciarVoz() {
  if (!suportado) return;
  carregarVozes();
  // Em alguns browsers (Chrome, Safari) as vozes só chegam um pouco depois.
  speechSynthesis.addEventListener?.('voiceschanged', carregarVozes);
}

/** Escolhe a melhor voz alemã: primeiro de-DE, depois qualquer "de". */
export function vozAlema() {
  const lang = (v) => v.lang.replace('_', '-').toLowerCase();
  return (
    vozes.find((v) => lang(v) === 'de-de' && v.localService) ||
    vozes.find((v) => lang(v) === 'de-de') ||
    vozes.find((v) => lang(v).startsWith('de')) ||
    null
  );
}

/** Diz um texto em alemão. Devolve false se não for possível. */
export function falar(texto, { velocidade = 0.9 } = {}) {
  if (!suportado) return false;
  speechSynthesis.cancel(); // pára o que estiver a dizer
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = 'de-DE';
  const voz = vozAlema();
  if (voz) u.voice = voz;
  u.rate = velocidade;
  speechSynthesis.speak(u);
  return true;
}

export function estadoVoz() {
  const voz = suportado ? vozAlema() : null;
  return { suportado, temAlemao: !!voz, nome: voz ? voz.name : null };
}
