// The ears, off the main thread: Silero finds where someone speaks, Moonshine turns that into words. Nothing leaves the phone.
let heardAs = null, spoke = [], free = 0, want = null;
let ort, vad, enc, dec, vocab, state, ctxTail, on = false, chain = Promise.resolve();
const RATE = 16000, FRAME = 512, END = 0.85, PRE = 0.35, MAXS = 14;
const f32 = (d, s) => new ort.Tensor('float32', d, s);
export async function setup(o, files) {
  ort = o; const opt = {executionProviders: ['wasm']};
  vad = await ort.InferenceSession.create(files.vad, opt);
  enc = await ort.InferenceSession.create(files.enc, opt);
  dec = await ort.InferenceSession.create(files.dec, opt);
  vocab = files.vocab; reset(); on = true;
}
function reset() { state = f32(new Float32Array(256), [2, 1, 128]); ctxTail = new Float32Array(64); }
async function voiced(frame) {
  const x = new Float32Array(576); x.set(ctxTail); x.set(frame, 64); ctxTail = frame.slice(FRAME - 64);
  const r = await vad.run({input: f32(x, [1, 576]), state, sr: new ort.Tensor('int64', BigInt64Array.from([16000n]), [])});
  state = r.stateN; return r.output.data[0];
}
function text(ids) {
  let out = []; const enc8 = new TextEncoder();
  for (const i of ids) { const t = vocab[i] || '', b = /^<0x(..)>$/.exec(t); if (b) out.push(parseInt(b[1], 16)); else if (!/^<.*>$/.test(t)) out.push(...enc8.encode(t.replace(/\u2581/g, ' '))); }
  return new TextDecoder().decode(new Uint8Array(out)).trim();
}
const none = () => { const p = {}; for (let l = 0; l < 6; l++) for (const w of ['decoder', 'encoder']) for (const k of ['key', 'value']) p[`past_key_values.${l}.${w}.${k}`] = f32(new Float32Array(0), [0, 8, 1, 36]); return p; };
export async function words(audio) {
  // Level it: a quiet phone mic is heard worse.
  let top = 0; for (const v of audio) top = Math.max(top, Math.abs(v));
  const g = top > 0.001 ? Math.min(20, 0.7 / top) : 1, pad = RATE * 0.25 | 0, x = new Float32Array(Math.max(audio.length + pad * 2, RATE));
  for (let i = 0; i < audio.length; i++) x[pad + i] = audio[i] * g;
  const h = (await enc.run({input_values: f32(x, [1, x.length])})).last_hidden_state;
  heardAs = h; const past = none();
  free = 0; let id = 1; const ids = [], most = Math.min(80, Math.ceil(audio.length / RATE * 7) + 6);
  for (let n = 0; n < most; n++) {
    const r = await dec.run({input_ids: new ort.Tensor('int64', BigInt64Array.from([BigInt(id)]), [1, 1]), encoder_hidden_states: h, use_cache_branch: new ort.Tensor('bool', [n > 0], [1]), ...past});
    const L = r.logits.data; id = 0; for (let i = 1; i < 32000; i++) if (L[i] > L[id]) id = i;
    if (id === 2 && !ids.length) { id = 3; for (let i = 3; i < 32000; i++) if (L[i] > L[id]) id = i; } // a short word is a word
    if (id === 2) break;
    ids.push(id); let z = 0; for (let i = 0; i < 32768; i++) z += Math.exp(L[i] - L[id]); free -= Math.log(z);
    for (const k in past) if (!n || k.includes('decoder')) past[k] = r[k.replace('past_key_values', 'present')];
  }
  spoke = ids; return text(ids);
}
// How well the sound fits each token list, as a log chance; the free reading's own is the yardstick.
export async function fit(lists) {
  const out = [];
  for (const ids of lists) {
    const inp = [1, ...ids], r = await dec.run({input_ids: new ort.Tensor('int64', BigInt64Array.from(inp.map(BigInt)), [1, inp.length]), encoder_hidden_states: heardAs, use_cache_branch: new ort.Tensor('bool', [false], [1]), ...none()});
    const L = r.logits.data, V = r.logits.dims[2]; let sum = 0;
    ids.forEach((id, k) => { let m = -1e9, z = 0; const o = k * V; for (let i = 0; i < V; i++) if (L[o + i] > m) m = L[o + i]; for (let i = 0; i < V; i++) z += Math.exp(L[o + i] - m); sum += L[o + id] - m - Math.log(z); });
    out.push(sum);
  }
  return out;
}
// The expected answer against the free reading: how much less likely it is, per word piece. The lists hold each name plain, after
// "um", after "I think" and before "maybe".
export async function judge(said, k) {
  const as = /^\W*(um|i'?m|un|ur|am)/i.test(said) ? [0, 1] : /^\W*i think/i.test(said) ? [0, 2] : /may\W?be/i.test(said) ? [0, 3] : [0];
  const lists = k.flatMap(f => as.map(t => f[t])), free0 = free, v = await fit(lists);
  let b = 0; v.forEach((y, i) => { if (y > v[b]) b = i; });
  return {lost: free0 - v[b], size: lists[b].length};
}
export const setWant = w => { want = w; };
export const lastIds = () => spoke;
// Feed 16 kHz sound in any sizes; `tell` gets {start} when a voice begins and {said, from, to} (seconds of sound fed) after it ends.
export function listener(tell) {
  let left = new Float32Array(0), at = 0, buf = [], live = false, quiet = 0, loud = 0, from = 0, ring = [];
  return async samples => {
    const all = new Float32Array(left.length + samples.length); all.set(left); all.set(samples, left.length);
    let i = 0;
    for (; i + FRAME <= all.length; i += FRAME) {
      const f = all.slice(i, i + FRAME), p = await voiced(f); at += FRAME / RATE;
      if (!live) {
        ring.push(f); if (ring.length > PRE * RATE / FRAME + 3) ring.shift();
        loud = p > 0.5 ? loud + 1 : 0;
        if (loud >= 3) { live = true; buf = ring; ring = []; quiet = 0; from = at - buf.length * FRAME / RATE + PRE; tell({start: from}); }
      } else {
        buf.push(f); quiet = p < 0.35 ? quiet + FRAME / RATE : 0;
        if (quiet >= END || buf.length * FRAME / RATE > MAXS) {
          const a = new Float32Array(buf.length * FRAME); buf.forEach((b, j) => a.set(b, j * FRAME));
          const to = at - quiet, keep = a.subarray(0, Math.max(FRAME, a.length - Math.max(0, quiet - 0.3) * RATE | 0));
          live = false; loud = 0; buf = []; tell({busy: true});
          let said = '', near = null; const w = want;
          try { said = await words(keep); if (said && w) near = await judge(said, w.k); } catch (e) { tell({error: String(e)}); }
          tell({said, from, to, near, n: w && w.n}); reset();
        }
      }
    }
    left = all.slice(i);
  };
}
if (typeof WorkerGlobalScope !== 'undefined') {
  let feed = null;
  onmessage = async e => {
    const m = e.data;
    if (m.files) {
      try {
        const o = await import(m.lib); const lib = o.default && o.default.InferenceSession ? o.default : o;
        lib.env.wasm.numThreads = 1; lib.env.wasm.wasmBinary = m.files.wasm; lib.env.wasm.wasmPaths = {mjs: m.glue}; lib.env.logLevel = 'error';
        await setup(lib, m.files); await words(new Float32Array(RATE)); feed = listener(x => postMessage(x)); postMessage({ready: true});
      } catch (err) { postMessage({fail: String(err && err.message || err)}); }
    } else if (m.pcm && on && feed) chain = chain.then(() => feed(m.pcm)).catch(err => postMessage({error: String(err)}));
    else if (m.want !== undefined) want = m.want;
    else if (m.fresh) chain = chain.then(() => { feed = listener(x => postMessage(x)); reset(); });
  };
}
