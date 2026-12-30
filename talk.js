'use strict';
(() => {
  const $ = id => document.getElementById(id), KEY = 'trivia-voice1', wait = ms => new Promise(r => setTimeout(r, ms));
  let D, man, st, ctx, out, mic, node, src, ears = null, earsOk = false, lock = null;
  let run = 0;            // goes up with every new thing said, so an older one stops
  let playing = null, spoken = [], fed = 0, clock0 = 0, feedAt = 0;
  let mode = 'home';      // home, teach, ask, wait, tell, pause, show, judge
  let item = null, after = null, partial = '', idle = 0, hands = false, lastSound = 0, rateMs = 0, voiceOn = false;
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode */ } };
  const log = (...a) => { (window.TLOG = window.TLOG || []).push([Math.round(performance.now()), ...a].join(' ')); if (window.TLOG.length > 400) window.TLOG.shift(); };

  // ---- loading
  const MB = n => Math.round(n / 1e6);
  function bar(n, all, note) { $('fill').style.width = (100 * n / all).toFixed(1) + '%'; $('state').textContent = note || `Downloading for offline use: ${MB(n)} of ${MB(all)} MB`; }
  function use(m) { man = m; D = m.deck; D.all = D.pool.concat(...D.lessons.map(l => l.items)); }
  function ready(extra) {
    $('fill').style.width = '100%'; $('state').className = 'ok'; $('state').textContent = '✅ Ready, works with no internet' + (extra || ''); $('start').disabled = false;
    try { st = JSON.parse(localStorage.getItem(KEY)); } catch (e) { st = null; }
    st = FLOW.tidy(st && st.v === 1 ? st : FLOW.fresh(), D); $('start').textContent = st.open ? 'Carry on' : 'Start';
  }
  async function shell() { // the page's own files are saved by the service worker; ready means they are there too
    if (!('serviceWorker' in navigator)) throw new Error('this browser cannot save pages');
    await navigator.serviceWorker.register('worker.js'); await navigator.serviceWorker.ready;
    const c = await caches.open('trivia');
    for (const f of ['./', 'talk.js', 'hear.js', 'cap.js', 'flow.js', 'mark.js', 'store.js']) if (!await c.match(new URL(f, location.href).href, {ignoreSearch: true})) await c.add(new Request(f, {cache: 'reload'}));
  }
  async function load() {
    $('state').className = ''; $('start').onclick = begin;
    let old = null, m = null;
    try { old = await STORE.good(); if (old && (await STORE.missing(old)).length) old = null; } catch (e) { log('good', e); }
    if (old) { use(old); ready(); }
    try {
      m = await Promise.race([STORE.latest(), wait(old ? 8000 : 30000).then(() => { throw new Error('no answer'); })]);
      await shell();
      if (old && m.id === old.id) return;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      const quiet = !!old;
      await STORE.fetchAll(m, (n, all, note) => { if (!quiet) bar(n, all, note); });
      if (mode === 'home') { use(m); ready(quiet ? '. New questions added.' : ''); }
    } catch (e) {
      log('load', e); if (old) return;
      $('state').className = 'bad'; $('state').textContent = `Not ready yet: ${navigator.onLine === false ? 'no internet' : e.message}. What has arrived is saved.`;
      $('start').disabled = false; $('start').textContent = 'Try again'; $('start').onclick = () => { $('start').disabled = true; $('start').textContent = 'Start'; load(); };
    }
  }

  // ---- mouth
  const bufs = new Map();
  async function clip(text) {
    if (bufs.has(text)) return bufs.get(text);
    const c = man.clips[text]; if (!c) return null;
    const p = (async () => { const b = await (await STORE.blob(c[0])).slice(c[1], c[1] + c[2]).arrayBuffer(); return new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)); })().catch(e => { log('clip', e); return null; });
    bufs.set(text, p); if (bufs.size > 40) bufs.delete(bufs.keys().next().value);
    return p;
  }
  function hush() { run++; if (playing) { try { playing.stop(); } catch (e) { /* over */ } playing = null; } if (window.speechSynthesis) speechSynthesis.cancel(); const l = spoken[spoken.length - 1]; if (l && !l.to) l.to = performance.now(); }
  // Says each text in turn; true when it got to the end, false when something cut it short.
  let say = async function (texts, gap = 160) {
    hush(); const me = run; texts = texts.filter(Boolean); texts.forEach(clip);
    for (const t of texts) {
      const b = await clip(t); if (me !== run) return false;
      await alive(); if (me !== run) return false;
      const s = {text: t, from: performance.now(), to: 0}; spoken.push(s); if (spoken.length > 12) spoken.shift();
      if (b) {
        const n = ctx.createBufferSource(); n.buffer = b; n.connect(out); playing = n;
        await new Promise(done => {
          n.onended = done; n.start(); const began = ctx.currentTime;
          const look = setInterval(() => { if (me !== run || ctx.currentTime - began > b.duration + 1) { clearInterval(look); done(); } else if (ctx.state !== 'running') alive(); }, 400);
          n.addEventListener('ended', () => clearInterval(look));
        });
      } else await voice(t);
      if (!s.to) s.to = performance.now();
      if (me !== run) return false;
      playing = null; await wait(gap); if (me !== run) return false;
    }
    return true;
  };
  const voice = t => new Promise(done => { if (!window.speechSynthesis) return done(); const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.onend = u.onerror = done; setTimeout(done, 3000 + t.length * 110); speechSynthesis.speak(u); });
  let waking = null;
  function alive() { // a phone call or a lock suspends the sound: wait for it to come back
    if (ctx.state === 'running') return Promise.resolve();
    return waking = waking || (async () => { while (ctx.state !== 'running') { ctx.resume().catch(() => {}); await wait(300); if (ctx.state !== 'running') $('said').textContent = 'Tap the card to bring the sound back'; } $('said').textContent = ''; waking = null; })();
  }

  // ---- ears
  async function openMic(asked) {
    const s = await (asked || navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}}));
    if (mic) mic.getTracks().forEach(t => t.stop()); if (src) src.disconnect(); mic = s; src = ctx.createMediaStreamSource(s);
    if (!node) { await ctx.audioWorklet.addModule('cap.js'); node = new AudioWorkletNode(ctx, 'cap'); const mute = ctx.createGain(); mute.gain.value = 0; node.connect(mute).connect(ctx.destination); node.port.onmessage = e => pcm(e.data); }
    src.connect(node); lastSound = performance.now();
  }
  let carry = 0, zeros = 0;
  function pcm(a) { // to 16 kHz, averaging what falls into each step
    const step = ctx.sampleRate / 16000, o = new Float32Array(Math.ceil((a.length - carry) / step)); let k = 0, p = carry, any = false;
    for (; p + step <= a.length + 0.001; p += step) { const i = Math.floor(p), j = Math.min(a.length, Math.max(i + 1, Math.floor(p + step))); let s = 0; for (let q = i; q < j; q++) s += a[q]; if (s) any = true; o[k++] = s / (j - i); }
    carry = Math.max(0, p - a.length); zeros = any ? 0 : zeros + 1; if (any || zeros < 60) lastSound = performance.now();
    fed += k / 16000; feedAt = performance.now(); if (ears && mode !== 'home') ears.postMessage({pcm: o.slice(0, k)});
  }
  const when = t => feedAt - (fed - t) * 1000; // seconds of sound fed -> page time
  async function loadEars() {
    if (ears) return;
    const f = man.ears, get = async n => new Uint8Array(await (await STORE.blob(n)).arrayBuffer());
    const files = {wasm: await get(f.wasm), vad: await get(f.vad), enc: await get(f.enc), dec: await get(f.dec), vocab: JSON.parse(new TextDecoder().decode(await get(f.vocab)))};
    const w = new Worker('hear.js', {type: 'module'});
    await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('the listener took too long to start')), 60000);
      w.onmessage = e => { if (e.data.ready) { clearTimeout(t); ok(); } if (e.data.fail) { clearTimeout(t); no(new Error(e.data.fail)); } }; w.onerror = e => { clearTimeout(t); no(new Error(e.message || 'the listener did not start')); };
      w.postMessage({lib: new URL('big/' + f.lib, location.href).href, glue: new URL('big/' + f.glue, location.href).href, files}, [files.wasm, files.vad, files.enc, files.dec].map(x => x.buffer)); });
    w.onerror = null; w.onmessage = e => onEar(e.data); ears = w; earsOk = true; fed = 0;
  }
  function onEar(m) {
    if (m.start !== undefined) { voiceOn = true; $('card').classList.add('voice'); idle = 0; return; }
    if (m.busy) { $('card').classList.remove('voice'); return; }
    if (m.error) return log('ear', m.error);
    if (m.said === undefined) return;
    voiceOn = false; $('card').classList.remove('voice'); idle = 0;
    log('heard', JSON.stringify(m.said), mode, m.near ? `lost ${m.near.lost.toFixed(1)} of ${m.near.size}` : ''); if (/[a-z0-9]/i.test(m.said)) take(m.said, when(m.from), when(m.to), m.near && item && m.n === item.n ? m.near : null);
  }
  // Its own voice coming back through the mic: most of the words were being said at that moment.
  function echo(said, from, to) {
    const near = spoken.filter(s => s.from < to + 300 && (s.to || Infinity) > from - 900).map(s => plain(s.text)).join(' ').split(' ');
    const w = plain(said).split(' '); if (!near[0]) return false;
    const hit = w.filter(x => near.some(y => x === y || (x.length > 3 && same(x, y) > 0.75))).length;
    return hit / w.length >= 0.6;
  }
  function take(said, from, to, near) {
    if (mode === 'home') return;
    let cmd = command(said); if (cmd === 'resume' && mode !== 'pause') cmd = ''; const own = echo(said, from, to);
    if (mode === 'pause') { if (['resume', 'next', 'repeat'].includes(cmd)) { $('said').textContent = `Heard: ${said}`; resume(); } return; }
    if (mode === 'ask' || mode === 'wait') {
      const right = item && marked(said, item, D.all), clueHas = item && marked(FLOW.clue(st, item), item, D.all);
      if (own && !(right && !clueHas)) return log('echo', said);
      $('said').textContent = `Heard: ${said}`;
      if (cmd && !(right && cmd !== 'idk')) return act(cmd, said, from);
      if (right) return grade(true, said);
      const other = D.all.some(o => o !== item && heard(said, o).score >= 0.88);
      if (near && typeof soundsRight === 'function' && !own && !other && soundsRight(near)) return grade(true, said);
      const whole = (partial + ' ' + said).trim();
      if (partial && marked(whole, item, D.all)) return grade(true, whole);
      if (mode === 'ask' && !other) return; // talk over the question that is no answer: let it finish
      const w = plain(said).split(' '), cut = /\b(hold on|wait|um|uh|er|like|the|a|is it|with|its|maybe|not)$/.test(plain(said)), dunno = /\b(dont know|no idea|dont remember|no clue)\b/.test(plain(said));
      if (dunno && !other) return grade(false, '');
      if (!other && (cut || w.length > 7)) { partial = whole.slice(-200); return; } // still thinking aloud
      return grade(false, whole);
    }
    if (own) return log('echo', said);
    if (cmd) { $('said').textContent = `Heard: ${said}`; act(cmd, said, from); }
  }
  function act(cmd, said, from) {
    if (cmd === 'pause') return pause();
    if (cmd === 'right' || cmd === 'wrong') return flip(cmd === 'right');
    if (cmd === 'repeat') return again();
    if (cmd === 'idk') { if (mode === 'ask' || mode === 'wait') grade(false, ''); return; }
    if (cmd === 'next') {
      if (mode === 'ask' || mode === 'wait') { if (from - askedAt > 2500) grade(false, ''); } else if (after) { const f = after; after = null; f(); }
    }
  }

  // ---- the lesson
  let askedAt = 0;
  function show(what, text, more, cls) { $('what').textContent = what; $('text').textContent = text; $('more').textContent = more || ''; $('card').className = cls || ''; }
  function buttons(a, b) { [['b1', a], ['b2', b]].forEach(([id, x]) => { $(id).hidden = !x; if (x) { $(id).textContent = x[0]; $(id).className = x[2] || ''; $(id).onclick = x[1]; } }); }
  const U = k => man.ui[k];
  async function then(texts, next) { after = next; if (await say(texts) && after === next) { after = null; next(); } }
  function round(pre = []) {
    const L = FLOW.begin(st, D); store(); partial = '';
    if (!L) { mode = 'tell'; const e = [...pre, U('refresher'), U('first')]; show('Refresher', 'Seven older ones, mixed'); buttons(); return then(e, () => ask([])); }
    teach(L, 0, [...pre, L.intro]);
  }
  function teach(L, k, pre) {
    mode = 'teach'; const i = L.items[k];
    if (!i) { show(L.title, 'Those were the five', L.recap); buttons(); return then([L.recap, U('five'), U('first')], () => ask([])); }
    show(L.title, i.n, i.T); buttons(['Next', () => { hush(); teach(L, k + 1, []); }]);
    then([...pre, i.head, i.T], () => teach(L, k + 1, []));
  }
  async function ask(lead) {
    const n = FLOW.now(st); if (!n) return round();
    item = FLOW.find(D, n); partial = ''; mode = 'ask'; after = null; idle = 0; if (ears) ears.postMessage({want: {n, k: item.k}}); const q = FLOW.clue(st, item); askedAt = performance.now();
    show(st.open.kind === 'lesson' ? 'From this lesson' : 'Refresher', q, '', hands ? '' : 'hear');
    if (hands) buttons(['Show the answer', reveal, 'go']); else buttons(["I don't know", () => grade(false, '')]);
    if (await say([...lead, q]) && mode === 'ask') { mode = 'wait'; idle = 0; }
  }
  function reveal() { mode = 'judge'; show('The answer', item.n, item.f, ''); buttons(['Missed', () => grade(false, '', true), 'no'], ['Right', () => grade(true, '', true), 'yes']); say(["It's " + item.n + '.', item.f]); }
  function grade(ok, said, quiet) {
    const r = FLOW.answer(st, item, ok, said); store(); finish(r, ok, quiet);
  }
  function finish(r, ok, quiet, pre = []) {
    mode = 'tell'; const n = r.bits[0]; show(ok ? '✅' : '❌', n, r.bits.slice(1).join(' '), ok ? 'ok' : 'miss');
    if (hands) buttons(); else buttons([ok ? 'I was wrong' : 'I was right', () => flip(!ok)], ['Next', () => act('next')]);
    const bits = quiet ? [] : r.bits;
    if (r.done) { const l = r.done === 'lesson' && D.lessons[st.lesson - 1]; return then([...pre, ...bits, l ? l.end : U('done')], () => round()); }
    then([...pre, ...bits], () => ask([U(r.lead)]));
  }
  function flip(ok) {
    const back = mode === 'ask' || mode === 'wait' || mode === 'tell';
    if (!back) return;
    if (!FLOW.flip(st, D, ok)) { if (mode === 'tell') return; return then([U('noflip')], () => ask([])); }
    store(); mode = 'tell'; show(ok ? '✅' : '❌', ok ? 'Counted as right' : 'Counted as missed', '', ok ? 'ok' : 'miss'); buttons();
    then([U(ok ? 'flipR' : 'flipW')], () => (st.open ? ask([U('next')]) : round()));
  }
  function again() { if (mode === 'ask' || mode === 'wait') { ask([]); } else if (after && last) then(last, after); }
  let last = null; const say0 = say; say = async (t, g) => { if (mode === 'tell' || mode === 'teach') last = t; return say0(t, g); };
  let held = null;
  function pause() { if (mode === 'pause') return resume(); held = {mode, after, last}; mode = 'pause'; $('hold').textContent = 'Resume'; $('hold').className = 'go'; $('card').className = ''; say0([U('paused')]); }
  function resume() {
    const h = held; if (!h) return; held = null; $('hold').textContent = 'Hold on'; $('hold').className = ''; mode = h.mode;
    if (h.mode === 'ask' || h.mode === 'wait') return ask([U('resume')]);
    if (h.mode === 'judge') return reveal();
    if (h.after) return then(h.last || [], h.after);
    ask([]);
  }
  function tap() {
    if (ctx.state !== 'running') { ctx.resume().catch(() => {}); return; }
    if (mode === 'pause') return resume();
    if (mode === 'ask') { hush(); mode = 'wait'; idle = 0; if (hands) reveal(); return; }
    if (mode === 'wait') return hands ? reveal() : ask([]);
    if (after) { const f = after; hush(); after = null; f(); }
  }

  async function awake() { try { if (navigator.wakeLock && (!lock || lock.released)) lock = await navigator.wakeLock.request('screen'); } catch (e) { log('wakelock', e); } }
  async function begin() {
    $('start').disabled = true; $('start').textContent = 'Getting ready…';
    let asked; try { asked = navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}}); asked.catch(() => {}); } catch (e) { asked = Promise.reject(e); asked.catch(() => {}); }
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { /* older iOS */ }
    if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = 1.6; const c = ctx.createDynamicsCompressor(); out.connect(c).connect(ctx.destination); }
    ctx.resume().catch(() => {}); awake(); let why = '';
    try { await openMic(asked); hands = false; } catch (e) { hands = true; why = 'The microphone is not available'; log('mic', e); }
    if (!hands) try { await loadEars(); } catch (e) { hands = true; why = 'Listening did not start'; log('ears', e); }
    if (hands && mic) { mic.getTracks().forEach(t => t.stop()); mic = null; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older iOS */ } }
    $('home').hidden = true; $('quiz').hidden = false; $('said').textContent = why ? why + ', so use the buttons.' : ''; mode = 'tell';
    const pre = [U(hands ? 'hands' : 'hello')];
    if (st.open) { show('Welcome back', 'Picking up where we stopped'); buttons(); then([...pre, U('back')], () => ask([])); } else round(pre);
  }
  function stop() {
    hush(); after = null; mode = 'home'; held = null; $('hold').textContent = 'Hold on'; $('hold').className = ''; if (lock) lock.release().catch(() => {}); lock = null;
    if (mic) mic.getTracks().forEach(t => t.stop()); mic = null; if (ears) ears.postMessage({fresh: 1});
    $('quiz').hidden = true; $('home').hidden = false; ready();
  }
  let fixing = false;
  setInterval(async () => {
    if (mode === 'home') return;
    if (mode === 'wait' && !hands && !voiceOn) { idle++; if (idle === 14) { idle = 100; ask([U('idle')]).then(() => { idle = 100; }); } }
    if (!hands && !fixing && document.visibilityState === 'visible' && ctx.state === 'running' && performance.now() - lastSound > 5000) {
      fixing = true; log('mic silent, reopening');
      try { await openMic(); $('said').textContent = ''; } catch (e) { log('reopen', e); $('said').textContent = "I can't hear the microphone. Use the buttons."; hands = true; const n = FLOW.now(st); if (n && (mode === 'ask' || mode === 'wait')) ask([U('hands')]); }
      fixing = false;
    }
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && mode !== 'home') { awake(); ctx.resume().catch(() => {}); } });
  $('card').onclick = tap; $('rep').onclick = again; $('hold').onclick = () => pause(); $('end').onclick = stop;
  $('copy').onclick = async () => {
    let s = null; try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* none */ } const t = FLOW.report(s || FLOW.fresh());
    try { await navigator.clipboard.writeText(t); $('copy').textContent = 'Copied. Paste it in our chat'; } catch (e) { prompt('Copy this:', t); }
    setTimeout(() => { $('copy').textContent = 'Copy my results'; }, 4000);
  };
  window.TTEST = {get mode() { return mode; }, get hands() { return hands; }, get st() { return st; }, get item() { return item; }, take: s => take(s, performance.now(), performance.now()), hush, get spoken() { return spoken; }};
  load();
})();
