// Pages: a fresh copy when the network answers quickly, otherwise the saved one, so it opens with no signal.
// Big files (big/, named by their contents): saved once by the page, never fetched again.
const NAME = 'trivia', BIG = 'trivia-big', WAIT = 2000, FILES = ['./', 'index.html', 'type.html', 'main.js', 'deck.js', 'flow.js', 'mark.js', 'store.js', 'talk.js', 'hear.js', 'cap.js', 'voice.json', 'app.json', 'badge.png'];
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
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.includes('/big/')) return e.respondWith(caches.open(BIG).then(c => c.match(u.pathname)).then(r => r || fetch(e.request)));
  const net = load(e.request);
  e.waitUntil(net.catch(() => {}));
  e.respondWith(answer(e.request, net));
});
