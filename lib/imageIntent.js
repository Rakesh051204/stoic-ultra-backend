import { searchImages } from '../services/imageService.js'
const IMG = /\b(images?|photos?|pictures?|pics?|wallpapers?)\b/i
const FILLER = /\b(please|plz|pls|give|show|me|find|get|generate|send|some|a|an|the|of|for|i|want|need|images?|photos?|pictures?|pics?|wallpapers?|like|and|ok|can|could|would|you|tell|his|her|him|their|them|its)\b/gi
const UA = { 'User-Agent': 'StoicUltra/1.0 (rakeshpalani2004@gmail.com)' }
const BUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
const STOP = new Set(['home','house','houses','photo','photos','image','images','picture','pictures','pic','pics','cute','beautiful','best','new','old','big','small','hd','4k','wallpaper','wallpapers','background','real','latest','top','the','and','for','with','give','show'])
const GENERIC = new Set(['street','streets','landscape','landscapes','portrait','poster','posters','view','views','scenery','scenic','city','cities','photography','shot','shots','famous','places','place','peaceful','nature','building','buildings','town','old','office','offices'])
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const tokens = (q) => norm(q).split(' ').filter((w) => w.length > 2 && !STOP.has(w) && !GENERIC.has(w))

const TOUR = /\b(office|campus|headquarters|hq)\s+tour\b/i
const WANT_TEXT = /\b(explain|explanation|describe|description|conten\w*|how (does|do|did|he|she|they|it|can|to)|why|surviv\w*|tell me|facts?|info|information|about|history|story|tour|learn|details?)\b/i

async function ytVideos_old(q) {
  const html = await getText('https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '&hl=en', { 'User-Agent': BUA, 'Accept-Language': 'en-US,en;q=0.9' }, 10000)
  if (!html) return []
  const out = []
  const seen = new Set()
  const re = /"videoRenderer":\{"videoId":"([\w-]{11})"[\s\S]*?"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/g
  let m
  while ((m = re.exec(html)) && out.length < 4) {
    if (seen.has(m[1])) continue
    seen.add(m[1])
    let t = m[2]
    try { t = JSON.parse('"' + m[2] + '"') } catch (e) {}
    out.push({ id: m[1], videoId: m[1], title: t, url: 'https://www.youtube.com/watch?v=' + m[1], link: 'https://www.youtube.com/watch?v=' + m[1], thumb: 'https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg', thumbnail: 'https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg', image: 'https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg', channel: '', source: 'YouTube', domain: 'youtube.com', ytLink: true })
  }
  return out
}

async function getText(url, headers, ms) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), ms || 9000)
  try {
    const r = await fetch(url, { headers, signal: c.signal })
    if (!r.ok) return ''
    return await r.text()
  } catch (e) { return '' } finally { clearTimeout(t) }
}
async function getJson(url, ms) {
  const t = await getText(url, UA, ms || 9000)
  try { return t ? JSON.parse(t) : null } catch (e) { return null }
}

async function bing(q) {
  const u = 'https://www.bing.com/images/search?q=' + encodeURIComponent(q) + '&form=HDRSC3&first=1&count=40&adlt=strict&setlang=en&cc=US&setmkt=en-US'
  const html = await getText(u, { 'User-Agent': BUA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'SRCHHPGUSR=ADLT=STRICT' }, 10000)
  if (!html) return []
  const out = []
  const re = /\sm="(\{[^"]*\})"/g
  let m
  while ((m = re.exec(html)) && out.length < 60) {
    try {
      const j = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'))
      if (!j.murl) continue
      let d = ''
      try { d = new URL(j.purl || j.murl).hostname.replace(/^www\./, '') } catch (e) {}
      out.push({ url: j.murl, thumb: j.turl || j.murl, title: String(j.t || '').replace(/[\ue000\ue001]/g, '').replace(/<[^>]+>/g, '').trim(), page: j.purl || j.murl, by: '', source: d || 'Bing', domain: d || 'bing.com', web: true })
    } catch (e) {}
  }
  return out
}

async function web(q) {
  const r = await Promise.race([searchImages(q, 30), sleep(8000).then(() => [])])
  return (r || []).map((x) => {
    let d = ''
    try { d = new URL(x.sourceUrl || x.url).hostname.replace(/^www\./, '') } catch (e) {}
    return { url: x.url, thumb: x.url, title: x.title || '', page: x.sourceUrl || x.url, by: '', source: d || 'Web', domain: d || 'searxng.org', web: true }
  })
}

