import { randomUUID } from 'crypto'
import { readFileSync } from 'fs'
import { searchJobs } from './jobsService.js'

const GH = { anthropic: 'Anthropic', databricks: 'Databricks', stripe: 'Stripe', cloudflare: 'Cloudflare', datadog: 'Datadog', figma: 'Figma', mongodb: 'MongoDB', elastic: 'Elastic', gitlab: 'GitLab', asana: 'Asana', discord: 'Discord', reddit: 'Reddit', pinterest: 'Pinterest', airbnb: 'Airbnb', coinbase: 'Coinbase', twilio: 'Twilio', instacart: 'Instacart', robinhood: 'Robinhood', celonis: 'Celonis', getyourguide: 'GetYourGuide', contentful: 'Contentful', taxfix: 'Taxfix', mollie: 'Mollie' }
const LV = { palantir: 'Palantir', plaid: 'Plaid', mistral: 'Mistral AI', whoop: 'WHOOP' }

const PLACES = {
  finland: /finland|helsinki|espoo|tampere|oulu/i,
  germany: /germany|berlin|munich|hamburg|frankfurt|cologne/i,
  uk: /united kingdom|\buk\b|london|england|scotland|manchester|edinburgh/i,
  usa: /united states|\busa\b|\bus\b|new york|san francisco|seattle|austin|boston|california/i,
  canada: /canada|toronto|vancouver|montreal/i,
  singapore: /singapore/i,
  australia: /australia|sydney|melbourne/i,
  netherlands: /netherlands|amsterdam|rotterdam/i,
  ireland: /ireland|dublin/i,
  france: /france|paris/i,
  sweden: /sweden|stockholm/i,
  switzerland: /switzerland|zurich/i,
  uae: /uae|dubai|emirates/i,
  europe: /europe|emea|germany|netherlands|ireland|france|sweden|finland|spain|poland|portugal|london|berlin|amsterdam|dublin|paris/i,
}
const ALIAS = { usa: /\b(usa|us|america|united states)\b/i, uk: /\b(uk|britain|united kingdom|england)\b/i }
const INDIA = /india|bengaluru|bangalore|hyderabad|mumbai|chennai|pune|delhi|gurgaon|gurugram|noida|kolkata/i
const SENIOR = /\b(senior|sr\.?|staff|principal|lead|director|head|vp|manager|architect)\b/i
const NON_ENG = /\b(account|sales|recruit\w*|marketing|counsel|legal|attorney|paralegal|accountant|customer success|partnerships?|business development|talent|coordinator|executive|compliance|technical writer|communications|procurement|payroll|designer)\b/i
const ROLE_RE = /(machine learning|ml engineer|ai engineer|generative ai|llm|data scien\w+|data analyst|data engineer|python|backend|frontend|full[- ]?stack|devops|software|java|react|node)/i
const JOB_RE = /\b(jobs?|vacanc(?:y|ies)|(?:job|role|position|career|vacancy|hiring) openings?|openings? (?:for|at) (?:an? )?(?:\w+ ){0,2}(?:engineers?|developers?|scientists?|analysts?)|hiring|apply links?|job links?)\b/i
const NOT_JOB_RE = /\b(opening (?:hours?|times?|day|ceremony|night|date|balance|statement|scene|remarks)|exhibit\w*|museum|job descriptions?|ats|rate my resume|(cron|background|batch|spark|jenkins|scheduled|print) jobs?)\b/i

