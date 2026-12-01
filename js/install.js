// install.js — botão "Instalar app".
// Chrome e Edge (computador e Android) deixam mostrar um botão de instalar.
// O Safari do iPhone NÃO deixa: aí mostramos os passos para o fazer à mão.

let pedidoGuardado = null;

export function estaInstalada() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

export function eIOS() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPad recente
}

/** Começa a ouvir os eventos de instalação. aoMudar() é chamado quando algo muda. */
export function prepararInstalacao(aoMudar) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // não mostrar já: guardamos para o botão
    pedidoGuardado = e;
    aoMudar();
  });
  window.addEventListener('appinstalled', () => {
    pedidoGuardado = null;
    aoMudar();
  });
}

/** 'instalada' | 'botao' | 'ios' | 'indisponivel' */
export function modoInstalacao() {
  if (estaInstalada()) return 'instalada';
  if (pedidoGuardado) return 'botao';
  if (eIOS()) return 'ios';
  return 'indisponivel';
}

export async function instalar() {
  if (!pedidoGuardado) return false;
  pedidoGuardado.prompt();
  const { outcome } = await pedidoGuardado.userChoice;
  pedidoGuardado = null;
  return outcome === 'accepted';
}
