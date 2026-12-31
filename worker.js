// The quiz is retired: clear what it saved on the phone, then remove itself.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(Promise.all(['trivia', 'trivia-big'].map(n => caches.delete(n)))
  .then(() => self.registration.unregister())));
