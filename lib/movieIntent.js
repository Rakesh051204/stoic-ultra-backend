import { searchVideos } from '../services/videoService.js'
const UA = { 'User-Agent': 'StoicUltra/1.0 (rakeshpalani2004@gmail.com)', Accept: 'application/json' }
const INDUSTRIES = [
  [/\b(tamil|kollywood)\b/i, 'Tamil', 'Tamil'],
  [/\b(telugu|tollywood)\b/i, 'Telugu', 'Telugu'],
  [/\b(hindi|bollywood)\b/i, 'Hindi', 'Hindi'],
  [/\b(malayalam|mollywood)\b/i, 'Malayalam', 'Malayalam'],
  [/\b(kannada|sandalwood)\b/i, 'Kannada', 'Kannada'],
  [/\b(bengali|bangla)\b/i, 'Bengali', 'Bengali'],
  [/\bmarathi\b/i, 'Marathi', 'Marathi'],
  [/\bpunjabi\b/i, 'Punjabi', 'Punjabi'],
  [/\bkorean\b/i, 'Korean', 'South Korean'],
  [/\bjapanese\b/i, 'Japanese', 'Japanese'],
  [/\bchinese\b/i, 'Chinese', 'Chinese'],
  [/\bfrench\b/i, 'French', 'French'],
  [/\bspanish\b/i, 'Spanish', 'Spanish'],
  [/\b(english|hollywood|american)\b/i, 'Hollywood', 'American'],
]
const LIST_RE = /\b(latest|new|newest|recent|recently|upcoming|current|this (week|month|year)|20\d\d|release[sd]?|releasing|coming soon|now (showing|playing))\b/i
const FILM_RE = /\b(movies?|films?|cinema)\b/i
const STOPW = new Set('latest new newest recent recently upcoming current this week month year release released releases releasing coming soon now showing playing movies movie films film cinema list please show give tell what are the all and for any best top of in about me can you want see industry industries which that with from have has there some'.split(' '))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const monIdx = (s) => MONTHS.indexOf(String(s || '').slice(0, 3).toLowerCase())
const MON_RE = /^(JAN(UARY)?|FEB(RUARY)?|MAR(CH)?|APR(IL)?|MAY|JUN(E)?|JUL(Y)?|AUG(UST)?|SEP(TEMBER)?|OCT(OBER)?|NOV(EMBER)?|DEC(EMBER)?)$/
const FENCE = String.fromCharCode(96).repeat(3)

function industry(m) {
  for (const [re, label, wiki] of INDUSTRIES) if (re.test(m)) return { label, wiki }
  return null
}
export function isMovieListRequest(m) {
  const t = String(m || '')
  if (!LIST_RE.test(t) || !FILM_RE.test(t)) return false
  if (/\b(images?|photos?|pictures?|pics?|make|create|generate|build|write|draw|design|produce|trailer|review)\b/i.test(t)) return false
  if (industry(t)) return true
  const left = t.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !STOPW.has(w))
  return left.length === 0
}

async function getJson(u) {
  try {
    const r = await fetch(u, { headers: UA })
    if (!r.ok) return null
    return await r.json()
  } catch (e) { console.error('[movies] fetch failed:', e.message); return null }
}
async function wikitext(title) {
  const j = await getJson('https://en.wikipedia.org/w/api.php?action=parse&format=json&prop=wikitext&redirects=1&page=' + encodeURIComponent(title))
  return (j && j.parse && j.parse.wikitext && j.parse.wikitext['*']) || ''
}
async function listPage(wiki, year) {
  const want = 'List of ' + wiki + ' films of ' + year
  let title = want
  let wt = await wikitext(title)
  if (!wt) {
    const s = await getJson('https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=5&srsearch=' + encodeURIComponent(want))
    const hit = ((s && s.query && s.query.search) || []).find((x) => /^List of .* films of /i.test(x.title) && x.title.includes(String(year)))
    if (hit) { title = hit.title; wt = await wikitext(title) }
  }
  return { title, wt }
}

