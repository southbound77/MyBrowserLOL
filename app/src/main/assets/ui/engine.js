// Search engine room: talks to small independent indexes, archives and museums, then merges and filters.
'use strict';
const API = (path, q) => fetch(path + '?' + new URLSearchParams(q)).then(r => r.json());
const net = async (u, key) => { const r = await API('/net', key ? {u, key} : {u}); if (r.err || r.s >= 400) throw new Error(r.err || 'HTTP ' + r.s); return r.b; };
const netJ = async (u, key) => JSON.parse(await net(u, key));
const doc = html => new DOMParser().parseFromString(html, 'text/html');
const txt = html => (doc(String(html || '')).body.textContent || '').replace(/\s+/g, ' ').trim();
const E = encodeURIComponent;
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const keyOf = u => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[#].*$/, '').replace(/\/(index\.html?)?$/, '').toLowerCase();
const first = v => Array.isArray(v) ? v[0] : v;

/* ---------- query language ---------- */
function parseQuery(q) {
  const o = {raw: q.trim(), words: [], phrases: [], not: [], any: [], alts: [], site: '', type: '', title: [], inurl: [], after: '', before: '', bar: []};
  const re = /(-?)(?:(site|filetype|ext|intitle|inurl|after|before):)?(?:["“”]([^"“”]+)["“”]|(\S+))/gi; let m, prevOr = false, last = null;
  while ((m = re.exec(q))) {
    const v = (m[3] ?? m[4]).trim(), op = (m[2] || '').toLowerCase(); if (!v) continue;
    if (!op && !m[3] && /^(OR|\|)$/.test(v)) { prevOr = true; if (last === 'w') o.any.push(o.words.pop()); else if (last === 'p') o.alts.push(o.phrases.pop()); last = null; continue; }
    const or = prevOr; prevOr = false; last = null;
    if (m[1] && !op) o.not.push(v);
    else if (m[1]) o.bar.push([op === 'ext' ? 'filetype' : op, v.toLowerCase()]); // -site:, -intitle: and friends rule things out
    else if (op === 'site') o.site = v.replace(/^https?:\/\//, '').replace(/^www\./, '').toLowerCase();
    else if (op === 'filetype' || op === 'ext') o.type = v.replace(/^\./, '').toLowerCase();
    else if (op === 'intitle') o.title.push(v);
    else if (op === 'inurl') o.inurl.push(v.toLowerCase());
    else if (op === 'after') o.after = v; else if (op === 'before') o.before = v;
    else if (m[3]) { (or ? o.alts : o.phrases).push(v); last = or ? null : 'p'; }
    else { (or ? o.any : o.words).push(v); last = or ? null : 'w'; }
  }
  return build(o);
}
/** Fills in the strings the sources get sent. */
function build(o) {
  o.plain = [...o.phrases, ...o.alts, ...o.title, ...o.words, ...o.any].join(' ');
  o.full = [...[...o.phrases, ...o.alts].map(p => `"${p}"`), ...o.title, ...o.words, ...o.any].join(' ') || o.site;
  o.terms = [...new Set(tokens(o.plain))]; o.said = [...new Set(plainWords(o.plain))];
  return o;
}
/** Small indexes don't understand OR, so "a OR b" becomes one search for a and one for b. */
function variants(q) {
  const alt = [...q.alts.map(v => [v, true]), ...q.any.map(v => [v, false])]; if (!alt.length) return [q];
  const same = new Set(alt.map(a => a[0].toLowerCase())), words = q.words.filter(w => !same.has(w.toLowerCase()));
  return alt.slice(0, 5).map(([v, exact]) => build({...q, alts: [], any: [], phrases: exact ? [...q.phrases, v] : q.phrases, words: exact ? words : [...words, v]}));
}
const STOP = new Set('the a an and or of to in on for with is are was were be been at by from it its this that these those as not but if then than so we you i he she they them his her their our your my me us what which who how when where why all any some no yes do does did can will just about into over out up down more most very new page home site web www com http https html index free online best top 2023 2024 2025 2026 has have had also there here one two get got now currently powerful comprehensive way make made like good great first last many much other only also even still back see view click read welcome contact email site blog post posts archive archives official untitled image photo picture file'.split(' '));
function stem(w) { return w.length > 4 ? w.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1') : w; }
/** Words as people write them. Stems like "christma" are only for comparing, never for searching or showing. */
function plainWords(s) { return (String(s).toLowerCase().normalize('NFKD').match(/[\p{L}\p{N}']+/gu) || []).map(w => w.replace(/^'+|'+$|'s$/g, '')).filter(w => w.length > 1 && !STOP.has(w)); }
const tokens = s => plainWords(s).map(stem);
const SMALL = new Set('the a an and or of to in on for with is are at by from'.split(' '));
/** Flickr tag sets for a search. Two-word names are usually one tag there ("las vegas" is lasvegas), so try both ways. */
function tagSets(q) { const w = [...new Set((q.plain.toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) || []).filter(x => !SMALL.has(x)))]; return !w.length ? [] : w.length > 1 && w.length < 4 ? [w.join(''), w.join(',')] : [w.join(',')]; }
const wordRe = w => new RegExp('(^|[^\\p{L}\\p{N}])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') + '($|[^\\p{L}\\p{N}])', 'iu');

/* ---------- text rules ---------- */
const MEN = /\b(m[ae]n|male|males|guys?|boys?|gentlem[ae]n|mens|men's|man's|masculin\w*|fathers?|dads?|brothers?|sons?|husbands?|kings?|princes?|actors?|beards?|bearded|mustache|barbers?|sir|mr|dudes?|grandfathers?|uncles?|cowboys?|fisherm[ae]n|firem[ae]n|policem[ae]n)\b/i;
const WOMEN = /\b(wom[ae]n|female|females|girls?|lad(y|ies)|womens|women's|feminin\w*|mothers?|moms?|sisters?|daughters?|wi(fe|ves)|queens?|princess(es)?|actress(es)?|mrs|ms|miss|brides?|grandmothers?|aunts?|gals?|goddess(es)?|ballerinas?|smurfettes?|mermaids?|witch(es)?|waitress(es)?|heroines?|waifus?|she|her)\b/i;
const ADULT = /\b(porn\w*|xxx|nsfw|hentai|nudes?|nudity|naked|sex(y|ual|ually|tape|cam)?|erotic\w*|milf\w*|boobs?|tits|titties|blowjobs?|handjobs?|cumshots?|creampie|dildos?|camgirls?|onlyfans|fetish\w*|bdsm|bondage|orgasm\w*|masturbat\w*|threesomes?|gangbang\w*|rule ?34|ecchi|futanari|yiff|strippers?|topless|upskirt|incest|gostosas?|putas?|sexo|porn[oô]|desnud\w*|nackt\w*|pussy|penis|vagina)\b/i;
const ADULT_HOST = /(porn|xxx|xvideo|xnxx|xhamster|redtube|youporn|hentai|onlyfans|chaturbate|sexcam|camgirl|rule34|nsfw|erotic|brazzers|spankbang|fapello|\.sex$|\.porn$|\.adult$)/i;
const MINOR = /\b(child(ren)?|kids?|minors?|under ?age|pre ?teens?|teens?|teenage\w*|toddlers?|infants?|bab(y|ies)|lolis?|lolicon|shota\w*|(little|young|school) ?(girls?|boys?)|(\d|1[0-7]) ?(yo|y\/o|years? old)|girls?|boys?|jailbait)\b/i;
const YOUNG_HOST = /(teen|young|boys|girls|lolit|jailbait|kidd|child|schoolg)/i;
const forbidden = q => MINOR.test(q) && ADULT.test(q) && !/\b(abuse|education|prevention|awareness|laws?|health|survivors?|history|development|safety)\b/i.test(q);
const AITEXT = /\b(ai[- ](generated|art|image|artwork)|generated (by|with) ai|midjourney|stable ?diffusion|dall[-·• ]?e|sdxl|text[- ]to[- ]image|comfyui|adobe firefly|leonardo\.ai|niji ?journey|made with ai)\b/i;
let AISITES = [];
const isAiSite = u => { const s = u.toLowerCase().replace(/^https?:\/\/(www\.)?/, ''), h = s.split('/')[0];
  return AISITES.some(a => a.includes('/') ? s.startsWith(a) : h === a || h.endsWith('.' + a)); };

/* ---------- web sources ---------- */
const ymd = s => (s || '').replace(/\D/g, '').padEnd(4, '0');
const WEB = {
  marginalia: {name: 'Marginalia', about: 'Small text-heavy sites', pages: 1, run: async (q, p, o) => (await netJ(`https://api2.marginalia-search.com/search?query=${E(q.full + (q.site ? ' site:' + q.site : ''))}&count=25&page=${p}`, o.margKey || 'public')).results.map(r => ({url: r.url, title: r.title, snip: r.description}))},
  wiby: {name: 'Wiby', about: 'Hand-picked old-style pages', run: async (q, p) => (await netJ(`https://wiby.me/json/?q=${E(q.full)}${p > 1 ? '&p=' + (p - 1) * 12 : ''}`)).filter(r => r.URL).map(r => ({url: r.URL, title: txt(r.Title), snip: txt(r.Snippet || r.Description)}))},
  mwmbl: {name: 'Mwmbl', about: 'Community-run index', once: 1, run: async q => (await netJ(`https://api.mwmbl.org/api/v1/search/?s=${E(q.plain)}`)).map(r => ({url: r.url, title: r.title.map(x => x.value).join(''), snip: r.extract.map(x => x.value).join('')}))},
  clew: {name: 'Clew', about: 'Independent writers', once: 1, run: async q => [...doc(await net(`https://clew.se/search?q=${E(q.plain)}`)).querySelectorAll('li.result')].slice(0, 30).map(li => { const a = li.querySelector('a.title'); return a && {url: a.getAttribute('href'), title: a.textContent, date: li.querySelector('time')?.getAttribute('datetime')?.slice(0, 10), snip: [...li.querySelectorAll('p:not([class])')].map(x => x.querySelector('a.title') ? '' : x.textContent).join(' ').trim()}; }).filter(Boolean)},
  searchmysite: {name: 'searchmysite', about: 'Personal sites', once: 1, run: async q => [...doc(await net(`https://searchmysite.net/search/?q=${E(q.full)}`)).querySelectorAll('.search-result')].map(d => { const a = d.querySelector('a.result-title'); return a && {url: a.getAttribute('href'), title: a.textContent.trim(), snip: d.querySelector('#result-hightlight')?.textContent.replace(/\s+/g, ' ').trim() || '', date: d.querySelector('#result-published-date')?.textContent}; }).filter(Boolean)},
  arquivo: {name: 'Arquivo', about: 'Dead pages from the 90s on', run: async (q, p) => (await netJ(`https://arquivo.pt/textsearch?q=${E(q.full)}&maxItems=25&offset=${(p - 1) * 25}${q.site ? '&siteSearch=' + E(q.site) : ''}${q.after ? '&from=' + ymd(q.after) : ''}${q.before ? '&to=' + ymd(q.before) : ''}${q.type ? '&type=' + E(q.type) : ''}`)).response_items.map(r => ({url: r.originalURL, open: r.linkToArchive, check: r.linkToNoFrame, title: r.title, snip: txt(r.snippet), date: r.tstamp.replace(/^(\d{4})(\d\d)(\d\d).*/, '$1-$2-$3'), dead: true}))},
  archive: {name: 'Internet Archive', about: 'Scans, zines, tapes, software', run: async (q, p) => (await netJ(`https://archive.org/advancedsearch.php?q=${E(q.full + (q.after || q.before ? ` AND date:[${q.after || '1000'} TO ${q.before || '2100'}]` : ''))}&fl[]=identifier,title,description,date,downloads,mediatype&rows=25&page=${p}&output=json`)).response.docs.map(r => ({url: 'https://archive.org/details/' + r.identifier, title: first(r.title) || r.identifier, snip: txt([].concat(r.description || '').join(' ')).slice(0, 300), date: (r.date || '').slice(0, 10), item: r.downloads ?? 0, trust: true}))},
  neocities: {name: 'Neocities', about: 'Handmade homepages, by tag', run: async (q, p) => { const t = q.terms.slice(0, 3); if (!t.length) return []; const pages = await Promise.all(q.said.slice(0, 2).map(w => net(`https://neocities.org/browse?tag=${E(w)}&page=${p}`).catch(() => ''))), out = new Map();
    for (const h of pages) for (const li of doc(h).querySelectorAll('li')) { const a = li.querySelector('.title a'), url = a?.getAttribute('href'); if (!url || !/^https?:/.test(url) || out.has(url)) continue; const tags = [...li.querySelectorAll('.site-tags a')].map(x => x.textContent.trim()), have = new Set(tokens(tags.join(' ') + ' ' + a.textContent)); if (!t.every(w => have.has(w))) continue; out.set(url, {url, title: a.textContent.trim(), snip: 'Homepage tagged ' + tags.join(', '), byTag: true}); }
    return [...out.values()].slice(0, 4); }},
  hn: {name: 'Hacker News', about: 'Links nerds dug up', run: async (q, p) => (await netJ(`https://hn.algolia.com/api/v1/search?query=${E(q.full)}&tags=story&hitsPerPage=20&page=${p - 1}`)).hits.filter(h => h.url).map(h => ({url: h.url, title: h.title, snip: txt(h.story_text || ''), date: h.created_at.slice(0, 10)}))},
  lemmy: {name: 'Lemmy', about: 'Small federated forums', run: async (q, p) => (await netJ(`https://lemmy.world/api/v3/search?q=${E(q.plain)}&type_=Posts&limit=20&page=${p}`)).posts.map(x => ({url: x.post.ap_id, title: x.post.name, snip: txt(x.post.body || x.post.embed_description).slice(0, 300), date: x.post.published.slice(0, 10), nsfw: x.post.nsfw, forum: true}))},
};

/* ---------- image sources ---------- */
const pic = (img, big, page, title, extra) => ({img, big: big || img, url: page, title: txt(title), ...extra});
const IMAGES = {
  dug: {name: 'Dug out of pages', about: 'Pictures pulled straight off obscure sites', run: async (q, p, o) => {
    const lists = await Promise.all(['wiby', 'marginalia', 'mwmbl', 'neocities', 'searchmysite'].filter(s => o.srcOn(s)).map(s => WEB[s].once && p > 1 ? [] : WEB[s].run(q, p, o).catch(() => [])));
    const pages = []; for (let i = 0; i < 8; i++) for (const l of lists) if (l[i]) pages.push(l[i]);
    const got = await Promise.all(pages.slice(0, 16).map(r => API('/pics', {u: r.url}).then(x => (x.pics || []).slice(0, 5).map(i => pic(i.u, i.u, r.url, i.alt || r.title, {ctx: r.title, loose: !q.terms.some(t => tokens(i.alt + ' ' + r.title + ' ' + i.u).includes(t))}))).catch(() => [])));
    return got.flat(); }},
  arquivo: {name: 'Arquivo', about: 'Images from dead websites', run: async (q, p) => (await netJ(`https://arquivo.pt/imagesearch?q=${E(q.full)}&maxItems=40&offset=${(p - 1) * 40}&safeSearch=off${q.site ? '&siteSearch=' + E(q.site) : ''}${q.after ? '&from=' + ymd(q.after) : ''}${q.before ? '&to=' + ymd(q.before) : ''}`)).responseItems.filter(r => r.imgWidth > 90).map(r => pic(r.imgLinkToArchive, r.imgLinkToArchive, r.pageLinkToArchive || r.pageURL, first(r.imgAlt) || first(r.imgTitle) || r.pageTitle, {date: r.imgTstamp.slice(0, 4), ctx: r.pageTitle, host: hostOf(r.pageURL), dead: true}))},
  europeana: {name: 'Europeana', about: 'European attics and archives', run: async (q, p) => (await netJ(`https://api.europeana.eu/record/v2/search.json?wskey=api2demo&query=${E(q.full)}&media=true&thumbnail=true&qf=TYPE:IMAGE&rows=24&start=${(p - 1) * 24 + 1}`)).items.filter(r => r.edmPreview).map(r => pic(first(r.edmPreview), first(r.edmIsShownBy), first(r.edmIsShownAt) || r.guid, first(r.dcTitleLangAware?.en) || first(r.title), {date: first(r.year), ctx: first(r.dataProvider), museum: true}))},
  digitalnz: {name: 'DigitalNZ', about: 'New Zealand collections', run: async (q, p) => (await netJ(`https://api.digitalnz.org/records.json?text=${E(q.full)}&per_page=20&page=${p}&and%5Bcategory%5D%5B%5D=Images`)).search.results.filter(r => r.large_thumbnail_url || r.thumbnail_url).map(r => pic(r.large_thumbnail_url || r.thumbnail_url, null, r.landing_url, r.title, {date: (first(r.date) || '').slice(0, 4), ctx: r.display_content_partner, museum: true}))},
  vam: {name: 'V&A Museum', about: 'Odd objects', run: async (q, p) => (await netJ(`https://api.vam.ac.uk/v2/objects/search?q=${E(q.full)}&images_exist=1&page_size=16&page=${p}`)).records.filter(r => r._images?._iiif_image_base_url).map(r => pic(r._images._iiif_image_base_url + 'full/!500,500/0/default.jpg', r._images._iiif_image_base_url + 'full/!1200,1200/0/default.jpg', `https://collections.vam.ac.uk/item/${r.systemNumber}/`, r._primaryTitle || r.objectType, {date: r._primaryDate, ctx: 'V&A', museum: true}))},
  archive: {name: 'Internet Archive', about: 'User-uploaded scans and photos', run: async (q, p) => (await netJ(`https://archive.org/advancedsearch.php?q=${E(`(${q.full}) AND mediatype:image`)}&fl[]=identifier,title,date&rows=20&page=${p}&output=json`)).response.docs.map(r => pic('https://archive.org/services/img/' + r.identifier, null, 'https://archive.org/details/' + r.identifier, first(r.title) || r.identifier, {date: (r.date || '').slice(0, 4), ctx: 'Internet Archive', trust: true}))},
  flickr: {name: 'Flickr tags', about: "Strangers' camera rolls", once: 1, run: q => many(tagSets(q), t => flickrFeed('tagmode=all&tags=' + E(t))).then(l => l.map(({who, by, free, posted, ...r}) => r))},
  commons: {name: 'Wikimedia Commons', about: 'Free media', run: async (q, p) => Object.values((await netJ(`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${E(q.full + ' filetype:bitmap')}&gsrlimit=20&gsroffset=${(p - 1) * 20}&prop=imageinfo&iiprop=url&iiurlwidth=500&format=json`)).query?.pages || {}).filter(r => r.imageinfo?.[0].thumburl).map(r => pic(r.imageinfo[0].thumburl, r.imageinfo[0].thumburl, r.imageinfo[0].descriptionurl, r.title.replace(/^File:|\.\w+$/g, ''), {ctx: 'Wikimedia Commons'}))},
  openverse: {name: 'Openverse', about: 'Openly licensed photos', run: async (q, p) => (await netJ(`https://api.openverse.org/v1/images/?q=${E(q.full)}&page_size=20&page=${p}`)).results.map(r => pic(r.thumbnail || r.url, r.url, r.foreign_landing_url, r.title, {ctx: r.source}))},
  smithsonian: {name: 'Smithsonian', about: 'National collections', run: async (q, p) => (await netJ(`https://api.si.edu/openaccess/api/v1.0/search?q=${E(q.full + ' AND online_media_type:"Images"')}&api_key=DEMO_KEY&rows=16&start=${(p - 1) * 16}`)).response.rows.map(r => { const d = r.content.descriptiveNonRepeating, m = d?.online_media?.media?.[0]; return m && pic(m.thumbnail, m.content, d.record_link || d.guid, r.title, {ctx: d.data_source, museum: true}); }).filter(Boolean)},
  nasa: {name: 'NASA', about: 'Mission photos', run: async (q, p) => (await netJ(`https://images-api.nasa.gov/search?q=${E(q.full)}&media_type=image&page=${p}&page_size=10`)).collection.items.filter(r => r.links).map(r => { const d = r.data[0], g = n => r.links.find(l => l.href.includes(n))?.href; return pic(g('~small') || g('~thumb') || r.links[0].href, g('~large') || g('~medium'), 'https://images.nasa.gov/details/' + d.nasa_id, d.title, {date: (d.date_created || '').slice(0, 4), ctx: 'NASA'}); })},
};

/* ---------- Flickr dig: strangers' forgotten photos ---------- */
// Feeds only hand out 20 photos per tag set, newest first. Pairing your words with odd tags makes the set tiny, so "newest" reaches back years.
const ODD = 'scan slide kodachrome polaroid 1974 1979 1983 1987 1991 1994 1998 basement attic garage grandma grandpa blurry motel disposable found flash vhs camcorder webcam dsc0001 img0001 cellphone livingroom carpet wallpaper yardsale fleamarket mall arcade parkinglot payphone roadside abandoned birthday halloween christmas1985 schoolplay snapshot negatives fujicolor instamatic minolta coolpix cybershot powershot myspace me room mess weird what random bored nothing'.split(' ');
const some = (a, n) => [...a].sort(() => Math.random() - .5).slice(0, n);
const flickrFeed = async qs => (await netJ('https://www.flickr.com/services/feeds/photos_public.gne?format=json&nojsoncallback=1&' + qs)).items.map(r => pic(r.media.m.replace('_m.', '_z.'), r.media.m.replace('_m.', '_b.'), r.link, r.title, {date: (r.date_taken || '').slice(0, 4), posted: +(r.published || '').slice(0, 4), ctx: 'Flickr', tags: r.tags, who: r.author_id, by: (r.author.match(/\("?(.*?)"?\)$/) || [])[1] || '', free: true}));
const many = async (list, run) => (await Promise.all(list.map(x => run(x).catch(() => [])))).flat();
const FLICKR = {
  odd: {name: 'Odd tags', about: 'Your words plus a strange tag', run: q => { const sets = tagSets(q); return many(q.random ? some(ODD, 14).map((t, i, a) => i % 2 ? null : t + ',' + a[i + 1]).filter(Boolean).concat(some(ODD, 3)) : sets.length ? some(ODD, 10).map((t, i) => sets[i % sets.length] + ',' + t) : [], t => flickrFeed('tagmode=all&tags=' + E(t))); }},
  plain: {name: 'Your tags', about: 'Newest with exactly your words', once: 1, run: async q => q.random ? [] : many(tagSets(q), t => flickrFeed('tagmode=all&tags=' + E(t)))},
  deep: {name: 'Openverse', about: 'Old Creative Commons Flickr photos', run: async (q, p) => p > 12 ? [] : (await netJ(`https://api.openverse.org/v1/images/?q=${E(q.random ? some(ODD, 1)[0] : q.full)}&source=flickr&page_size=20&page=${p}`)).results.map(r => pic(r.thumbnail || r.url, r.url, r.foreign_landing_url, r.title, {ctx: 'Flickr', by: r.creator, free: true}))},
};
const KINDS = {web: WEB, image: IMAGES, flickr: FLICKR};

/* ---------- Rabbit holes: everything about one name ---------- */
const HOLE = {
  deezer: {name: 'Deezer', cat: 'songs', run: async n => (await netJ(`https://api.deezer.com/search?q=${E('"' + n + '"')}&limit=50`)).data.map(r => ({url: r.link, title: r.title + ' - ' + r.artist.name, snip: r.album?.title || ''}))},
  audius: {name: 'Audius', cat: 'songs', run: async n => (await netJ(`https://api.audius.co/v1/tracks/search?query=${E(n)}&app_name=MyBrowserLOL`)).data.map(r => ({url: 'https://audius.co' + r.permalink, title: r.title + ' - ' + r.user.name, snip: r.description || '', date: (r.release_date || r.created_at || '').slice(0, 10)}))},
  mixcloud: {name: 'Mixcloud', cat: 'songs', run: async n => (await netJ(`https://api.mixcloud.com/search/?q=${E(n)}&type=cloudcast`)).data.map(r => ({url: r.url, title: r.name, snip: 'By ' + (r.user?.name || ''), date: (r.created_time || '').slice(0, 10)}))},
  music: {name: 'MusicBrainz', cat: 'songs', run: async (n, y) => (await netJ(`https://musicbrainz.org/ws/2/recording?query=${E('"' + n + '"' + (y ? ` AND date:${y}*` : ''))}&fmt=json&limit=40`)).recordings.map(r => ({url: 'https://musicbrainz.org/recording/' + r.id, title: r.title + ' - ' + (r['artist-credit'] || []).map(a => a.name).join(', '), snip: (r.releases || []).slice(0, 3).map(x => x.title).join(', '), date: r['first-release-date']}))},
  scratch: {name: 'Scratch', cat: 'edits', run: async n => JSON.parse(await net(`https://api.scratch.mit.edu/search/projects?limit=40&offset=0&language=en&mode=popular&q=${E(n)}`)).map(r => ({url: 'https://scratch.mit.edu/projects/' + r.id, title: r.title, snip: (r.description || '') + ' ' + (r.instructions || ''), date: (r.history?.created || '').slice(0, 10)}))},
  bluesky: {name: 'Bluesky', cat: 'mentions', run: async (n, y) => (await netJ(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${E('"' + n + '"')}&limit=50${y ? `&since=${y}-01-01T00:00:00Z&until=${y + 1}-01-01T00:00:00Z` : ''}`)).posts.map(r => ({url: `https://bsky.app/profile/${r.author.handle}/post/${r.uri.split('/').pop()}`, title: (r.record.text || '').slice(0, 90) || r.author.handle, snip: [r.record.text, r.embed?.external?.title, r.embed?.external?.description].filter(Boolean).join(' '), date: r.indexedAt?.slice(0, 10), nsfw: (r.labels || []).some(l => /porn|sexual|nudity/.test(l.val))}))},
  peertube: {name: 'PeerTube', cat: 'videos', run: async n => (await netJ(`https://sepiasearch.org/api/v1/search/videos?search=${E('"' + n + '"')}&count=20`)).data.map(r => ({url: r.url, title: r.name, snip: r.description || '', date: (r.publishedAt || '').slice(0, 10), nsfw: r.nsfw}))},
  dailymotion: {name: 'Dailymotion', cat: 'videos', run: async (n, y) => (await netJ(`https://api.dailymotion.com/videos?search=${E(n)}${y ? `&created_after=${Date.UTC(y, 0) / 1000}&created_before=${Date.UTC(y + 1, 0) / 1000}` : ''}&fields=title,url,created_time,description&limit=30`)).list.map(r => ({url: r.url, title: r.title, snip: r.description || '', date: new Date(r.created_time * 1000).toISOString().slice(0, 10)}))},
  deviantart: {name: 'DeviantArt', cat: 'art', run: async n => [...new DOMParser().parseFromString(await net(`https://backend.deviantart.com/rss.xml?type=deviation&q=${E('"' + n + '"')}`), 'text/xml').querySelectorAll('item')].map(i => ({url: i.querySelector('link')?.textContent, title: i.querySelector('title')?.textContent, snip: txt(i.querySelector('description')?.textContent), date: new Date(i.querySelector('pubDate')?.textContent || 0).toISOString().slice(0, 10), nsfw: /adult/.test(i.getElementsByTagName('media:rating')[0]?.textContent || '')}))},
};
const CATS = {songs: 'Songs', edits: 'Edits and remixes', videos: 'Videos', art: 'Art', mentions: 'Mentions'};
const MUSIC_HOST = /(spotify|soundcloud|last\.?fm|bandcamp|deezer|genius|shazam|music\.apple|tidal|audiomack|sonichits|musicbrainz|discogs|audius|beatport|napster)/, VIDEO_HOST = /(youtube|youtu\.be|tiktok|vimeo|dailymotion|bilibili|nicovideo|twitch|instagram)/, ART_HOST = /(deviantart|artstation|flickr|pinterest|behance|newgrounds|pixiv|toyhou)/;
/** Editors credit a sound with "ac: name", so that means somebody's edit. */
const credits = (t, names) => names.some(n => new RegExp('(^|[^a-z])(ac|audio( credits?)?|sound)\\s*[:;\\-~]?\\s*@?' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(t));
function sortInto(r, names) { const t = r.title + ' ' + (r.snip || ''); if (r.cat === 'art') return 'art'; if (credits(t, names) || /\b(edit|remix|rmx|mashup|bootleg|slowed|sped ?up|nightcore|amv|meme|flip)\b/i.test(r.title) || /\bMAP\b/.test(r.title)) return 'edits'; if (r.cat && r.cat !== 'mentions') return r.cat; if (/tiktok\.com\/music\//.test(r.url)) return 'songs'; return MUSIC_HOST.test(r.host) ? 'songs' : VIDEO_HOST.test(r.host) ? 'videos' : ART_HOST.test(r.host) ? 'art' : 'mentions'; }
/** Looks up every spelling everywhere, and only keeps things that really say one of them. */
async function digHole(hole, o, onItem, year) { let reached = 0; const got = l => { reached++; return l; };
  const names = hole.names, q0 = parseQuery('x'), oo = {...o, depth: 0, people: 'any', ai: 'off'}, seen = new Set(), says = r => names.some(n => wordRe(n).test([r.title, r.snip, r.url.replace(/[-_/%.]/g, ' ')].join(' ')));
  const take = async (l, src, cat) => { const maybe = []; for (const r of l) { if (!r.url || !/^https?:/.test(r.url)) continue; const k = keyOf(r.url); if (seen.has(k)) continue; seen.add(k); r.src = src; r.host = hostOf(r.url); r.cat = cat; r.title = String(r.title || r.host); if (textVeto(r, q0, oo)) continue; if (says(r)) onItem({url: r.open || r.url, key: k, title: r.title.slice(0, 160), snip: (r.snip || '').replace(/\s+/g, ' ').slice(0, 220), host: r.host, date: r.date || '', cat: sortInto(r, names), from: (HOLE[src] || WEB[src]).name}); else if (!cat) maybe.push(r); }
    for (const r of maybe.slice(0, 8)) { const v = await timeout(API('/verify', {u: r.check || r.url, a: names.join('\u0001')}), 20000).catch(() => ({})); if (v.ok) onItem({url: r.open || r.url, key: keyOf(r.url), title: r.title.slice(0, 160), snip: v.snip || '', host: r.host, date: r.date || '', cat: sortInto({...r, snip: v.snip}, names), from: WEB[src].name}); } };
  const jobs = []; for (const n of names.slice(0, 5)) { for (const [id, s] of Object.entries(HOLE)) jobs.push(timeout(s.run(n, year), 15000).then(got).then(l => take(l, id, s.cat)).catch(() => {}));
    const q = parseQuery('"' + n + '"' + (year ? ` after:${year} before:${year}` : '')); for (const id of ['marginalia', 'wiby', 'mwmbl', 'searchmysite', 'arquivo', 'archive', 'hn', 'lemmy']) if (o.srcOn(id)) jobs.push(timeout(WEB[id].run(q, 1, oo), 16000).then(got).then(l => take(l, id, null)).catch(() => {})); }
  await Promise.all(jobs); return reached; // 0 means we were offline, not that there was nothing
}

/** TikTok hides the upload time inside every video's number, so a link alone tells us the date. */
const tiktokDate = u => { const m = String(u).match(/tiktok\.com\/.*(?:video|photo)\/(\d{17,20})/); if (!m) return ''; const t = Number(BigInt(m[1]) >> 32n) * 1000; return t > Date.UTC(2014, 0) && t < Date.now() + 864e5 ? new Date(t).toISOString().slice(0, 10) : ''; };
/** Finds when a page was posted, from its address or the date the page gives about itself. */
async function findDate(u) { const t = tiktokDate(u); if (t) return t; const dz = u.match(/deezer\.com\/(?:\w\w\/)?track\/(\d+)/); if (dz) { const d = (await netJ('https://api.deezer.com/track/' + dz[1])).release_date; return /^[12]\d{3}-/.test(d) ? d : ''; } const r = await API('/net', {u}); if (r.err || r.s >= 400) return '';
  const again = tiktokDate(r.u); if (again) return again; const m = r.b.match(/(?:uploadDate|datePublished|published_time|release_date|dateCreated|DisplayDate)["']?\s*(?:content=|:|=)?\s*["']?\s*(?:content=["'])?((?:19|20)\d\d-\d\d(?:-\d\d)?)/i); return m ? m[1] : ''; }

/* ---------- merging ---------- */
const DEPTH = [
  {name: 'Surface', min: 0, about: 'Everything these indexes have, big sites included'},
  {name: 'Twilight', min: 4096, about: 'Hides roughly the 4,000 biggest sites'},
  {name: 'Midnight', min: 65536, about: 'Hides roughly the 65,000 biggest sites'},
  {name: 'Abyss', min: Infinity, about: 'Only sites outside the 300,000 most visited'},
];
const rankCache = {};
async function rankAll(list) {
  const need = [...new Set(list.map(r => r.host))].filter(h => h && !(h in rankCache));
  for (let i = 0; i < need.length; i += 60) Object.assign(rankCache, await API('/rank', {h: need.slice(i, i + 60).join(',')}));
}
/** 0 = on every search engine's front page, 1 = nobody goes there. */
function obscurity(r) {
  if (r.free) return r.posted ? Math.min(1, .5 + (new Date().getFullYear() - r.posted) * .035) : .8;   // forgotten uploads first
  if (r.item != null) return Math.max(.3, 1 - Math.log10(r.item + 1) / 5.5);      // an Archive item nobody downloads is obscure even though the site isn't
  if (r.museum) return .72; if (r.forum) return .7;
  const k = rankCache[r.host] || 0; const s = k ? Math.min(.92, Math.log2(k) / 20) : 1;
  return r.dead ? Math.max(s, .8) : s;
}
function deepEnough(r, depth) {
  const min = DEPTH[depth].min; if (!min) return true;
  if (r.free) return true; if (r.item != null) return depth < 3 ? r.item < 200000 : r.item < 3000;
  if (r.museum || r.forum || r.trust) return depth < 3 || !!r.museum; if (r.img && ['flickr', 'commons', 'openverse', 'nasa', 'arquivo'].includes(r.src)) return depth < 3 || (r.src === 'arquivo' && !rankCache[r.host]); // one stranger's photo is obscure even on a big host
  const k = rankCache[r.host] || 0; return k === 0 || (min !== Infinity && k > min);
}
const yearOf = r => { const d = String(r.date || ''), m = d.match(/(?<!\d)(1[5-9]\d\d|20\d\d)(?!\d)/); if (m) return +m[1]; const c = d.match(/\b(1[6-9]|20)th[ -]c/i); return c ? (c[1] - 1) * 100 : null; }; // "1850s" and "19th century" count
function inDates(r, q) {
  if (!q.after && !q.before) return true; if (!r.date) return false;
  const full = /^\d{4}-\d\d/.test(r.date) ? r.date : String(yearOf(r) || ''); if (!full) return false;
  const cut = s => s.slice(0, Math.min(s.length, full.length)), f = s => full.slice(0, Math.min(s.length, full.length));
  return (!q.after || f(q.after) >= cut(q.after)) && (!q.before || f(q.before) <= cut(q.before));
}
const barred = (r, k, v) => k === 'site' ? (v = v.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, ''), r.host === v || (r.host || '').endsWith('.' + v) || v.includes('/') && (r.url || '').toLowerCase().includes('//' + v)) : k === 'filetype' ? new RegExp('\\.' + v.replace(/\W/g, '') + '([?#]|$)', 'i').test(r.url) : k === 'intitle' ? wordRe(v).test(r.title || '') : k === 'inurl' && (r.url || '').toLowerCase().includes(v);
/** Returns the reason a result must go, or null to keep it. */
function textVeto(r, q, o) {
  const hay = [r.title, r.snip, r.ctx, r.tags].filter(Boolean).join(' '), all = hay + ' ' + decodeURIComponent((r.url || '').replace(/%(?![0-9a-f]{2})/gi, '%25').replace(/%[89a-f][0-9a-f]/gi, ' ')).replace(/[-_/.+%]/g, ' ');
  if (forbidden(hay) || YOUNG_HOST.test(r.host || '') && (ADULT.test(all) || ADULT_HOST.test(r.host))) return 'never';
  if (o.safe === 'filter' && (r.nsfw || ADULT.test(all) || ADULT_HOST.test(r.host || ''))) return 'explicit';
  if (o.blocked[r.host]) return 'blocked';
  if (o.ai !== 'off' && (isAiSite(r.url) || AITEXT.test(hay))) return 'ai';
  if (o.ai === 'pre' && !(yearOf(r) && yearOf(r) < 2022)) return 'ai';
  if (q.not.some(w => wordRe(w).test(all))) return 'query';
  if (q.site && !(r.host === q.site || r.host.endsWith('.' + q.site) || (r.url || '').includes('//' + q.site))) return 'query';
  if (q.bar.some(([k, v]) => barred(r, k, v))) return 'query';
  if (q.type && !new RegExp('\\.' + q.type.replace(/\W/g, '') + '([?#]|$)', 'i').test(r.url)) return 'query';
  if (q.title.some(w => !wordRe(w).test(r.title || ''))) return 'query';
  if (q.inurl.some(w => !(r.url || '').toLowerCase().includes(w))) return 'query';
  if (!inDates(r, q)) return 'query';
  if (!r.img && o.people !== 'any') { const m = MEN.test(hay), w = WOMEN.test(hay);
    if ((o.people === 'nomen' && m) || (o.people === 'nowomen' && w) || (o.people === 'men' && w && !m) || (o.people === 'women' && m && !w)) return 'people'; }
  if (!deepEnough(r, o.depth)) return 'big';
  return null;
}
/** The picture verdict, from the on-device scan. */
function imageVeto(r, s, o) {
  if (!s || s.err) return r.failed = 'broken';
  if (s.x > .3 && (MINOR.test([r.title, r.ctx, r.tags, r.snip].join(' ')) || YOUNG_HOST.test(r.host || ''))) return 'never';
  if (o.safe !== 'off' && s.x != null) { r.explicit = s.x > .3; if (r.explicit && o.safe === 'filter') return 'explicit'; }
  if (o.ai === 'hide' && s.ai != null && s.ai > AI_CUT) return 'ai';
  if (o.people !== 'any') {
    const hay = [r.title, r.ctx, r.tags].join(' '), tm = MEN.test(hay), tw = WOMEN.test(hay), p = o.people, {man, woman} = s; r.empty = s.person < .4;
    // "Only" is strict on purpose: any real sign of the other one and it's out, drawings and couples included.
    if (p === 'nomen') return man > .25 && !r.empty || man > .5 || (tm && !r.empty) ? 'people' : null;
    if (p === 'nowomen') return woman > .25 && !r.empty || woman > .5 || (tw && !r.empty) ? 'people' : null;
    if (p === 'men') { if (tw || woman > .25) return 'people'; return r.empty ? (tm ? null : 'empty') : man > .5 || tm ? null : 'people'; }
    if (p === 'women') { if (tm || man > .25) return 'people'; return r.empty ? (tw ? null : 'empty') : woman > .5 || tw ? null : 'people'; }
  }
  return null;
}
const AI_CUT = .12; // about 2% of real photos score above this
const scanNeeds = (r, o) => 'n' + (o.people !== 'any' ? 'p' : '') + (o.ai === 'hide' && !(yearOf(r) && yearOf(r) < 2021 && (r.dead || r.museum)) ? 'a' : '');

const timeout = (p, ms) => Promise.race([p, new Promise((_, n) => setTimeout(() => n(new Error('slow')), ms))]);
/** Runs every enabled source; calls back as each one lands. */
function dig(kind, queries, page, o, onBatch) {
  const S = KINDS[kind], jobs = [], state = {};
  for (const [id, s] of Object.entries(S)) { if (!o.srcOn(kind === 'image' ? 'i_' + id : id) || (s.once && page > 1)) continue; // web and image switches are separate
    for (const q of queries) { if (!q.full) continue; state[id] = '…';
      jobs.push(timeout(s.run(q, page, o), 16000).then(l => { state[id] = (+state[id] || 0) + l.length; return l.map((r, i) => ({...r, src: id, pos: i, via: q.via, host: r.host || hostOf(r.url)})); }, e => { if (!+state[id]) state[id] = 'x'; return []; }).then(async l => { l = l.filter(r => r.url && r.title != null); await rankAll(l).catch(() => {}); onBatch(l, state); })); } }
  return Promise.all(jobs).then(() => state);
}
const baseOf = h => { const p = (h || '').split('.'); return p.slice(/^(co|com|org|ac|net|gov)$/.test(p[p.length - 2]) && p.length > 2 ? -3 : -2).join('.'); };
/** Keeps one source or one site from hogging the page: each repeat has to beat a growing penalty. */
function spread(list, seen = {}) { const left = [...list], out = []; while (left.length) { let bi = 0, bs = -1e9; for (let i = 0; i < Math.min(left.length, 60); i++) { const r = left[i], v = r.score - .13 * (seen['s:' + r.src] || 0) - .45 * (seen['d:' + baseOf(r.host)] || 0); if (v > bs) { bs = v; bi = i; } } const [r] = left.splice(bi, 1); seen['s:' + r.src] = (seen['s:' + r.src] || 0) + 1; seen['d:' + baseOf(r.host)] = (seen['d:' + baseOf(r.host)] || 0) + 1; out.push(r); } return out; }
function score(r, q, o, taste) {
  const have = new Set(tokens(r.title + ' ' + (r.snip || '') + ' ' + (r.ctx || '') + ' ' + r.url)), t = q.terms;
  const cover = t.length ? t.filter(w => have.has(w)).length / t.length : .5, inTitle = t.length ? t.filter(w => tokens(r.title).includes(w)).length / t.length : 0;
  r.why = {cover, obsc: obscurity(r)};
  let s = 1.1 * cover + .5 * inTitle + 8 / (12 + r.pos) + .55 * r.why.obsc + ((r.hits || 1) - 1) * .25 - (r.loose ? .5 : 0) - (r.via ? .25 : 0) - (r.byTag ? .8 : 0); // a tag says what a site is about, not that the page has your words
  if (r.free && r.posted) s += Math.min(1.6, (new Date().getFullYear() - r.posted) * .13); // forgotten uploads first
  if (o.people === 'men' && MEN.test(r.title + r.snip)) s += .4; if (o.people === 'women' && WOMEN.test(r.title + r.snip)) s += .4;
  if (taste) { r.why.taste = taste.score(r); s += taste.strength * 1.6 * r.why.taste; s += taste.surprise * 1.2 * (Math.random() - .5); }
  return r.score = s;
}
