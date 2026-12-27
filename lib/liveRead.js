import { snapPage } from './liveBrowser.js'

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch (e) { return '' } }
const _STOP = new Set(['video','videos','want','small','short','give','show','tell','about','please','with','that','this','from','have','what','when','where','which','their','they','them','there','your','overview','details','facts','latest','best','some','make','need','find','more','photos','images','pictures'])
function relevantTo(query) {
  const terms = String(query || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !_STOP.has(w))
  if (!terms.length) return () => true
  const need = Math.max(1, Math.ceil(terms.length * 0.5))
  return (s) => {
    const h = (String(s.title || '') + ' ' + String(s.content || '') + ' ' + String(s.snippet || '') + ' ' + String(s.url || '')).toLowerCase()
    return terms.filter((w) => h.includes(w.replace(/s$/, ''))).length >= need
  }
}

export async function readLive(send, sources, n = 3, query = '') {
  const list = (Array.isArray(sources) ? sources : []).filter((s) => s && /^https?:/i.test(s.url || '')).filter(relevantTo(query)).slice(0, n)
  await Promise.all(list.map(async (s) => {
    let shot = ''
    let more = []
    let text = ''
    try {
      const sn = await Promise.race([snapPage(s.url, { shots: 3 }), new Promise((r) => setTimeout(() => r(null), 17000))])
      shot = (sn && sn.frames && sn.frames[0]) || ''
      text = (sn && sn.text) || ''
      more = (sn && sn.frames && sn.frames.length > 1) ? sn.frames.slice(1) : []
    } catch (e) {}
    try { send('thinking', { text: 'Read ' + hostOf(s.url), sources: [{ title: s.title || '', url: s.url, domain: hostOf(s.url), shot: shot, more: more, snippet: text }] }) } catch (e) {}
  }))
}