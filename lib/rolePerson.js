const STOP = /\b(who|whos|is|are|was|the|an?|of|at|now|currently|today|ceo|cto|cfo|coo|chief|executive|officer|founder|co|president|chairman|owner|tell|me|about|current|latest|new)\b/gi
const BAD = /^(Chief|Executive|Officer|Fortune|Google|Wikipedia|The|Cursor|Reuters|Bloomberg|Forbes|Yahoo|News)$/
const CLASS = (w) => w.split('').map((ch) => (/[a-z]/i.test(ch) ? '[' + ch.toLowerCase() + ch.toUpperCase() + ']' : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')

async function wget(u) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), 8000)
  try { const r = await fetch(u, { signal: c.signal, headers: { 'User-Agent': 'StoicUltra/1.0' } }); return await r.json() } catch (e) { return null } finally { clearTimeout(t) }
}

async function wikiRole(co) {
  const s = await wget('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(co + ' company') + '&srlimit=5&format=json')
  const hits = (s && s.query && s.query.search) || []
  for (const h of hits) {
    const p = await wget('https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=' + encodeURIComponent(h.title) + '&format=json&formatversion=2')
    const pg = p && p.query && p.query.pages && p.query.pages[0]
    const txt = (pg && pg.revisions && pg.revisions[0] && pg.revisions[0].slots && pg.revisions[0].slots.main && pg.revisions[0].slots.main.content) || ''
    const m = txt.match(/key_people\s*=\s*([\s\S]*?)\n\s*\|/i)
    if (!m) continue
    const line = m[1].replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\{\{\s*(?:plainlist|unbulleted list|ubl|flatlist|hlist|bulleted list)\s*\|?/gi, ' ').replace(/[{}|*]/g, ' ').replace(/\s+/g, ' ')
    const mm = line.match(/([A-Z][a-z]+(?:\s[A-Z][a-z]+){1,2})\s*\(\s*(?:co-?founder and\s+)?(?:CEO|chief executive)/i) || line.match(/(?:CEO|chief executive)[^A-Za-z]{0,20}([A-Z][a-z]+(?:\s[A-Z][a-z]+){1,2})/)
    if (mm) return { name: mm[1], url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(h.title.replace(/ /g, '_')) }
  }
  return null
}

export function companyOf(query) {
  return String(query || '').replace(STOP, ' ').replace(/[^a-zA-Z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean)[0] || ''
}

export async function findRolePerson(query, sources) {
  const co = companyOf(query)
  if (co.length < 3) return null
  const c0 = CLASS(co)
  const NAME = '([A-Z][a-z]{2,}(?:\\s[A-Z][a-z]{2,}){1,2})'
  const ROLE = '(?:CEO|[Cc]hief [Ee]xecutive(?: [Oo]fficer)?)'
  const FILL1 = "(?:['\u2019]s)?\\s+(?:(?:co-?founder|founder|and|the|its|new|current)\\s+){0,4}"
  const rxs = [
    new RegExp('\\b' + c0 + '\\b' + FILL1 + ROLE + '\\b,?\\s+' + NAME, 'g'),
    new RegExp(NAME + ',?\\s+(?:the\\s+)?(?:(?:co-?founder|founder|and|new|current)\\s+){0,3}' + ROLE + '\\s+(?:of|at)\\s+' + c0 + '\\b', 'g'),
  ]
  const cnt = {}
  const from = {}
  for (const s of sources || []) {
    const tx = String(s.title || '') + ' ' + String(s.content || '').slice(0, 6000)
    for (const rx of rxs) {
      rx.lastIndex = 0
      let m
      while ((m = rx.exec(tx))) {
        const nm = m[1].trim()
        if (nm.split(' ').some((w) => BAD.test(w)) || nm.toLowerCase().includes(co.toLowerCase())) continue
        cnt[nm] = (cnt[nm] || 0) + 1
        if (!from[nm]) from[nm] = s
      }
    }
  }
  const best = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0]
  if (best) { const s0 = from[best] || {}; return { name: best, company: co, via: 'sources', url: s0.url || '', domain: s0.domain || '', favicon: s0.favicon || '' } }
  const w = await wikiRole(co)
  return w ? { name: w.name, company: co, via: 'wikipedia', url: w.url, domain: 'en.wikipedia.org', favicon: 'https://www.google.com/s2/favicons?domain=en.wikipedia.org&sz=64' } : null
}