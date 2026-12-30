'use strict';
// What comes next. The same shape as the lessons in the chat: seven older ones, then five new ones taught and asked, turn about;
// whatever was missed comes back on another clue, mixed with two that were right, until it is right.
const FLOW = {
  fresh: () => ({v: 1, open: null, due: true, lesson: 0, seq: 0, last: {}, miss: {}, log: []}),
  // seven older ones: missed on this phone first, then whatever was asked longest ago; nothing from the last 30 questions if it can be helped
  older(st, D) {
    const taught = D.pool.concat(...D.lessons.slice(0, st.lesson).map(l => l.items));
    const skip = st.lesson && st.lately ? new Set(D.lessons[st.lesson - 1].items.map(i => i.n)) : new Set();
    let X = taught.filter(i => !skip.has(i.n) && !(st.last[i.n] > st.seq - 30));
    if (X.length < 7) X = taught.slice();
    const rank = new Map(taught.map((i, k) => [i.n, k]));
    X.sort((a, b) => (st.miss[b.n] ? 1 : 0) - (st.miss[a.n] ? 1 : 0) || (st.last[a.n] || 0) - (st.last[b.n] || 0) || rank.get(a.n) - rank.get(b.n));
    return X.slice(0, 7).map(i => i.n);
  },
  begin(st, D) {
    const L = D.lessons[st.lesson], teach = !st.due && L;
    const todo = teach ? L.ask.slice() : FLOW.older(st, D);
    st.open = {kind: teach ? 'lesson' : 'refresher', todo, again: [], tries: {}, missed: []};
    return teach ? L : null;
  },
  now: st => st.open && (st.open.todo[0] || st.open.again[0]) || null,
  clue(st, item) { const t = st.open.tries[item.n] || 0; return t ? item.q[1 + (t - 1) % (item.q.length - 1)] : item.q[0]; },
  // Records an answer; returns {bits, lead, done}: what to say about it, and how the next question is led in.
  answer(st, item, ok, said, rnd = Math.random) {
    const O = st.open, n = O.tries[item.n] || 0, first = O.todo.length > 0;
    st.undo = JSON.stringify({open: O, last: st.last, miss: st.miss, seq: st.seq, due: st.due, lesson: st.lesson, lately: st.lately});
    O.tries[item.n] = n + 1; (first ? O.todo : O.again).shift();
    st.seq++; st.last[item.n] = st.seq; if (ok) { if (!n) delete st.miss[item.n]; } else st.miss[item.n] = 1;
    st.log.push({n: item.n, ok, said, at: Date.now()}); if (st.log.length > 800) st.log.shift();
    if (!ok) { if (!O.missed.includes(item.n)) O.missed.push(item.n); O.again.push(item.n); }
    const later = n > 0 && item.b, bits = ok ? ['Right, ' + item.n + '.', later ? item.b[0] : item.f] : ["No, it's " + item.n + '.', ...(later ? item.b : [item.f]), item.t];
    if (first && !O.todo.length && O.again.length) {
      const good = Object.keys(O.tries).filter(x => !O.missed.includes(x) && x !== item.n);
      for (let k = 0; k < 2 && good.length; k++) O.again.push(good.splice(Math.floor(rnd() * good.length), 1)[0]);
      for (let k = O.again.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [O.again[k], O.again[j]] = [O.again[j], O.again[k]]; }
      if (O.again[0] === item.n) O.again.push(O.again.shift());
    }
    if (O.todo.length || O.again.length) return {bits, lead: first && !O.todo.length ? 'again' : 'next'};
    if (O.kind === 'lesson') { st.lesson++; st.due = true; st.lately = true; } else { st.due = false; st.lately = false; }
    st.open = null; return {bits, done: O.kind};
  },
  // "I was right" / "I was wrong": takes the last mark back and records the other one.
  flip(st, D, ok, rnd) {
    const e = st.log[st.log.length - 1]; if (!e || !st.undo || e.ok === ok) return false;
    st.log.pop(); Object.assign(st, JSON.parse(st.undo));
    const item = FLOW.find(D, e.n); FLOW.answer(st, item, ok, e.said, rnd); st.undo = null; return true;
  },
  find: (D, n) => D.all.find(i => i.n === n),
  tidy(st, D) { // names that left the deck
    const has = n => !!FLOW.find(D, n);
    if (st.open) { st.open.todo = st.open.todo.filter(has); st.open.again = st.open.again.filter(has); if (!FLOW.now(st)) st.open = null; }
    st.lesson = Math.min(st.lesson, D.lessons.length); return st;
  },
  report(st) {
    const f = t => new Date(t).toLocaleString('en-CA', {month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false}).replace(',', '');
    return ['Voice trivia results, oldest first', ...st.log.map(e => `${f(e.at)} ${e.ok ? 'right' : 'missed'} | ${e.n} | ${e.said || ''}`)].join('\n');
  },
};
if (typeof module !== 'undefined') module.exports = FLOW;
