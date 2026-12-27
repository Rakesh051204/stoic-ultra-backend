async function wget(u) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), 8000)
  try { const r = await fetch(u, { signal: c.signal, headers: { 'User-Agent': 'StoicUltra/1.0' } }); return await r.json() } catch (e) { return null } finally { clearTimeout(t) }
}

export const PERSON_Q_RE = /\b(family|family tree|familytree|wife|husband|spouse|kids|children|sister|brother|siblings|parents|father|mother|born|age|biography|bio|early life|education|academic|academics|achievement|achievements|records|degree|degrees|university|college|school|studied|graduated|career|awards|nationality|net worth|height|who is|who was)\b/i

const NOISE = /\b(family|tree|familytree|wife|husband|spouse|kids|children|sister|brother|siblings|parents|father|mother|born|age|biography|bio|early|life|education|who|is|was|the|of|his|her|s|about|tell|me|please|academic|academics|achievement|achievements|records|record|degree|degrees|university|college|school|studied|graduated|career|awards|nationality|net|worth|height|are|there|any|did|does|what|how|many|where|he|she)\b/gi

export async function personPage(query) {
  const core = String(query || '').replace(NOISE, ' ').replace(/[^a-zA-Z\s]/g, ' ').replace(/\s+/g, ' ').trim()
  if (core.split(' ').length < 2) return null
  const q = core.toLowerCase()
  const s = await wget('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(core) + '&srlimit=5&format=json')
  const hits = (s && s.query && s.query.search) || []
  for (const h of hits) {
    const words = h.title.replace(/\(.*?\)/g, ' ').toLowerCase().split(/\s+/).filter(Boolean)
    if (words.length < 2 || words.length > 4) continue
    if (!words.every((w) => q.includes(w))) continue
    const p = await wget('https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exchars=9000&redirects=1&titles=' + encodeURIComponent(h.title) + '&format=json&formatversion=2')
    const pg = p && p.query && p.query.pages && p.query.pages[0]
    const text = (pg && pg.extract) || ''
    if (text.length < 200) continue
    return { title: h.title, text, url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(h.title.replace(/ /g, '_')) }
  }
  return null
}