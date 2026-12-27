const SUB = ['porn','xxx','xvideo','xnxx','xhamster','redtube','youporn','spankbang','eporner','chaturbate','stripchat','livejasmin','bongacams','onlyfans','fansly','brazzers','hentai','rule34','nhentai','camwhores','nsfw','fapello','thothub','desitales','desimms','desisex','sexvideo','sextube','sexcam','sexchat','sexstor','sexmovie','freeporn','nudevideo','nudepic','camgirl','pornhub','tnaflix','drtuber','sunporno','nuvid','porntrex','hqporner','beeg','boobs','jerkmate','bhabhi','hotaunty']
const EXACT = ['cam4.com','tube8.com','e621.net','motherless.com','erome.com','sex.com']
const TEXT = /\b(porn\w*|xxx|nudes?|naked|nsfw|hentai|erotic\w*|milf|camgirls?|blowjob|onlyfans|fuck\w*|sexy|sex\s*(video|videos|tape|cam|chat|stor(y|ies)|movie|movies|scandal)|desi\s*(bhabhi|aunty|mms|sex|tales)|bhabhi\s*(sex|video)|hot\s+(girls?|aunty|bhabhi)|adult\s+(video|content|tube|site)s?)\b/i
const STOP = new Set(['the','and','for','with','what','who','how','are','was','this','that','from','about','into','your','you','can','does','best','latest','today','result','results','score','match','report','highlights','overview','details','facts','list','top','hold','roles','role','work','works','they','their','them','which','where','when','why','have','has','had','did','would','could','should','tell','give','show','know','many','much','some','any','more','most'])
const ENGINE = /^(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.brave\.com|brave\.com|search\.yahoo\.com|yahoo\.com|baidu\.com|yandex\.[a-z]+)$|\.google$/

function hostOf(input) {
  let h = String(input || '').toLowerCase()
  try { h = new URL(h).hostname } catch {}
  return h.replace(/^www\./, '')
}
export function isJunk(input = '') {
  const h = hostOf(input)
  if (SUB.some((s) => h.includes(s))) return true
  return EXACT.some((d) => h === d || h.endsWith('.' + d))
}
export function isSearchSite(input = '') { return ENGINE.test(hostOf(input)) }
export function isAdultQuery(q = '') { return TEXT.test(String(q)) }
export function isAdultResult(r = {}) {
  const url = r.url || r.link || r.href || ''
  const body = r.text || r.content || r.snippet || r.description || ''
  return isJunk(url) || TEXT.test(r.title || '') || TEXT.test(body)
}
export function onTopic(list, query) {
  const arr = Array.isArray(list) ? list : []
  const q = String(query || '')
  const wantsEngine = /\b(google|bing|duckduckgo|yahoo|brave|baidu|yandex)\b/i.test(q)
  let pool = wantsEngine ? arr : arr.filter((x) => !isSearchSite(x.url || x.link || ''))
  const toks = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w))
  const asciiQ = !/[^\x00-\x7F]/.test(q)
  if (asciiQ) {
    const latin = pool.filter((x) => {
      const t = String(x.title || '')
      if (!t) return true
      const bad = (t.match(/[^\x00-\x7F]/g) || []).length
      return bad / t.length <= 0.35
    })
    if (latin.length >= 2) pool = latin
  }
  const anchorTok = toks.slice().sort((a, b) => b.length - a.length)[0]; if (anchorTok) { const anch = pool.filter((x) => (((x.title || '') + ' ' + (x.text || x.content || x.snippet || '') + ' ' + (x.url || '')).toLowerCase()).includes(anchorTok)); if (anch.length >= 2) pool = anch } if (toks.length < 1) return pool
  const hit = (s) => toks.filter((t) => s.includes(t)).length
  const strict = pool.filter((x) => hit(((x.title || '') + ' ' + (x.url || '')).toLowerCase()) >= 1)
  if (strict.length >= 2) return strict
  const need = Math.max(1, Math.ceil(toks.length * 0.6))
  const loose = pool.filter((x) => hit(((x.title || '') + ' ' + (x.text || x.content || x.snippet || '') + ' ' + (x.url || '')).toLowerCase()) >= need)
  if (loose.length >= 2) return loose
  return strict.concat(loose.filter((x) => strict.indexOf(x) < 0))
}