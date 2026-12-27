// The algorithm. One user, on the phone, no server. Learns from what you search, open, stay on, like and dislike.
'use strict';
class Taste {
  constructor(store) { this.store = store; const d = store.get('taste', null) || {}; this.d = {terms: {}, links: {}, hosts: {}, src: {}, q: [], seen: {}, yes: null, no: null, ny: 0, nn: 0, say: {}, ...d}; this.d.q = this.d.q.filter(x => x.q); [...this.d.q].reverse().forEach(x => this.hear(x.q)); this.on = store.get('learn', true); }
  get strength() { return this.store.get('strength', 50) / 100; }
  get surprise() { return this.store.get('surprise', 20) / 100; }
  // Remembers how a word is really spelled, since terms are stored as stems.
  hear(s) { for (const w of plainWords(s)) this.d.say[stem(w)] = w; }
  word(k) { return this.d.say[k] || k; }
  save() { clearTimeout(this.t); this.t = setTimeout(() => this.store.set('taste', this.d), 400); }
  // Interests fade: half their weight is gone after 30 days unless you come back to them.
  val(e) { return e ? e.w * Math.pow(.5, (Date.now() - e.t) / 2592e6) : 0; }
  bump(map, k, by, asked) { if (!k) return; map[k] = {w: Math.max(-12, Math.min(40, this.val(map[k]) + by)), t: Date.now(), n: (map[k]?.n || 0) + 1, ...(map[k]?.q || asked ? {q: 1} : {})}; }
  prune() { for (const [m, n] of [[this.d.terms, 900], [this.d.hosts, 400], [this.d.links, 1500], [this.d.seen, 1500]]) { const k = Object.keys(m); if (k.length > n * 1.2) k.sort((a, b) => Math.abs(m[b].w ? this.val(m[b]) : m[b]) - Math.abs(m[a].w ? this.val(m[a]) : m[a])).slice(n).forEach(x => delete m[x]); } for (const k in this.d.say) if (!this.d.terms[k]) delete this.d.say[k]; }
  searched(q, kind) { const P = this.d; P.q = P.q.filter(x => x.q !== q.raw); P.q.unshift({q: q.raw, k: kind, t: Date.now()}); P.q.length = Math.min(P.q.length, 300);
    if (this.on) { this.hear(q.plain); q.terms.forEach(t => this.bump(P.terms, t, 1, true)); this.tie(q.terms, .5); this.prune(); } this.save(); }
  tie(ts, by) { ts = [...new Set(ts)].slice(0, 8); for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) this.bump(this.d.links, [ts[i], ts[j]].sort().join(' '), by); }
  act(r, q, by) { // by: open 1.5, stayed 2, save 4, like 5, dislike -6, bounced -.7
    const P = this.d; P.seen[keyOf(r.url)] = Date.now(); if (!this.on) return this.save();
    const t = [...new Set(tokens(r.title + ' ' + (r.snip || '').slice(0, 200)))].slice(0, 14); const qt = q?.terms || []; this.hear(r.title + ' ' + (r.snip || '').slice(0, 200));
    t.filter(w => !/^\d+$/.test(w)).forEach(w => this.bump(P.terms, w, by * (qt.includes(w) ? .5 : .28))); this.bump(P.hosts, r.host, by * .6); this.bump(P.src, r.src, by * .3);
    if (by > 0) this.tie([...qt, ...tokens(r.title).slice(0, 5)], by * .3);
    if (r.vec) this.look(r.vec, by); this.prune(); this.save(); }
  look(v, by) { const k = by > 0 ? 'yes' : 'no', c = by > 0 ? 'ny' : 'nn', a = Math.max(.08, 1 / (1 + this.d[c])) * Math.min(1, Math.abs(by) / 3); const m = this.d[k] || v.map(() => 0); this.d[k] = m.map((x, i) => +(x * (1 - a) + v[i] * a).toFixed(4)); this.d[c]++; }
  cos(a, b) { let s = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return s / (Math.sqrt(x * y) || 1); }
  score(r) { // -1..1
    const P = this.d, t = [...new Set(tokens(r.title + ' ' + (r.snip || '') + ' ' + (r.ctx || '')))]; let s = 0; const top = [];
    for (const w of t) { const v = this.val(P.terms[w]); if (v) { s += v; top.push([w, v]); } }
    s = s / Math.sqrt(4 + t.length) + .8 * this.val(P.hosts[r.host]) + .06 * this.val(P.src[r.src]);
    if (r.vec && P.yes && P.ny > 2) s += 8 * (this.cos(r.vec, P.yes) - (P.no ? this.cos(r.vec, P.no) : .5));
    if (P.seen[keyOf(r.url)]) s -= .6;
    r.because = top.sort((a, b) => b[1] - a[1]).filter(x => x[1] > .4 && (P.terms[x[0]].q || P.terms[x[0]].n > 2)).slice(0, 4).map(x => x[0]); return Math.tanh(s / 5); }
  // An interest is something you searched for, or a word that keeps turning up in what you open. One-off words don't count.
  top(n = 40) { return Object.entries(this.d.terms).filter(([k, e]) => !/^\d+$/.test(k) && !STOP.has(k) && (e.q || e.n > 2)).map(([k, e]) => [k, this.val(e)]).filter(x => x[1] > .3).sort((a, b) => b[1] - a[1]).slice(0, n); }
  bottom(n = 20) { return Object.entries(this.d.terms).map(([k, e]) => [k, this.val(e)]).filter(x => x[1] < -.5).sort((a, b) => a[1] - b[1]).slice(0, n); }
  forget(k) { delete this.d.terms[k]; for (const l in this.d.links) if (l.split(' ').includes(k)) delete this.d.links[l]; this.save(); }
  partners(t) { return Object.entries(this.d.links).filter(([k]) => k.split(' ').includes(t)).map(([k, e]) => [k.split(' ').find(x => x !== t), this.val(e)]).sort((a, b) => b[1] - a[1]).map(x => x[0]); }
  pick(list) { const s = list.reduce((a, x) => a + x[1], 0); let r = Math.random() * s; for (const x of list) if ((r -= x[1]) <= 0) return x[0]; return list[0]?.[0]; }
  // Fresh searches for the For you page: a strong interest, often with something it was linked to, and sometimes a wild card.
  ideas(n = 4) { const top = this.top(30); if (!top.length) return []; const out = new Set(); let guard = 0;
    while (out.size < n && guard++ < 40) { const a = this.pick(top); const p = this.partners(a); const b = Math.random() < .3 + this.surprise * .5 ? this.pick(top.map(x => [x[0], 1])) : p[Math.floor(Math.random() * Math.min(4, p.length))]; out.add(b && b !== a && Math.random() < .7 ? `${this.word(a)} ${this.word(b)}` : this.word(a)); } return [...out]; }
  // Past searches worth mixing into this one: shares a word, or shares a learned link; otherwise the most recent.
  past(q, n = 2) { const seen = new Set([q.raw]); const near = new Set(q.terms.flatMap(t => this.partners(t).slice(0, 5))); const c = this.d.q.filter(x => !seen.has(x.q)).map((x, i) => { const t = tokens(x.q); return {x, t, s: t.filter(w => q.terms.includes(w)).length * 3 + t.filter(w => near.has(w)).length * 2 + 1 / (1 + i / 4)}; }).sort((a, b) => b.s - a.s); return c.slice(0, n).map(c => ({q: c.x.q, extra: c.t.filter(w => !q.terms.includes(w)).slice(0, 2).join(' ')})).filter(c => c.extra); }
  reset() { this.d = {terms: {}, links: {}, hosts: {}, src: {}, q: this.d.q, seen: {}, yes: null, no: null, ny: 0, nn: 0, say: {}}; this.save(); }
}
