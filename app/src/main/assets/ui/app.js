'use strict';
const $ = (s, r = document) => r.querySelector(s);
/** DOM builder. Everything from the web goes through text nodes, never innerHTML. */
function h(tag, a = {}, ...kids) { const [t, ...c] = tag.split('.'); const e = document.createElement(t || 'div'); if (c.length) e.className = c.join(' ');
  for (const [k, v] of Object.entries(a || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  for (const k of kids.flat(9)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k)); return e; }
const store = { get(k, d) { let v = null; try { v = window.App ? App.load(k) : localStorage.getItem('lol.' + k); } catch {} try { return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { const s = JSON.stringify(v); try { window.App ? App.save(k, s) : localStorage.setItem('lol.' + k, s); } catch {} } };
const taste = new Taste(store);
const opt = Object.assign({depth: 1, kind: 'web', ai: 'hide', people: 'any', safe: 'filter', infinite: true, mix: false, foryou: true, margKey: '', off: {}, blocked: {}}, store.get('opt', {}));
opt.srcOn = id => !opt.off[id];
const saveOpt = () => { const {srcOn, ...o} = opt; store.set('opt', o); document.documentElement.dataset.depth = opt.depth; window.App?.depth?.(opt.depth); };
let saved = store.get('saved', []), history_ = store.get('visits', []);
let toastT; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200); };

/* ---------- opening pages ---------- */
let openNow = null;
function open_(r, q, archived) { const u = archived || r.open || r.url; taste.act(r, q, 1.5); openNow = {r, q, t: Date.now()};
  history_ = [{url: u, title: r.title, t: Date.now()}, ...history_.filter(x => x.url !== u)].slice(0, 400); store.set('visits', history_);
  window.App ? App.open(u) : window.open(u, '_blank', 'noopener'); }
/** The native side reports how long you stayed: that's a stronger hint than the tap. */
window.onNative = (what, d) => { if (what === 'back') return goBack(); if (what === 'tabs') return tab === 'tabs' && render();
  if (what === 'closed' && openNow) { const s = (Date.now() - openNow.t) / 1000; if (s > 40) taste.act(openNow.r, openNow.q, Math.min(3, s / 60)); else if (s < 6) taste.act(openNow.r, openNow.q, -.7); openNow = null; }
  if (what === 'visit' && d) { history_ = [{url: d.url, title: d.title || d.url, t: Date.now()}, ...history_.filter(x => x.url !== d.url)].slice(0, 400); store.set('visits', history_); }
  if (what === 'search' && d) { tab = 'search'; run(d); }
  if (what === 'save' && d) save({url: d.url, title: d.title || d.url}); };
function goBack() { if (!$('#sheet').hidden) { closeSheet(); return true; } if (tab === 'holes' && hole) { delete hole.shownVisit; hole = null; render(); return true; } if (tab !== 'search') { go('search'); return true; } if (S) { S.dead = true; S = null; render(); return true; } return false; }

/* ---------- sheets ---------- */
let sheetFrom;
function sheet(title, ...kids) { const s = $('#sheet'); sheetFrom = document.activeElement; s.replaceChildren(h('h2', {}, title), ...kids.flat()); s.hidden = $('#shade').hidden = false; s.scrollTop = 0; s.tabIndex = -1; s.focus({preventScroll: true}); }
function closeSheet() { $('#sheet').hidden = $('#shade').hidden = true; sheetFrom?.isConnected && sheetFrom.focus({preventScroll: true}); }
$('#shade').onclick = closeSheet; addEventListener('keydown', e => e.key === 'Escape' && closeSheet());
const item = (name, sub, act, right) => h('button.item', {onclick: act}, h('div', {}, name, sub && h('span.sub', {}, sub)), right);
const toggle = (name, sub, on, set) => { const b = h('button.item', {role: 'switch', 'aria-checked': String(on), onclick: () => { on = !on; b.setAttribute('aria-checked', String(on)); set(on); }}, h('div', {}, name, sub && h('span.sub', {}, sub)), h('span.sw')); return b; };
const seg = (opts, val, set, label) => { const b = h('div.seg', {role: 'group', 'aria-label': label}, opts.map(([v, n]) => h('button', {'aria-pressed': String(v === val), onclick: e => { b.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === e.currentTarget))); set(v); }}, n))); return b; };
const field = (name, hint, val, ph, id) => h('label.f', {}, name, hint && h('small', {}, ' ' + hint), h('input', {value: val || '', placeholder: ph || '', 'data-k': id, autocapitalize: 'off', autocomplete: 'off'}));

const AI = {off: 'AI images allowed', hide: 'No AI images', pre: 'Only pre-2022'}, PPL = {any: 'Anyone', men: 'Only men', women: 'Only women', nomen: 'No men', nowomen: 'No women'}, SAFE = {filter: 'SafeSearch: Filter', blur: 'SafeSearch: Blur', off: 'SafeSearch: Off'};
const pickSheet = (title, note, opts, cur, set) => sheet(title, note && h('p.dim.small', {}, note), Object.entries(opts).map(([v, [n, s]]) => item(n, s, () => { closeSheet(); set(v); }, v === cur && h('b', {}, '✓'))));
const change = (k, v) => { opt[k] = v; saveOpt(); S ? run(S.raw) : render(); };
const pickAi = () => pickSheet('AI images', 'Checked on your phone, plus a list of about 1,600 AI sites. No detector catches them all, so “Only pre-2022” is the one that can\'t be fooled.', {hide: ['Hide AI images', 'Signed files, known AI sites, and pictures that look generated'], pre: ['Only before 2022', 'Only things dated before AI image tools took off'], off: ['Allow AI images', 'No filtering']}, opt.ai, v => change('ai', v));
const pickPpl = () => pickSheet('Who shows up', 'Judged from how people look in the picture and what the page says, so it will get some wrong.', {any: ['Anyone', 'No filtering'], men: ['Only men', 'Pictures of men or men-related things'], women: ['Only women', 'Pictures of women or women-related things'], nomen: ['Filter out men', 'Anything without men in it'], nowomen: ['Filter out women', 'Anything without women in it']}, opt.people, v => change('people', v));
const pickSafe = () => pickSheet('SafeSearch', 'Every picture is checked on your phone before it shows.', {filter: ['Filter', 'Hides explicit pictures and results'], blur: ['Blur', 'Blurs explicit pictures until you tap them'], off: ['Off', 'Shows whatever it finds']}, opt.safe, v => change('safe', v));

