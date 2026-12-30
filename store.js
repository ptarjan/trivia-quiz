'use strict';
// The big files: fetched one by one, checked against their hash, kept in the cache. What is saved stays saved, so a
// broken download carries on where it stopped. A new deck is used only once all of its files are here.
const STORE = {
  big: () => caches.open('trivia-big'),
  key: f => new URL('big/' + f.name, location.href).pathname,
  async missing(man) { const c = await STORE.big(), out = []; for (const f of man.files) { const r = await c.match(STORE.key(f)); if (!r || Number(r.headers.get('x-size')) !== f.size) out.push(f); } return out; },
  async good() { const r = await (await STORE.big()).match('/good.json'); return r ? r.json() : null; },
  async latest() { const r = await fetch('voice.json'); if (!r.ok) throw new Error('voice.json ' + r.status); return r.json(); },
  async one(f, tick) {
    const r = await fetch('big/' + f.name); if (!r.ok) throw new Error(f.name + ' ' + r.status);
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) {
      let timer; const x = await Promise.race([rd.read(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('stalled')), 30000); })]); clearTimeout(timer);
      if (x.done) break; parts.push(x.value); n += x.value.length; tick(n);
    }
    const b = new Blob(parts), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(v => v.toString(16).padStart(2, '0')).join('');
    if (h !== f.sha) throw new Error(f.name + ' arrived damaged');
    await (await STORE.big()).put(STORE.key(f), new Response(b, {headers: {'x-size': String(f.size), 'content-type': f.name.endsWith('.mjs') ? 'text/javascript' : f.name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'}}));
  },
  async fetchAll(man, tick) {
    const all = man.files.reduce((s, f) => s + f.size, 0); const need = await STORE.missing(man);
    let done = all - need.reduce((s, f) => s + f.size, 0); tick(done, all);
    for (const f of need) {
      for (let t = 0; ; t++) {
        try { await STORE.one(f, n => tick(done + n, all)); break; } catch (e) { if (t >= 6) throw e; tick(done, all, 'Slow connection, trying again…'); await new Promise(r => setTimeout(r, 1500 * (t + 1))); }
      }
      done += f.size; tick(done, all);
    }
    if ((await STORE.missing(man)).length) throw new Error('some files did not stay saved');
    const c = await STORE.big(); await c.put('/good.json', new Response(JSON.stringify(man)));
    const keep = new Set(man.files.map(STORE.key).concat('/good.json'));
    for (const q of await c.keys()) if (!keep.has(new URL(q.url).pathname)) await c.delete(q);
  },
  async blob(name) { const r = await (await STORE.big()).match(STORE.key({name})); if (!r) throw new Error('missing ' + name); return r.blob(); },
};
