import { snapPage } from './liveBrowser.js'
import { isJunk, isAdultResult, isAdultQuery, onTopic } from './junkFilter.js'
import { search, extractPageText } from '../services/webSearchService.js'

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const BAD = /porn|xxx|xvideos|xnxx|redtube|onlyfans|hentai|escort|casino|betting/i
function isHome(u) { try { const p = new URL(u).pathname; return p === '/' || p === '' } catch (e) { return false } }

export function isResearchRequest(message) {
  return /^\s*\/?(please\s+)?(deep[\s-]*)?research\b/i.test(String(message || ''))
}

function today() { return new Date().toISOString().slice(0, 10) }
function tidy(t, n) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, n) }
function pace(ms) { return new Promise(function (r) { setTimeout(r, ms) }) }

async function llm(system, user, max, ms) {
  const key = process.env.GROQ_API_KEY
  if (!key) return ''
  const models = [process.env.RESEARCH_MODEL || 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b']
  for (const model of models) {
    const ctl = new AbortController()
    const t = setTimeout(function () { ctl.abort() }, ms || 60000)
    try {
      const r = await fetch(GROQ_URL, {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ model: model, temperature: 0.3, max_tokens: max, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] })
      })
      const j = await r.json().catch(function () { return {} })
      if (!r.ok) { console.log('[research] llm ' + model + ' status=' + r.status); continue }
      const c = j.choices && j.choices[0]
      const text = String((c && c.message && c.message.content) || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
      if (text) return text
    } catch (e) {
      console.log('[research] llm ' + model + ' ' + (e && e.name))
    } finally {
      clearTimeout(t)
    }
  }
  return ''
}

function parseList(t) {
  const m = String(t || '').match(/\[[\s\S]*?\]/)
  if (!m) return []
  try {
    const a = JSON.parse(m[0])
    return Array.isArray(a) ? a.map(function (x) { return String(x).trim() }).filter(Boolean) : []
  } catch (e) { return [] }
}

async function findHits(q, n) {
  try {
    const r = await search(q, { maxResults: n })
    const arr = Array.isArray(r) ? r : ((r && (r.results || r.sources)) || [])
    return onTopic(arr.map(function (x) {
      return { title: tidy(x.title || x.url || '', 120), url: String(x.url || x.link || ''), text: tidy(x.content || x.snippet || x.text || '', 600) }
    }).filter(function (x) { return /^https?:\/\//.test(x.url) && !BAD.test(x.url + ' ' + x.title + ' ' + x.text) && !isHome(x.url) && !isJunk(x.url) && !isAdultResult(x) }), q)
  } catch (e) {
    console.log('[research] search failed: ' + (e && e.message))
    return []
  }
}

async function readPage(h) {
  let page = ''
  try {
    const r = await extractPageText(h.url, 9000)
    page = typeof r === 'string' ? r : ((r && (r.text || r.content)) || '')
  } catch (e) {}
  page = tidy(page, 1800)
  const text = page.length > 200 ? page : tidy(h.text, 900)
  return { title: h.title, url: h.url, text: text }
}

function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, '') } catch (e) { return u } }

async function out(send, text) {
  text = String(text).replace(/[\u200B-\u200D\uFEFF]/g, '')
  for (let i = 0; i < text.length; i += 60) {
    send('token', { text: text.slice(i, i + 60) })
    await pace(8)
  }
}

function jsonArr(t) {
  try {
    const s = String(t || '')
    const a = s.indexOf('['), b = s.lastIndexOf(']')
    if (a < 0 || b < a) return []
    const v = JSON.parse(s.slice(a, b + 1))
    return Array.isArray(v) ? v : []
  } catch (e) { return [] }
}