async function wikiMedia(q, must) {
  const mw = norm(must).split(' ').filter((w) => w.length > 1)
  const s = await getJson('https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srsearch=' + encodeURIComponent(must || q))
  const hits = (s && s.query && s.query.search) || []
  const hit = hits.find((h) => !mw.length || mw.every((w) => norm(h.title).includes(w)))
  if (!hit) return []
  const j = await getJson('https://en.wikipedia.org/api/rest_v1/page/media-list/' + encodeURIComponent(hit.title.replace(/ /g, '_')))
  const BAD = /(logo|icon|flag|map|symbol|coat of arms|signature|wikidata|edit-|question|ambox|portal|stub|disambig|\.svg)/i
  const fix = (u) => (String(u).startsWith('//') ? 'https:' + u : u)
  const out = []
  for (const it of (j && j.items) || []) {
    if (it.type !== 'image' || !it.srcset || !it.srcset.length) continue
    const name = String(it.title || '').replace(/^File:/, '')
    if (BAD.test(name)) continue
    out.push({ url: fix(it.srcset[it.srcset.length - 1].src), thumb: fix(it.srcset[0].src), title: name.replace(/\.\w+$/, '').replace(/_/g, ' '), page: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(hit.title.replace(/ /g, '_')), by: '', source: 'Wikipedia', domain: 'en.wikipedia.org', fromArticle: true })
    if (out.length >= 12) break
  }
  return out
}

async function commons(q) {
  const u = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=15'
    + '&gsrsearch=' + encodeURIComponent(q + ' filetype:bitmap') + '&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=500&origin=*'
  const j = await getJson(u)
  return Object.values((j && j.query && j.query.pages) || {}).map((p) => {
    const i = p.imageinfo && p.imageinfo[0]
    if (!i) return null
    return { url: i.url, thumb: i.thumburl || i.url, title: String(p.title || q).replace(/^File:/, '').replace(/\.\w+$/, '').replace(/_/g, ' '), page: i.descriptionurl, by: '', source: 'Wikimedia Commons', domain: 'commons.wikimedia.org' }
  }).filter(Boolean)
}

async function openverse(q) {
  const j = await getJson('https://api.openverse.org/v1/images/?q=' + encodeURIComponent(q) + '&page_size=12')
  return ((j && j.results) || []).map((x) => ({ url: x.url, thumb: x.thumbnail || x.url, title: x.title || '', page: x.foreign_landing_url, by: x.creator || '', source: 'Openverse', domain: 'openverse.org' }))
}

function hit0_old(x, must, relaxed, ctx) {
  if (x.fromArticle && !(ctx && ctx.length)) return true
  /* bing results must match by title */
  const words = norm(must).split(' ').filter((w) => w.length > 1 && ['the', 'of', 'de', 'da', 'and', 'in'].indexOf(w) < 0)
  if (!words.length) return true
  const hay = norm(String(x.title || '') + ' ' + ((x.fromArticle || (x.web && ctx && ctx.length)) ? '' : String(x.page || '')) + ((x.web && !(ctx && ctx.length)) ? ' ' + String(x.url || '') : ''))
  const has = (w) => { const b = w.replace(/s$/, ''); const H = ' ' + hay + ' '; return H.includes(' ' + b + ' ') || H.includes(' ' + b + 's ') }
  const GEN = ['headquarters', 'headquarter', 'hq', 'office', 'offices', 'campus', 'building', 'buildings', 'interior', 'exterior', 'lobby', 'photo', 'photos']
  const core = words.filter((w) => GEN.indexOf(w) < 0)
  const req = core.length ? core : words
  const ALI = { meta: ['facebook', 'fb', 'meta platforms'], christ: ['cristo', 'jesus'], jesus: ['christ', 'cristo', 'redeemer', 'redentor'], redeemer: ['redentor', 'corcovado', 'cristo'], brazil: ['rio', 'brasil', 'corcovado'], statue: ['monument', 'sculpture'] }
  const hasA = (w) => has(w) || (ALI[w] || []).some((a) => has(a))
  const base = relaxed ? words.some(hasA) : req.every(hasA)
  if (!base) return false
  if (ctx && ctx.length) return ctx.some(has)
  return true
}

