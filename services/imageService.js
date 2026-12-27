// imageService.js
// Primary image source is now SearXNG (same self-hosted instance already
// used for web search in webSearchService.js) — categories=images.
// This is what was missing: the old version only used Wikimedia (title-match
// only, so it silently returned [] for most everyday queries) and Pexels
// (dead fallback with no API key set). SearXNG covers general queries
// properly with zero extra config beyond what's already running.
//
// IMPORTANT: SearXNG's "images" category must be enabled in
// searxng-docker/searxng/settings.yml, same place you already enabled
// `formats: [html, json]`. Under `search:` -> `categories:` (or via the
// engine list), make sure image-capable engines aren't disabled. If you
// get 0 results below even though general search works, this is the
// first thing to check.

import axios from 'axios'
axios.interceptors.request.use((cfg) => {
  try {
    const u = String((cfg.baseURL || '') + (cfg.url || ''))
    if (/wikimedia|wikipedia/i.test(u) && cfg.headers) {
      const UA = 'StoicUltra/1.0 (https://github.com/Rakesh051204)'
      if (typeof cfg.headers.set === 'function') cfg.headers.set('User-Agent', UA, false)
      else if (!cfg.headers['User-Agent']) cfg.headers['User-Agent'] = UA
    }
  } catch (e) {}
  return cfg
})

const SEARXNG_URL = (process.env.SEARXNG_URL || 'http://127.0.0.1:8080').replace('//localhost', '//127.0.0.1')
const DEFAULT_LIMIT = 20