const JOB_CHAT_RE = /\b(job market|jobs? (?:can|could|will|would|may|might|are|is|get|gets) (?:be )?(?:replac\w*|los\w+|gone|disappear\w*|taken)|(?:replac\w*|los\w+|kill\w*|tak\w+) (?:all |most |many |our |human |people'?s? )?jobs?|future of (?:work|jobs?)|unemployment|layoffs?)\b/i
const ASK_JOB_RE = /\b(find|search|show|give|get|list|suggest|recommend|fetch|need|want|looking|look|apply|any|latest|fresh|new|recent|open)\b/i
export const wantsJobs = (m = '') => JOB_RE.test(m) && !NOT_JOB_RE.test(m) && !JOB_CHAT_RE.test(m) && (ASK_JOB_RE.test(m) || ROLE_RE.test(m))

const getJson = (url) => fetch(url, { signal: AbortSignal.timeout(25000) }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json() })

const SKILLS = ['python', 'fastapi', 'flask', 'django', 'rag', 'llm', 'langchain', 'llamaindex', 'pytorch', 'tensorflow', 'scikit-learn', 'pandas', 'numpy', 'sql', 'postgresql', 'postgres', 'pgvector', 'supabase', 'docker', 'kubernetes', 'aws', 'gcp', 'azure', 'react', 'node', 'typescript', 'javascript', 'nlp', 'transformers', 'embeddings', 'openai', 'groq', 'vector', 'machine learning', 'deep learning', 'data science', 'mlops', 'rest']
function skillsFrom(text = '') {
  const t = String(text).toLowerCase()
  return SKILLS.filter((s) => new RegExp('(^|[^a-z])' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z]|$)').test(t))
}
async function remotive(role) {
  const j = await getJson('https://remotive.com/api/remote-jobs?limit=100&search=' + encodeURIComponent(role))
  return (j.jobs || []).map((x) => ({ company: x.company_name, title: x.title, location: x.candidate_required_location || 'Remote', posted: (x.publication_date || '').slice(0, 10), url: x.url, source: 'Remotive', tags: (x.tags || []).join(' ') }))
}
async function arbeitnow() {
  const j = await getJson('https://www.arbeitnow.com/api/job-board-api')
  return (j.data || []).map((x) => ({ company: x.company_name, title: x.title, location: x.location || (x.remote ? 'Remote' : ''), posted: x.created_at ? new Date(x.created_at * 1000).toISOString().slice(0, 10) : '', url: x.url, source: 'Arbeitnow', tags: (x.tags || []).join(' ') + ' ' + String(x.description || '').replace(/<[^>]+>/g, ' ').slice(0, 600) }))
}
async function remoteok() {
  const j = await getJson('https://remoteok.com/api')
  return (Array.isArray(j) ? j : []).filter((x) => x && x.position).map((x) => ({ company: x.company, title: x.position, location: x.location || 'Remote', posted: (x.date || '').slice(0, 10), url: x.apply_url || x.url, source: 'RemoteOK', tags: (x.tags || []).join(' ') }))
}
async function greenhouse(slug, name) {
  const j = await getJson('https://boards-api.greenhouse.io/v1/boards/' + slug + '/jobs')
  return (j.jobs || []).map((x) => ({ company: name, title: x.title, location: (x.location && x.location.name) || '', posted: (x.updated_at || '').slice(0, 10), url: x.absolute_url, source: 'Greenhouse', ghSlug: slug, ghId: x.id }))
}
async function lever(slug, name) {
  const j = await getJson('https://api.lever.co/v0/postings/' + slug + '?mode=json')
  return (Array.isArray(j) ? j : []).map((x) => ({ company: name, title: x.text, location: (x.categories && x.categories.location) || '', posted: x.createdAt ? new Date(x.createdAt).toISOString().slice(0, 10) : '', url: x.hostedUrl, source: 'Lever', desc: [x.descriptionPlain, x.additionalPlain, ...(x.lists || []).map((l) => (l.text || '') + ' ' + String(l.content || '').replace(/<[^>]+>/g, ' '))].filter(Boolean).join(' ') }))
}

function parse(message) {
  const m = String(message)
  const abroad = /\b(abroad|overseas|outside india|international|foreign|relocat\w*)\b/i.test(m)
  const places = Object.keys(PLACES).filter((k) => (ALIAS[k] || new RegExp('\\b' + k + '\\b', 'i')).test(m))
  const hit = m.match(ROLE_RE)
  const cm = m.replace(/\b\d{1,3}\s*(?:%|percent|per cent)/gi, ' ').match(/\b(\d{2,3})\s*\+?\s*(?:[a-z\/+-]+\s+){0,3}?(?:jobs?|roles?|openings?|links?|vacanc\w+|positions?|compan\w+)\b/i); const count = cm ? Math.min(150, Math.max(5, +cm[1])) : 30; return { abroad: abroad || places.length > 0, places, role: hit ? hit[0].toLowerCase() : 'ai engineer', count, cap: count > 30 ? Math.max(8, Math.ceil(count / 6)) : 4 }
}

function titleOk(role, title) {
  if (SENIOR.test(title) || NON_ENG.test(title)) return false
  if (/\b(ai|ml|llm|machine learning|generative|data scien\w*)\b/.test(role)) {
    return /\b(ai|ml|llm|genai|machine learning|generative|data scien\w*|applied scien\w*|nlp|deep learning)\b/i.test(title)
  }
  return role.split(/[\s-]+/).filter((w) => w.length > 2).every((w) => title.toLowerCase().includes(w))
}

const _sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function _pool(items, n, fn) {
  const out = new Array(items.length)
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k) }
  }))
  return out
}
const _strip = (h = '') => String(h).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
const _nice = (s) => String(s).replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
const GH2 = { airtable: 'Airtable', amplitude: 'Amplitude', brex: 'Brex', carta: 'Carta', chime: 'Chime', checkr: 'Checkr', coursera: 'Coursera', doordash: 'DoorDash', dropbox: 'Dropbox', duolingo: 'Duolingo', fivetran: 'Fivetran', flexport: 'Flexport', gusto: 'Gusto', grammarly: 'Grammarly', intercom: 'Intercom', lyft: 'Lyft', mixpanel: 'Mixpanel', nerdwallet: 'NerdWallet', okta: 'Okta', opendoor: 'Opendoor', pagerduty: 'PagerDuty', peloton: 'Peloton', postman: 'Postman', quora: 'Quora', retool: 'Retool', roblox: 'Roblox', samsara: 'Samsara', scaleai: 'Scale AI', sentry: 'Sentry', sofi: 'SoFi', squarespace: 'Squarespace', strava: 'Strava', thumbtack: 'Thumbtack', vercel: 'Vercel', verkada: 'Verkada', webflow: 'Webflow', zscaler: 'Zscaler', affirm: 'Affirm', benchling: 'Benchling', circleci: 'CircleCI', cockroachlabs: 'Cockroach Labs', digitalocean: 'DigitalOcean', epicgames: 'Epic Games', grafanalabs: 'Grafana Labs', launchdarkly: 'LaunchDarkly', lattice: 'Lattice', nuro: 'Nuro', wandb: 'Weights and Biases', anyscale: 'Anyscale', xai: 'xAI', smartly: 'Smartly.io', aiven: 'Aiven', oura: 'Oura', monzo: 'Monzo', deliveroo: 'Deliveroo', gocardless: 'GoCardless', checkoutcom: 'Checkout.com', sumup: 'SumUp', n26: 'N26', adyen: 'Adyen', bitpanda: 'Bitpanda' }
const LV2 = { spotify: 'Spotify', binance: 'Binance', outreach: 'Outreach' }
function _extraBoards() {
  const gh = {}, lv = {}
  try {
    const j = JSON.parse(readFileSync(new URL('../lib/jobBoards.json', import.meta.url), 'utf8'))
    const add = (kind, slug, name) => {
      if (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,60}$/i.test(slug)) return
      if (/greenhouse/i.test(kind)) gh[slug] = (typeof name === 'string' && name) || _nice(slug)
      else if (/lever/i.test(kind)) lv[slug] = (typeof name === 'string' && name) || _nice(slug)
    }
    const walk = (o, hint) => {
      if (Array.isArray(o)) { o.forEach((v) => (typeof v === 'string' ? add(hint, v) : walk(v, hint))); return }
      if (!o || typeof o !== 'object') return
      const slug = o.slug || o.board || o.token || o.id
      const kind = String(o.ats || o.type || o.platform || o.source || o.provider || hint || '')
      if (typeof slug === 'string' && /greenhouse|lever/i.test(kind)) { add(kind, slug, o.name || o.company); return }
      for (const [k, v] of Object.entries(o)) { if (typeof v === 'string') add(hint || k, k, v); else walk(v, k) }
    }
    walk(j, '')
  } catch (e) { console.log('[jobs] jobBoards.json not used:', e.message) }
  console.log('[jobs] extra boards from jobBoards.json: greenhouse ' + Object.keys(gh).length + ', lever ' + Object.keys(lv).length)
  const cap = (o) => Object.fromEntries(Object.entries(o).slice(0, 300))
  return { gh: cap(gh), lv: cap(lv) }
}
const _EXTRA = _extraBoards()
const GH_ALL = { ...GH, ...GH2, ..._EXTRA.gh }
const LV_ALL = { ...LV, ...LV2, ..._EXTRA.lv }
const _jobUrl = (x) => (x.ghSlug && x.ghId ? 'https://boards-api.greenhouse.io/v1/boards/' + x.ghSlug + '/jobs/' + x.ghId : x.url)
async function _jobText(x) {
  if (x.desc) return String(x.desc)
  if (x.ghSlug && x.ghId) { const j = await getJson(_jobUrl(x)); return _strip(j.content || '') }
  return String(x.tags || '')
}
function _analyse(x, desc, mySkills, fresher) {
  const d = (String(x.title || '') + ' ' + String(desc || '')).toLowerCase()
  const nums = []
  for (const m of d.matchAll(/(\d{1,2})\s*(?:\+|-|\u2013|to)?\s*(?:\d{1,2})?\s*\+?\s*years?(?=[^.]{0,60}experience)/g)) { const n = +m[1]; if (n >= 0 && n < 20) nums.push(n) }
  const yrs = nums.length ? Math.min(...nums) : null
  const hits = mySkills.filter((s) => new RegExp('(^|[^a-z])' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z]|$)').test(d))
  const junior = /\b(junior|graduate|entry[- ]level|intern|internship|associate|fresher|trainee|early career|new grad|apprentice)\b/.test(String(x.title || '').toLowerCase() + ' ' + d.slice(0, 700))
  const sponsor = /(visa sponsorship|we (can )?sponsor|sponsorship (is )?available|relocation (support|assistance|package))/.test(d)
  const noSponsor = /(unable to sponsor|not (able|in a position) to sponsor|will not sponsor|cannot sponsor|no visa sponsorship)/.test(d)
  const days = x.posted ? Math.max(0, (Date.now() - new Date(x.posted).getTime()) / 864e5) : 60
  const base = mySkills.length ? 35 + Math.min(32, hits.length * 8) : 60
  let fit = base + (junior ? 12 : 0) + (yrs == null ? 4 : yrs <= 1 ? 14 : yrs === 2 ? 2 : -35) + (sponsor ? 8 : 0) - (noSponsor ? 30 : 0) + (days <= 7 ? 5 : days <= 30 ? 3 : 0)
  fit = Math.max(5, Math.min(98, fit))
  return { fit, drop: (fresher && yrs != null && yrs >= 3) || noSponsor }
}
async function _deepCheck(rows, { q, mySkills, fresher, strictFit, onStep, budgetMs = 270000 }) {
  const t0 = Date.now()
  const seenU = new Set()
  const uniq = rows.filter((x) => x.url && !seenU.has(x.url) && seenU.add(x.url))
  const prior = (x) => (/\b(junior|graduate|entry|intern|associate|fresher|trainee|early career)\b/i.test(x.title) ? 2 : 0) + (x.posted && Date.now() - new Date(x.posted).getTime() < 30 * 864e5 ? 1 : 0)
  const sorted = uniq.slice().sort((a, b) => prior(b) - prior(a))
  const list = sorted.slice(0, 300)
  const tail = sorted.slice(300)
  if (!list.length) return rows
  onStep('Round 2: reading ' + list.length + ' job descriptions in full (experience needed, skills, visa, location)')
  const scored = [], plain = []
  let idx = 0, done = 0, strong = 0, removed = 0, failed = 0
  const worker = async () => {
    while (idx < list.length && Date.now() - t0 < budgetMs) {
      const x = list[idx++]
      let desc = ''
      try { desc = await _jobText(x) } catch (e) { failed++ }
      done++
      if (desc.length < 80) plain.push(x)
      else {
        const a = _analyse(x, desc, mySkills, fresher)
        if (a.drop) removed++
        else {
          scored.push({ ...x, fit: a.fit })
          if (a.fit >= strictFit) { strong++; onStep(a.fit + '% match: ' + x.title + ' at ' + x.company + (x.location ? ' (' + x.location + ')' : ''), { cmd: 'curl -s ' + _jobUrl(x) }) }
        }
      }
      if (done % 10 === 0) onStep('Read ' + done + ' of ' + list.length + ' job descriptions, ' + strong + ' strong matches so far')
      await _sleep(250)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  const unread = list.slice(idx)
  scored.sort((a, b) => b.fit - a.fit)
  const strongRows = scored.filter((x) => x.fit >= strictFit)
  const picked = strongRows.length >= Math.min(10, q.count) ? strongRows : scored.slice(0, Math.max(10, strongRows.length))
  onStep('Round 2 done: ' + strongRows.length + ' strong matches, ' + removed + ' removed (3+ years needed or no visa sponsorship), ' + failed + ' pages could not be read')
  return picked.concat(plain, unread, tail)
}
const store = new Map()
export const getReport = (id) => store.get(id)

export async function buildJobsReport(message, { base = '', resumeText = '', onStep = () => {} } = {}) {
  const q = parse(message); const _sk = skillsFrom(resumeText); onStep('Looking for: ' + q.role + (q.places.length ? ' in ' + q.places.join(', ') : q.abroad ? ' abroad' : '')); onStep(_sk.length ? 'Resume skills found: ' + _sk.slice(0, 8).join(', ') : 'No resume attached, so ranking by newest roles')
  const jobs = [...Object.entries(GH_ALL).map(([s, n]) => Object.assign(() => greenhouse(s, n), { co: n, cmd: 'curl -s https://boards-api.greenhouse.io/v1/boards/' + s + '/jobs' })), ...Object.entries(LV_ALL).map(([s, n]) => Object.assign(() => lever(s, n), { co: n, cmd: 'curl -s https://api.lever.co/v0/postings/' + s + '?mode=json' }))]
  const res = []
  onStep('Round 1: checking ' + jobs.length + ' company career pages (Greenhouse and Lever)'); let _done = 0; const _t1 = Date.now(); res.push(...(await _pool(jobs, 8, async (f) => { if (Date.now() - _t1 > 150000) { _done++; return { status: 'rejected', reason: new Error('time budget') } } let r; try { r = { status: 'fulfilled', value: await f().catch(() => f()) } } catch (e) { r = { status: 'rejected', reason: e } } _done++; onStep(f.co + (r.status === 'fulfilled' ? ': ' + r.value.length + ' openings read' : ': could not load') + ' (' + _done + '/' + jobs.length + ')', { pill: { name: f.co, n: r.status === 'fulfilled' ? r.value.length : -1 }, cmd: f.cmd }); return r })))
  console.log('[jobs] boards ok: ' + res.filter((r) => r.status === 'fulfilled').length + '/' + res.length)
  res.filter((r) => r.status === 'rejected').slice(0, 3).forEach((r) => console.log('[jobs] fail:', (r.reason && r.reason.cause && r.reason.cause.code) || (r.reason && (r.reason.name + ' ' + r.reason.message))))
  const placeRx = q.places.map((p) => PLACES[p])
  const locOk = (loc = '') => {
    if (!q.abroad) return true
    if (INDIA.test(loc)) return false
    return placeRx.length ? placeRx.some((rx) => rx.test(loc)) : true
  }
  let rows = res.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).filter((x) => x.url && titleOk(q.role, x.title) && locOk(x.location))
  const direct = rows.length; onStep('Found ' + direct + ' matching roles on company career pages')
  onStep('Checking job boards: Remotive, Arbeitnow, RemoteOK'); const extra = await Promise.allSettled([remotive(q.role), arbeitnow(), remoteok()])
  console.log('[jobs] extra boards ok: ' + extra.filter((r) => r.status === 'fulfilled').length + '/3')
  rows = rows.concat(extra.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).filter((x) => x.url && titleOk(q.role, x.title) && locOk(x.location)))
  onStep(resumeText ? 'Matching ' + rows.length + ' roles to your resume skills' : 'Sorting ' + rows.length + ' roles by newest first'); const mySkills = skillsFrom(resumeText)
  const score = (x) => {
    const hay = (x.title + ' ' + (x.tags || '')).toLowerCase()
    const hits = mySkills.filter((s) => hay.includes(s)).length
    const junior = /\b(junior|graduate|entry|intern|associate|fresher|trainee|early career)\b/i.test(x.title) ? 12 : 0
    const days = x.posted ? Math.max(0, (Date.now() - new Date(x.posted).getTime()) / 864e5) : 60
    const fresh = days <= 7 ? 15 : days <= 30 ? 8 : 0
    return { ...x, match: x.fit != null ? x.fit : mySkills.length ? Math.min(98, 40 + Math.min(30, hits * 10) + junior + fresh) : null }
  }
  if (rows.length < Math.min(q.count, 40)) {
    try {
      const more = (await searchJobs(q.role, Math.min(50, Math.max(15, q.count))))
        .filter((x) => titleOk(q.role, x.title) && locOk(x.location))
        .map((x) => ({ company: x.company, title: x.title, location: x.location, posted: (x.posted || '').slice(0, 10), url: x.url, source: x.source + ' (job board)' }))
      rows = rows.concat(more)
    } catch {}
  }
  rows = await _deepCheck(rows, { q, mySkills, fresher: !/\b(senior|mid[- ]?level|experienced|any level|all levels)\b/i.test(String(message)), strictFit: /(percent|%|perfect|exact|best match|only matching|matching)/i.test(String(message)) ? 70 : 60, onStep }); onStep('Ranking by fit and freshness'); const seen = new Set()
  rows = rows.filter((x) => !seen.has(x.url) && seen.add(x.url)).map(score).sort((a, b) => ((b.match || 0) - (a.match || 0)) || (b.posted || '').localeCompare(a.posted || '')).filter(((c) => (x) => (c[x.company] = (c[x.company] || 0) + 1) <= q.cap)({})).slice(0, q.count).map(({ tags, desc, ghSlug, ghId, fit, ...x }, i) => ({ n: i + 1, ...x }))

  onStep('Building your report (Word, PDF, Excel, ZIP)'); const roleTitle = q.role.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Ai|Ml|Llm)\b/g, (s) => s.toUpperCase())
  const id = randomUUID().slice(0, 8)
  const report = {
    id,
    title: 'Recent ' + roleTitle + ' Job Openings' + (q.places.length ? ' in ' + q.places.map((p) => p.toUpperCase()).join(', ') : q.abroad ? ' Abroad' : ''),
    checkedAt: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
    summary: 'Found ' + rows.length + ' recent openings matching "' + q.role + '"' + (q.abroad ? ' outside India' : '') + ' (senior and management roles are removed). ' + Math.min(direct, rows.length) + ' links go straight to the employer\'s own application page (Greenhouse or Lever). Any others come from job boards.',
    note: 'This is a shortlist, not a guarantee of eligibility. Postings can close at any time. Check visa, relocation, language and work-authorization requirements before applying.',
    rows,
    files: { docx: base + '/api/jobs/file/' + id + '.docx', pdf: base + '/api/jobs/file/' + id + '.pdf', xlsx: base + '/api/jobs/file/' + id + '.xlsx', zip: base + '/api/jobs/file/' + id + '.zip' },
  }
  store.set(id, report)
  if (store.size > 50) store.delete(store.keys().next().value)
  return report
}
export function friendlyText(r) {
  const n = r.rows.length
  const companies = [...new Set(r.rows.map((x) => x.company))]
  const direct = r.rows.filter((x) => /^(Greenhouse|Lever)$/.test(x.source)).length
  return 'Done! I checked company career pages and found **' + n + ' open roles** for you: **' + r.title + '**.\n\n' +
    '**What I found**\n' +
    '- ' + n + ' roles from ' + companies.length + ' companies, including ' + companies.slice(0, 6).join(', ') + '\n' +
    '- ' + direct + ' links go straight to the company\'s own application page\n' +
    '- Senior, manager, sales and recruiting roles are filtered out\n' + (r.rows.some((x) => x.match != null) ? '- Sorted by how well each role fits your resume skills and how recent it is\n' : '') + '\n' +
    '**How to use it**\n' +
    'Click the report card to open the full list on the right side. Every role title is a direct Apply link. You can also download it as Word, PDF or Excel with the buttons on the card.\n\n' +
    '**Before you apply:** check visa, relocation and work-authorization rules for each job. Postings can close at any time, so start with the newest ones.\n\n' +
    'Want me to narrow this to fresher roles, one country, or more than ' + n + ' jobs? Just tell me.'
}