async function fetchFor(it, per) {
  const stats = {}
  const CORP = /\b(office|offices|headquarters|hq|campus|company|workspace|lobby)\b/i
  const corp = CORP.test(it.q)
  const wm = corp ? (({ meta: 'Meta Platforms', apple: 'Apple Inc.', amazon: 'Amazon company', oracle: 'Oracle Corporation' })[norm(it.must).split(' ')[0]] || it.must) : it.must
  const ctx = corp ? Array.from(new Set(['office', 'offices', 'headquarters', 'hq', 'campus', 'menlo', 'facebook', 'workplace', 'workspace', 'building', 'interior', 'exterior', 'lobby', 'tower', 'california', 'park', 'inside', 'tour', 'fb'].concat(norm(it.q).split(' ').filter((w) => w.length > 3 && norm(it.must).split(' ').indexOf(w) < 0 && !STOP.has(w))))) : []
  const hit = (x, m, r) => hit0(x, m, r, ctx)
  let all = []
  let good = []
  const dd = (a) => { const seen = new Set(); const st = new Set(); return a.filter((x) => { const k = norm(x.title).replace(/ \d+$/, ''); if (!x.url || seen.has(x.url) || (k.length > 8 && st.has(k))) return false; seen.add(x.url); if (k.length > 8) st.add(k); return true }) }
  const srcs = [['bing', () => bing(it.q)], ...(corp ? [['bing2', () => bing(wm + ' headquarters office interior design photos')], ['bing3', () => bing(wm + ' campus aerial exterior building')]] : []), ['searx', () => web(it.q)], ['wiki', () => wikiMedia(it.q, wm)], ['commons', () => commons(corp ? wm + ' headquarters' : it.q)], ['openverse', () => openverse(corp ? wm + ' office' : it.q)], ['openverse2', () => (corp ? openverse('Facebook office') : Promise.resolve([]))], ['commons2', () => (corp ? commons('Facebook headquarters interior') : Promise.resolve([]))], ['ddg', () => ddgImages(corp ? wm + ' office ' + it.q.replace(/meta/ig, '') : it.q)]]
  for (const [name, fn] of srcs.filter(([n]) => !(corp && (n === 'openverse')))) {
    let arr = []
    try { arr = await fn() } catch (e) { console.error('[img] ' + name + ' failed: ' + e.message) }
    stats[name] = arr.length; if (name === 'bing') console.log('[img] bing sample: ' + arr.slice(0, 4).map((x) => String(x.title).slice(0, 50)).join(' || '))
    all = all.concat(arr)
    good = dd(all.filter((x) => hit(x, it.must, false)))
    if (good.length >= per) break
  }
  if (good.length < Math.min(3, per)) good = dd(good.concat(all.filter((x) => hit(x, it.must, true))))
  if (good.length < Math.min(3, per) && it.must) {
    for (const extra of [it.must + ' headquarters', it.must + ' office building photos', it.must + ' campus']) {
      let arr = []
      try { arr = await bing(extra) } catch (e) {}
      if (true) { try { arr = arr.concat(await commons(extra)) } catch (e) {} }
      stats['x:' + extra] = arr.length
      all = all.concat(arr)
      good = dd(good.concat(arr.filter((x) => hit(x, it.must, false))))
      if (good.length >= per) break
    }
  }
  if (corp) {
    const NOISE = /(chart|stock|nasdaq|share price|ipo|zuckerberg|sandberg|portrait|screenshot|logo|graph|diagram|conference|keynote|speaking|ceo|founder|app\b|phone|glasses|headset|quest|ray-ban)/i
    const sc = (x) => { const t = ' ' + norm(x.title) + ' '; return ctx.filter((w) => t.indexOf(' ' + w + ' ') >= 0 || t.indexOf(' ' + w + 's ') >= 0).length }
    const keep = good.filter((x) => !NOISE.test(String(x.title || '')))
    if (keep.length >= 3) good = keep
    good = good.slice().sort((a, b) => sc(b) - sc(a))
  }
  const out = good.slice(0, per)
  if (!out.length) console.log('[img] rejected sample: ' + all.slice(0, 8).map((x) => String(x.title || '(no title)').slice(0, 60) + ' <' + x.domain + '>').join(' || '))
  console.log('[img] "' + it.q + '" must="' + it.must + '" ' + Object.keys(stats).map((k) => k + '=' + stats[k]).join(' ') + ' kept=' + out.length)
  return { list: out, raw: all.length }
}

const PLAN_SYSTEM = 'You turn an image request into photo searches. Reply with ONLY JSON, no other text: {"subject":"short title","items":[{"q":"search query","must":"main proper name"}]}. Rules: 1 to 5 items. If the user asks for a country, a region or a general group (cities, sports, animals, buildings), give one item per famous real specific subject, for example for Switzerland: Lucerne, Matterhorn Zermatt, Interlaken, Zurich old town, Geneva lake. If the user names several things, give one item per thing. For one single subject give 1 or 2 items from different angles. q = exact real subject plus one visual word (street, landscape, portrait, building, stadium), under 8 words. must = the key proper name that every result must mention, 1 to 3 words, for example Lucerne. Replace vague words (peaceful, beautiful, nice, images) with the real visual meaning. Names you do not recognise (apps, projects, small brands): keep them exactly as written in q and must. Never invent names. For a company, brand or organisation put the brand name first and add headquarters or office plus the city, for example Meta headquarters Menlo Park. Never leave only generic words such as interior or lobby after the brand. If the user describes a famous landmark, person or thing informally, use its real official name in q and must, for example the Jesus statue in Brazil is Christ the Redeemer Rio de Janeiro.'