async function runEmailMode(send, topic) {
  const BADMAIL = /\.(png|jpe?g|gif|svg|webp|css|js)$|example\.|sentry|wixpress|domain\.com|yourname|your@|@2x|noreply|no-reply/i
  const SKIPHOST = /(^|\.)(wikipedia|linkedin|facebook|instagram|twitter|youtube|reddit|crunchbase|glassdoor|indeed|thehub|wellfound|medium|trustedcofounder|dealroom|tracxn|f6s|startupblink|seedtable|builtin|forbes|techcrunch|eu-startups|google|bing|github|yahoo|wikidata)\./i
  send('thinking', { text: 'Finding AI startups' })
  const plan = await llm('You plan web research. Today is ' + today() + '. Reply with ONLY a JSON array of 3 web search queries (4 to 8 words each) that find LISTS of AI startups in the country or region the user asks about, for example top AI startups Finland 2026. If the user names no country, use Finland. Do not mention emails in the queries. No other text.', topic, 600, 30000)
  let qs = parseList(plan).slice(0, 3)
  if (!qs.length) qs = ['top AI startups Finland 2026', 'Finnish AI companies list 2026']
  console.log('[email-find] queries: ' + JSON.stringify(qs)); sayQueries(send, qs)
  const lists = await Promise.all(qs.map(function (q) { return findHits(q, 5) }))
  const picked = []
  const seenU = new Set()
  for (let r = 0; r < 5; r++) {
    for (const l of lists) {
      const h = l[r]
      if (h && !seenU.has(h.url) && picked.length < 6) { seenU.add(h.url); picked.push(h) }
    }
  }
  sayFound(send, picked); send('thinking', { text: 'Reading ' + picked.length + ' list pages' })
  const pages = (await Promise.all(picked.map(async function (h) {
    let txt = ''
    try { txt = String(await extractPageText(h.url, 9000) || '') } catch (e) {}
    return { title: h.title, url: h.url, text: tidy(txt.length > 200 ? txt : h.text, 3500) }
  }))).filter(function (s) { return s.text.length > 80 })
  if (!pages.length) { await out(send, 'I could not read any list pages. Please try again in a minute.'); return { ok: false } }
  const digest = pages.map(function (s, i) { return '[' + (i + 1) + '] ' + s.title + '\n' + s.text }).join('\n\n')
  send('thinking', { text: 'Picking companies' })
  const raw = await llm('You extract company names from web pages. Reply with ONLY a JSON array of up to 12 objects like {"name":"Company","domain":"company.com"}. Include only AI or tech startups based in the country the user asked about. Use only names that appear in the text. Give the domain only if it appears in the text, otherwise use an empty string. No other text.', 'Request: ' + topic + '\n\nPages:\n' + digest, 4000, 60000)
  console.log('[email-find] raw: ' + String(raw).slice(0, 300))
  const seenName = new Set()
  const comps = jsonArr(raw).map(function (c) {
    return { name: String((c && c.name) || '').trim(), domain: String((c && c.domain) || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[\/?#].*$/, '') }
  }).filter(function (c) {
    const k = c.name.toLowerCase()
    if (!c.name || seenName.has(k)) return false
    seenName.add(k)
    return true
  }).slice(0, 12)
  console.log('[email-find] companies: ' + JSON.stringify(comps.map(function (c) { return c.name })))
  if (!comps.length) { await out(send, 'I read ' + pages.length + ' pages but could not pick out company names. Try naming a country, for example: find ai startups in Finland hr email.'); return { ok: false } }

  async function siteFor(c) {
    if (c.domain) return c.domain
    const tok = c.name.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (tok.length < 3) return ''
    try {
      const r = await search(c.name + ' official website', { maxResults: 6, extractFullText: false })
      for (const h of ((r && r.results) || [])) {
        const ho = hostOf(h.url)
        if (!SKIPHOST.test(ho) && ho.replace(/[^a-z0-9]/g, '').includes(tok.slice(0, 6))) return ho
      }
    } catch (e) {}
    return ''
  }

  const rows = []
  const seenMail = new Set()
  const checked = []; const siteSrc = []
  let idx = 0
  async function worker() {
    while (idx < comps.length) {
      const c = comps[idx++]
      send('thinking', { text: 'Checking ' + c.name + ' (' + idx + ' of ' + comps.length + ')' })
      const host = await siteFor(c)
      if (!host) { checked.push(c.name + ' (website not found)'); continue }
      checked.push(c.name + ' (' + host + ')'); const _ss = { title: c.name, url: 'https://' + host + '/contact', domain: host, snippet: 'Checking contact and careers pages' }; siteSrc.push(_ss); send('thinking', { text: 'Reading ' + host, sources: [_ss] })
      const paths = ['/contact', '/careers', '/']
      let hit = 0
      for (let i = 0; i < paths.length; i++) {
        if (i === 2 && hit) break
        const url = 'https://' + host + paths[i]
        let txt = ''
        try { txt = String(await extractPageText(url, 12000) || '') } catch (e) {}
        const found = txt.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g) || []
        for (const rawm of found) {
          const e = rawm.toLowerCase().replace(/[.,;:]+$/, '')
          if (BADMAIL.test(e) || seenMail.has(e)) continue
          const ed = e.split('@')[1]
          if (!(ed === host || ed.endsWith('.' + host) || host.endsWith('.' + ed))) continue
          seenMail.add(e)
          hit++
          const lp = e.split('@')[0]
          const type = /^(hr|people|talent|recruit|recruiting|recruitment|careers?|jobs?|hiring)([._-]|$)/.test(lp) ? 'HR / careers' : /^(ceo|founders?)([._-]|$)/.test(lp) ? 'CEO / founder' : 'general'
          rows.push('| ' + c.name + ' (' + host + ') | ' + e + ' | ' + type + ' | [source](' + url + ') |')
        }
        await pace(300)
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  send('sources', { sources: siteSrc }); const checkedList = checked.map(function (x, i) { return (i + 1) + '. ' + x }).join('\n')
  if (rows.length) await out(send, 'Emails found on each company\'s own contact or careers page. Each row links to its source. Check one before you send.\n\n| Company site | Email | Type | Source |\n|---|---|---|---|\n' + rows.slice(0, 60).join('\n'))
  else await out(send, 'I checked ' + checked.length + ' company sites but none showed a public email on their contact or careers pages. Many use contact forms. Companies checked:\n\n' + checkedList)
  return { ok: true }
}
function liveSrc(list) {
  return (list || []).map(function (s) {
    return { title: s.title || hostOf(s.url), url: s.url, domain: hostOf(s.url), snippet: tidy(s.text || s.snippet || '', 160) }
  }).filter(function (s) { return s.url })
}
function sayQueries(send, qs) { for (const q of (qs || [])) send('thinking', { text: 'Searching: ' + q }) }
function sayFound(send, list) {
  const src = liveSrc(list)
  if (src.length) send('thinking', { text: 'Found ' + src.length + ' sources: ' + src.slice(0, 3).map(function (s) { return s.domain }).join(', '), sources: src })
}
function jmJson(t) {
  try {
    const s = String(t || '')
    const a = s.indexOf('['), b = s.lastIndexOf(']')
    if (a < 0 || b < a) return []
    const v = JSON.parse(s.slice(a, b + 1))
    return Array.isArray(v) ? v : []
  } catch (e) { return [] }
}

function jmSrc(list) {
  return (list || []).map(function (s) {
    return { title: s.title || hostOf(s.url), url: s.url, domain: hostOf(s.url), snippet: tidy(s.text || s.snippet || '', 160) }
  }).filter(function (s) { return s.url })
}

function jmCell(s) { return String(s || '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim() }

export async function runJobMail(opts) {
  const send = opts.send
  const resume = String(opts.resumeText || '').replace(/\s+/g, ' ').slice(0, 3500)
  const ask = tidy(String(opts.message || ''), 300)
  const BADMAIL = /\.(png|jpe?g|gif|svg|webp|css|js)$|example\.|sentry|wixpress|domain\.com|yourname|your@|@2x|noreply|no-reply|privacy|dpo@|abuse@/i
  const SKIPHOST = /(^|\.)(linkedin|indeed|glassdoor|facebook|instagram|twitter|youtube|reddit|quora|wikipedia|pinterest|tiktok)\./i
  send('sources', { sources: [] })
  send('images', { images: [] })
  try {
    send('thinking', { text: 'Reading your resume' })
    const plan = await llm('You plan a job search. Today is ' + today() + '. From the resume and the request, reply with ONLY a JSON array of 5 web search queries (5 to 9 words each) that find real job openings or careers pages for roles that fit this resume, entry level or junior, in English-speaking or English-friendly countries abroad. If the request names countries use them, otherwise spread the queries over Ireland, Netherlands, Germany, Finland, Canada and the UK. Each query must contain a role, a country and the word apply or careers. No other text.', 'Request: ' + ask + '\n\nResume:\n' + resume, 1500, 60000)
    let qs = parseList(plan).slice(0, 5)
    if (!qs.length) qs = ['junior machine learning engineer jobs Ireland apply', 'junior data scientist careers Netherlands apply', 'entry level AI engineer jobs Germany apply']
    console.log('[jobmail] queries: ' + JSON.stringify(qs))
    for (const q of qs) send('thinking', { text: 'Searching: ' + q })
    const lists = await Promise.all(qs.map(function (q) { return findHits(q, 6) }))
    const picked = []
    const seenU = new Set()
    const hc = {}
    for (let n = 0; n < 6; n++) {
      for (const l of lists) {
        const h = l[n]
        if (!h) continue
        const k = h.url.replace(/[#?].*$/, '').replace(/\/$/, '')
        const ho = hostOf(h.url)
        if (seenU.has(k) || SKIPHOST.test(ho) || (hc[ho] || 0) >= 2 || picked.length >= 10) continue
        seenU.add(k)
        hc[ho] = (hc[ho] || 0) + 1
        picked.push(h)
      }
    }
    if (!picked.length) { await out(send, 'I could not find job pages right now. Please try again in a minute.'); return { ok: false } }
    send('thinking', { text: 'Found ' + picked.length + ' sources: ' + picked.slice(0, 3).map(function (h) { return hostOf(h.url) }).join(', '), sources: jmSrc(picked) })
    send('thinking', { text: 'Reading ' + picked.length + ' job pages' })
    const pages = (await Promise.all(picked.map(async function (h) {
      let txt = ''
      try { txt = String(await extractPageText(h.url, 12000) || '') } catch (e) {}
      return { title: h.title, url: h.url, text: txt.length > 200 ? txt.slice(0, 6000) : String(h.text || '') }
    }))).filter(function (p) { return p.text.length > 80 })
    if (!pages.length) { await out(send, 'I found pages but could not read any of them. Please try again.'); return { ok: false } }
    const items = pages.map(function (p, idx) {
      const found = (p.text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g) || [])
        .map(function (e) { return e.toLowerCase().replace(/[.,;:]+$/, '') })
        .filter(function (e, j, a) { return !BADMAIL.test(e) && a.indexOf(e) === j })
        .slice(0, 5)
      return { n: idx + 1, title: p.title, url: p.url, host: hostOf(p.url), emails: found, text: p.text }
    })
    send('sources', { sources: jmSrc(items) })
    send('thinking', { text: 'Matching openings to your resume' })
    const digest = items.map(function (it) {
      return '[' + it.n + '] ' + it.title + ' (' + it.host + ') emails: ' + (it.emails.join(', ') || 'none') + '\n' + it.text.replace(/\s+/g, ' ').slice(0, 700)
    }).join('\n\n')
    const raw = await llm('You match jobs to a resume. Reply with ONLY a JSON array of up to 12 objects like {"page":1,"company":"","role":"","country":"","email":"","match":4,"why":""}. Include a page only if it is a real job opening or a company careers page for a role that fits the resume. company, role and country must come from the page text. email must be exactly one of the emails listed for that page, or empty if none fits. match is 1 to 5 for how well the resume fits the role. why is under 12 words. No other text.', 'Resume:\n' + resume.slice(0, 1500) + '\n\nPages:\n' + digest, 3500, 60000)
    const rows = []
    for (const r of jmJson(raw)) {
      const it = items[(parseInt(r && r.page, 10) || 0) - 1]
      if (!it) continue
      const em = String((r && r.email) || '').toLowerCase().trim()
      rows.push({
        company: jmCell(r.company || it.host).slice(0, 40),
        role: jmCell(r.role || 'See page').slice(0, 60),
        country: jmCell(r.country || '').slice(0, 30),
        email: it.emails.indexOf(em) >= 0 ? em : '',
        m: Math.max(1, Math.min(5, parseInt(r.match, 10) || 3)),
        url: it.url
      })
    }
    rows.sort(function (a, b) { return (b.email ? 1 : 0) - (a.email ? 1 : 0) || b.m - a.m })
    const list = items.map(function (it, idx) { return (idx + 1) + '. [' + jmCell(it.title).slice(0, 90) + '](' + it.url + ')' }).join('\n\n')
    if (!rows.length) {
      await out(send, 'I read ' + items.length + ' pages but none was a clear opening that fits your resume. Pages I checked:\n\n' + list)
      return { ok: true }
    }
    const withMail = rows.filter(function (r) { return r.email }).length
    const table = rows.slice(0, 12).map(function (r) {
      return '| ' + r.company + ' | ' + r.role + ' | ' + r.country + ' | ' + (r.email || 'no public email, use the link') + ' | ' + '\u2605'.repeat(r.m) + ' | [open](' + r.url + ') |'
    }).join('\n')
    const note = withMail ? 'Emails are copied from the job or careers page itself. Confirm on the page before you send.' : 'None of these pages showed a public application email, so use the links to apply.'
    await out(send, 'Openings that fit your resume. ' + note + '\n\n| Company | Role | Country | Direct email | Match | Source |\n|---|---|---|---|---|---|\n' + table)
    return { ok: true }
  } catch (e) {
    console.error('[jobmail] error:', e && e.stack ? e.stack : e)
    try { await out(send, 'Job search hit a problem: ' + (e && e.message) + '. Please try again.') } catch (_e) {}
    return { ok: false }
  }
}
export async function runResearch(opts) {
  const send = opts.send
  const topic = tidy(String(opts.message || '').replace(/^\s*\/?(please\s+)?(deep[\s-]*)?research(\s+(on|about|into|for))?\s*[:\-]?\s*/i, ''), 400)
  send('sources', { sources: [] })
  send('images', { images: [] })
  try {
    if (!topic) { await out(send, 'Tell me what to research, for example: research how solid-state batteries work.'); return { ok: false } }

    if (isAdultQuery(topic)) { await out(send, 'I can not search for or build that. Stoic does not search adult content.'); return { ok: false } }
    if (opts && opts.mode === 'emails') { return await runEmailMode(send, topic) }
    send('thinking', { text: 'Planning the research' })
    const plan = await llm('You plan web research. Today is ' + today() + '. Reply with ONLY a JSON array of 3 to 5 short, specific web search queries (4 to 9 words each) that together cover the question from different angles. Keep compound terms intact (for example solid-state batteries) and add one disambiguating word such as battery, technology or science to each query so results stay on topic. Make every query specific enough to return articles, reports, statistics or listings rather than home pages, and include the country, the year 2026 or the kind of document wanted (report, statistics, salary survey, job listings) when relevant. No other text.', topic, 1200, 30000)
    let queries = parseList(plan).slice(0, 5)
    if (!queries.length) queries = [topic]
    console.log('[research] queries: ' + JSON.stringify(queries)); sayQueries(send, queries)

    const seen = new Set()
    const hosts = {}
    async function gather(qs, n) {
      let lists = await Promise.all(qs.map(function (q) { return findHits(q, 5) }))
      if (!lists.some(function (l) { return l.length })) { console.log('[research] no hits, retrying once'); await pace(2500); lists = await Promise.all(qs.map(function (q) { return findHits(q, 5) })) }
      console.log('[research] hits per query: ' + lists.map(function (l) { return l.length }).join(','))
      const chosen = []
      let more = true
      for (let round = 0; round < 5 && more; round++) {
        more = false
        for (const l of lists) {
          const h = l[round]
          if (!h) continue
          more = true
          const k = h.url.replace(/[#?].*$/, '').replace(/\/$/, '')
          if (seen.has(k)) continue
          const host = hostOf(h.url)
          if (isJunk(h.url) || (hosts[host] || 0) >= 2) continue
          if (chosen.length >= n) continue
          seen.add(k)
          hosts[host] = (hosts[host] || 0) + 1
          chosen.push(h)
        }
      }
      return chosen
    }

    send('thinking', { text: 'Searching the web (' + queries.length + ' searches)' })
    const first = await gather(queries, 7); sayFound(send, first)
    if (!first.length) { console.log('[research] no hits after filtering'); await out(send, 'I could not find any web results right now. Check that your search service (SearXNG) is running, then try again.'); return { ok: false } }

    send('thinking', { text: 'Reading ' + first.length + ' pages' })
    let sources = (await Promise.all(first.map(async function (h) { const pg = await readPage(h); let shot = ''; if (first.indexOf(h) < 4) { try { const sn = await Promise.race([snapPage(h.url, { shots: 1 }), new Promise((r) => setTimeout(() => r(null), 9000))]); shot = (sn && sn.frames && sn.frames[0]) || '' } catch (e) {} } send('thinking', { text: 'Read ' + hostOf(h.url), sources: [{ title: h.title, url: h.url, domain: hostOf(h.url), shot: shot }] }); return pg }))).filter(function (s) { return s.text.length > 80 })
    if (!sources.length) { await out(send, 'I found pages but could not read any of them. Please try again.'); return { ok: false } }

    const digest = sources.map(function (s, i) { return '[' + (i + 1) + '] ' + s.title + ': ' + s.text.slice(0, 250) }).join('\n')
    const gap = await llm('You check research for gaps. Today is ' + today() + '. Reply with ONLY a JSON array of 0 to 2 extra web search queries for important missing information, or [] if the sources already cover the question.', 'Question: ' + topic + '\nSources so far:\n' + digest, 800, 30000)
    const extra = parseList(gap).slice(0, 2)
    if (extra.length) {
      send('thinking', { text: 'Checking for gaps (' + extra.length + ' more searches)' }); sayQueries(send, extra)
      const more = await gather(extra, 3); sayFound(send, more)
      if (more.length) {
        const added = (await Promise.all(more.map(readPage))).filter(function (s) { return s.text.length > 80 })
        sources = sources.concat(added)
      }
    }

    send('thinking', { text: 'Picking the best sources' })
    const pick = await llm('You filter research sources. Reply with ONLY a JSON array of the numbers of the sources that are clearly about the question and useful for answering it. Exclude adult content, spam, login pages, company home pages, generic dictionary or encyclopedia entries for a single common word, and any page that does not help answer the question.', 'Question: ' + topic + '\nSources:\n' + sources.map(function (s, i) { return (i + 1) + '. ' + s.title + ' (' + hostOf(s.url) + '): ' + s.text.slice(0, 160) }).join('\n'), 500, 30000)
    const keep = Array.from(new Set(parseList(pick).map(function (x) { return parseInt(x, 10) }).filter(function (n) { return n >= 1 && n <= sources.length })))
    console.log('[research] picker kept: ' + JSON.stringify(keep) + ' of ' + sources.length)
    if (keep.length >= 1) sources = keep.map(function (n) { return sources[n - 1] })
    if (opts && opts.mode === 'emails') {
      const BADMAIL = /\.(png|jpe?g|gif|svg|webp|css|js)$|example\.|sentry|wixpress|domain\.com|yourname|your@|@2x/i
      const rows = []
      const seenMail = new Set()
      for (const s of sources) {
        const found = String(s.text || '').match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g) || []
        for (const raw of found) {
          const e = raw.toLowerCase().replace(/[.,;:]+$/, '')
          if (BADMAIL.test(e) || seenMail.has(e)) continue
          seenMail.add(e)
          const lp = e.split('@')[0]
          const type = /^(hr|people|talent|recruit|recruiting|recruitment|careers?|jobs?|hiring)([._-]|$)/.test(lp) ? 'HR / careers' : /^(ceo|founders?)([._-]|$)/.test(lp) ? 'CEO / founder' : 'general'
          rows.push('| ' + hostOf(s.url) + ' | ' + e + ' | ' + type + ' | [source](' + s.url + ') |')
        }
      }
      const srcList = sources.map(function (s, i) { return (i + 1) + '. [' + s.title.replace(/[\[\]]/g, '') + '](' + s.url + ')' }).join('\n\n')
      if (rows.length) await out(send, 'Emails found on the pages I read. Each row links to its source. Check one before you send.\n\n| Company site | Email | Type | Source |\n|---|---|---|---|\n' + rows.slice(0, 60).join('\n'))
      else await out(send, 'I read ' + sources.length + ' pages but none showed a public email address. Many companies hide emails behind contact forms. These are the pages I checked:\n\n' + srcList)
      return { ok: true }
    }
    send('sources', { sources: liveSrc(sources) }); send('thinking', { text: 'Writing the report' })
    const ctx = sources.map(function (s, i) { return '[' + (i + 1) + '] ' + s.title + ' (' + s.url + ')\n' + s.text }).join('\n\n')
    const sys = 'You are a careful research analyst. Today is ' + today() + '. Write a clear research report answering the question using ONLY the numbered sources. Start with a 2 to 3 sentence direct answer. Then 3 to 5 short sections with ## headings and the key facts, citing sources like [1] or [2][3] right after the claims they support. If sources conflict or are thin on something, say so plainly. Do not invent facts, numbers or URLs, and do not add a sources list, it is added automatically. Keep it under 700 words.'
    const report = await llm(sys, 'Question: ' + topic + '\n\nSources:\n' + ctx, 3500, 90000)
    const list = sources.map(function (s, i) { return (i + 1) + '. [' + s.title.replace(/[\[\]]/g, '') + '](' + s.url + ')' }).join('\n\n')
    if (!report) {
      await out(send, 'I found sources but the writing model did not answer (it may be rate limited). Try again in a minute. Sources I found:\n\n' + list)
      return { ok: false }
    }
    await out(send, report)
    return { ok: true }
  } catch (e) {
    console.error('[research] error:', e && e.stack ? e.stack : e)
    try { await out(send, 'Research hit a problem: ' + (e && e.message) + '. Please try again.') } catch (_e) {}
    return { ok: false }
  }
}