import { personPage, PERSON_Q_RE } from './lib/personWiki.js';
import { findRolePerson } from './lib/rolePerson.js';
import { search as searxngSearch } from './services/webSearchService.js';
import { searchImages } from './services/imageService.js';
import { quickFact } from './services/wikipediaService.js';

function buildQueryVariations(searchQuery, mode) {
  const base = [searchQuery, `${searchQuery} overview`];
  if (mode === 'quality') {
    base.push(`${searchQuery} details`, `${searchQuery} facts`);
  }
  return base;
}

function istDate(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
}
const LIVE_RE = /\b(yesterday|today|tonight|latest|live|score|scores|result|results|won|wins|winner|vs|versus|match|fixture|standings)\b/i;
const SPORT_RE = /\b(match|score|scores|vs|versus|fixture|standings|cricket|football|ipl|nba|nfl|epl|f1|tennis|goal|wicket|innings|league|cup)\b/i;
function liveQueries(q) {
  const dated = q.replace(/\byesterday'?s?\b/ig, istDate(-1)).replace(/\btoday'?s?\b/ig, istDate(0)).replace(/\btonight\b/ig, istDate(0));
  if (!SPORT_RE.test(q)) return Array.from(new Set([dated, dated + ' ' + new Date().getFullYear() + ' results', dated + ' latest news']));
  return Array.from(new Set([dated, dated + ' result score', dated + ' match report highlights']));
}
// stoic-fallback: keyless backup search (Wikipedia + Wikimedia Commons) when SearXNG is down or thin
async function fbGet(url, ms = 9000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal, headers: { 'User-Agent': 'StoicUltra/1.0 (https://github.com/Rakesh051204)' } });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; } finally { clearTimeout(t); }
}
function fbClean(q) {
  return String(q || '').replace(/\b(show me|give me|i want|can you|please|images?|photos?|pictures?|pics?|of|about|tell me)\b/ig, ' ').replace(/\s+/g, ' ').trim() || String(q || '');
}
async function fbWikiSources(q) {
  const d = await fbGet('https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=' + encodeURIComponent(fbClean(q)) + '&gsrlimit=6&prop=extracts|info&exintro=1&explaintext=1&exlimit=max&inprop=url&format=json&origin=*');
  const pages = d && d.query && d.query.pages ? Object.values(d.query.pages) : [];
  return pages.sort((a, b) => (a.index || 0) - (b.index || 0)).filter((p) => p.fullurl && p.extract).map((p) => ({
    title: p.title, url: p.fullurl, domain: 'en.wikipedia.org',
    content: String(p.extract).slice(0, 1200), snippet: String(p.extract).slice(0, 300),
    favicon: 'https://www.google.com/s2/favicons?domain=en.wikipedia.org&sz=64',
  }));
}
// stoic-relimg: relevant fallback images
function fbTermsOf(q) { return fbClean(q).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3).map((w) => w.replace(/s$/, '')); }
async function fbWikiImages(q) {
  const d = await fbGet('https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=' + encodeURIComponent(fbClean(q)) + '&gsrlimit=6&prop=pageimages|info|extracts&exintro=1&explaintext=1&exlimit=max&exchars=700&piprop=thumbnail&pithumbsize=900&inprop=url&format=json&origin=*');
  const pages = d && d.query && d.query.pages ? Object.values(d.query.pages) : [];
  return pages.sort((a, b) => (a.index || 0) - (b.index || 0)).filter((p) => p.thumbnail && p.thumbnail.source).filter((p) => { const t = fbTermsOf(q).filter((w) => !/^(images?|photos?|pictures?|office|offices|inside|outside|peaceful|beautiful)$/.test(w)); if (!t.length) return true; const key = t.slice().sort((a, b) => b.length - a.length)[0]; return (String(p.title) + ' ' + String(p.extract || '')).toLowerCase().includes(key); }).map((p) => ({ url: p.thumbnail.source, title: p.title, sourceUrl: p.fullurl || '' }));
}
async function fbImages(q) {
  const parts = await Promise.all([fbWikiImages(q), fbCommonsImages(q)]);
  const _t = fbTermsOf(q); const _sc = (i) => _t.filter((w) => String(i.title || '').toLowerCase().includes(w)).length; return parts[0].concat(parts[1].sort((a, b) => _sc(b) - _sc(a)));
}
async function fbCommonsImages(q) {
  const d = await fbGet('https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=' + encodeURIComponent(fbClean(q)) + '&gsrlimit=14&prop=imageinfo&iiprop=url|mime&iiurlwidth=900&format=json&origin=*');
  const pages = d && d.query && d.query.pages ? Object.values(d.query.pages) : [];
  return pages.map((p) => ({ p, ii: (p.imageinfo || [])[0] })).filter((x) => x.ii && /^image\/(jpeg|png|webp)$/.test(x.ii.mime || '')).filter((x) => { const t = fbTermsOf(q); if (!t.length) return true; const h = String(x.p.title || '').toLowerCase(); return t.filter((w) => h.includes(w)).length >= Math.ceil(t.length * 0.5); }).map((x) => ({
    url: x.ii.thumburl || x.ii.url,
    title: String(x.p.title || '').replace(/^File:/, '').replace(/\.\w+$/, '').replace(/_/g, ' '),
    sourceUrl: x.ii.descriptionurl || '',
  }));
}
export async function runSearch(searchQuery, mode = 'balanced') {
  const live = LIVE_RE.test(searchQuery);
  const queries = live ? liveQueries(searchQuery) : buildQueryVariations(searchQuery, mode);
  console.log('[search] live=' + live + ' queries=' + JSON.stringify(queries));
  const ROLE_Q = /\b(ceo|cto|cfo|coo|founder|co-founder|president|prime minister|chairman|chief minister|owner|net worth)\b/i.test(searchQuery); if (ROLE_Q) { const _core = searchQuery.replace(/\b(who|whos|is|are|was|the|an?|of|now|currently|today|latest|current|tell|me|about|please)\b/gi, ' ').replace(/[?.!]/g, ' ').replace(/\s+/g, ' ').trim(); if (_core) { queries.unshift(_core + ' 2026 news'); queries.push(_core + ' chief executive officer') } } const extractFullText = mode === 'quality' || live || ROLE_Q;
  const searchPromises = queries.map((q) =>
    searxngSearch(q, {
      maxResults: mode === 'quality' ? 40 : 30,
      extractFullText,
      extractTopN: extractFullText ? (live ? 6 : 4) : 0,
    }).catch((err) => {
      console.error(`SearXNG search failed for query "${q}":`, err.message);
      return { results: [] };
    })
  );

  const imagesPromise = searchImages(searchQuery, 24).catch((err) => {
    console.error('Image search failed:', err.message);
    return [];
  });

  const wikiPromise = (LIVE_RE.test(searchQuery) ? Promise.resolve(null) : quickFact(searchQuery)).catch((err) => {
    console.error('Wikipedia quickFact failed:', err.message);
    return null;
  });

  const [responses, rawImages, wikiFact] = await Promise.all([
    Promise.all(searchPromises),
    imagesPromise,
    wikiPromise,
  ]);

  console.log('[search] results per query:', responses.map((r) => (r.results || []).length).join(', '));
  const seenUrls = new Set();
  const sources = [];
try { if (/\b(ceo|cto|cfo|coo|founder|co-founder|president|prime minister|chairman|owner|net worth|news|latest|current|currently|now|today)\b/i.test(searchQuery) || LIVE_RE.test(searchQuery)) { for (const n of await newsRss(searchQuery)) { if (!seenUrls.has(n.url)) { seenUrls.add(n.url); sources.push(n) } } } } catch (e) { console.log('[news] failed: ' + e.message) }

  if (wikiFact) {
    sources.push({
      title: wikiFact.title,
      url: wikiFact.url,
      domain: 'en.wikipedia.org',
      content: wikiFact.extract,
      snippet: wikiFact.extract,
      favicon: 'https://www.google.com/s2/favicons?domain=en.wikipedia.org&sz=64',
    });
    seenUrls.add(wikiFact.url);
  }

  for (const response of responses) {
    for (const r of response.results || []) {
      if (!r.url || seenUrls.has(r.url)) continue;
      seenUrls.add(r.url);
      let domain = '';
      try {
        domain = new URL(r.url).hostname.replace(/^www\./, '');
      } catch {
        domain = '';
      }
      sources.push({
        title: r.title,
        url: r.url,
        domain,
        content: r.content,
        snippet: r.content,
        favicon: r.favicon,
      });
    }
  }

  if (sources.length < 3) {
    const _fb = await fbWikiSources(searchQuery);
    let _added = 0;
    for (const w of _fb) { if (!seenUrls.has(w.url)) { seenUrls.add(w.url); sources.push(w); _added++; } }
    console.log('[search] fallback wikipedia sources added: ' + _added);
  }
  const _stopW = new Set(['video','videos','want','small','short','give','show','tell','about','please','with','that','this','from','have','what','when','where','which','their','they','them','there','your','overview','details','facts','latest','best','some','make','need','find','more'])
  const _terms = String(searchQuery).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !_stopW.has(w))
  if (_terms.length >= 1) {
    const _score = (s) => { const h = (String(s.title || '') + ' ' + String(s.content || '') + ' ' + String(s.url || '')).toLowerCase(); return _terms.filter((w) => h.includes(w.replace(/s$/, ''))).length }
    const _need = Math.max(1, Math.ceil(_terms.length * 0.5))
    const _kept = sources.filter((s) => _score(s) >= _need)
    console.log('[search] relevance filter: ' + _kept.length + ' of ' + sources.length + ' kept, terms=' + _terms.join(','))
    // stoic-key: the most specific word must appear; Wikipedia first
    const _skip = new Set(['images', 'image', 'photos', 'photo', 'pictures', 'picture', 'office', 'offices', 'inside', 'outside'])
    const _specific = _terms.filter((w) => !_skip.has(w)).sort((a, b) => b.length - a.length)[0] || _terms.slice().sort((a, b) => b.length - a.length)[0]
    const _hasKey = (s) => (String(s.title || '') + ' ' + String(s.content || '') + ' ' + String(s.domain || '')).toLowerCase().includes(String(_specific).replace(/s$/, ''))
    const _keyed = _kept.filter(_hasKey)
    const _final = _keyed.length >= 2 ? _keyed : _kept
    console.log('[search] key word "' + _specific + '": ' + _final.length + ' kept')
    if (_final.length >= 2) { sources.length = 0; _final.sort((a, b) => (b.domain === 'en.wikipedia.org') - (a.domain === 'en.wikipedia.org')).forEach((s) => sources.push(s)) }
  }
  if (live) {
    const WIN = /\b(won|win|wins|beat|beats|defeated|victory|thrashed|clinched|levelled|by \d+ (runs|run|wickets|wicket))\b/ig;
    for (const s of sources) {
      const txt = String(s.content || '');
      const idx = [];
      let m;
      WIN.lastIndex = 0;
      while ((m = WIN.exec(txt)) && idx.length < 3) idx.push(m.index);
      s._hit = idx.length;
      if (idx.length) {
        s.content = idx.map((i) => txt.slice(Math.max(0, i - 250), i + 350)).join(' ... ');
        s.snippet = s.content;
      }
    }
    sources.sort((a, b) => (b._hit || 0) - (a._hit || 0));
    console.log('[search] live sources with result words: ' + sources.filter((s) => s._hit).length + ' of ' + sources.length);
  }

  if (PERSON_Q_RE.test(searchQuery) && !/\b(ceo|cto|cfo|coo)\b/i.test(searchQuery)) { try { const _pp = await personPage(searchQuery); if (_pp) { const _ln = _pp.title.replace(/\(.*?\)/g, ' ').trim().split(/\s+/).pop().toLowerCase(); const _keep = sources.filter((s) => (String(s.title || '') + ' ' + String(s.content || '')).toLowerCase().includes(_ln) && s.url !== _pp.url); sources.length = 0; sources.push({ title: _pp.title, url: _pp.url, domain: 'en.wikipedia.org', content: _pp.text, snippet: _pp.text.slice(0, 1200), favicon: 'https://www.google.com/s2/favicons?domain=en.wikipedia.org&sz=64' }); for (const k of _keep) sources.push(k); console.log('[search] person page: ' + _pp.title + ' | kept ' + _keep.length + ' other sources') } else { console.log('[search] person page: none') } } catch (e) { console.log('[search] person failed: ' + e.message) } }
  let _roleImgs = null;
  if (ROLE_Q && /\b(ceo|chief executive)\b/i.test(searchQuery)) { try { const _rp = await findRolePerson(searchQuery, sources); if (_rp) { const _Co = _rp.company.charAt(0).toUpperCase() + _rp.company.slice(1); const _fact = 'According to the sources, ' + _rp.name + ' is the CEO of ' + _Co + '.'; console.log('[search] role person: ' + _rp.name + ' via ' + _rp.via); sources.unshift({ title: _rp.name + ' - CEO of ' + _Co, url: _rp.url, domain: _rp.domain, content: _fact, snippet: _fact, favicon: _rp.favicon }); _roleImgs = await searchImages(_rp.name + ' ' + _rp.company, 12); console.log('[search] role images: ' + (_roleImgs || []).length) } else { console.log('[search] role person: none found') } } catch (e) { console.log('[search] role failed: ' + e.message) } }
  const seenImageSrcs = new Set();
  const images = [];
  for (const img of ((_roleImgs && _roleImgs.length) ? _roleImgs : ROLE_Q ? [] : ((rawImages && rawImages.length) ? rawImages : await fbImages(searchQuery)))) {
    if (!img.url || seenImageSrcs.has(img.url)) continue;
    seenImageSrcs.add(img.url);

    let imgDomain = '';
    try {
      imgDomain = new URL(img.sourceUrl || img.url).hostname.replace(/^www\./, '');
    } catch {
      imgDomain = '';
    }

    images.push({
      src: img.url,
      alt: img.title || img.attribution || '',
      sourceTitle: img.title || img.attribution || '',
      sourceUrl: img.sourceUrl || '',
      domain: imgDomain,
      favicon: imgDomain
        ? `https://www.google.com/s2/favicons?domain=${imgDomain}&sz=64`
        : '',
    });
  }

  return { sources, images };
}