function clean(s) {
  return String(s || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<br\s*\/?>/gi, ', ')
    .replace(/\{\{(?:ubl|plainlist|flatlist|unbulleted list)\s*\|([\s\S]*?)\}\}/gi, (m, a) => a.split('|').join(', '))
    .replace(/\{\{sort\|[^|{}]*\|([^{}]*)\}\}/gi, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#124;/g, '|')
    .replace(/\s+/g, ' ').replace(/(,\s*)+$/, '').replace(/^(,\s*)+/, '').trim()
}
const ATTR = /^\s*((?:[A-Za-z-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s|]+)\s*)+)\|(?!\|)([\s\S]*)$/
function stripAttrs(t) { const m = String(t).match(ATTR); return (m ? m[2] : String(t)).trim() }

function cellsOf(ch) {
  const out = []
  for (const raw of ch.split('\n')) {
    const l = raw.trim()
    if (!l || l.startsWith('{|') || l.startsWith('|}') || l.startsWith('|+')) continue
    if (l[0] === '!') l.slice(1).split('!!').forEach((x) => out.push({ h: true, c: stripAttrs(x) }))
    else if (l[0] === '|') l.slice(1).split('||').forEach((x) => out.push({ h: false, c: stripAttrs(x) }))
  }
  return out
}