const chips = () => h('div.chips', {}, h('button.chip' + (S && /["“]|\w+:|\s-\w/.test(S.raw) ? '.on' : ''), {onclick: advanced}, 'Advanced'),
  h('button.chip' + (opt.people !== 'any' ? '.on' : ''), {onclick: pickPpl}, PPL[opt.people]), h('button.chip' + (opt.ai !== 'off' ? '.on' : ''), {onclick: pickAi}, AI[opt.ai]), h('button.chip' + (opt.safe !== 'off' ? '.on' : ''), {onclick: pickSafe}, SAFE[opt.safe]),
  h('button.chip' + (opt.foryou ? '.on' : ''), {'aria-pressed': String(opt.foryou), onclick: () => change('foryou', !opt.foryou)}, opt.foryou ? 'My algorithm: on' : 'My algorithm: off'),
  h('button.chip' + (opt.mix ? '.on' : ''), {'aria-pressed': String(opt.mix), onclick: () => { change('mix', !opt.mix); toast(opt.mix ? 'Mixing in your past searches' : 'Just this search'); }}, opt.mix ? 'Past searches: mixed in' : 'Mix in past searches'));

function advanced() {
  const q = parseQuery($('#q')?.value || S?.raw || '');
  sheet('Advanced search', field('These words', '', q.words.join(' '), 'haunted dolls', 'words'), field('This exact phrase', 'checked on each page. Commas mean any of them.', q.alts.length ? q.alts.join(', ') : q.phrases.join(' | '), 'thing here, other thing', 'phrase'), field('Any of these', '', q.any.join(' '), 'doll puppet mannequin', 'any'), field('None of these', '', q.not.join(' '), 'ebay movie', 'not'),
    field('Only on this site', '', q.site, 'geocities.com', 'site'), field('File type', '', q.type, 'pdf, txt, mp3', 'type'), field('Words in the title', '', q.title.join(' '), '', 'title'), field('Words in the address', '', q.inurl.join(' '), '~, blog, 1998', 'inurl'),
    h('div.row', {}, h('div.grow', {}, field('From year', '', q.after, '1996', 'after')), h('div.grow', {}, field('To year', '', q.before, '2004', 'before'))),
    h('button.go', {style: 'width:100%;margin-top:8px', onclick: () => { const g = k => $(`[data-k=${k}]`).value.trim(), sp = k => g(k).split(/\s+/).filter(Boolean);
      const out = [g('words'), g('phrase').split(g('phrase').includes('|') ? '|' : ',').map(x => x.trim().replace(/["“”]/g, '')).filter(Boolean).map(x => `"${x}"`).join(g('phrase').includes('|') ? ' ' : ' OR '), sp('any').map(x => x.replace(/,+$/, '')).filter(Boolean).join(' OR '), ...sp('not').map(x => '-' + x.replace(/^-/, '')), g('site') && 'site:' + g('site'), g('type') && 'filetype:' + g('type').split(/[ ,]/)[0], ...sp('title').map(x => 'intitle:' + x), ...sp('inurl').map(x => 'inurl:' + x), g('after') && 'after:' + g('after'), g('before') && 'before:' + g('before')].filter(Boolean).join(' ');
      closeSheet(); if (out) run(out); }}, 'Search'));
}

/* ---------- searching ---------- */
let S = null, tab = 'search';
function searchBox(v) { return h('form', {onsubmit: e => { e.preventDefault(); const q = $('#q').value.trim(); $('#q').blur(); if (q) run(q); }}, h('div.box', {}, h('input', {id: 'q', type: 'search', value: v || '', placeholder: 'Search, or type an address', 'aria-label': 'Search', autocapitalize: 'off', autocomplete: 'off', enterkeyhint: 'search'}), h('button.go', {type: 'submit'}, 'Dig')),
  seg([['web', 'Web'], ['image', 'Images'], ['flickr', 'Flickr']], opt.kind, v => { opt.kind = v; saveOpt(); const q = $('#q').value.trim(); if (S && q && !S.random) run(q); else if (!S || S.random) { if (S) S.dead = true; S = null; render(); $('#q').value = q; } }, 'What to search')); }
const gauge = () => { const g = h('div.gauge', {role: 'group', 'aria-label': 'Depth'}, DEPTH.map((d, i) => h('button', {'aria-pressed': String(i === opt.depth), onclick: () => { change('depth', i); }}, h('i'), d.name))); return h('div', {}, g, h('p.dim.small', {}, DEPTH[opt.depth].about)); };

const looksUrl = q => /^https?:\/\//i.test(q) || /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(q) && !/\s/.test(q) && !/^\S+\.(pdf|txt|mp3|jpg|png|exe|zip)$/i.test(q);
/** Photos nobody asked for: pure luck, straight from strangers' albums. */
function randomFlickr() { if (S) S.dead = true; opt.kind = 'flickr'; saveOpt(); tab = 'search'; const q = parseQuery(''); q.random = true; q.full = 'random'; const me = S = {raw: '', random: true, q, kind: 'flickr', page: 1, all: new Map(), shown: [], hidden: {}, state: {}, busy: true}; scrollTo(0, 0); render(); fetchPage(me); }
async function run(raw) {
  if (S) S.dead = true;
  if (looksUrl(raw)) { S = null; render(); return window.App ? App.open(/^https?:/i.test(raw) ? raw : 'https://' + raw) : window.open(raw); }
  tab = 'search'; const q = parseQuery(raw); const me = S = {raw, q, kind: opt.kind, page: 1, all: new Map(), shown: [], hidden: {}, state: {}, busy: true, late: 0};
  scrollTo(0, 0);
  if (forbidden(raw)) { me.busy = false; me.refused = true; return render(); }
  taste.searched(q, opt.kind); render(); await fetchPage(me);
}
function queriesFor(me) { const {q} = me, qs = [q]; if (me.random) return qs;
  const plus = (w, via) => { const x = parseQuery((me.raw + ' ' + w).trim()); x.via = via; qs.push(x); };
  if (opt.people === 'men' && !MEN.test(me.raw)) plus('man', 'people'); if (opt.people === 'women' && !WOMEN.test(me.raw)) plus('woman', 'people');
  if (opt.mix) for (const p of taste.past(q, 2)) plus(p.extra, p.q);
  return qs.flatMap(variants).slice(0, 8); }
async function fetchPage(me) {
  me.busy = true; const late = [], start = Date.now(); let painted = me.page > 1;
  const add = l => { for (const r of l) { const k = r.img ? r.big || r.img : keyOf(r.url), old = me.all.get(k); if (old) { old.hits = (old.hits || 1) + 1; if (!old.snip && r.snip) old.snip = r.snip; if (r.date && !old.date) old.date = r.date; continue; }
      const why = textVeto(r, me.q, opt); r.state = why ? 'hidden' : 'new'; if (why) hide(me, r, why); me.all.set(k, r); } };
  const T = opt.foryou && taste.on ? taste : null;
  const flush = () => { if (me.dead) return; const l = [...me.all.values()].filter(r => r.state === 'new'); if (!l.length) return; l.forEach(r => score(r, me.q, opt, T)); l.sort((a, b) => b.score - a.score); if (me.kind === 'web') { const v = spread(l, me.mixed ||= {}); l.splice(0, l.length, ...v); }
    if (me.kind === 'image') { const by = {}; l.forEach(r => (by[r.src] ||= []).push(r)); const L = Object.values(by); l.length = 0; for (let i = 0; L.some(x => x[i]); i++) l.push(...L.map(x => x[i]).filter(Boolean).sort((a, b) => b.score - a.score)); }
    l.forEach(r => { r.state = 'queued'; }); me.queue = [...(me.queue || []), ...l]; painted = true; pump(me); };
  const timer = setTimeout(flush, me.kind === 'web' ? 3500 : 3000);
  me.state = await dig(me.kind, queriesFor(me), me.page, opt, l => { if (me.dead) return; add(l); if (painted && Date.now() - start > 3500) flush(); drawTally(me); });
  clearTimeout(timer); if (me.dead) return; me.busy = false; flush(); pump(me); drawTally(me);
}
const hide = (me, r, why) => { r.hiddenFor = why; (me.hidden[why] ||= []).push(r); };

/** Moves queued results onto the page, checking each one first. */
async function pump(me) {
  if (me.pumping || me.dead) { me.again = true; return; } me.pumping = true; const N = me.kind === 'web' ? 6 : 4;
  const worker = async () => { while (!me.dead && me.queue?.length && me.shown.length + (me.inflight || 0) < me.want()) { const r = me.queue.shift(); me.inflight = (me.inflight || 0) + 1; try { await check(me, r); } finally { me.inflight--; } } };
  do { me.again = false; await Promise.all(Array.from({length: N}, worker)); } while (me.again && !me.dead);
  me.pumping = false; drawTally(me);
}
async function check(me, r) {
  if (me.kind === 'web') {
    const p = [...me.q.phrases], alt = me.q.alts.length ? [...me.q.alts, ...me.q.any] : []; if (p.length || alt.length) { const v = await timeout(API('/verify', {u: r.check || r.url, p: p.join('\u0001'), a: alt.join('\u0001'), n: me.q.not.join('\u0001')}), 24000).catch(() => ({ok: null}));
      const in_ = x => wordRe(x).test(r.title + ' ' + r.snip), here = p.every(in_) && (!alt.length || alt.some(in_));
      if (v.ok === true) { r.exact = 'yes'; if (v.snip) r.snip = '…' + v.snip + '…'; } else if (here) r.exact = 'yes'; else { hide(me, r, v.ok === false ? 'notexact' : 'unchecked'); return; } }
  } else {
    const p = me.q.phrases, alt = me.q.alts.length ? [...me.q.alts, ...me.q.any] : [], in_ = x => wordRe(x).test([r.title, r.ctx, r.tags, decodeURIComponent(r.url.replace(/%(?!2[0-9])/g, '')).replace(/[-_+/]/g, ' ')].join(' ')); if (!p.every(in_) || (alt.length && !alt.some(in_))) { hide(me, r, 'notexact'); return; }
    if (r.loose) { r.pos += 10; }
    const need = scanNeeds(r, opt) + (taste.on ? 'e' : '') || 'e'; const s = await timeout(API('/scan', {u: r.img, do: need}), 40000).catch(() => null); if (me.dead) return;
    if (s?.w) { r.w = s.w; r.h = s.h; if (s.w < 80 || s.h < 80) { hide(me, r, 'broken'); return; } if (s.e) r.vec = unpack(s.e); r.sig = s.sig; r.scan = s; }
    const why = imageVeto(r, s, opt); if (why) { hide(me, r, why); return; }
  }
  if (me.dead) return; r.state = 'shown'; me.shown.push(r); place(me, r);
}
const unpack = s => { const b = atob(s), a = new Array(b.length); for (let i = 0; i < a.length; i++) a[i] = (b.charCodeAt(i) << 24 >> 24) / 400; return a; };

/* ---------- drawing results ---------- */
function mark(text, q) { const ws = [...q.phrases, ...q.alts, ...q.words, ...q.any].filter(w => w.length > 1); if (!ws.length) return [text]; const re = new RegExp('(' + ws.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'ig'); return String(text).split(re).map((p, i) => i % 2 ? h('mark', {}, p) : p); }
const meter = r => { const n = Math.round((r.why?.obsc ?? obscurity(r)) * 5); return h('span.deep', {role: 'img', 'aria-label': `Obscurity ${n} of 5`}, [1, 2, 3, 4, 5].map(i => h(i <= n ? 'b.f' : 'b'))); };
function webCard(r, q) { return h('article.res', {}, h('div.where', {}, h('span', {}, r.host + (r.date ? ' · ' + r.date : '')), meter(r), r.dead && h('span.tag', {}, 'Archived'), r.exact && h('span.tag', {}, 'Exact ✓')),
    h('a.t', {href: r.url, onclick: e => { e.preventDefault(); open_(r, q); }}, r.title.trim() || r.host), h('div.s', {}, mark(r.snip || '', q)), r.via && r.via !== 'people' && h('p.dim.small', {}, 'From your past search: ' + r.via),
    h('button.more', {'aria-label': 'More about ' + r.title, onclick: e => more(r, q, e.currentTarget.parentNode)}, '⋯')); }
const place = (me, r) => { if (tab !== 'search' || S !== me) return; const box = $('#out'); if (!box) return; if (me.kind === 'web') return box.append(webCard(r, me.q)); putPic(box, r, me.q); };
function putPic(box, r, q) { let c = [...box.children]; if (c.length < 2) { box.replaceChildren(...Array.from({length: innerWidth > 620 ? 3 : 2}, () => h('div'))); c = [...box.children]; c.forEach(x => x._h = 0); }
  const col = c.reduce((a, b) => b._h < a._h ? b : a), ratio = Math.min(2.2, (r.h || 3) / (r.w || 4)); col._h += ratio + .22; const im = h('img', {alt: r.title || '', src: '/img?u=' + E(r.img), loading: 'lazy', style: `aspect-ratio:${r.w || 4}/${r.h || 3}`});
  const b = h('button.pic' + (r.explicit ? '.blur' : ''), {onclick: () => { if (r.explicit && b.classList.contains('blur')) { b.classList.remove('blur'); $('em', b)?.remove(); return; } viewer(r, q); }}, im, r.explicit && h('em', {}, 'Explicit. Tap to show.'), h('span', {}, (r.ctx ? hostShort(r) : r.host) + (r.date ? ' · ' + r.date : '')));
  im.onerror = () => { b.remove(); }; col.append(b); }
const hostShort = r => r.src === 'dug' || r.dead ? r.host : r.ctx;
function viewer(r, q) { taste.act(r, q, 1); const s = r.scan || {}; const bits = []; if (s.sig) bits.push('File is signed: ' + s.sig); else if (s.ai != null) bits.push(`AI look: ${Math.round(s.ai * 100)}%`);
  const im = h('img.big', {src: '/img?u=' + E(r.big || r.img), alt: r.title || ''}); im.onerror = () => { im.onerror = null; im.src = '/img?u=' + E(r.img); };
  sheet(r.title || 'Untitled', im, h('p.dim.small', {}, [r.ctx, r.date, r.host].filter(Boolean).join(' · ')), bits.length > 0 && h('p.dim.small', {}, bits.join(' · ')),
    h('div.row', {style: 'margin:12px 0'}, h('button.go', {onclick: () => { closeSheet(); open_(r, q); }}, 'Open the page'), h('button.ghost', {onclick: () => window.App ? App.download(r.big || r.img) : window.open(r.big || r.img)}, 'Download'), h('button.ghost', {onclick: () => { save({url: r.url, title: r.title || r.host, img: r.img}); }}, 'Save')), r.who && item('More from ' + (r.by || 'this person'), 'Their newest 20 on Flickr', () => { closeSheet(); stranger(r); }), votes(r, q)); }
function stranger(r) { randomFlickr(); const me = S; me.dead = true; const q = me.q; const n = S = {...me, dead: false, all: new Map(), shown: [], hidden: {}, queue: [], who: r.by || 'this person', busy: true, done: true}; render(); flickrFeed('id=' + E(r.who)).then(l => { l.forEach((x, i) => { x.src = 'odd'; x.pos = i; x.host = 'flickr.com'; x.score = -i; const w = textVeto(x, q, opt); if (w) hide(n, x, w); else n.queue.push(x); }); n.busy = false; pump(n); }).catch(() => { n.busy = false; drawTally(n); }); }
const votes = (r, q, el) => [item('More like this', 'Teaches your algorithm', () => { taste.act(r, q, 5); closeSheet(); toast('Got it, more like that'); }), item('Less like this', 'Teaches your algorithm', () => { taste.act(r, q, -6); el?.remove(); closeSheet(); toast('Got it, less of that'); }),
  item('Never show ' + r.host, 'You can undo this in Settings', () => { opt.blocked[r.host] = 1; saveOpt(); el?.remove(); closeSheet(); toast(r.host + ' is blocked'); })];
function more(r, q, el) { const w = r.why || {}; const why = [(WEB[r.src] || IMAGES[r.src])?.name && `Found through ${(WEB[r.src] || IMAGES[r.src]).name}`, w.cover != null && `matches ${Math.round(w.cover * 100)}% of your words`, rankCache[r.host] ? `about #${rankCache[r.host].toLocaleString('en-US')} most visited site` : r.item != null ? `opened ${r.item.toLocaleString('en-US')} times on the Archive` : 'outside the 300,000 most visited sites', r.because?.length && opt.foryou && `you're into ${r.because.join(', ')}`].filter(Boolean);
  sheet(r.title || r.host, h('p.dim.small', {}, r.url), h('p', {}, 'Why it\'s here: ' + why.join('; ') + '.'), votes(r, q, el), item('Save', null, () => { save({url: r.open || r.url, title: r.title}); closeSheet(); }), item('Look for old versions', 'Wayback Machine', () => { closeSheet(); open_(r, q, 'https://web.archive.org/web/*/' + r.url); }), item('Share link', null, () => { closeSheet(); window.App ? App.share(r.url) : navigator.clipboard?.writeText(r.url); })); }
function save(x) { saved = [{...x, t: Date.now()}, ...saved.filter(s => s.url !== x.url)]; store.set('saved', saved); toast('Saved'); }

const WHY = {ai: ['AI images', 'AI'], people: ['Wrong people for your filter', 'people'], empty: ['Nobody in the picture', 'with nobody in them'], explicit: ['Explicit', 'explicit'], big: ['Sites too big for this depth', 'too mainstream'], notexact: ["Phrase isn't on the page", 'not exact'], unchecked: ["Couldn't open to check the phrase", 'uncheckable'], query: ["Didn't fit your search terms", 'off-query'], blocked: ['Sites you blocked', 'blocked'], broken: ['Broken pictures', 'broken'], never: ['Never shown', 'never shown']};
function drawTally(me) { if (S !== me || tab !== 'search') return; const el = $('#tally'); if (!el) return; const n = Object.entries(me.hidden).filter(([, l]) => l.length), left = me.queue?.length || 0, working = me.busy || me.pumping;
  el.replaceChildren(h('span' + (working && !me.shown.length ? '.busy' : ''), {}, me.shown.length ? `${me.shown.length} shown` : working ? me.kind !== 'web' ? 'Digging and checking pictures' : me.q.phrases.length + me.q.alts.length ? 'Digging and opening pages to check the phrase' : 'Digging' : 'Nothing survived'), n.length ? h('span', {}, ' · ', h('u', {}, 'hidden: ' + n.sort((a, b) => b[1].length - a[1].length).slice(0, 3).map(([k, l]) => `${l.length} ${WHY[k][1]}`).join(', '))) : '');
  const f = $('#foot'); if (!f) return; f.replaceChildren(); if (working && me.shown.length) f.append(h('p.dim.busy', {}, 'Still digging')); if (!working) { if (!me.shown.length) f.append(h('p', {}, tip(me)));
    const once = me.done; f.append(h('div.row', {style: 'margin:16px 0'}, left ? h('button.go.grow', {onclick: () => { me.cap += me.kind === 'web' ? 20 : 24; pump(me); drawTally(me); }}, 'Show more') : !once && h('button.go.grow', {onclick: () => deeper(me)}, 'Dig deeper')), me.done && me.shown.length > 0 && h('p.dim', {}, 'That\'s everything.'), !me.random && elsewhere(me)); scrollCheck(); } }
function deeper(me) { const had = me.all.size; me.page++; me.cap = me.shown.length + 20; fetchPage(me).then(() => { if (me.all.size === had) { me.dry = (me.dry || 0) + 1; if (me.dry > 1) me.done = true; } else me.dry = 0; drawTally(me); }); drawTally(me); }
/** Infinite scroll: near the bottom, show what's waiting, then dig another page. */
function scrollCheck() { if (!opt.infinite || !$('#sheet').hidden || innerHeight + scrollY < document.documentElement.scrollHeight - 1100) return;
  if (tab === 'you' && feed && !feed.busy && feed.list.length && !feed.done) return loadFeed(true); const me = S; if (tab !== 'search' || !me || me.refused || me.busy || me.pumping || !me.shown.length) return;
  if (me.queue?.length) { me.cap = me.shown.length + (me.kind === 'web' ? 15 : 18); pump(me); drawTally(me); } else if (!me.done) deeper(me); }
addEventListener('scroll', scrollCheck, {passive: true});
const tip = me => { const H = me.hidden, c = k => H[k]?.length || 0; if (c('empty')) return `${c('empty')} pictures had nobody in them. Tap the bar above to see them.`; if (c('unchecked') + c('notexact') > 4) return 'No page had that exact phrase. Drop the quotes to see near misses.'; if (c('big') > 4) return 'Everything found was on bigger sites. Try a shallower depth.'; if (c('query') > 4) return 'Your advanced terms ruled everything out. Loosen one of them.'; return 'Try fewer or different words. Small indexes like simple searches.'; };
const elsewhere = me => h('div', {}, h('p.dim.small', {}, 'Keep looking by hand. These open as normal sites, so your filters don\'t apply:'), h('div.chips', {}, [['Mojeek', 'https://www.mojeek.com/search?q='], ['Marginalia', 'https://marginalia-search.com/search?query='], ['Wayback Machine', 'https://web.archive.org/web/*/'], ['Curlie', 'https://curlie.org/search?q=']].map(([n, u]) => h('button.chip', {onclick: () => window.App ? App.open(u + E(me.q.full)) : window.open(u + E(me.q.full))}, n))));
function hiddenSheet() { const n = Object.entries(S.hidden).filter(([, l]) => l.length); if (!n.length) return; const me = S;
  sheet('Hidden from this search', n.map(([k, l]) => { const lock = k === 'explicit' && opt.safe === 'filter' || k === 'blocked' || k === 'broken' || k === 'never'; return item(`${WHY[k][0]} (${l.length})`, lock ? k === 'explicit' ? 'SafeSearch is on' : null : 'Tap to show them anyway', lock ? closeSheet : () => { closeSheet(); me.hidden[k] = []; for (const r of l) { if (r.img && opt.safe !== 'off' && !r.scan) { me.queue = [r, ...(me.queue || [])]; r.state = 'queued'; r.hiddenFor = null; continue; } r.state = 'shown'; me.shown.push(r); place(me, r); } me.cap = Math.max(me.cap, me.shown.length + 8); pump(me); drawTally(me); }); })); }

/* ---------- screens ---------- */
function searchView() {
  if (!S) { const past = taste.d.q.slice(0, 6); return [h('h1', {}, 'MyBrowserLOL'), h('p.dim', {}, 'Finds the pages nobody links to.'), searchBox(''), opt.kind === 'flickr' ? h('p.dim', {}, 'Old scans, camera dumps and strangers\' forgotten albums. Pairs your words with odd tags to reach photos nobody looks at.') : gauge(), chips(), h('div.row', {}, opt.kind === 'flickr' ? h('button.ghost', {onclick: randomFlickr}, 'Random strangers\' photos') : h('button.ghost', {onclick: surprise}, 'Take me somewhere weird')), past.length > 0 && h('h2', {}, 'Lately'), past.map(p => item(p.q, null, () => run(p.q)))]; }
  if (S.refused) return [searchBox(S.raw), h('p', {style: 'margin-top:24px'}, "This app won't search for that.")];
  const me = S; me.cap ||= me.kind === 'web' ? 20 : 24; me.want = () => me.cap;
  setTimeout(() => { me.shown.forEach(r => place(me, r)); drawTally(me); });
  return [searchBox(me.raw), me.random && h('div.row', {}, h('p.grow', {}, me.who ? 'From ' + me.who : 'Random strangers'), h('button.ghost', {onclick: randomFlickr}, 'Shuffle')), chips(), me.kind !== 'flickr' && gauge(), h('button.tally', {id: 'tally', onclick: hiddenSheet}), h('div' + (me.kind !== 'web' ? '.grid' : ''), {id: 'out'}), h('div', {id: 'foot'})];
}
const WEIRD = ['abandoned', 'shrine', 'cryptid', 'numbers station', 'guestbook', 'webring', 'midi', 'pager', 'dream journal', 'ufo', 'fanfiction', 'collection of', 'conspiracy', 'lost media', 'hobby', 'telephone', 'oddities', 'ghost', 'my cat', 'model trains', 'time cube', 'puppets', 'museum of', 'amateur radio', 'zine', 'demoscene'];
async function surprise() { toast('Digging'); const t = opt.foryou && Math.random() < .5 ? taste.ideas(1)[0] : null, q = parseQuery(t || WEIRD[Math.random() * WEIRD.length | 0]);
  for (const s of [Math.random() < .12 ? 'neocities' : 'wiby', ...['searchmysite', 'clew', 'arquivo', 'mwmbl'].sort(() => Math.random() - .5)].sort(() => Math.random() - .5)) { const l = await WEB[s].run(q, 1, opt).catch(() => []); l.forEach(r => { r.host = r.host || hostOf(r.url); r.src = s; }); await rankAll(l).catch(() => {}); const ok = l.filter(r => { const k = textVeto(r, q, {...opt, depth: Math.max(1, opt.depth), ai: opt.ai === 'pre' ? 'hide' : opt.ai}); return !k || k === 'query'; }).filter(r => !taste.d.seen[keyOf(r.url)]); if (ok.length) return open_(ok[Math.random() * ok.length | 0], q); } toast('Came up empty, try again'); }

let feed = null;
async function loadFeed(more) { const ideas = taste.ideas(4), old = more ? feed : null; if (more) { feed.busy = true; $('#feedfoot')?.replaceChildren(h('p.dim.busy', {}, 'Digging up more')); } else feed = {ideas, list: [], busy: true, seen: new Set()}; if (!ideas.length) { feed.busy = false; return render(); } if (!more) render(); const box = feed, me = {list: []}, seen = box.seen;
  const o = {...opt, depth: Math.max(1, opt.depth), srcOn: id => opt.srcOn(id) && ['wiby', 'mwmbl', 'clew', 'searchmysite', 'neocities', 'marginalia', 'arquivo'].includes(id)};
  const qs = ideas.map(i => parseQuery(i)); await dig('web', qs.map((q, i) => ({...q, via: ideas[i]})), 1, o, l => { for (const r of l) { const k = keyOf(r.url), q = qs[ideas.indexOf(r.via)]; if (seen.has(k) || taste.d.seen[k] || textVeto(r, q, o)) continue; seen.add(k); r.fq = q; score(r, q, o, taste); if (r.why.cover > .4) me.list.push(r); } });
  if (feed !== box) return; const per = {}; me.list.sort((a, b) => b.score - a.score); me.list = spread(me.list).filter(r => (per[r.host] = (per[r.host] || 0) + 1) < 3 && (per['~' + r.via] = (per['~' + r.via] || 0) + 1) < 12).slice(0, more ? 20 : 36); box.busy = false; box.list.push(...me.list); if (more && !me.list.length) box.done = true; if (tab !== 'you') return; if (more) { me.list.forEach(r => $('#feedlist')?.append(webCard({...r, via: null}, r.fq))); $('#feedfoot')?.replaceChildren(...feedFoot()); scrollCheck(); } else render(); }
const feedFoot = () => [h('button.go', {style: 'width:100%;margin:18px 0', onclick: () => { feed = null; scrollTo(0, 0); render(); }}, 'Dig up a new batch')];
function youView() { if (!feed) setTimeout(loadFeed); const f = feed || {busy: true, ideas: [], list: []};
  return [h('h1', {}, 'For you'), !f.busy && !f.ideas.length ? h('p', {}, 'Nothing here yet. Search and open a few things, and this page starts digging on its own.') : h('p.dim', {}, f.ideas.length ? 'Digging around ' + f.ideas.join(', ') : 'Thinking'), f.busy && h('p.busy.dim', {}, 'Digging'), h('button.ghost', {style: 'width:100%;margin:8px 0', onclick: brain}, 'See what it knows about you'), h('div', {id: 'feedlist'}, f.list.map(r => webCard({...r, via: null}, r.fq))), h('div', {id: 'feedfoot'}, !f.busy && f.ideas.length > 0 && feedFoot())]; }
function brain() { const t = taste.top(40), b = taste.bottom(20); const chip = ([k]) => { const e = h('button', {'aria-label': 'Forget ' + k, onclick: () => { taste.forget(k); e.remove(); }}, k); return e; };
  sheet('Your algorithm', h('p.dim.small', {}, 'All of this lives on your phone and nowhere else. Tap anything to make it forget.'), toggle('Learn from what I do', 'Searches, taps, how long you stay, likes', taste.on, v => { taste.on = v; store.set('learn', v); }),
    h('label.f', {}, 'How much it steers results', h('input', {type: 'range', min: '0', max: '100', value: String(taste.strength * 100), oninput: e => store.set('strength', +e.target.value)})), h('label.f', {}, 'Surprise me factor', h('input', {type: 'range', min: '0', max: '100', value: String(taste.surprise * 100), oninput: e => store.set('surprise', +e.target.value)})),
    h('h2', {style: 'margin-top:20px'}, 'Into'), t.length ? h('div.tastes', {}, t.map(chip)) : h('p.dim', {}, 'Nothing yet.'), b.length > 0 && [h('h2', {style: 'margin-top:20px'}, 'Not into'), h('div.tastes', {}, b.map(chip))],
    h('button.ghost', {style: 'width:100%;margin-top:22px', onclick: e => { if (e.target.dataset.sure) { taste.reset(); feed = null; closeSheet(); toast('Wiped'); render(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to wipe everything it learned'; } }}, 'Wipe what it learned')); }
function tabsView() { let t = []; try { t = JSON.parse(window.App ? App.tabs() : '[]'); } catch {} return [h('h1', {}, 'Tabs'), t.length ? t.map(x => h('div.row', {style: 'flex-wrap:nowrap'}, item(x.title || x.url, hostOf(x.url), () => App.select(x.id)), h('button.ghost', {'aria-label': 'Close ' + x.title, onclick: () => { App.close(x.id); render(); }}, '×'))) : h('p.dim', {}, 'No open tabs. Pages you open show up here.')]; }
let savedTab = 'saved';
function savedView() { const l = savedTab === 'saved' ? saved : savedTab === 'visits' ? history_.slice(0, 200) : null;
  const wipe = (n, f) => h('button.ghost', {style: 'width:100%;margin-top:18px', onclick: e => { if (e.target.dataset.sure) { f(); render(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to clear'; } }}, n);
  return [h('h1', {}, 'Saved'), seg([['saved', 'Saved'], ['visits', 'Visited'], ['searches', 'Searches']], savedTab, v => { savedTab = v; render(); }, 'List'),
    l ? l.length ? l.map(x => h('div.row', {style: 'flex-wrap:nowrap'}, item(x.title || x.url, hostOf(x.url), () => window.App ? App.open(x.url) : window.open(x.url)), h('button.ghost', {'aria-label': 'Remove', onclick: () => { if (savedTab === 'saved') { saved = saved.filter(s => s !== x); store.set('saved', saved); } else { history_ = history_.filter(s => s !== x); store.set('visits', history_); } render(); }}, '×'))) : h('p.dim', {style: 'margin-top:18px'}, savedTab === 'saved' ? 'Tap ⋯ on any result to save it.' : 'Pages you open show up here.')
      : taste.d.q.length ? taste.d.q.slice(0, 200).map(x => item(x.q, new Date(x.t).toLocaleDateString('en-US'), () => { opt.kind = x.k || 'web'; saveOpt(); go('search'); run(x.q); })) : h('p.dim', {style: 'margin-top:18px'}, 'No searches yet.'),
    savedTab === 'visits' && history_.length > 0 && wipe('Clear visited pages', () => { history_ = []; store.set('visits', []); }), savedTab === 'searches' && taste.d.q.length > 0 && wipe('Clear past searches', () => { taste.d.q = []; taste.save(); })]; }
function setView() { const src = (id, s, k) => toggle(s.name, s.about, !opt.off[k], v => { if (v) delete opt.off[k]; else opt.off[k] = 1; saveOpt(); }); const b = Object.keys(opt.blocked);
  return [h('h1', {}, 'Settings'), item('SafeSearch', SAFE[opt.safe].split(': ')[1], pickSafe), item('AI images', AI[opt.ai], pickAi), item('Men and women', PPL[opt.people], pickPpl), item('Your algorithm', 'See it, tune it, wipe it', brain), toggle('Infinite scroll', 'Keeps digging as you scroll. Off gives you buttons instead.', opt.infinite, v => { opt.infinite = v; saveOpt(); }),
    b.length > 0 && [h('h2', {}, 'Blocked sites'), h('div.tastes', {}, b.map(x => h('button', {'aria-label': 'Unblock ' + x, onclick: () => { delete opt.blocked[x]; saveOpt(); render(); }}, x)))],
    h('h2', {}, 'Where the web search digs'), Object.entries(WEB).map(([k, s]) => src(k, s, k)), h('h2', {}, 'Where the image search digs'), Object.entries(IMAGES).map(([k, s]) => src(k, s, 'i_' + k)),
    h('h2', {}, 'Extras'), h('label.f', {}, 'Marginalia key ', h('small', {}, 'optional. Without one the app shares a public key that\'s often busy.'), h('input', {value: opt.margKey, placeholder: 'public', onchange: e => { opt.margKey = e.target.value.trim(); saveOpt(); }})), item('Clear stored pictures and site data', 'Cache and cookies. Keeps your saved stuff and algorithm.', () => { window.App?.clear(); toast('Cleared'); }),
    h('p.dim.small', {style: 'margin-top:20px'}, 'Filter models: TinyCLIP, NudeNet and Community Forensics, all MIT licensed. AI site list by laylavish. Site popularity from Tranco.')]; }
/* ---------- rabbit holes ---------- */
let holes = store.get('holes', []), hole = null, digging = new Set(); const saveHoles = () => store.set('holes', holes);
const fresh = x => x.items.filter(i => i.t > (x.visit || 0)).length;
async function refresh(x) { if (digging.has(x.id)) return; digging.add(x.id); paintHole(); const have = new Set(x.items.map(i => i.key)), start = !x.last, now = Date.now();
  await digHole(x, opt, i => { if (have.has(i.key) || x.gone?.[i.key]) return; have.add(i.key); x.items.push({...i, t: start ? 0 : now}); paintHole(); }).catch(() => {}); x.items = x.items.slice(-500); x.last = Date.now(); digging.delete(x.id); saveHoles(); if (tab === 'holes') render(); }
let paintT; const paintHole = () => { clearTimeout(paintT); paintT = setTimeout(() => tab === 'holes' && $('#sheet').hidden && render(), 500); };
function editHole(x, name) { sheet(x ? 'Edit rabbit hole' : 'New rabbit hole', field('Name', '', x?.names[0] || name, 'an artist, a show, a legend', 'hname'), field('Other spellings', 'commas between them. Skip common words, they bring junk.', x?.names.slice(1).join(', '), 'old names, misspellings', 'hmore'), field('TikTok accounts', 'optional', x?.at?.map(a => '@' + a).join(', '), '@name, @backup', 'hat'),
    h('button.go', {style: 'width:100%;margin-top:8px', onclick: () => { const g = k => $(`[data-k=${k}]`).value.split(',').map(v => v.trim().replace(/["“”]/g, '')).filter(Boolean); const names = [...new Set([...g('hname'), ...g('hmore')])], at = g('hat').map(a => a.replace(/^@/, '').replace(/[^\w.]/g, '')); if (!names.length) return toast('Give it a name'); closeSheet();
      if (x) { x.names = names; x.at = at; } else { x = {id: Date.now(), names, at, items: [], visit: 0}; holes.unshift(x); } saveHoles(); hole = x; tab = 'holes'; render(); refresh(x); }}, x ? 'Save and dig again' : 'Start digging'),
    x && h('button.ghost', {style: 'width:100%;margin-top:10px', onclick: e => { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to delete it'; return; } holes = holes.filter(v => v !== x); saveHoles(); hole = null; closeSheet(); render(); }}, 'Delete this rabbit hole')); }
const jump = u => { closeSheet(); window.App ? App.open(u) : window.open(u, '_blank', 'noopener'); };
function addLink(x) { sheet('Add something you found', h('p.dim.small', {}, 'Paste a TikTok, YouTube or any other link to keep it here.'), field('Link', '', '', 'https://', 'hlink'), h('button.go', {style: 'width:100%', onclick: async () => { const u = ($('[data-k=hlink]').value.match(/https?:\/\/\S+/) || [])[0]; if (!u) return toast('That needs a link'); closeSheet(); let title = '', snip = ''; if (/tiktok\.com/.test(u)) { const d = await netJ('https://www.tiktok.com/oembed?url=' + E(u)).catch(() => null); if (d) { title = d.title || ''; snip = 'By ' + (d.author_name || ''); } } if (!title) { const d = await API('/pics', {u}).catch(() => null); title = d?.title || u; }
    const r = {url: u, title, snip, host: hostOf(u)}; x.items = x.items.filter(i => i.key !== keyOf(u)); x.items.push({...r, key: keyOf(u), cat: sortInto(r, x.names), date: '', from: 'You', t: 0, mine: true}); saveHoles(); toast('Added'); render(); }}, 'Add it')); }
function holesView() {
  if (!hole || !holes.includes(hole)) { const had = new Set(holes.flatMap(x => x.names.map(n => n.toLowerCase()))), ideas = [...new Set(taste.d.q.map(x => { const q = parseQuery(x.q); return q.phrases[0] || q.alts[0] || (q.words.length < 3 && !q.any.length ? q.words.join(' ') : ''); }))].filter(v => v && !had.has(v.toLowerCase())).slice(0, 6);
    return [h('h1', {}, 'Rabbit holes'), h('p.dim', {}, 'Pin something you\'re obsessed with and it keeps digging for you.'), holes.map(x => item(x.names[0], digging.has(x.id) ? 'Digging' : `${x.items.length} found` + (fresh(x) ? `, ${fresh(x)} new` : ''), () => { hole = x; scrollTo(0, 0); render(); }, fresh(x) > 0 && h('span.tag', {}, 'New'))), h('button.go', {style: 'width:100%;margin:18px 0', onclick: () => editHole()}, 'New rabbit hole'),
      ideas.length > 0 && [h('p.dim.small', {}, 'From your searches:'), h('div.row', {}, ideas.map(v => h('button.chip', {onclick: () => editHole(null, v)}, v)))]]; }
  const x = hole, n = x.names[0], was = x.shownVisit ??= x.visit || 0; x.visit = Date.now(); saveHoles(); const busy = digging.has(x.id);
  const tt = q => 'https://www.tiktok.com/search?q=' + E(q);
  return [h('h1', {}, n), h('p.dim', {}, [x.names.slice(1).join(', '), `${x.items.length} found`].filter(Boolean).join(' · ')), busy && h('p.dim.busy', {}, 'Digging'),
    h('div.row', {style: 'margin:10px 0'}, h('button.go', {onclick: () => refresh(x)}, 'Dig again'), h('button.ghost', {onclick: () => addLink(x)}, 'Add a link'), h('button.ghost', {onclick: () => editHole(x)}, 'Edit')),
    h('h2', {}, 'On TikTok'), h('p.dim.small', {}, 'Opens TikTok itself. It may ask you to log in; that\'s between you and TikTok.'), h('div.row', {}, (x.at || []).map(a => h('button.chip', {onclick: () => jump('https://www.tiktok.com/@' + a)}, '@' + a)), x.names.slice(0, 5).map(v => [h('button.chip', {onclick: () => jump(tt('ac: ' + v))}, 'ac: ' + v), h('button.chip', {onclick: () => jump(tt('original sound ' + v))}, 'Sounds: ' + v), h('button.chip', {onclick: () => jump('https://www.tiktok.com/tag/' + E(v.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '')))}, '#' + v.replace(/\s/g, ''))])),
    h('h2', {}, 'Elsewhere'), h('div.row', {}, [['YouTube', 'https://m.youtube.com/results?search_query='], ['YouTube, newest', 'https://m.youtube.com/results?sp=CAI%253D&search_query='], ['SoundCloud', 'https://m.soundcloud.com/search?q='], ['Tumblr', 'https://www.tumblr.com/search/']].map(([l, u]) => h('button.chip', {onclick: () => jump(u + E(l[0] === 'Y' ? `"${n}"` : n))}, l))),
    Object.entries(CATS).map(([c, l]) => { const list = x.items.filter(i => i.cat === c).sort((a, b) => (b.t > was) - (a.t > was) || !!b.mine - !!a.mine || named(x, b) - named(x, a) || String(b.date).localeCompare(String(a.date))); return list.length > 0 && [h('h2', {}, `${l} (${list.length})`), list.slice(0, x['all' + c] ? 500 : 6).map(i => holeCard(x, i, i.t > was)), list.length > 6 && !x['all' + c] && h('button.ghost', {style: 'width:100%;margin-top:10px', onclick: () => { x['all' + c] = true; render(); }}, `Show all ${list.length}`)]; }),
    !busy && x.last && !x.items.length && h('p', {}, 'Nothing out in the open yet. Try the TikTok buttons, then add what you find here.')]; }
const named = (x, i) => +x.names.some(n => wordRe(n).test(i.title)); // says the name right in the title
const holeCard = (x, i, isNew) => h('article.res', {}, h('div.where', {}, h('span', {}, i.host + (i.date ? ' · ' + i.date : '')), isNew && h('span.tag', {}, 'New'), h('span.tag', {}, i.from)), h('a.t', {href: i.url, onclick: e => { e.preventDefault(); open_({...i, src: ''}, parseQuery(x.names[0])); }}, i.title), i.snip && h('div.s', {}, i.snip), h('button.more', {'aria-label': 'Options for ' + i.title, onclick: () => sheet(i.title, h('p.dim.small', {}, i.url), Object.entries(CATS).filter(([c]) => c !== i.cat).map(([c, l]) => item('Move to ' + l, null, () => { i.cat = c; saveHoles(); closeSheet(); render(); })), item('Not related, hide it', null, () => { x.items = x.items.filter(v => v !== i); (x.gone ||= {})[i.key] = 1; saveHoles(); closeSheet(); render(); }), item('Share link', null, () => { closeSheet(); window.App ? App.share(i.url) : navigator.clipboard?.writeText(i.url); }))}, '⋯'));
const VIEWS = {holes: holesView, search: searchView, you: youView, tabs: tabsView, saved: savedView, settings: setView};
const NAV = [['search', 'Dig', 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M20 20l-4.9-4.9'], ['you', 'For you', 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z'], ['holes', 'Holes', 'M12 4c4.400 0 8 3.600 8 8s-3.600 8-8 8-8-3.600-8-8 3-6.500 6.500-6.500S16 8.500 16 12s-2 4-4 4-3-1.500-3-3 1-2 2.500-2'], ['tabs', 'Tabs', 'M4 8h12v12H4zM8 8V4h12v12h-4'], ['saved', 'Saved', 'M6 4h12v16l-6-4.500L6 20z'], ['settings', 'Settings', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4']];
function go(t) { if (t === 'holes' && tab === 'holes') hole = null; if (tab === 'holes' && t !== 'holes') holes.forEach(x => { delete x.shownVisit; }); tab = t; scrollTo(0, 0); render(); }
function render() { $('#view').replaceChildren(...VIEWS[tab]().flat(9).filter(Boolean)); const ns = 'http://www.w3.org/2000/svg';
  $('#nav').replaceChildren(...NAV.map(([id, n, d]) => { const s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path'); s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', d); s.append(p); return h('button', {'aria-current': id === tab ? 'page' : null, onclick: () => { if (id === 'search' && tab === 'search' && S) { S.dead = true; S = null; } go(id); }}, s, n); })); }
fetch('aisites.txt').then(r => r.text()).then(t => { AISITES = t.split('\n').filter(Boolean); }).catch(() => {});
holes.forEach(x => { delete x.shownVisit; }); saveOpt(); render();
// Quietly look for new things at most twice a day.
setTimeout(() => holes.filter(x => Date.now() - (x.last || 0) > 432e5).slice(0, 3).reduce((p, x) => p.then(() => refresh(x)), Promise.resolve()), 4000);