async function newsRss(q) {
  const core = String(q || '').replace(/\b(who|whos|who's|is|are|was|the|an?|of|now|currently|today|tell|me|about|please|latest|current)\b/gi, ' ').replace(/[?.!]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!core) return []
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), 8000)
  try {
    const r = await fetch('https://news.google.com/rss/search?q=' + encodeURIComponent(core) + '&hl=en-US&gl=US&ceid=US:en', { signal: c.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' } })
    const xml = await r.text()
    const dec = (s) => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
    const out = []
    for (const part of xml.split('<item>').slice(1, 13)) {
      const title = dec((part.match(/<title>([\s\S]*?)<\/title>/) || [])[1])
      const link = dec((part.match(/<link>([\s\S]*?)<\/link>/) || [])[1])
      const date = dec((part.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1])
      const sm = part.match(/<source url="([^"]*)">([\s\S]*?)<\/source>/)
      if (!title || !link) continue
      let domain = ''
      try { domain = new URL(sm ? sm[1] : link).hostname.replace(/^www\./, '') } catch (e) {}
      const text = title + ' (' + (sm ? dec(sm[2]) : domain) + (date ? ', ' + date : '') + ')'
      out.push({ title, url: link, domain, content: text, snippet: text, favicon: 'https://www.google.com/s2/favicons?domain=' + domain + '&sz=64' })
    }
    return out
  } catch (e) { return [] } finally { clearTimeout(t) }
}
