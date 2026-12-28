// Funciona sem internet: guarda os arquivos do app no aparelho.
// Também acrescenta os cabeçalhos COOP/COEP, que o GitHub Pages não envia e que liberam vários núcleos para o Stockfish.
const C = 'xadrez-v5', S = './stockfish/stockfish-19-lite';
const FULL = 'xadrez-sf19-completo'; // versão completa do Stockfish, baixada pelo sf.js
const FILES = ['./', './index.html', './engine.js', './memoria.js', './livro.js', './sf.js', './stockfish/stockfish-19.js', S + '.js', S + '.wasm', S + '-single.js', S + '-single.wasm', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const iso = r => { if (!r || r.type === 'opaque' || !r.status) return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== FULL).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || e.request.url.includes('/completo/')) return;
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  const net = () => fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; });
  // o Stockfish não muda dentro da mesma versão: vem direto do aparelho; o resto, primeiro da internet
  const r = e.request.url.includes('/stockfish/') ? cached().then(r => r || net()) : net().catch(() => cached().then(r => r || caches.match('./index.html')));
  e.respondWith(r.then(iso));
});
