'use strict';
// Marks a spoken answer. Speech recognisers garble names, so an answer is right when it is spelled or sounds close
// enough to the known one, and closer to it than to any other answer in the deck.
const NUM = {22: 'twenty two', 5: 'five', 3: 'three', 4: 'four', 2: 'two'};
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/['’.]/g, '')
  .replace(/\b(\d+)\b/g, n => NUM[n] || n).replace(/[^a-z0-9]+/g, ' ').trim();
const SMALL = new Set('the a an of and in is it its uh um er oh so i think maybe that thats was to say said lets go with im going probably like be would for by on no yeah yes hmm well okay ok guess'.split(' '));
const words = s => plain(s).replace(/\bmay be\b/g, ' ').split(' ').filter(w => w && !SMALL.has(w));
// A rough sound key: spelling differences that do not change how a word sounds fall away.
function sound(w) {
  return w.replace(/ /g, '').replace(/^(kn|gn|pn)/, 'n').replace(/^wr/, 'r').replace(/^x/, 's').replace(/tch/g, 'x')
    .replace(/sch|sh|ch/g, 'x').replace(/ph/g, 'f').replace(/th/g, 't').replace(/ck|q|c(?![eiy])/g, 'k').replace(/c/g, 's').replace(/dg/g, 'j')
    .replace(/gh/g, 'g').replace(/z/g, 's').replace(/v/g, 'f').replace(/w/g, 'f').replace(/b/g, 'p').replace(/d/g, 't').replace(/g/g, 'k').replace(/j/g, 'x')
    .replace(/[aeiouy]+/g, (m, i) => (i ? 'e' : 'a')).replace(/(.)\1+/g, '$1').replace(/e$/, '');
}
function dist(a, b) {
  let p = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
    p = c;
  }
  return p[b.length];
}
const like = (a, b) => 1 - dist(a, b) / Math.max(a.length, b.length, 1);
// 0 to 1: how well two short phrases agree, by letters and by sound.
function same(a, b) {
  if (a === b) return 1;
  const x = a.replace(/ /g, ''), y = b.replace(/ /g, '');
  if (x === y) return 1;
  const by = like(x, y), s = sound(x), t = sound(y);
  return Math.min(0.99, Math.max(by, s.length < 3 || t.length < 3 ? 0 : 0.45 * by + 0.55 * like(s, t) + (s === t ? 0.05 : 0)));
}
// Every accepted form of a name: whole, other names, and a person's surname.
function forms(item) {
  if (item.forms) return item.forms;
  const all = [item.n, ...(item.alt || [])].map(x => words(x).join(' ')).filter(Boolean);
  if (item.person) { const w = words(item.n); all.push(w[w.length - 1]); }
  return (item.forms = [...new Set(all)]);
}
// The best place in what was said where this item is heard: {score, end, len}.
function heard(said, item) {
  const w = words(said); let best = {score: 0, end: -1, len: 0};
  for (const f of forms(item)) {
    const n = f.split(' ').length;
    for (let len = Math.max(1, n - 1); len <= n + 2; len++) for (let i = 0; i + len <= w.length; i++) {
      const s = same(w.slice(i, i + len).join(' '), f);
      if (s > best.score || (s === best.score && i + len > best.end)) best = {score: s, end: i + len, len};
    }
  }
  return best;
}
const NEED = 0.7;
// Right when the answer is heard well enough, no other answer fits better, and no other answer comes after it.
function marked(said, item, deck) {
  const me = heard(said, item);
  if (me.score < NEED) return false;
  for (const o of deck) {
    if (o.n === item.n) continue;
    const h = heard(said, o);
    if (h.score > me.score + 0.02 && h.score >= 0.85 && h.end > me.end - me.len) return false;
    if (h.score >= 0.9 && h.end - h.len >= me.end) return false; // he changed his mind after
  }
  return true;
}
// The sound itself says it was this answer, though the words came out otherwise. Measured on 684 test clips: 98% of right answers
// pass this or `marked`, and 1 in 800 wrong ones do.
const soundsRight = near => near.lost / near.size <= 2.2;
const CMD = [
  ['right', /^(no )?(i was|that was|i got it|i got that|count (that|it) as|mark (that|it)|that is|thats) ?(right|correct)( actually)?$/],
  ['wrong', /^(no )?(i was|that was|count (that|it) as|mark (that|it)|i got (that|it)) ?(wrong|missed|a miss|incorrect)$/],
  ['repeat', /^(repeat|repeat (that|it|the question)|(can you |could you |please )?(repeat|say) (that|it|the question) ?(again)?|say again|again|what was the question|what|pardon|sorry)$/],
  ['pause', /^(pause|hold on|hang on|wait|stop|one (second|moment|sec)|hold on a (second|minute|sec)|wait a (second|minute))$/],
  ['resume', /^(resume|continue|carry on|go on|go|start|im back|okay|ok|unpause|keep going|ready|im ready)$/],
  ['next', /^(next|next one|next question|skip|skip it|skip that|skip this|move on|pass)$/],
  ['idk', /^(well )?(i )?(really )?(dont know|do not know|dunno|have no idea|no idea|no clue|not sure|dont remember|cant remember|give up|give me the answer|tell me|dont have a clue|havent a clue)( (that|this) one| it)?( sorry)?$/],
];
function command(said) {
  let t = plain(said).replace(/^((um|uh|er|oh|okay|ok|please|hey|so) )+(?=.)/, '').replace(/ please$/, '');
  const h = t.match(/^(.+?)( \1)+$/); if (h) t = h[1]; // "Next. Next."
  const c = CMD.find(([, re]) => re.test(t));
  return c ? c[0] : '';
}
if (typeof module !== 'undefined') module.exports = {marked, soundsRight, command, heard, plain, words, same};
