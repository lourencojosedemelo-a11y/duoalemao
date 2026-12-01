// sw.js — service worker: guarda a app no dispositivo para funcionar sem internet
// e instala versões novas sozinho.
//
// ⚠ IMPORTANTE: sempre que publicares uma versão nova, sobe o número em VERSAO.
// É essa mudança que faz os telemóveis descarregarem a versão nova.

const VERSAO = '0.2.0';
const CACHE = `duoalemao-${VERSAO}`;

// Ficheiros da app. As lições (content/…) são lidas de content/index.json,
// por isso não precisas de as pôr aqui à mão.
const FICHEIROS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/backup.js',
  './js/check.js',
  './js/content.js',
  './js/db.js',
  './js/install.js',
  './js/speech.js',
  './js/srs.js',
  './js/plano.js',
  './content/index.json',
  './content/conselhos.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

async function listaDeLicoes() {
  const r = await fetch('./content/index.json', { cache: 'reload' });
  const indice = await r.json();
  return indice.niveis.flatMap((n) => n.licoes.map((l) => `./content/${l.ficheiro}`));
}

self.addEventListener('install', (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const todos = [...FICHEIROS, ...(await listaDeLicoes())];
    // cache: 'reload' → ignora a cache HTTP e vai buscar a versão mais recente
    await cache.addAll(todos.map((f) => new Request(f, { cache: 'reload' })));
    await self.skipWaiting(); // a versão nova entra logo em funcionamento
  })());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    // Apaga as caches das versões antigas
    const nomes = await caches.keys();
    await Promise.all(nomes.filter((n) => n.startsWith('duoalemao-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET') return;
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return;

  // Abrir a app (navegação): responde sempre com o index.html guardado.
  if (pedido.mode === 'navigate') {
    evento.respondWith(caches.match('./index.html').then((r) => r || fetch(pedido)));
    return;
  }

  // Resto: primeiro a cache, depois a rede.
  evento.respondWith((async () => {
    const guardado = await caches.match(pedido, { ignoreSearch: true });
    if (guardado) return guardado;
    const resposta = await fetch(pedido);
    if (resposta.ok && url.pathname.includes('/content/')) {
      const cache = await caches.open(CACHE);
      cache.put(pedido, resposta.clone());
    }
    return resposta;
  })());
});

// A app pergunta qual é a versão (aparece nas Definições).
self.addEventListener('message', (evento) => {
  if (evento.data === 'versao' && evento.ports[0]) evento.ports[0].postMessage(VERSAO);
});
