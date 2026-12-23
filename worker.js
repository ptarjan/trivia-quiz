// Fresh copy when the network answers quickly, otherwise the saved one, so it still opens with no signal.
const NAME = 'trivia', WAIT = 2000, FILES = ['./', 'index.html', 'main.js', 'deck.js', 'app.json', 'badge.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME)
  .then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
async function load(req) {
  const c = await caches.open(NAME);
  const r = await fetch(req, {cache: 'no-cache'});
  if (r.ok) await c.put(req, r.clone());
  return r;
}
async function answer(req, net) {
  const hit = await (await caches.open(NAME)).match(req, {ignoreSearch: true});
  if (!hit) return net;
  const late = new Promise(done => setTimeout(done, WAIT, hit));
  return Promise.race([net.then(r => (r.ok ? r : hit), () => hit), late]);
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const net = load(e.request);
  e.waitUntil(net.catch(() => {}));
  e.respondWith(answer(e.request, net));
});
