'use strict';
// Leitner boxes: a right answer moves a card up a box, a miss sends it back to box 0.
const GAP = [4, 20, 80, 300, 900]; // questions to wait before a card in each box returns
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ')
  .replace(/[.'’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(the|a|an) /, '');
function dist(a, b) {
  let p = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
    p = c;
  }
  return p[b.length];
}
function right(typed, card) {
  const t = norm(typed);
  if (!t) return false;
  return [card.a, ...(card.alt || [])].some(x => {
    const n = norm(x);
    return dist(t, n) <= (n.length < 5 ? 0 : n.length < 8 ? 1 : 2);
  });
}
function pick(cards, st, last) {
  const seen = cards.filter(c => st.c[c.q] && c.q !== last);
  const due = seen.filter(c => st.c[c.q].due <= st.n).sort((x, y) => st.c[x.q].due - st.c[y.q].due);
  if (due.length) return due[0];
  const fresh = cards.find(c => !st.c[c.q]);
  return fresh || seen.sort((x, y) => st.c[x.q].due - st.c[y.q].due)[0];
}
function grade(st, card, ok) {
  const old = st.c[card.q], box = ok ? Math.min((old ? old.box : 0) + 1, GAP.length - 1) : 0;
  return {n: st.n + 1, right: st.right + (ok ? 1 : 0), c: {...st.c, [card.q]: {box, due: st.n + 1 + GAP[box]}}};
}
if (typeof module !== 'undefined') module.exports = {norm, right, pick, grade};
else {
  const $ = id => document.getElementById(id), KEY = 'trivia1';
  let st = {n: 0, right: 0, c: {}}, before, card, ok;
  try { st = JSON.parse(localStorage.getItem(KEY)) || st; } catch (e) { /* start fresh */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode */ } };
  const score = () => { $('score').textContent = `${st.right} right of ${st.n}`; };
  function show() {
    card = pick(CARDS, st, card && card.q);
    $('sec').textContent = card.s; $('q').textContent = card.q; $('in').value = '';
    $('f').hidden = false; $('done').hidden = true; score(); $('in').focus();
  }
  function paint() {
    st = grade(before, card, ok); save(); score();
    $('res').className = ok ? 'ok' : 'no'; $('v').textContent = ok ? '✅ Right' : '❌ The answer is';
    $('flip').textContent = ok ? 'Count as missed' : 'I was right';
  }
  function answer(v) {
    before = st; ok = v; paint();
    $('a').textContent = card.a; $('h').textContent = card.h;
    $('f').hidden = true; $('done').hidden = false;
  }
  $('f').onsubmit = e => { e.preventDefault(); if ($('in').value.trim()) answer(right($('in').value, card)); };
  $('pass').onclick = () => answer(false);
  $('flip').onclick = () => { ok = !ok; paint(); };
  $('next').onclick = show;
  show();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('worker.js');
}