// --- SearXNG image search (primary) ---
async function searchSearxngImages(query, limit = DEFAULT_LIMIT) {
  try {
    const { data } = await axios.get(`${SEARXNG_URL}/search`, {
      params: {
        q: query,
        format: 'json', safesearch: 2,
        categories: 'images',
      },
      timeout: 20000,
    })

    const results = data?.results || []
    if (!results.length) {
      console.warn(`⚠️ SearXNG returned 0 image results for "${query}" — check that the images category is enabled in settings.yml`)
      return []
    }

    return results
      .slice(0, limit)
      .map((r) => ({
        // SearXNG image results use img_src for the actual image and
        // url for the page it came from. Some engines put the direct
        // link in thumbnail_src instead if img_src is missing.
        url: String(r.img_src || r.thumbnail_src || '').replace(/^\/\//, 'https://'),
        source: r.engine || 'searxng',
        title: r.title || '',
        attribution: r.source || new URL(r.url || SEARXNG_URL).hostname,
        sourceUrl: r.url || '',
      }))
      .filter((img) => !!img.url && !/^data:/i.test(img.url) && !/\.svg(\?|$)/i.test(img.url) && !/cdn\.jsdelivr\.net|devicon|lucide|\/icons?\//i.test(img.url))
      .slice(0, limit)
  } catch (err) {
    console.error('SearXNG image search failed:', err.code || '', err.message || '', (err.errors || []).map((e) => e.code).join(','), err.response ? err.response.status : '')
    return []
  }
}

// --- Wikimedia Commons (secondary, good for people/places/science/animals) ---
async function searchWikimediaImages(query, limit = DEFAULT_LIMIT) {
  try {
    const url = 'https://commons.wikimedia.org/w/api.php'
    const { data } = await axios.get(url, {
      params: {
        action: 'query',
        generator: 'search',
        gsrsearch: `${query} filetype:bitmap`,
        gsrnamespace: 6,
        gsrlimit: Math.min(limit * 2, 50),
        prop: 'imageinfo',
        iiprop: 'url|extmetadata',
        format: 'json', safesearch: 2,
      },
      timeout: 20000,
    })
    const pages = data?.query?.pages
    if (!pages) return []
    const queryWords = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2)
    const mapped = Object.values(pages)
      .map((p) => {
        const info = p.imageinfo?.[0]
        if (!info) return null
        return {
          url: info.url,
          source: 'wikimedia',
          title: p.title.replace('File:', ''),
          attribution:
            info.extmetadata?.Artist?.value?.replace(/<[^>]+>/g, '') || 'Wikimedia Commons',
        }
      })
      .filter(Boolean)
    const relevant = mapped.filter((img) => {
      const titleLower = img.title.toLowerCase()
      return queryWords.some((w) => titleLower.includes(w))
    })
    return relevant.slice(0, limit)
  } catch (err) {
    console.error('Wikimedia image search failed:', err.message)
    return []
  }
}

/**
 * SearXNG first (covers general queries), Wikimedia tops up if SearXNG
 * comes up short. De-duped by URL.
 */
const IMG_FILLER = /\b(images?|photos?|pictures?|pics?|show|me|give|send|find|get|i|want|need|please|of|some|the|a|an)\b/gi
function cleanImageQuery(q) {
  const raw = String(q || '').trim()
  const c = raw.replace(IMG_FILLER, ' ').replace(/\s+/g, ' ').trim()
  return c.length >= 2 ? c : raw
}

export async function searchImages(query, limit = DEFAULT_LIMIT) {
  const raw = String(query || '').trim()
  const cleaned = cleanImageQuery(raw)
  const variants = [...new Set([cleaned, cleaned + ' photo', raw])].filter(Boolean)
  const _dd = await ddgImages(cleaned, limit); if (_dd.length >= 4) { console.log('DDG images: ' + _dd.length); return _dd.slice(0, limit) }
  let all = []
  for (const v of variants) {
    const r = await searchSearxngImages(v, limit * 3)
    console.log(`🖼️ SearXNG images for "${v}": ${r.length}`)
    all = all.concat(r)
    if (all.length >= limit) break
  }
  if (all.length < limit) {
    const w = await searchWikimediaImages(cleaned, limit - all.length)
    console.log(`🖼️ Wikimedia top-up images: ${w.length}`)
    all = all.concat(w)
  }
if (all.length < limit) { const b = await bingImages(cleaned, limit - all.length); console.log('Bing images: ' + b.length); all = all.concat(b) }
  const seen = new Set()
  return all.filter((img) => {
    if (!img.url || seen.has(img.url)) return false
    seen.add(img.url)
    return true
  }).slice(0, limit)
}
export { searchSearxngImages, searchWikimediaImages }

async function bingImages(q, limit) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), 9000)
  try {
    const r = await fetch('https://www.bing.com/images/async?q=' + encodeURIComponent(q) + '&first=0&count=' + Math.min(limit * 2, 35) + '&mmasync=1&adlt=strict', { signal: c.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.9' } })
    const html = await r.text()
    const out = []
    const re = /\sm="(\{[^"]+\})"/g
    let m
    while ((m = re.exec(html)) && out.length < limit) {
      try {
        const j = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'))
        if (j.murl && /^https?:/.test(j.murl)) out.push({ url: j.murl, title: String(j.t || '').replace(/<[^>]+>/g, '').replace(/&#39;/g, "'"), sourceUrl: j.purl || '' })
      } catch (e) {}
    }
    const _terms = String(q || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !/^(who|the|and|what|now|show|image|images|photo|photos|picture|pictures|give|can|you)$/.test(w))
    const _rel = out.filter((x) => !_terms.length || _terms.some((w) => (String(x.title || '') + ' ' + String(x.sourceUrl || '')).toLowerCase().includes(w)))
    return _rel
  } catch (e) { console.log('[img] bing failed: ' + e.message); return [] } finally { clearTimeout(t) }
}

async function ddgImages(q, limit) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), 10000)
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
  try {
    const e = encodeURIComponent(q)
    const p = await fetch('https://duckduckgo.com/?q=' + e + '&iax=images&ia=images', { signal: c.signal, headers: { 'User-Agent': UA } })
    const vm = (await p.text()).match(/vqd=["']?([\d-]+)/)
    if (!vm) return []
    const r = await fetch('https://duckduckgo.com/i.js?l=us-en&o=json&q=' + e + '&vqd=' + vm[1] + '&f=,,,,,&p=1', { signal: c.signal, headers: { 'User-Agent': UA, 'Referer': 'https://duckduckgo.com/', 'Accept': 'application/json' } })
    const j = JSON.parse(await r.text())
    const terms = String(q || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !/^(who|the|and|what|now|show|image|images|photo|photos|picture|pictures|give|can|you)$/.test(w))
    const need = Math.max(1, Math.ceil(terms.length / 2))
    const out = []
    for (const x of (j.results || [])) {
      if (!x.image || !/^https?:/.test(x.image) || /\.svg(\?|$)/i.test(x.image)) continue
      const hay = (String(x.title || '') + ' ' + String(x.url || '')).toLowerCase()
      const hit = terms.filter((w) => hay.includes(w)).length
      if (!terms.length || hit >= need) out.push({ url: x.image, title: String(x.title || ''), sourceUrl: x.url || '' })
      if (out.length >= limit) break
    }
    return out
  } catch (e) { console.log('[img] ddg failed: ' + e.message); return [] } finally { clearTimeout(t) }
}