async function plan(message) {
  const key = process.env.GROQ_API_KEY
  if (!key) return null
  for (const model of ['openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant']) {
    try {
      const body = { model, temperature: 0.2, max_tokens: 1500, messages: [{ role: 'system', content: PLAN_SYSTEM }, { role: 'user', content: message }] }
      if (/gpt-oss/.test(model)) body.reasoning_effort = 'low'
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const d = await r.json()
      const t = String((d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '')
      if (!r.ok || !t) { console.error('[img] plan ' + model + ' empty: ' + ((d && d.error && d.error.message) || r.status)); continue }
      const a = t.indexOf('{'), b = t.lastIndexOf('}')
      const j = JSON.parse(t.slice(a, b + 1))
      const items = (Array.isArray(j.items) ? j.items : []).map((x) => ({ q: String((x && x.q) || '').trim(), must: String((x && x.must) || '').trim() })).filter((x) => x.q.length > 2).slice(0, 5)
      if (items.length) { console.log('[img] plan ok (' + model + '): ' + items.map((x) => x.q + ' [' + x.must + ']').join(' | ')); return { subject: String(j.subject || '').trim(), items } }
    } catch (e) { console.error('[img] plan ' + model + ' error: ' + e.message) }
  }
  return null
}

export async function handleImageRequest({ message, send, rewriteImage }) {
  if (!IMG.test(message || '') && !TOUR.test(message || '')) return false
  /* understanding step already sent by index.js */
  message = String(message).replace(/\bmal[ae]no\b|\bmenlow\b/gi, 'Menlo').replace(/\boffici?e\b/gi, 'office'); const p = await plan(message)
  let items = p ? p.items : []
  if (!items.length) {
    let q = message.replace(FILLER, ' ').replace(/\s+/g, ' ').trim()
    if (rewriteImage) { try { const rq = await rewriteImage(message); if (rq && rq.length > 1) q = rq } catch (e) { console.error('[img] rewrite failed:', e.message) } }
    if (!q || q.length < 2) return false
    items = [{ q, must: tokens(q).slice(0, 2).join(' ') }]
    console.log('[img] plan failed, using: ' + q)
  }
  const label = (p && p.subject) ? p.subject : items.map((x) => x.q).join(', ')
  send('thinking', { kind: 'plan', text: 'Planning the photo search', pill: items.length + (items.length === 1 ? ' subject' : ' subjects'), detail: items.map((x) => '- ' + x.q).join('\n') })
  send('images', { type: 'start', query: label })
  for (const [name, domain] of [['Bing', 'bing.com'], ['Wikipedia', 'en.wikipedia.org'], ['Wikimedia', 'commons.wikimedia.org']]) {
    send('images', { type: 'source', name, domain, url: 'https://' + domain + '/search?q=' + encodeURIComponent(items[0].q) })
  }
  const resP = Promise.all(items.map((it) => fetchFor(it, items.length === 1 ? 16 : Math.max(5, Math.floor(18 / items.length))))); await sleep(800); for (const it of items) { for (const eng of ['Bing', 'Wikipedia', 'Wikimedia Commons']) { send('thinking', { kind: 'image', text: 'Searching photos: ' + eng + ' - ' + it.q }); await sleep(1300) } }
  const per = items.length === 1 ? 16 : Math.max(5, Math.floor(18 / items.length))
  const res = await resP
  const seen = new Set()
  let all = []
  res.forEach((r, i) => r.list.forEach((x) => { const tk = 't:' + (norm(x.title) || x.url); if (!seen.has(x.url) && !seen.has(tk)) { seen.add(x.url); seen.add(tk); all.push({ ...x, group: items[i].q }) } }))
  all = all.slice(0, 18)
  const raw = res.reduce((n, r) => n + r.raw, 0)
  if (all.length) {
    const doms = Array.from(new Set(all.map((x) => x.domain))).filter(Boolean)
    for (const x of all.slice(0, 8)) { send('thinking', { kind: 'source', text: 'Found 1 sources: ' + (x.domain || 'web'), sources: [{ title: x.title || x.group, url: x.page, domain: x.domain, snippet: x.group }] }); await sleep(1000) }
    await sleep(400)
  }
  send('thinking', { kind: 'check', text: 'Checking each photo matches its subject', pill: all.length + ' of ' + raw + ' kept', detail: items.map((it, i) => it.q + ': ' + res[i].list.length + ' photos').join('\n') })
  await sleep(400)
  if (!(TOUR.test(message || '') || /\b(videos?|youtube)\b/i.test(message || ''))) {
    try {
      const vq = items[0].q.replace(/\b(building|landscape|street|portrait|stadium)\b/gi, ' ').replace(/\s+/g, ' ').trim() || items[0].q
      send('thinking', { kind: 'video', text: 'Searching videos: ' + vq })
      const pv = await Promise.race([ytVideos(vq + ' video'), sleep(5000).then(() => [])])
      if (pv && pv.length) send('thinking', { kind: 'video', text: 'Found ' + pv.length + ' sources: youtube.com', sources: pv.map((v) => ({ title: v.title, url: v.url, domain: v.domain, snippet: 'YouTube' })) })
    } catch (e) { console.error('[img] video links failed: ' + e.message) }
  }
  if (!all.length && WANT_TEXT.test(message || '')) { send('images', { type: 'end' }); return false }
  if (!all.length) {
    send('images', { type: 'end' })
    send('token', { text: 'I searched Bing, Wikipedia and Wikimedia for **' + label + '** but found no photos that clearly match it, so I am not showing unrelated ones. A more specific name or a different spelling may help.' })
    console.log('[img] none', label)
    return true
  }
  let _sec = null; if (!(WANT_TEXT.test(message || '') || TOUR.test(message || '') || /\b(videos?|youtube)\b/i.test(message || ''))) { try { _sec = await buildPhotoSections({ message, label, items, all }) } catch (e) { console.error('[img] sections failed: ' + e.message) } } if (_sec) { send('token', { text: _sec }); console.log('[img] sections', label, all.length); return true } send('images', { type: 'results', query: label, images: all })
  const wantVid = TOUR.test(message || '') || /\b(videos?|youtube)\b/i.test(message || '')
  if (wantVid) {
    send('thinking', { kind: 'video', text: 'Searching videos: ' + items[0].q })
    const vids = await ytVideos(items[0].q + (TOUR.test(message || '') ? '' : ' video'))
    if (vids.length) {
      send('videos', { type: 'results', query: label, videos: vids })
      send('thinking', { kind: 'video', text: 'Found ' + vids.length + ' sources: youtube.com', sources: vids.map((v) => ({ title: v.title, url: v.url, domain: v.domain, snippet: 'YouTube' })) })
    }
  }
  if (WANT_TEXT.test(message || '') || wantVid) return false
  send('token', { text: items.length > 1 ? 'Here are photos for ' + items.map((x) => x.q).join('; ') + '.' : 'Here are photos of ' + label + '.' })
  console.log('[img] hit', label, all.length)
  return true
}

async function ddgImages(q) {
  const h = { 'User-Agent': BUA, 'Accept-Language': 'en-US,en;q=0.9' }
  const page = await getText('https://duckduckgo.com/?q=' + encodeURIComponent(q) + '&iax=images&ia=images', h, 9000)
  const m = /vqd=["']?([\d-]+)["']?/.exec(page || '')
  if (!m) return []
  const t = await getText('https://duckduckgo.com/i.js?l=us-en&o=json&q=' + encodeURIComponent(q) + '&vqd=' + m[1] + '&f=,,,,,&p=1', { ...h, Referer: 'https://duckduckgo.com/' }, 9000)
  let j = null
  try { j = JSON.parse(t) } catch (e) { return [] }
  return ((j && j.results) || []).map((x) => {
    let d = ''
    try { d = new URL(x.url).hostname.replace(/^www\./, '') } catch (e) {}
    return { url: x.image, thumb: x.thumbnail || x.image, title: String(x.title || '').trim(), page: x.url, by: '', source: d || 'DuckDuckGo', domain: d || 'duckduckgo.com', web: true }
  })
}

async function buildPhotoSections_old({ message, label, items, all }) {
  if (!all || all.length < 2) return null
  const GEN = ['headquarters', 'headquarter', 'hq', 'office', 'offices', 'campus', 'building', 'buildings', 'interior', 'exterior', 'lobby', 'photo', 'photos', 'inside', 'outside', 'images', 'image', 'street', 'menlo', 'park']
  const cap = (s) => String(s || '').replace(/\b[a-z]/g, (c) => c.toUpperCase())
  const corp = /\b(office|offices|headquarters|hq|campus)\b/i.test(String(message) + ' ' + items.map((x) => x.q).join(' '))
  const brandRaw = norm(items[0].must || items[0].q).split(' ').filter((w) => w.length > 1 && GEN.indexOf(w) < 0).slice(0, 2).join(' ')
  const BR = { meta: 'Meta Platforms', facebook: 'Meta Platforms', google: 'Google', apple: 'Apple', amazon: 'Amazon', microsoft: 'Microsoft', openai: 'OpenAI', anthropic: 'Anthropic' }
  const brandShort = cap(brandRaw) || cap(label)
  const brandFull = BR[brandRaw] || brandShort
  const clean = (t) => String(t || '').replace(/^File:/i, '').replace(/\.(jpe?g|png|webp|gif|tiff?)$/i, '').replace(/_/g, ' ').replace(/\s+-\s+/g, ' \u2013 ').replace(/\s+/g, ' ').trim().slice(0, 90)
  const mk = (x) => ({ src: x.url, thumb: x.thumb || x.url, caption: clean(x.title) || label, source: x.domain || x.source || '', page: x.page || x.url })
  const sections = []
  if (corp) {
    const IN = ['inside', 'interior', 'lobby', 'workspace', 'lounge', 'cafeteria', 'kitchen', 'meeting', 'conference', 'desk', 'atrium', 'employee', 'work area', 'break room']
    const isIn = (x) => { const t = norm(x.title); return IN.some((w) => t.indexOf(w) >= 0) }
    const ins = all.filter(isIn)
    const outs = all.filter((x) => !isIn(x))
    if (ins.length >= 2 && outs.length >= 2) {
      sections.push({ heading: brandShort + ' office \u2013 Inside photos', images: ins.slice(0, 6).map(mk) })
      sections.push({ heading: brandShort + ' headquarters \u2013 Outside photos', images: outs.slice(0, 6).map(mk) })
    } else {
      sections.push({ heading: brandShort + ' office and headquarters photos', images: all.slice(0, 8).map(mk) })
    }
  } else {
    items.forEach((it) => {
      const g = all.filter((x) => x.group === it.q).slice(0, 4)
      if (g.length) sections.push({ heading: cap(it.q), images: g.map(mk) })
    })
    if (!sections.length) sections.push({ heading: cap(label), images: all.slice(0, 8).map(mk) })
  }
  const links = []
  const wp = all.find((x) => x.fromArticle && x.page)
  if (wp) {
    let t = ''
    try { t = decodeURIComponent(String(wp.page).split('/wiki/')[1] || '').replace(/_/g, ' ') } catch (e) {}
    links.push({ label: (t || brandFull) + ' \u2013 Wikipedia', url: wp.page })
  }
  links.push({ label: 'More ' + (corp ? brandShort + ' headquarters ' : cap(label) + ' ') + 'photos \u2013 Wikimedia Commons', url: 'https://commons.wikimedia.org/w/index.php?search=' + encodeURIComponent(corp ? brandFull + ' headquarters' : label) + '&ns6=1' })
  try {
    const vq = corp ? brandShort + ' headquarters office tour' : label + ' video'
    const vs = await Promise.race([ytVideos(vq), sleep(6000).then(() => [])])
    if (vs && vs[0]) links.push({ label: String(vs[0].title).replace(/\s+-\s+/g, ' \u2013 ').slice(0, 80) + ' \u2013 YouTube', url: vs[0].url })
  } catch (e) {}
  links.push({ label: 'See more on Google Images', url: 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(corp ? brandFull + ' office photos' : label) })
  const intro = corp ? 'Here are real photos of **' + brandFull + '** headquarters and offices.' : 'Here are photos of **' + cap(label) + '**.'
  const offer = corp ? 'Want to see more ' + brandShort + ' offices, the campus from above, or employee facilities too?' : 'Want more photos of any one of these?'
  const json = JSON.stringify({ sections, links, more: corp ? 'More real ' + brandShort + ' office photos:' : 'More photos and sources:' })
  return intro + '\n\n\x60\x60\x60photos\n' + json + '\n\x60\x60\x60\n\n' + offer
}
// IMGFIX-V2 (appended)
const _BADDOM = /(^|\.)(facebook|instagram|twitter|x|tiktok|youtube|pinterest|reddit|linkedin|fbcdn|tumblr|quora)\.(com|net)$|(shutterstock|istockphoto|alamy|dreamstime|123rf|depositphotos|gettyimages|vecteezy|freepik|pngtree)\./i
const _BADTXT = /(vlog|\breels?\b|#\w|\blogo\b|customer list|companies using|\bmeme\b|stock photo|\bpodcast\b)/i
const _NONLATIN = /[\u0400-\u04FF\u0600-\u06FF\u0900-\u0DFF\u0E00-\u0FFF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/
const _STRONG = /\b(offices?|headquarters?|hq|campus|workspace|workplace|lobby|interior|interiors|atrium|cafeteria|lounge|building|buildings|architecture|aerial|courtyard|rooftop|inside|exterior|facilities|tower)\b/i

function hit0(x, must, relaxed, ctx) {
  const dom = String(x.domain || '')
  const title = String(x.title || '')
  if (_BADDOM.test(dom) || _BADTXT.test(title)) return false
  if (/^[\x00-\x7F]*$/.test(String(must || '')) && _NONLATIN.test(title)) return false
  if (ctx && ctx.length && !relaxed && !x.fromArticle && !_STRONG.test(title)) return false
  return hit0_old(x, must, relaxed, ctx)
}

async function ytVideos(q) {
  const html = await getText('https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '&hl=en&gl=US', { 'User-Agent': BUA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'PREF=hl=en&gl=US; CONSENT=YES+1' }, 10000)
  if (!html) return []
  const out = []
  const seen = new Set()
  const re = /"videoRenderer":\{"videoId":"([\w-]{11})"[\s\S]*?"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/g
  let m
  while ((m = re.exec(html)) && out.length < 4) {
    if (seen.has(m[1])) continue
    seen.add(m[1])
    let t = m[2]
    try { t = JSON.parse('"' + m[2] + '"') } catch (e) {}
    if (_NONLATIN.test(t)) continue
    const th = 'https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg'
    out.push({ id: m[1], videoId: m[1], title: t, url: 'https://www.youtube.com/watch?v=' + m[1], link: 'https://www.youtube.com/watch?v=' + m[1], thumb: th, thumbnail: th, image: th, channel: '', source: 'YouTube', domain: 'youtube.com', ytLink: true })
  }
  return out
}

async function captionize(list, subject) {
  const key = process.env.GROQ_API_KEY
  if (!key || !list.length) return null
  const rows = list.slice(0, 20).map((x, i) => i + ': ' + String(x.title || '').replace(/\s+/g, ' ').slice(0, 110) + ' <' + (x.domain || '') + '>').join('\n')
  const sys = 'You label photos for a photo gallery. For each numbered photo (title and website given) reply with ONLY JSON: {"photos":[{"i":0,"caption":"2 to 5 word plain English caption such as Modern office workspace","where":"inside"}]}. where is inside for interior shots (workspace, lounge, cafeteria, lobby, meeting rooms), outside for exterior, campus, aerial or building shots, and skip if the title is clearly not a real photo of ' + subject + ' (logos, portraits of people, charts, news graphics, social posts, products). Captions must be English, no file names, no website names, no quotes.'
  for (const model of ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']) {
    try {
      const r = await Promise.race([fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify({ model, temperature: 0.2, max_tokens: 1400, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: sys }, { role: 'user', content: rows }] }) }), sleep(9000).then(() => null)])
      if (!r) continue
      const d = await r.json()
      const t = String((d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '')
      if (!r.ok || !t) { console.error('[img] caption ' + model + ' empty: ' + ((d && d.error && d.error.message) || r.status)); continue }
      const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1))
      const out = new Array(list.length).fill(null)
      for (const p of (j.photos || [])) {
        const i = Number(p.i)
        if (i >= 0 && i < out.length) out[i] = { caption: String(p.caption || '').replace(/["\u2018\u2019]/g, '').trim().slice(0, 50), where: ['inside', 'outside', 'skip'].indexOf(p.where) >= 0 ? p.where : 'outside' }
      }
      return out
    } catch (e) { console.error('[img] caption ' + model + ' failed: ' + e.message) }
  }
  return null
}

async function buildPhotoSections({ message, label, items, all }) {
  if (!all || all.length < 2) return null
  const cap = (s) => String(s || '').replace(/\b[a-z]/g, (c) => c.toUpperCase())
  const GEN = ['headquarters', 'headquarter', 'hq', 'office', 'offices', 'campus', 'building', 'buildings', 'interior', 'exterior', 'lobby', 'photo', 'photos', 'inside', 'outside', 'images', 'image', 'street', 'menlo', 'park']
  const corp = /\b(office|offices|headquarters|hq|campus)\b/i.test(String(message) + ' ' + items.map((x) => x.q).join(' '))
  const brandRaw = norm(items[0].must || items[0].q).split(' ').filter((w) => w.length > 1 && GEN.indexOf(w) < 0).slice(0, 2).join(' ')
  const BR = { meta: 'Meta Platforms', facebook: 'Meta Platforms', google: 'Google', apple: 'Apple', amazon: 'Amazon', microsoft: 'Microsoft', openai: 'OpenAI', anthropic: 'Anthropic' }
  const SH = { facebook: 'Meta', meta: 'Meta' }
  const brandShort = SH[brandRaw] || cap(brandRaw) || cap(label)
  const brandFull = BR[brandRaw] || brandShort
  const GOOD = /(gensler|archdaily|dezeen|designboom|architecturaldigest|wikimedia|wikipedia|businessinsider|cnbc|techcrunch|about\.meta|meta\.com|fb\.com|officelovin|curbed|sfgate|mercurynews|archinect|commercialobserver|bloomberg|reuters|forbes|wired|theverge|apnews|nbcnews|cnn|nytimes|wsj)/i
  const ranked = all.slice().sort((a, b) => (GOOD.test(b.domain || '') ? 1 : 0) - (GOOD.test(a.domain || '') ? 1 : 0))
  const cx = await captionize(ranked, corp ? brandFull + ' offices or buildings' : label)
  let pool = ranked.map((x, i) => ({ x, c: cx && cx[i] ? cx[i] : null }))
  if (cx) pool = pool.filter((p) => !p.c || p.c.where !== 'skip')
  if (pool.length < 2) return null
  const clean = (t) => String(t || '').replace(/^File:/i, '').replace(/\.(jpe?g|png|webp|gif|tiff?)$/i, '').replace(/_/g, ' ').replace(/\s+-\s+/g, ' \u2013 ').replace(/\s+/g, ' ').trim().slice(0, 60)
  const mk = (p) => ({ src: p.x.url, thumb: p.x.thumb || p.x.url, caption: (p.c && p.c.caption) || clean(p.x.title) || label, source: p.x.domain || p.x.source || '', page: p.x.page || p.x.url })
  const IN = /(inside|interior|lobby|workspace|lounge|cafeteria|kitchen|meeting|conference|desk|atrium|employee|break room|open plan)/i
  const isIn = (p) => (p.c ? p.c.where === 'inside' : IN.test(p.x.title || ''))
  const sections = []
  if (corp) {
    const ins = pool.filter(isIn)
    const outs = pool.filter((p) => !isIn(p))
    if (ins.length >= 2 && outs.length >= 2) {
      sections.push({ heading: brandShort + ' office \u2013 Inside photos', images: ins.slice(0, 6).map(mk) })
      sections.push({ heading: brandShort + ' headquarters \u2013 Outside photos', images: outs.slice(0, 6).map(mk) })
    } else {
      sections.push({ heading: brandShort + ' office and headquarters photos', images: pool.slice(0, 8).map(mk) })
    }
  } else {
    items.forEach((it) => {
      const g = pool.filter((p) => p.x.group === it.q).slice(0, 4)
      if (g.length) sections.push({ heading: cap(it.q), images: g.map(mk) })
    })
    if (!sections.length) sections.push({ heading: cap(label), images: pool.slice(0, 8).map(mk) })
  }
  const links = []
  const wp = all.find((x) => x.fromArticle && x.page)
  if (wp) {
    let t = ''
    try { t = decodeURIComponent(String(wp.page).split('/wiki/')[1] || '').replace(/_/g, ' ') } catch (e) {}
    links.push({ label: (t || brandFull) + ' \u2013 Wikipedia', url: wp.page })
  }
  links.push({ label: 'More ' + (corp ? brandShort + ' headquarters ' : cap(label) + ' ') + 'photos \u2013 Wikimedia Commons', url: 'https://commons.wikimedia.org/w/index.php?search=' + encodeURIComponent(corp ? brandFull + ' headquarters' : label) + '&ns6=1' })
  try {
    const vq = corp ? brandShort + ' headquarters office tour' : label + ' video'
    const vs = await Promise.race([ytVideos(vq), sleep(6000).then(() => [])])
    if (vs && vs[0]) links.push({ label: String(vs[0].title).replace(/\s+-\s+/g, ' \u2013 ').slice(0, 80) + ' \u2013 YouTube', url: vs[0].url })
  } catch (e) {}
  links.push({ label: 'See more on Google Images', url: 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(corp ? brandFull + ' office photos' : label) })
  const intro = corp ? 'Here are real photos of **' + brandFull + '** headquarters and offices.' : 'Here are photos of **' + cap(label) + '**.'
  const offer = corp ? 'Want to see more ' + brandShort + ' offices, the campus from above, or employee facilities too?' : 'Want more photos of any one of these?'
  const json = JSON.stringify({ sections, links, more: corp ? 'More real ' + brandShort + ' office photos:' : 'More photos and sources:' })
  return intro + '\n\n\x60\x60\x60photos\n' + json + '\n\x60\x60\x60\n\n' + offer
}

export { bing, wikiMedia, getJson, hit0 }