function monthFrom(raw) {
  const s = String(raw || '')
  const vt = s.match(/Vertical text\s*\|\s*([A-Za-z]+)/i)
  if (vt && MON_RE.test(vt[1].toUpperCase())) return monIdx(vt[1])
  const a = s.match(/aria-label="([A-Za-z]+)"/)
  if (a && MON_RE.test(a[1].toUpperCase())) return monIdx(a[1])
  const plain = s.replace(/<br\s*\/?>/gi, '').replace(/<[^>]+>/g, '').replace(/'/g, '').replace(/&nbsp;/g, '').replace(/\s+/g, '').toUpperCase()
  if (MON_RE.test(plain)) return monIdx(plain)
  return -1
}
const isTitle = (c) => !c.h && (/^''(?!')/.test(c.c) || /^\{\{sort\|/i.test(c.c))

function splitCrew(v) {
  const parts = String(v || '').split(/;\s*/)
  if (parts.length > 1 && /director|screenplay|writer/i.test(parts[0])) {
    return { director: parts[0].replace(/\s*\([^)]*\)\s*/g, '').trim(), cast: parts.slice(1).join(', ').replace(/\s*\([^)]*\)/g, '').trim() }
  }
  return { director: '', cast: v }
}

function parseTables(wt, year) {
  const chunks = String(wt || '').split(/\n\|-[^\n]*/)
  let headers = [], mon = -1, day = 0
  const out = [], seen = new Set()
  for (const ch of chunks) {
    for (const h of ch.matchAll(/^=+\s*([A-Za-z]+)\s*=+\s*$/gm)) { if (MON_RE.test(h[1].toUpperCase())) { mon = monIdx(h[1]); day = 0 } }
    if (/(^|\n)\s*\{\|/.test(ch)) day = 0
    const cells = cellsOf(ch)
    if (!cells.length) continue
    const ti = cells.findIndex(isTitle)
    if (ti < 0) {
      const hs = cells.filter((c) => c.h).map((c) => clean(c.c).toLowerCase())
      if (hs.some((x) => /title/.test(x))) headers = hs
      continue
    }
    for (let i = 0; i < ti; i++) {
      const c = cells[i]
      const mk = monthFrom(c.c)
      if (mk >= 0) { mon = mk; day = 0; continue }
      const plain = c.c.replace(/<br\s*\/?>/gi, '').replace(/<[^>]+>/g, '').replace(/'/g, '').replace(/\s+/g, '')
      const d = plain.match(/^(\d{1,2})(?!\d)/)
      if (d) day = parseInt(d[1], 10)
    }
    if (mon < 0 || day < 1 || day > 31) continue
    const tc = cells[ti].c
    const lm = tc.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/)
    const target = lm ? lm[1].trim() : ''
    const title = clean(tc)
    if (!title || title.length > 90) continue
    const row = { title, target, date: new Date(Date.UTC(year, mon, day)), director: '', cast: '', genre: '', studio: '' }
    const hi = headers.findIndex((x) => /title/.test(x))
    const names = hi >= 0 ? headers.slice(hi + 1) : ['director', 'cast', 'production company']
    const after = cells.slice(ti + 1).filter((c) => !c.h)
    names.forEach((nm, k) => {
      const v = after[k] ? clean(after[k].c) : ''
      if (!v || /^\W*$/.test(v)) return
      if (/crew/.test(nm)) { const sc = splitCrew(v); if (sc.director) row.director = sc.director; row.cast = sc.cast }
      else if (/director/.test(nm) && !/cast/.test(nm)) row.director = v
      else if (/cast/.test(nm)) row.cast = v
      else if (/genre/.test(nm)) row.genre = v
      else if (/(production|studio|company|distributor)/.test(nm)) row.studio = v
    })
    const key = title + '|' + row.date.getTime()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(row)
  }
  return out
}

async function summary(target) {
  if (!target) return null
  const j = await getJson('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(String(target).replace(/ /g, '_')))
  if (!j || j.type === 'disambiguation') return null
  if (!/film/i.test(String(j.description || '') + ' ' + String(j.extract || '').slice(0, 200))) return null
  return {
    url: (j.content_urls && j.content_urls.desktop && j.content_urls.desktop.page) || '',
    thumb: (j.thumbnail && j.thumbnail.source) || '',
  }
}
async function wikiFind(title, year) {
  const norm = (x) => String(x || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
  const j = await getJson('https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=5&srsearch=' + encodeURIComponent(title + ' ' + year + ' film'))
  const hits = (j && j.query && j.query.search) || []
  const hit = hits.find((h) => (norm(h.title) === norm(title) || norm(h.title).startsWith(norm(title) + ' ')) && (String(h.title).includes(String(year)) || String(h.snippet || '').includes(String(year))))
  return hit ? await summary(hit.title) : null
}

const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const short = (s, n) => String(s || '').split(/,\s*/).filter(Boolean).slice(0, n).join(', ')
const ytId = (embed) => { const m = String(embed || '').match(/\/embed\/([^?/]+)/); return m ? m[1] : '' }

export async function handleMovieList({ message, send }) {
  if (!isMovieListRequest(message)) return false
  const ind = industry(message) || { label: 'Hollywood', wiki: 'American' }
  const ym = String(message).match(/\b(20[2-3]\d)\b/)
  const year = ym ? parseInt(ym[1], 10) : new Date().getFullYear()

  send('thinking', { text: 'Searching: List of ' + ind.wiki + ' films of ' + year })
  const page = await listPage(ind.wiki, year)
  if (!page.wt) {
    send('token', { text: 'I could not open a confirmed ' + ind.label + ' film list for ' + year + ' right now, so I will not guess titles. Please try again in a minute.' })
    return true
  }
  const wurl = 'https://en.wikipedia.org/wiki/' + encodeURIComponent(page.title.replace(/ /g, '_'))
  const films = parseTables(page.wt, year)
  const now = new Date()
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
  const past = films.filter((f) => f.date <= today).sort((a, b) => b.date - a.date).slice(0, 10)
  const next = films.filter((f) => f.date > today).sort((a, b) => a.date - b.date).slice(0, 6)
  console.log('[movies] parsed ' + films.length + ' films from ' + page.title + ', recent ' + past.length + ', upcoming ' + next.length)

  send('thinking', { text: 'Found 1 sources: en.wikipedia.org', sources: [{ title: page.title, url: wurl, domain: 'en.wikipedia.org', snippet: films.length + ' ' + ind.label + ' films listed with release date, director and cast' }] })
  await sleep(700)
  if (!past.length && !next.length) {
    send('token', { text: 'I opened ' + page.title + ' but could not read dated films from it, so I will not guess titles. Source: ' + wurl })
    return true
  }

  const names = (a) => a.slice(0, 4).map((f) => f.title).join(', ') + (a.length > 4 ? ' and ' + (a.length - 4) + ' more' : '')
  send('thinking', { text: 'Reading the release table', pill: ind.label + ' ' + year, detail: films.length + ' films listed\nRecent: ' + (names(past) || 'none yet') + '\nUpcoming: ' + (names(next) || 'none listed'), cmd: 'GET en.wikipedia.org/w/api.php?action=parse&prop=wikitext&page=' + page.title.replace(/ /g, '_') })
  await sleep(800)

  const pick = past.map((f) => ({ ...f, upcoming: false })).concat(next.map((f) => ({ ...f, upcoming: true })))
  send('thinking', { text: 'Searching: Wikipedia film pages and posters for ' + pick.length + ' films' })
  const sums = await Promise.all(pick.map(async (f) => {
    let s = await summary(f.target)
    if (!s || !s.thumb) { try { const alt = await wikiFind(f.title, year); if (alt && (alt.thumb || !s)) s = alt } catch (e) {} }
    return s
  }))
  const pages = pick.map((f, i) => (sums[i] && sums[i].url ? { title: f.title, url: sums[i].url, domain: 'en.wikipedia.org', snippet: fmt(f.date) + (f.cast ? ' · ' + short(f.cast, 3) : '') } : null)).filter(Boolean)
  if (pages.length) send('thinking', { text: 'Found ' + pages.length + ' sources: en.wikipedia.org', sources: pages })
  await sleep(500)

  send('thinking', { text: 'Searching: official trailers for ' + pick.length + ' films on YouTube' })
  const findTrailer = async (f) => {
    const key = f.title.toLowerCase().split(/\s+/).find((w) => w.length > 2) || f.title.toLowerCase()
    const ok = (y) => y.embed && String(y.title || '').toLowerCase().includes(key)
    try {
      let v = await searchVideos(f.title + ' ' + year + ' ' + ind.label + ' movie official trailer', 4)
      let hit = v.find(ok)
      if (!hit) { v = await searchVideos(f.title + ' ' + ind.label + ' movie teaser first look', 4); hit = v.find(ok) }
      return hit || null
    } catch (e) { return null }
  }
  const tr = []
  let qi = 0
  const worker = async () => { while (qi < pick.length) { const i = qi++; tr[i] = await findTrailer(pick[i]) } }
  await Promise.race([Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]), sleep(20000)])
  const got = pick.map((f, i) => (tr[i] ? { title: tr[i].title, url: tr[i].url, domain: 'youtube.com', snippet: f.title + ' · ' + (tr[i].source || 'YouTube') + (tr[i].length ? ' · ' + tr[i].length : '') } : null)).filter(Boolean)
  if (got.length) send('thinking', { text: 'Found ' + got.length + ' sources: youtube.com', sources: got })
  await sleep(500)

  const nPoster = sums.filter((s) => s && s.thumb).length
  const firstT = tr.find(Boolean)
  send('thinking', { text: 'Matching posters and trailers', pill: nPoster + ' posters · ' + got.length + ' trailers', detail: 'Posters found for ' + nPoster + ' of ' + pick.length + ' films and trailers for ' + got.length + '. Films without one show a placeholder or a trailer search link.', sources: firstT ? [{ shot: 'https://i.ytimg.com/vi/' + ytId(firstT.embed) + '/hqdefault.jpg' }] : [] })
  await sleep(600)

  const toItem = (f, i) => {
    const s = sums[i], t = tr[i] || null
    return {
      title: f.title,
      badge: (f.upcoming ? 'Releasing ' : 'Released ') + fmt(f.date),
      upcoming: f.upcoming,
      director: short(f.director, 2),
      cast: short(f.cast, 4),
      genre: f.genre || '',
      studio: f.studio || '',
      poster: (s && s.thumb) || '',
      page: (s && s.url) || '',
      embed: t ? t.embed : '',
      trailer: t ? t.url : '',
    }
  }
  const recent = pick.map((f, i) => ({ f, i })).filter((x) => !x.f.upcoming).map((x) => toItem(x.f, x.i))
  const upcoming = pick.map((f, i) => ({ f, i })).filter((x) => x.f.upcoming).map((x) => toItem(x.f, x.i))
  send('thinking', { text: 'Building the film cards', pill: recent.length + ' recent · ' + upcoming.length + ' upcoming' })
  const data = { groups: [{ label: 'Recently released', items: recent }, { label: 'Upcoming', items: upcoming }], source: { title: page.title, url: wurl } }
  const dateLong = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  send('token', { text: 'As of ' + dateLong + ', here are the latest ' + ind.label + ' films from the ' + year + ' release list.\n\n' + FENCE + 'films\n' + JSON.stringify(data) + '\n' + FENCE + '\n' })
  console.log('[movies] ok', ind.label, 'recent', recent.length, 'upcoming', upcoming.length, 'trailers', got.length)
  return true
}