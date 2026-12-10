/*
 * Service worker do xgestão (10/12/2026). Faz UMA coisa: quando a pessoa abre ou
 * troca de tela sem internet, mostra a página "Sem internet" no lugar do erro do
 * navegador.
 *
 * Não guarda página, API nem código do app: é o que poderia prender alguém numa
 * versão antiga depois de um publish. Escopo: só /xgestao.
 */
const CACHE = 'xgestao-sem-internet-v2';
const PAGINA = '/sem-internet-xgestao.html';

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll([new Request(PAGINA, { cache: 'reload' }), '/icons/icon-192.png']))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('xgestao-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  if (request.mode === 'navigate') {
    evento.respondWith(fetch(request).catch(() => caches.match(PAGINA).then((r) => r || Response.error())));
    return;
  }
  // O ícone da própria página de aviso.
  if (request.method === 'GET' && new URL(request.url).pathname === '/icons/icon-192.png') {
    evento.respondWith(fetch(request).catch(() => caches.match(request).then((r) => r || Response.error())));
  }
});
