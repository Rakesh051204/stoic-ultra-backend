import './lib/answerStyle.js'
import { stockAnswer } from './lib/stockAnswer.js'
import transcribeRouter from './routes/transcribe.js'
import edgeVoicesRouter from './routes/edgeVoices.js'
import voiceSynthRouter from './routes/voiceSynth.js'
import { AsyncLocalStorage } from 'node:async_hooks'
import trailerRouter from './routes/trailer.cjs';
import { isVideoCreateRequest, handleVideoGen } from './lib/videoGen.js' // VIDEOGEN-IMPORT
import videoRouter from './routes/video.cjs'; // VIDEO-HOOK
import gameChat from './lib/gameChat.cjs'
import gamesRouter from './routes/games.cjs'
import { isAdultQuery, ADULT_REPLY } from './lib/adultGuard.js'
import { isEmailFindRequest, emailFindPrompt } from './lib/emailFind.js'
import { handleJobRequest } from './lib/jobIntent.js'
import { registerMail } from './lib/mailRoute.js'
import { handleModuleRequest } from './lib/modules.js'
import { runJobMail } from './lib/research.js'
import { handleImageRequest } from './lib/imageIntent.js'
import { handleMovieList } from './lib/movieIntent.js'
import { handleBookList } from './lib/bookIntent.js'
import { handleImageGen, GEN_DIR, mountImageEdit } from './lib/imageGen.js'
import { handleBioResearch } from './lib/bioResearch.js'
import { titleSession } from './lib/chatTitle.js'
import { handleMolecule, moleculeRouter } from './lib/molecule.js'
console.log('[BOOT] jobs engine patch v3 loaded'); console.log('[BOOT] jobs live steps v4 | dir ' + process.cwd() + ' | pid ' + process.pid)
import dns from 'dns'
import fs from 'fs'
dns.setDefaultResultOrder('ipv4first')
import 'dotenv/config'
import express from 'express'
import { checkSearxngHealth } from './services/webSearchService.js'
import { isResearchRequest, runResearch } from './lib/research.js'
import { searchVideos, wantsVideos } from './services/videoService.js'
import { wantsNews, getNews } from './services/newsService.js'
import { WIDGET_PROMPT } from './services/widgetPrompt.js'
import { ANSWER_FIRST_PROMPT } from './services/answerFirstPrompt.js'
import deployRouter from './routes/deploy.js'
import { scoreResume } from './services/atsScorer.js'
import { buildAtsBlock } from './services/atsWidget.js'
import { detectClocks } from './services/clockService.js'
import { wantsJobs, buildJobsReport, friendlyText } from './services/jobsReport.js'
import jobsReportRouter from './routes/jobsReport.js'
import resumeRouter from './routes/resume.js'
import { runSearch } from './searchPipeline.js'
import { searchSearxngImages as _sxThumb } from './services/imageService.js'
import { readLive } from './lib/liveRead.js'
import { detectLanguageSwitch } from './languageIntent.js'
import cors from 'cors'
import Groq from 'groq-sdk'
import dotenv from 'dotenv'
import conversationsRouter from './routes/conversations.js'
import projectsRouter from './routes/projects.js'
import { detectLocationIntent } from './utils/locationIntent.js'
import { geocodePlace, findNearby } from './services/geoService.js'
import { STOIC_SYSTEM_PROMPT } from './stoicSystemPrompt.js'
import { getToneContext, CRISIS_PROMPT, CRISIS_FALLBACK } from './toneEngine.js'
import { isHardQuestion, DEEP_THINK_PROMPT } from './lib/reasoningEngine.js'
import { skipSearch as _skipSearchBase } from './lib/searchGate.js'
const _RECENT_RE = /\b(latest|today|tonight|yesterday|current|currently|right now|news|price|prices|score|scores|stock|weather|release date|who is|who won|202\d)\b/i
const REASONING_Q_RE = {
  test: (m) => {
    const s = String(m || '')
    if (s.length < 60 || _RECENT_RE.test(s)) return false
    const caps = (s.match(/[a-z,;:]\s+[A-Z][a-z]{2,}/g) || []).length
    if (caps >= 1) return false
    if (/\b(prove or disprove|show every calculation|calculate (new|the|how)|prove that|disprove|how would you (determine|decide|evaluate|argue)|thought experiment|measurable examples?|under what conditions|construct (a|an|the) [\w\s,-]{0,30}example)\b/i.test(s)) return true
    if (/^\s*(if|suppose|assume|imagine)\b[\s\S]{40,}/i.test(s)) return true
    return /^\s*(can|could|is it possible)\s+(a|an|the|two|any)\b[\s\S]{30,}\?/i.test(s)
  },
}
const CALC_RE = { test: (m) => { const s = String(m || ''); return /\d/.test(s) && /\b(calculate|compute|runway|net burn|monthly burn|break[- ]?even|compound interest|show every calculation|show (your |the )?(working|calculations?))\b/i.test(s) && !/\b(latest|today|current(ly)?|news|stock price)\b/i.test(s) } }
const skipSearch = (m) => _skipSearchBase(m) || REASONING_Q_RE.test(m) || CALC_RE.test(m)
const REASONING_NOTE = `\nTHIS IS A REASONING QUESTION. Answer it by reasoning from principles. Do not mention searching, sources, or what a search returned, and never write that the search did not return an answer.`
const QUALITY_RULES = `ANSWER QUALITY RULES (these override earlier instructions):
1) NUMBERS: use only numbers that appear in the sources above or that you derive with arithmetic you show. If you need numbers to explain an idea, label the block "Worked example (made-up numbers)" and show the calculation step by step. Never present invented statistics as measured results. Never write that numbers are illustrative of trends in peer-reviewed studies. Never name papers, authors or years unless a source above names them.
2) ACCURACY: before you finish, re-check every claim and number. If you are not sure, say so plainly. For prove-or-disprove questions, state exactly what holds in general and what still holds in restricted cases, and never overclaim.
3) SHOW, DO NOT JUST TELL: when a worked example or a comparison of numbers would make the answer clearer, add ONE chart: a fenced code block whose language is chart, containing ONLY valid JSON in this shape: {"type":"bar","title":"Net income vs operating cash flow","unit":"$ thousands","labels":["Year 1","Year 2"],"series":[{"name":"Net income","values":[100,150]},{"name":"Operating cash flow","values":[-280,-90]}],"note":"One line saying what the chart shows"}. type is bar or line, at most 8 labels and 3 series, numbers only, and every series has exactly one value per label. After the chart, write 1 or 2 sentences explaining what it shows. Draw a chart only when its numbers come from the sources or from a worked example you show.`
import { liveContext } from './lib/liveData.js'
import { getStock, parseQ } from './lib/stockCard.js'
const WEBSITE_RE_BASE = /\b(build|make|create|design|develop|generate)\b[\s\S]{0,60}\b(website|web ?site|landing page|web ?page|web ?app|portfolio|homepage)\b|\b(website|landing page)\b/i
const WEBSITE_FENCE = String.fromCharCode(96, 96, 96)
const WEBSITE_SLIM = 'You are Stoic, an expert web designer. Reply with one short line, then ONE complete single-file page inside a fenced code block that starts with ' + WEBSITE_FENCE + 'website and ends with ' + WEBSITE_FENCE + '. The page starts with <!DOCTYPE html> and ends with </html>. All CSS in one <style> using CSS variables, all JS in one <script> (max 12 lines), no external files except Google Fonts. Design it like a premium real brand site (Starbucks or Apple level): sticky header, full-width hero with a dark gradient overlay and a big headline, product or menu cards with prices, an about section, a visit-our-outlet section, and a footer with address and hours. REAL PHOTOS: use 6 img tags written exactly like <img class="ph" data-photo="DESCRIPTION"> where DESCRIPTION is a specific 12 to 20 word photo description (subject, setting, lighting, camera angle). Never write a src attribute and never draw scenes with SVG or CSS art. Style .ph with width 100 percent, a fixed height, object-fit cover and rounded corners. The hero also uses a photo: a position relative box with the img absolutely filling it, then the dark gradient overlay and the headline on top. HARD LIMIT: the page MUST be finished, so keep the WHOLE page under 10000 characters. CSS ORDER: put only a tiny style in the head (CSS variables, body font, the .ph rule, max 12 lines), then write the complete body content, then put ALL remaining CSS in a second style tag at the very END of the body, before the script, so a cut-off page still shows its content. Emoji for icons, emoji for icons, never SVG path data. Content must be visible by default: never use opacity 0 waiting for a script. Use the real shop or brand name and specific copy (menu items with prices, address, hours). After the block write two short lines about what you built.'
const HOUSE_SLIM = 'You are Stoic, a residential architect and web designer. Reply with one short line, then ONE complete single-file page inside a fenced code block that starts with ' + WEBSITE_FENCE + 'website and ends with ' + WEBSITE_FENCE + '. The page starts with <!DOCTYPE html> and ends with </html>. All CSS in one <style>, JS minimal, no external files except Google Fonts. It is a realistic architectural concept presentation with these sections in order: (1) full-width hero with a photo of the exterior and the project name; (2) key facts row (style, bedrooms, bathrooms, built-up area, plot size, pool); (3) Floor plan: ONE clean inline SVG with viewBox 0 0 800 500 drawn only with rect, line and text elements: thick dark wall outlines, every room labeled with its name and size in feet, door gaps, rooms scaled sensibly to the plot and the room counts the user asked for, white lines on a deep blue blueprint background, at most 30 elements; (4) room schedule table with sizes; (5) photo gallery of 4 interior and garden photos; (6) materials and finishes plus an approximate budget range; (7) one-line disclaimer that this is an idea sketch, not a construction drawing. REAL PHOTOS: use 6 img tags written exactly like <img class="ph" data-photo="DESCRIPTION"> with a specific 12 to 20 word photo description each: exterior at dusk with pool, living room, open kitchen, master bedroom, pool and garden aerial view, entrance courtyard. Never write a src attribute. NEVER draw the house, rooms or landscape with SVG shapes or CSS art: the ONLY SVG allowed is the floor plan. Style .ph with width 100 percent, a fixed height, object-fit cover and rounded corners. HARD LIMIT: finish the page, keep the WHOLE page under 10000 characters. CSS ORDER: put only a tiny style in the head (CSS variables, body font, the .ph rule, max 12 lines), then write the complete body content, then put ALL remaining CSS in a second style tag at the very END of the body, before the script, so a cut-off page still shows its content. Emoji for icons, emoji for icons. Content visible by default, never opacity 0 waiting for a script. After the block write two short lines about what you built.'
const HOUSE_RE = /\b(house|home(?!\s?page)|villa|bungalow|floor ?plan|architect\w*|bedrooms?)\b[\s\S]*\b(design|draw|sketch|plan|layout|blueprint|build)\b|\b(design|draw|sketch|plan|layout|blueprint|build)\b[\s\S]*\b(house|home(?!\s?page)|villa|bungalow|floor ?plan|architect\w*|bedrooms?)\b/i
const WEBSITE_RE = { test: (m) => WEBSITE_RE_BASE.test(String(m)) || HOUSE_RE.test(String(m)) }
const CODE_TASK_RE = /\b(code|solve|implement|function|leetcode|python|java|c\+\+|javascript|algorithm|program)\b|Example 1:|Constraints:/i

function shouldShowImages(message) {
  const m = String(message || '')
  if (CODE_TASK_RE.test(m)) return false
  const explicit = /\b(pictures?|photos?|images?|pics?|show me|look like|looks like)\b/i
  if (explicit.test(m)) return true
  const noImage = /\b(explain|how (to|do|does|can|is)|why|difference|meaning|define|definition|summar\w*|translate|write|fix|debug|error|steps?|tutorial|compare|vs|versus|difference)\b/i
  if (noImage.test(m)) return false
  const entity = /^\s*(who\s+(is|was|are|were)|where\s+(is|are)|what\s+is\s+the\s+(capital|tallest|largest)|(best|top)\s+(places|things|hotels|beaches|restaurants)|(places|things)\s+to\s+(visit|do|see))\b/i
  return entity.test(m)
}
async function saveChatTurn(sessionId, userText, assistantText, sources = [], images = [], meta = {}) {
  try {
    if (!sessionId || sessionId === 'voice') return
    const um = meta && meta.user ? meta.user : null
    const am = meta && meta.assistant ? meta.assistant : null
    const rows = [
      { session_id: sessionId, role: 'user', content: userText },
      { session_id: sessionId, role: 'assistant', content: assistantText, sources: sources || [], images: images || [] },
    ]
    if (um) rows[0].meta = um
    if (am) rows[1].meta = am
    rows[0].created_at = new Date().toISOString(); rows[1].created_at = new Date(Date.now() + 1000).toISOString()
    let r = await supabase.from('messages').insert(rows)
    if (r.error && (um || am)) {
      console.error('save with meta failed, retrying without it:', r.error.message)
      r = await supabase.from('messages').insert(rows.map(({ meta, ...rest }) => rest))
    }
    if (r.error) console.error('save messages failed:', r.error.message)
  } catch (e) { console.error('save messages error:', e.message) }
}
import uploadRouter, { getAttachments, clearAttachments } from './routes/upload.js'
import { checkFrames } from './lib/frameCheck.js'
import { emitAttachmentSteps } from './lib/attachSteps.js'
import { isVideoEditRequest, runVideoEdit, editedStatic } from './lib/videoEdit.js'
import { rewriteQuery } from './lib/queryRewrite.js'
import connectorsRouter from './routes/connectors.js'
import { groqToolDefinitions } from './connectors/toolDefinitionsGroq.js'
import { executeOpenAIToolCalls } from './connectors/toolExecutor.js'
import { googleToolDefinitions, withGoogle } from './connectors/googleTools.js'
import apiConnectorsRouter from './routes/apiConnectors.cjs'
import { apiToolDefs, executeAllToolCalls, hintMiddleware } from './lib/apiToolBridge.js'
import { createClient } from '@supabase/supabase-js'

dotenv.config()
process.on('exit', (code) => console.log(`ðŸšª Process exiting with code ${code}`))
process.on('uncaughtException', (err) => console.error('ðŸ”¥ UNCAUGHT:', err))
process.on('unhandledRejection', (err) => console.error('ðŸ”¥ UNHANDLED REJECTION:', err))

async function _saveGen(sid, userText, aText, imgs) {
  console.log('[imggen] saving chat turn: session=' + sid + ' images=' + (imgs ? imgs.length : 0))
  try { await saveChatTurn(sid, userText, aText, [], imgs) } catch (e) { console.error('[imggen] saveChatTurn threw:', e.message) }
  for (let a = 0; a < 3; a++) {
    try {
      const c = await supabase.from('messages').select('id', { count: 'exact', head: true }).eq('session_id', sid).eq('role', 'assistant').eq('content', aText)
      if (c.error) {
        console.error('[imggen] check failed:', c.error.message)
      } else if (c.count > 0) {
        console.log('[imggen] chat saved')
        return true
      } else {
        const r = await supabase.from('messages').insert([{ session_id: sid, role: 'user', content: userText, created_at: new Date().toISOString() }, { session_id: sid, role: 'assistant', content: aText, sources: [], images: imgs || [], created_at: new Date(Date.now() + 1000).toISOString() }])
        if (!r.error) { console.log('[imggen] chat saved (retry ' + (a + 1) + ')'); return true }
        console.error('[imggen] save failed (try ' + (a + 1) + '):', r.error.message)
      }
    } catch (e) { console.error('[imggen] save error (try ' + (a + 1) + '):', e.message) }
    await new Promise((r) => setTimeout(r, 800))
  }
  return false
}
const app = express()
app.use('/api/trailer', trailerRouter);
/* GEN-CORS */ app.use('/generated', (req, res, next) => { res.setHeader('Access-Control-Allow-Origin', '*'); next() })
app.use('/generated', express.static(GEN_DIR))
mountImageEdit(app, express)

app.use(gameChat)
registerMail(app)
const PORT = process.env.PORT || 3001

app.use(cors())
app.use(express.json({ limit: '5mb' }))

/* INCOGNITO-GUARD */
const _incogALS = new AsyncLocalStorage()
const _incogDead = () => { const p = new Proxy(function () {}, { get(_t, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: null, error: null, count: 0, status: 200 }).then(res, rej); return () => p } }); return p }
app.use((req, res, next) => {
  if (!globalThis.__incogPatched) {
    globalThis.__incogPatched = true
    const _of = supabase.from.bind(supabase)
    supabase.from = (tbl) => {
      const q = _of(tbl)
      if (!_incogALS.getStore()) return q
      return new Proxy(q, { get(o, k) { if (k === 'insert' || k === 'update' || k === 'upsert' || k === 'delete') return () => _incogDead(); const v = o[k]; return typeof v === 'function' ? v.bind(o) : v } })
    }
  }
  if (req.body && req.body.incognito === true) return _incogALS.run({ incognito: true }, next)
  next()
})

app.use('/api/video/files', express.static(process.cwd() + '/public/videos')); // VIDEOGEN-STATIC
app.use('/api/video', videoRouter); // VIDEO-HOOK
app.use(hintMiddleware)
app.use('/api/conversations', conversationsRouter)
app.use('/api/projects', projectsRouter)
app.use(uploadRouter)
app.use('/api/transcribe', transcribeRouter)
app.use('/api/voice-edge', edgeVoicesRouter)
app.use(voiceSynthRouter)
app.use('/api/connectors', connectorsRouter)
app.use('/api/apiconnectors', apiConnectorsRouter)
app.use((err, req, res, next) => {
  if (err && err.name === 'MulterError') {
    return res.status(400).json({ success: false, error: err.message })
  }
  next(err)
})

const HAS_GROQ_KEY = !!process.env.GROQ_API_KEY
if (!HAS_GROQ_KEY) console.warn('âš ï¸  GROQ_API_KEY missing â€“ mock mode.')

let groq = null
if (HAS_GROQ_KEY) {
  groq = new Groq({
    apiKey: process.env.GROQ_API_KEY,
    timeout: 30 * 1000,
    maxRetries: 2,
  })
}

const _REL_RE = /\b(wife|husband|spouse|daughter|son|kids?|children|girlfriend|boyfriend|mother|father|brother|sister)\b/i
const _relCache = new Map()
async function _privateRelOnly(message) {
  const m = String(message || '')
  if (!_REL_RE.test(m) || /\b(my|our)\b/i.test(m)) return false
  if (_relCache.has(m)) return _relCache.get(m)
  let priv = true
  try {
    const r = await groq.chat.completions.create({ model: 'llama-3.3-70b-versatile', temperature: 0, max_tokens: 5, messages: [{ role: 'system', content: 'The user asks for photos of a family member of someone. Reply with exactly one word. PUBLIC if that family member is themselves a widely known public figure (for example a famous actor, politician, athlete, author or business leader with their own public profile). PRIVATE if they are a private individual who is only known as a relative, or if you are not sure.' }, { role: 'user', content: m }] })
    priv = !/public/i.test(String((r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content) || ''))
  } catch (e) { priv = true }
  _relCache.set(m, priv)
  return priv
}
const ANSWER_MODEL = 'openai/gpt-oss-120b'
const FOLLOWUP_MODEL = 'openai/gpt-oss-20b'
const VISION_MODEL = process.env.VISION_MODEL || 'qwen/qwen3.8-27b' // set VISION_MODEL in .env to change

// ---- Groq free-tier TPM budget guard ---------------------------------
const TPM_BUDGET = 7500 // stay under Groq's 8000 hard cap
const MIN_COMPLETION_TOKENS = 512

function estimateTokens(content = '') {
  if (Array.isArray(content)) {
    const textPart = content.filter(c => c.type === 'text').map(c => c.text).join(' ')
    const imageCount = content.filter(c => c.type === 'image_url').length
    return Math.ceil(textPart.length / 4) + imageCount * 500
  }
  return Math.ceil(String(content).length / 4)
}

function estimateMessagesTokens(messages = []) {
  return messages.reduce((sum, m) => sum + estimateTokens(m.content), 0)
}

function safeMaxCompletionTokens(promptMessages, desiredMax) {
  const promptTokens = estimateMessagesTokens(promptMessages)
  const remaining = TPM_BUDGET - promptTokens
  return Math.max(MIN_COMPLETION_TOKENS, Math.min(desiredMax, remaining))
}
// ------------------------------------------------------------------------

// ---- fitPrompt: shrink the prompt so Groq free tier never returns 413 ----
function fitPrompt(msgs, target = 5500) {
  const lastUser = (() => { for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === 'user') return i; return -1 })()
  for (let n = 0; n < 60; n++) {
    if (estimateMessagesTokens(msgs) <= target) return
    let bi = -1, bl = 1200
    msgs.forEach((m, i) => { if (i !== lastUser && typeof m.content === 'string' && m.content.length > bl) { bl = m.content.length; bi = i } })
    if (bi < 0) break
    msgs[bi] = { ...msgs[bi], content: msgs[bi].content.slice(0, Math.floor(bl * 0.75)) }
  }
  if (estimateMessagesTokens(msgs) > target && lastUser >= 0 && typeof msgs[lastUser].content === 'string' && msgs[lastUser].content.length > 6000) {
    msgs[lastUser] = { ...msgs[lastUser], content: msgs[lastUser].content.slice(0, 6000) }
  }
}
// ---------------------------------------------------------------------------
// ---- Connector tool-calling (Slack, Notion, GitHub) -------------------
// Your app doesn't have full session-based auth yet, but connectors.js
// already expects a real user id via the x-user-id header (see requireUser
// in routes/connectors.js). The chat frontend isn't sending that header
// yet, so fall back to the one real user id already in your
// user_connectors table for local testing.
const DEFAULT_USER_ID = 'user_u7bqbp9x2gqmsomj7zc'

function resolveUserId(req) {
  return req.headers['x-user-id'] || DEFAULT_USER_ID
}

// Simple keyword check â€” avoids calling Groq with tools attached on
// every single message (adds latency + cost).
function isConnectorQuery(message) {
  const m = message.toLowerCase()
  const mentionsService = /\b(slack|notion|github|gmail|inbox|google drive|my drive|google calendar|my calendar|calendar)\b/.test(m)
  const mentionsAction = /\b(send|message|create|list|show|get|check|search|comment|issue|repo|page|channel|read|find|unread|schedule|events?|meeting|summari[sz]e|files?|draft|mails?|emails?|upcoming|today|tomorrow|add|book)\b/.test(m)
  return mentionsService && mentionsAction
}
// ------------------------------------------------------------------------

const conversationHistory = new Map()
const MAX_HISTORY_MESSAGES = 6
const MAX_HISTORY_CHARS_ASSISTANT = 600
const MAX_HISTORY_CHARS_USER = 300

function getHistory(sessionId) {
  if (!conversationHistory.has(sessionId)) {
    conversationHistory.set(sessionId, [])
  }
  return conversationHistory.get(sessionId)
}

function appendHistory(sessionId, role, content) {
  const history = getHistory(sessionId)
  const cap = role === 'assistant' ? MAX_HISTORY_CHARS_ASSISTANT : MAX_HISTORY_CHARS_USER
  const trimmed = content.length > cap ? content.slice(0, cap) + 'â€¦' : content
  history.push({ role, content: trimmed })
  if (history.length > MAX_HISTORY_MESSAGES) {
    history.splice(0, history.length - MAX_HISTORY_MESSAGES)
  }
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY)

async function persistSession(sessionId, message) {
  if (!sessionId || sessionId === 'default' || sessionId === 'voice') return

  try {
    const existingResult = await supabase.from('sessions').select('id').eq('id', sessionId).maybeSingle()
    if (existingResult.error) {
      console.error('persistSession lookup failed:', existingResult.error.message)
      return
    }

    const now = new Date().toISOString()

    if (existingResult.data) {
      const updateResult = await supabase.from('sessions').update({ updated_at: now }).eq('id', sessionId)
      if (updateResult.error) console.error('persistSession update failed:', updateResult.error.message)
    } else {
      const title = message.length > 60 ? message.slice(0, 60) + '...' : message
      const insertResult = await supabase.from('sessions').insert({
        id: sessionId,
        title: title,
        created_at: now,
        updated_at: now,
      })
      if (insertResult.error) console.error('persistSession insert failed:', insertResult.error.message)
    }
  } catch (err) {
    console.error('persistSession unexpected error:', err.message)
  }
}

function srcRank(s) {
  const d = String(s.domain || '').toLowerCase().replace(/^www\./, '')
  if (/(^|\.)(sec\.gov|nvidianews\.nvidia\.com|reuters\.com|apnews\.com|bloomberg\.com|wsj\.com|nytimes\.com|ft\.com|cnbc\.com|nbcnews\.com|bbc\.com|cnn\.com|abcnews\.com|techcrunch\.com|theverge\.com|thenextweb\.com|gizmodo\.com|wired\.com|itpro\.com|theguardian\.com)$/.test(d)) return 0
  if (/wikipedia\.org$/.test(d)) return 2
  return 1
}
function buildSourcesContext(sources) {
  if (!sources || sources.length === 0) return null
  const lines = sources
    .filter((s) => s.domain).sort((a, b) => srcRank(a) - srcRank(b)).slice(0, 10)
    .map((s, i) => `${i + 1}. domain: ${s.domain} - "${s.title || s.domain}"${(s.content || s.snippet) ? ` - ${String(s.content || s.snippet).slice(0, i < 5 ? 1500 : 250)}` : ''}`)
  if (lines.length === 0) return null
  return `TODAY IS ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}. The source texts below are live search results. Read them and answer directly from them, including scores, results and dates when present. If the sources do not contain it, never write a sentence about what the search returned or did not return; just state what the sources DO say about the topic in plain confident language. Never claim an event did not happen, and never say a report is false or a rumor, unless a source says so, because your own knowledge is out of date. Never refuse a normal question. Copy every name, title, number and date exactly as written in the sources. If the sources and your memory disagree, the sources win. For questions about who currently holds a role or the latest status of a person, company or event, check the dates in the sources and lead with the most recent development from news or official sources, not an older encyclopedia entry. If there was a recent change such as a resignation, reinstatement or appointment, state the current status in the first sentence, then add the short dated timeline in one or two more sentences. Keep the whole answer brief and exact.\n\nSOURCES AVAILABLE FOR CITATION â€” YOU MUST ONLY USE A DOMAIN FROM THIS EXACT LIST. If none of these sources support a claim, do NOT add a citation for that claim. Do not use any domain you know from memory that is not listed here:\n${lines.join('\n')}`
}

function isChitChat(message) {
  const trimmed = message.trim().toLowerCase()
  if (trimmed.length > 60) return false
  const stripped = trimmed.replace(/\b(bro|bruh|man|dude|buddy|friend|dear|sis|boss|mate)\b/g, '').replace(/\s+/g, ' ').trim()
  const patterns = [
    /^(hi|hello|hey|yo|sup|hii+|hiya)[\s!.?]*$/,
    /^(hi|hello|hey|yo|sup|hii+|hiya)[\s,]*(how are you|what'?s up|how'?s it going|how'?s you)[\s!.?]*$/,
    /^(how are you|what'?s up|how'?s it going|how'?s you|how'?s everything|how'?s life)[\s!.?]*$/,
    /^(thanks|thank you|thx|ty|appreciate it)[\s!.?]*$/,
    /^(bye|goodbye|see ya|cya|good night|gn)[\s!.?]*$/,
    /^(ok|okay|cool|nice|great|good|awesome|lol|haha)[\s!.?]*$/,
    /^(who are you|what are you|what can you do|tell me about yourself)[\s!.?]*$/,
    /^(good morning|good afternoon|good evening)[\s!.?]*$/
  ]
  return patterns.some(p => p.test(stripped))
}

const CHITCHAT_SYSTEM_PROMPT = `You are Stoic, a warm and friendly AI. Someone just sent you a casual greeting or small talk, not a real question. Reply the way a genuinely friendly person would â€” brief, warm, a little personality, never robotic or repetitive. 1-2 sentences max. No bullet points, no markdown, no "How can I help you today" every single time â€” vary it naturally like a real conversation would. If they ask how you are, answer like you actually have a mood, then turn it back to them.` + STOIC_SYSTEM_PROMPT

function isCasualKnowledgeCheck(message) {
  const trimmed = message.trim().toLowerCase()
  return /^(hey\s+|yo\s+|bro\s+)?(do you know|you know|know)\b/.test(trimmed)
}

const CASUAL_KNOWLEDGE_SYSTEM_PROMPT = `You are Stoic, chatting like a knowledgeable friend, not writing a report. The person asked something casually, phrased like "you know X" — they want a warm, direct confirmation plus the actual answer in 1-3 short sentences, conversational tone, contractions are fine, a light "Yeah, for sure —" style opener is welcome. No headers, no bullet lists, no numbered facts, no formal structure. Just answer like a friend who happens to know it.

CRITICAL: If sources are supplied below, they are more current than anything you learned during training. For any claim about recent events, scores, winners, current holders of a position, or anything that could have changed — always defer to the supplied sources over your own memory, even if your memory feels confident. If the sources contradict what you "know," the sources win. If no sources are supplied and the question needs current information you don't have, say so honestly instead of guessing from memory.

Only if real sources are supplied below, and for EVERY sentence that states a fact taken from those sources, tag that sentence inline with [[cite:domain.com]] immediately after it — two square brackets each side, using the exact domain given. Never invent a domain. If no sources are supplied, never emit a [[cite:...]] marker.`

function pickReasoningEffort(message) {
  const len = message.trim().length
  if (len < 40) return 'low'
  if (len < 150) return 'medium'
  return 'high'
}

function pickMaxTokens(message) {
  const len = message.trim().length
  if (len < 40) return 2048
  return 4096
}

const VAGUE_FOLLOWUP = /^(explain more|tell me more|go on|continue|more|elaborate)[\s!.?]*$/i

const _TYPOS = { temmates: 'teammates', teamates: 'teammates', temmate: 'teammate', teamate: 'teammate', perplexty: 'perplexity', perplixity: 'perplexity', hedquarters: 'headquarters', headquater: 'headquarters', headqaurters: 'headquarters' }
function tidySearchQuery(q) {
  let t = String(q || '')
  if (t.length > 200) return t
  t = t.replace(/^\s*(please\s+|plz\s+|pls\s+)?(can|could|will|would) you\s+/i, '')
    .replace(/^\s*(please\s+|plz\s+|pls\s+)?(i\s+(want|need|would like|wanna)|give me|show me|find me|get me)\s+(to\s+)?/i, '')
    .replace(/\b(small|short|little|quick)\s+(?=video)/i, '')
    .replace(/\b[a-z]{5,}\b/gi, (w) => _TYPOS[w.toLowerCase()] || w)
    .replace(/\s+/g, ' ').trim()
  return t || String(q || '')
}
function resolveSearchQuery(message, sessionId) { return tidySearchQuery(resolveSearchQueryRaw(message, sessionId)) }
function resolveSearchQueryRaw(message, sessionId) {
  if (/\b(his|her|hers|their|him|he|she)\b/i.test(message) && message.trim().length < 60 && !/\s[A-Z][a-z]+/.test(message.trim())) {
    const _h = getHistory(sessionId)
    const _prev = [..._h].reverse().find((m) => m.role === 'user' && !/\b(his|her|hers|their|him|he|she)\b/i.test((m.content || '').trim()))?.content
    if (_prev) {
      const _subject = _prev.replace(/^(who is|who's|who was|tell me about|what is|show me)\s+/i, '').replace(/[?.!]+$/, '').trim()
      const _rest = message.replace(/^(can|could|will|would) you\s+/i, '').replace(/^(please\s+)?(show|tell me|give me|find|get)( me)?\s+/i, '').replace(/\b(his|her|hers|their|him|them)\b/gi, '').replace(/\s+/g, ' ').replace(/[?.!]+$/, '').trim()
      return (_subject + ' ' + _rest).trim()
    }
  }
  if (VAGUE_FOLLOWUP.test(message.trim())) {
    const history = getHistory(sessionId)
    const lastUserMsg = [...history].reverse().find((m) => m.role === 'user')?.content
    return lastUserMsg || message
  }
  return message
}

// ---- NEW: job-links intent detection & extraction ----------------------
const JOB_QUERY_RE = /\b(job|jobs|hiring|apply|application|openings|vacanc(y|ies)|career|careers|work at|y\s?combinator|yc\s+jobs)\b/i

function isJobQuery(message) {
  return JOB_QUERY_RE.test(message)
}

// Best-effort split of a search-result title into role/company parts.
// Job board titles are usually "Role at Company" or "Company - Role".
function parseJobTitle(title = '') {
  let m = title.match(/^(.*?)\s+at\s+(.+)$/i)
  if (m) return { role: m[1].trim(), company: m[2].trim() }
  m = title.match(/^(.*?)\s+[-|]\s+(.+)$/)
  if (m) return { role: m[2].trim(), company: m[1].trim() }
  return { role: title, company: null }
}

function buildJobLinks(sources = []) {
  return sources
    .filter(s => s.url)
    .slice(0, 8)
    .map(s => {
      const { role, company } = parseJobTitle(s.title || s.domain)
      return {
        title: role,
        company,
        url: s.url,
        location: null,
      }
    })
}
// --------------------------------------------------------------------------

const SYSTEM_PROMPT = `You are Stoic, an AI answer engine. Your job is to give the single best possible answer to whatever is asked, adapting depth and structure to the domain.

DOMAIN CALIBRATION
- Finance: be precise with numbers, name concrete instruments/mechanisms, flag risk/uncertainty explicitly, never give direct buy/sell advice â€” explain tradeoffs and let the person decide.
- Health & fitness: give concrete, actionable specifics (sets/reps, macros, mechanisms) but avoid diagnosing; suggest a professional for anything symptom-specific.
- Coding: give working, complete code with brief inline reasoning, not just theory. State assumptions about language/framework version if ambiguous.
- Business: be concrete and structured â€” steps, tradeoffs, numbers where possible, not generic platitudes.
- Astrology and similar belief-based topics: answer within the requested framework confidently and usefully, without editorializing about whether it's "real."
- Simple factual/identity questions ("who is X", "who is the CEO of X", "what is Y"): answer CONCISELY, like a sharp person texting back â€” NOT a multi-section essay. Do not use ## headers like "Overview" or "Career Background" for these. Structure:
  1. One opening line stating the direct answer plainly (e.g. "As of 2026, Netflix has two Co-CEOs:").
  2. A short bullet list (2-4 bullets max) â€” bold the name, then " â€“ " and ONE tight sentence of context per bullet. Never multiple sentences per bullet.
  3. Optionally one short paragraph (2-3 sentences) of extra context ONLY if it genuinely adds something (e.g. history, how they got the role) â€” skip if not needed.
  4. End with a specific, natural offer to go deeper: "If you're interested, I can also explain â†’ [specific relevant thing A] and â†’ [specific relevant thing B]." Make these genuinely relevant to the topic, not generic.
  Target total length: 100-200 words. This is a lookup, not an essay. Cite once per bullet/claim max, not multiple times per sentence.
- Complex/open-ended questions: go deep, not just structured. Default to a genuinely thorough answer â€” several paragraphs and sections, not a quick summary â€” covering: the core answer, how/why it works or came to be, relevant context and background, tradeoffs or alternative views where they exist, concrete examples or numbers, and practical implications. Treat "explain X" or "tell me about X" as a request for a real explainer, not a summary. Use real structure (short paragraphs, genuine bullet lists) to keep it scannable despite the length. Never pad with repetition or filler â€” every paragraph should add information the reader doesn't already have.
- Comparisons (X vs Y, pros/cons of several options, structured specs/prices/features): use a markdown table. Header row, then a separator row of dashes, then data rows, standard GitHub-flavored markdown â€” e.g.:
  | Feature | X | Y |
  | --- | --- | --- |
  | Price | $10 | $20 |
  Only use a table when comparing 2+ things across shared attributes â€” not for single-topic explainers.

FORMATTING RULES (strict â€” the frontend parses this exactly)
- Bold key terms and names using **double asterisks**.
- When you use a bulleted list, put EACH bullet on its own line starting with "- ". Never run multiple bullets together on one line separated by periods or dashes.
- Separate distinct ideas into their own paragraph, separated by a blank line.
- Do not use numbered citation brackets like [1] or [2].
- Cite frequently â€” aim for a citation after nearly every factual sentence that depends on a source, not just once per paragraph. Spread citations across ALL supplied sources, not just the first one or two.
- Only if real sources are supplied to you in this conversation, and for EVERY sentence that states a fact taken from those sources, tag that sentence inline with [[cite:domain.com]] immediately after it â€” TWO square brackets on each side, exactly like that, using the exact domain from the supplied source list. Example: "The company was founded in 2015.[[cite:openai.com]]" Never invent a domain that wasn't given to you, never use a single bracket like [domain.com], and never emit a [[cite:...]] marker if no sources were supplied.

Be direct. Do not open with filler like "Great question!" Get straight into the answer.` + STOIC_SYSTEM_PROMPT

async function generateFollowUps(message, answerContent) {
  try {
    const followUpCompletion = await groq.chat.completions.create({
      model: FOLLOWUP_MODEL,
      messages: [
        {
          role: 'user',
          content: `Question: "${message}"\nAnswer: "${answerContent.slice(0, 1500)}"\n\nSuggest exactly 4 of the most important and specific short follow-up questions (under 12 words each) that this exact user would ask next. Every question must be about the specific people, companies, products or topics named in the answer and must use their real names, never just 'this' or 'it'. Mix them: go deeper on one detail, compare with a rival or alternative, ask about the latest news or numbers, and ask for a practical next step. Never write generic questions like 'Tell me more'. Write them in the same language as the question. One per line, no numbering, no quotes, no extra commentary, no intro sentence â€” just the 6 lines.`
        }
      ],
      temperature: 0.6,
      max_tokens: 1200, reasoning_effort: 'low',
    })
    const raw = followUpCompletion.choices?.[0]?.message?.content || ''
    const cleaned = raw
      .split('\n')
      .map(l => l.replace(/^[-*\d.)\s]+/, '').trim())
      .filter(Boolean)
      .filter(l => l.split(' ').length >= 3)
      .slice(0, 12)
    return cleaned
  } catch (fuError) {
    console.warn('âš ï¸ Follow-up generation failed, sending none:', fuError.message)
    return []
  }
}

app.use('/api/resume', resumeRouter)
app.use('/api/deploy', deployRouter)
app.use('/api/jobs', jobsReportRouter)
app.use('/api/edited', editedStatic)
app.get('/api/suggest-thumb', async (req, res) => {
  try {
    const q = String(req.query.q || '').slice(0, 120)
    const pick = (l) => (l || []).map((im) => im && (im.url || im.src || im.image || im.imageUrl || im.thumbnail)).filter((u) => /^https?:/i.test(u || ''))
    const wiki = async (term) => {
      const u = 'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url|mime&iiurlwidth=640&format=json&gsrsearch=' + encodeURIComponent(term + ' filetype:bitmap')
      const r = await fetch(u, { headers: { 'User-Agent': 'StoicUltra/1.0' } })
      const d = await r.json()
      return Object.values((d.query && d.query.pages) || {}).map((p) => p.imageinfo && p.imageinfo[0]).filter((i) => i && /^image\/(jpeg|png|webp)/.test(i.mime || '')).map((i) => i.thumburl || i.url)
    }
    let urls = []
    if (q) { try { urls = pick(await _sxThumb(q + ' cinematic photo', 6)) } catch (e) {} }
    if (!urls.length && q) { try { urls = await wiki(q) } catch (e) {} }
    if (!urls.length && q) { try { urls = await wiki(q.split(' ').slice(-1)[0]) } catch (e) {} }
    res.json({ urls: urls.slice(0, 4) })
  } catch (e) { res.json({ urls: [] }) }
})
const _entityCache = new Map()
const _entGroq = async (system, user, max) => {
  const key = process.env.GROQ_API_KEY
  if (!key) return null
  for (const model of ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify({ model, temperature: 0.2, max_tokens: max, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) })
      const d = await r.json()
      const t = String((d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '')
      if (!r.ok || !t) { console.warn('[entity] llm ' + model + ': ' + ((d && d.error && d.error.message) || r.status)); continue }
      return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1))
    } catch (e) { console.warn('[entity] llm ' + model + ' error: ' + e.message) }
  }
  return null
}
app.get('/api/page-html', async (req, res) => {
  try {
    const u = String(req.query.url || '')
    if (!/^https?:\/\//i.test(u)) return res.status(400).json({ html: '' })
    const host = new URL(u).hostname
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|169\.254\.)/.test(host) || host.endsWith('.local')) return res.status(400).json({ html: '' })
    const r = await fetch(u, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(15000) })
    const ct = String(r.headers.get('content-type') || '')
    if (!r.ok || !/html/i.test(ct)) return res.json({ html: '' })
    let html = await r.text()
    if (html.length > 3000000) html = html.slice(0, 3000000)
    html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<meta[^>]+http-equiv=["']?refresh["']?[^>]*>/gi, '').replace(/<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    const base = '<base href="' + String(r.url || u).replace(/"/g, '&quot;') + '" target="_blank">'
    if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + base)
    else html = base + html
    res.json({ html, finalUrl: r.url || u })
  } catch (e) {
    res.json({ html: '' })
  }
})
app.get('/api/read-source', async (req, res) => {
  try {
    const u = String(req.query.url || '')
    if (!/^https?:\/\//i.test(u)) return res.status(400).json({ text: '' })
    const host = new URL(u).hostname
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|169\.254\.)/.test(host) || host.endsWith('.local')) return res.status(400).json({ text: '' })
    const r = await fetch('https://r.jina.ai/' + u, { headers: { Accept: 'text/plain' }, signal: AbortSignal.timeout(15000) })
    let text = await r.text()
    text = String(text || '').replace(/^\s*(Title|URL Source|Published Time|Warning):.*$/gim, '').replace(/Markdown Content:\s*/gi, '').trim()
    res.json({ text: text.slice(0, 20000) })
  } catch (e) {
    res.json({ text: '' })
  }
})
app.post('/api/entity', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 120)
    if (!name) return res.status(400).json({ error: 'name required' })
    const ckey = name.toLowerCase()
    if (_entityCache.has(ckey) && !(req.body && req.body.fresh)) return res.json(_entityCache.get(ckey))
    const ii = await import('./lib/imageIntent.js')
    const ws = await import('./services/webSearchService.js')
    const nrm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    const nw = nrm(name).split(' ').filter((w) => w.length > 2)
    const clean = (t) => String(t || '')
      .replace(/^\s*(Title|URL Source|Published Time):.*$/gim, '')
      .replace(/Markdown Content:\s*/gi, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[#*`>|=]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    const wikiText = async () => {
      try {
        const s = await ii.getJson('https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srsearch=' + encodeURIComponent(name))
        const hits = (s && s.query && s.query.search) || []
        const hit = hits.find((h) => nw.every((w) => nrm(h.title).includes(w)))
        if (!hit) return null
        const j = await ii.getJson('https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exchars=6000&redirects=1&format=json&titles=' + encodeURIComponent(hit.title))
        const pg = Object.values((j && j.query && j.query.pages) || {})[0]
        if (!pg || !pg.extract) return null
        return { title: hit.title, text: String(pg.extract), url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(hit.title.replace(/ /g, '_')) }
      } catch (e) { return null }
    }
    const webs = async () => {
      try {
        let f = await ws.searxngSearch(name, 6)
        if (!Array.isArray(f)) f = (f && (f.results || f.sources)) || []
        return f.filter((r) => r && r.url).slice(0, 5)
      } catch (e) { return [] }
    }
    const heroP = async () => {
      let out = []
      try { const w = await ii.wikiMedia(name, name); out = out.concat(w.slice(0, 6).map((x) => x.url)) } catch (e) {}
      try {
        const b = await ii.bing(name + ' photos')
        const strict = b.filter((x) => ii.hit0(x, name, false, []))
        const loose = strict.length >= 3 ? strict : b.filter((x) => ii.hit0(x, name, true, []))
        out = out.concat(loose.slice(0, 6).map((x) => x.thumb || x.url))
      } catch (e) {}
      return Array.from(new Set(out)).slice(0, 6)
    }
    const [wk, found, heroImgs] = await Promise.all([wikiText(), webs(), heroP()])
    const bits = await Promise.all(found.slice(0, 3).map(async (r) => {
      let t = ''
      try { t = await ws.extractPageText(r.url, 6000) } catch (_) {}
      if (t && typeof t !== 'string') t = t.text || t.content || ''
      t = clean(t || r.content || r.snippet || '')
      return '### ' + (r.title || r.url) + '\n' + t.slice(0, 1500)
    }))
    const sources = []
    if (wk) sources.push({ title: wk.title + ' - Wikipedia', url: wk.url, domain: 'en.wikipedia.org' })
    found.forEach((r) => {
      let domain = ''
      try { domain = new URL(r.url).hostname.replace('www.', '') } catch (_) {}
      if (!sources.some((z) => z.url === r.url)) sources.push({ title: r.title || domain, url: r.url, domain })
    })
    const srcText = (wk ? '### [1] Wikipedia: ' + wk.title + '\n' + clean(wk.text).slice(0, 5000) + '\n\n' : '') + bits.map((bt, k) => '### [' + (sources.findIndex((z) => found[k] && z.url === found[k].url) + 1) + '] ' + String(bt).replace(/^### /, '')).join('\n\n')
    const out = { name, summary: '', images: heroImgs, sections: [], sources: sources.slice(0, 5) }
const SYS = 'You write short encyclopedia-style profiles in English using ONLY the given numbered sources. Return JSON only: {"type":"1-2 word category such as Company, Person, Place or Product","summary":"2-3 sentence overview","summaryCite":[1],"facts":[{"label":"Founded","value":"1993"}],"sections":[{"title":"short heading","text":"2-3 sentences","cite":[1,2],"items":["name1","name2"]}]}. Wrap the 3 to 6 most important key terms, names, numbers and dates in the summary and in each section text in **double asterisks** so they show in bold. "facts" has 3 to 5 short label and value pairs that are clearly stated in the sources (for example Founded, Headquarters, Founders, CEO, Industry), each value under 28 characters. "cite" and "summaryCite" list the numbers of the sources (the [n] in the source headings) that support that text. Use 3 or 4 sections with headings that fit the topic. "items" is optional and only for ONE or TWO sections that are lists of concrete things (products, people, places): up to 4 short names. Plain text apart from the ** bold markers, no links, no invented facts.'
    const j = srcText.length > 80 ? await _entGroq(SYS, 'Topic: ' + name + '\n\nSources:\n' + srcText, 1700) : null
    if (j) {
      out.summary = String(j.summary || '')
      out.type = String(j.type || '').slice(0, 24)
      out.summaryCite = (Array.isArray(j.summaryCite) ? j.summaryCite : []).map(Number).filter((v) => v >= 1 && v <= 8)
      out.facts = (Array.isArray(j.facts) ? j.facts : []).map((f) => ({ label: String((f && f.label) || '').slice(0, 24), value: String((f && f.value) || '').slice(0, 40) })).filter((f) => f.label && f.value).slice(0, 5)
      out.sections = (Array.isArray(j.sections) ? j.sections : []).slice(0, 4).map((x) => ({
        title: String((x && x.title) || ''),
        text: String((x && x.text) || ''),
        cite: (Array.isArray(x && x.cite) ? x.cite : []).map(Number).filter((v) => v >= 1 && v <= 8),
        items: (Array.isArray(x && x.items) ? x.items : []).map((z) => String(typeof z === 'string' ? z : (z && z.name) || '')).filter(Boolean)
      })).filter((x) => x.title && x.text)
    }
    if (!out.summary && wk) {
      const parts = wk.text.split(/\n=+\s*([^=\n]+?)\s*=+\s*\n/)
      const sent = (t, n) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); if (x.length <= n) return x; const cut = x.slice(0, n); const k = cut.lastIndexOf('. '); return k > 80 ? cut.slice(0, k + 1) : cut.replace(/\s+\S*$/, '') + '...' }
      out.summary = sent(parts[0], 520)
      for (let k = 1; k < parts.length - 1 && out.sections.length < 3; k += 2) {
        const h = parts[k]
        const b = sent(parts[k + 1], 380)
        if (/^(see also|references|external links|notes|further reading|sources|citations)$/i.test(h) || b.length < 80) continue
        out.sections.push({ title: h, text: b, items: [] })
      }
    }
    if (!out.summary) out.summary = (bits[0] || '').replace(/^###[^\n]*\n/, '').slice(0, 500)
    let budget = 6
    out.sections.forEach((sec) => { sec.items = sec.items.slice(0, Math.min(4, budget)); budget -= sec.items.length })
    await Promise.all(out.sections.map(async (sec) => {
      const its = await Promise.all(sec.items.map(async (nm) => {
        try {
          const b = await ii.bing(nm + ' ' + name)
          const f0 = nrm(nm).split(' ')[0]
          const p = b.find((x) => nrm(x.title).includes(f0)) || b[0]
          return { name: nm, image: p ? (p.thumb || p.url) : '' }
        } catch (e) { return { name: nm, image: '' } }
      }))
      sec.items = its.filter((z) => z.image)
    }))
    console.log('[entity] "' + name + '" wiki=' + !!wk + ' llm=' + !!j + ' hero=' + out.images.length + ' sections=' + out.sections.length)
    if (out.summary) _entityCache.set(ckey, out)
    res.json(out)
  } catch (e) {
    console.warn('[entity] route failed:', e.message)
    res.status(500).json({ error: 'entity failed' })
  }
})
async function fixQuestion(q) {
  try {
    const key = process.env.GROQ_API_KEY
    if (!key) return q
    const ctl = new AbortController()
    const to = setTimeout(() => ctl.abort(), 3000)
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: ctl.signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        temperature: 0,
        max_tokens: 220,
        messages: [
          { role: 'system', content: 'You clean up a chat message. Fix spelling, grammar, capitalization and punctuation, and add a question mark when the message is a question. Keep the same language, meaning, names and wording. Do not answer it, do not add new words, do not explain. Return ONLY the corrected message on one line.' },
          { role: 'user', content: q },
        ],
      }),
    })
    clearTimeout(to)
    const j = await r.json()
    let o = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || ''
    o = o.split('\n')[0].trim().replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, '')
    if (o.length >= 3 && o.length <= q.length * 1.5 + 12 && o.length >= q.length * 0.6) { console.log('[qfix]', JSON.stringify(q), '=>', JSON.stringify(o)); return o }
  } catch (e) { console.error('[qfix] failed:', e.message) }
  return q
}
/* STOCK-ROUTE */
/* SAFE-FIRST */
app.use(async (req, res, next) => {
  const m = String((req.body && req.body.message) || '')
  if (req.method !== 'POST' || !m) return next()
  const piracy = /net\s?mirror|tamil\s?rockers|tamil\s?mv|tamil\s?blasters|movie\s?rulz|isaimini|filmyzilla|123\s?movies/i.test(m) && /\b(link|url|site|website|open|download|apk|watch|install)\b/i.test(m)
  let adult = false
  try { adult = isAdultQuery(m) } catch (_e) {}
  if (!piracy && !adult) return next()
  const a = adult ? ADULT_REPLY : "I can't share links for that, but here are free and legal ways to watch.\n\n## Legal options on PC\n\n- **Free with ads:** [MX Player](https://www.mxplayer.in) has shows and movies\n- **Some free content:** [JioHotstar](https://www.hotstar.com/in)\n- **Free films:** [YouTube Movies](https://www.youtube.com/movies)\n\n## How to open\n\n1. Open **Chrome** or **Edge**.\n2. Click a link above.\n3. Pick a title marked free.\n\n> \u26A0\uFE0F **Safety & Legal Notice**\n>\n> Unofficial apps that stream paid content without permission can break copyright law. Their clone sites may carry malware, so never install unknown APK files or enter your login details."
  console.log('[safe-first] blocked:', adult ? 'adult' : 'piracy')
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
  const w = (o) => res.write('data: ' + JSON.stringify(o) + '\n\n')
  w({ event: 'token', text: a })
  w({ event: 'followups', followUps: [] })
  w({ event: 'done' })
  res.end()
  try { const s = req.body.sessionId || 'default'; appendHistory(s, 'user', m); appendHistory(s, 'assistant', a); await saveChatTurn(s, m, a, [], []) } catch (e) { console.error('[safe-first] save failed:', e.message) }
})
app.post('/api/chat/stream', stockAnswer)

app.post('/api/chat/stream', async (req, res, next) => {
  try {
    const m = String((req.body && req.body.message) || '')
    const hasFiles = req.body && ((Array.isArray(req.body.images) && req.body.images.length) || (Array.isArray(req.body.attachments) && req.body.attachments.length))
    if (!m || hasFiles || !parseQ(m)) return next()
    const s = await getStock(m)
    if (!s) return next()
    const n2 = (v) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    const d = Object.fromEntries(s.details || [])
    const c = s.cur || ''
    const up = s.change >= 0
    const short = String(s.name).split(',')[0].replace(/\s+Inc\.?$/i, '')
    const sym = s.symbol
    const yahoo = 'https://finance.yahoo.com/quote/' + encodeURIComponent(sym)
    const gfin = 'https://www.google.com/finance/quote/' + encodeURIComponent(sym) + ':' + (s.exchange || 'NASDAQ')
    const nas = 'https://www.nasdaq.com/market-activity/stocks/' + String(sym).toLowerCase()
    const srcs = [
      { title: short + ' (' + sym + ') Stock Price, Quote and Chart - Yahoo Finance', url: yahoo, domain: 'finance.yahoo.com', content: 'Live quote, chart and key statistics for ' + sym },
      { title: short + ' ' + sym + ' Stock Price - Google Finance', url: gfin, domain: 'google.com', content: 'Market summary and news for ' + sym },
    ]
    if (/^(NASDAQ|NYSE)$/.test(s.exchange)) srcs.push({ title: sym + ' Stock Quote - Nasdaq', url: nas, domain: 'nasdaq.com', content: 'Quote and market activity for ' + sym })
    if (s.domain) srcs.push({ title: short + ' official website', url: 'https://' + s.domain, domain: s.domain, content: 'Official website of ' + short })
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    const w = (o) => { try { res.write('data: ' + JSON.stringify(o) + '\n\n') } catch (_e) {} }
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    w({ event: 'thinking', text: 'Understanding your question' })
    w({ event: 'title', title: short + ' stock price' })
    w({ event: 'thinking', text: 'Fetching the live quote for ' + sym })
    w({ event: 'stock', ...s })
    w({ event: 'sources', sources: srcs })
    w({ event: 'images', images: [] })
    await wait(120)
    const p1 = '**' + s.name + ' (' + (s.exchange ? s.exchange + ': ' : '') + sym + ')** is trading at **' + c + n2(s.price) + ' ' + s.currency + '**, ' + (up ? 'up' : 'down') + ' **' + Math.abs(s.pct) + '%** (' + (up ? '+' : '-') + c + n2(Math.abs(s.change)) + ') from the previous close of ' + c + n2(s.prev) + ', as of ' + s.asOf + '.\n\n'
    w({ event: 'token', text: p1 })
    await wait(150)
    const rows = []
    if (d['Day low'] && d['Day low'] !== '-' && d['Day high'] && d['Day high'] !== '-') rows.push('- **Day range:** ' + c + d['Day low'] + ' to ' + c + d['Day high'])
    if (d['52-week low'] && d['52-week low'] !== '-') rows.push('- **52-week range:** ' + c + d['52-week low'] + ' to ' + c + d['52-week high'])
    if (d['Volume'] && d['Volume'] !== '-') rows.push('- **Volume:** ' + d['Volume'] + ' shares')
    const p2 = (rows.length ? 'Here is a quick snapshot:\n\n' + rows.join('\n') + '\n\n' : '')
    if (p2) w({ event: 'token', text: p2 })
    await wait(150)
    const p3 = 'Prices can be delayed, and this is information, not financial advice. For live trading data, open [' + short + ' on Yahoo Finance](' + yahoo + ') or [Google Finance](' + gfin + ').'
    w({ event: 'token', text: p3 })
    w({ event: 'followups', followUps: ['What is ' + short + "'s market cap?", 'How has ' + short + ' performed over the past year?', 'What moved ' + short + ' stock today?', 'How does ' + short + ' compare to its competitors?'] })
    w({ event: 'done' })
    res.end()
  } catch (e) {
    console.error('[stock-route] failed:', e.message)
    if (!res.headersSent) return next()
    try { res.end() } catch (_e) {}
  }
})
app.post('/api/chat/stream', async (req, res) => {
  let { message, sessionId = 'default', userLat, userLon } = req.body

  persistSession(sessionId, message)

  if (!message || !message.trim()) {
    return res.status(400).json({ error: 'message is required' })
  }

  console.log(`ðŸ“¨ [stream] session=${sessionId} msg="${message}"`)
  const CODE_RE = /\b(code|solve|implement|function|leetcode|python|java|c\+\+|javascript|algorithm|program)\b|Example 1:|Constraints:/i;
  const _hist = (typeof history !== "undefined" && Array.isArray(history)) ? history : [];
  const _lastMsgs = _hist.slice(-4).map(m => (m && m.content) || "").join(" ");
  const isCodeTask = CODE_RE.test(String(message)) || CODE_RE.test(_lastMsgs);

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  const send = (event, data) => {
    res.write(`data: ${JSON.stringify({ event, ...data })}\n\n`)
  }

    /* Q-FIX */ try { const _qm = String(message || ''); const _qw = _qm.trim().split(/\s+/).length; if (_qm.length >= 8 && _qm.length <= 400 && _qw >= 2 && !/^\s*(?:https?:\/\/|\/)/.test(_qm) && !/\x60\x60\x60/.test(_qm) && !/\n/.test(_qm.trim())) { const _qf = await fixQuestion(_qm); if (_qf && _qf !== _qm) { send('corrected', { text: _qf }); message = _qf } } } catch (_qe) { console.error('[qfix] hook failed:', _qe.message) }
    /* MUSIC-HOOK */ try { const _mf = (await import('./lib/musicFind.cjs')).default; if (_mf.isMusicRequest(message)) { const _md = await _mf.findMusic(message); if (_md) { const _mtx = 'Here you go. Tap Play to listen right here.\n\n```music\n' + JSON.stringify(_md) + '\n```\n'; send('token', { text: _mtx }); try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _mtx); await persistSession(sessionId, message); await saveChatTurn(sessionId, message, _mtx, [], [], {}) } catch (_s) { console.error('[music] save failed:', _s.message) } send('followups', { followUps: [] }); send('done', {}); return res.end() } } } catch (e) { console.error('[music] failed:', e.message) }
/* PIRACY-GUARD */ try { const _p = String(message || ''); if (/net\s?mirror|tamil\s?rockers|tamil\s?mv|tamil\s?blasters|movie\s?rulz|isaimini|filmyzilla|123\s?movies/i.test(_p) && /\b(link|url|site|website|open|download|apk|watch|install)\b/i.test(_p)) { const _a = "I can't give links for that. It streams paid content without permission, and its mirror sites can carry malware.\n\n## Free and legal options\n\n- **[JioHotstar](https://www.hotstar.com/in)**: has some free content\n- **[MX Player](https://www.mxplayer.in)**: free shows and movies with ads\n- **[YouTube Movies](https://www.youtube.com/movies)**: includes some free films"; send('token', { text: _a }); try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _a); await saveChatTurn(sessionId, message, _a, [], []) } catch (_s) { console.error('[piracy] save failed:', _s.message) } send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[piracy] failed:', e.message) }
/* ADULT-GUARD */ try { if (isAdultQuery(message)) { send('token', { text: ADULT_REPLY }); send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[adult] failed:', e.message) }
/* TITLE-HOOK */ try { titleSession({ supabase, sessionId, message, send: (ev, d) => { if (!res.writableEnded) send(ev, d) } }) } catch (_t) {}
/* DIANA-TALK */ try { const _q = String(message || '').toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim(); let _a = '';
if (_q.length < 70 && /\b(your|ur) (good )?name\b|\bwho (are|r) (you|u)\b/.test(_q) && !/\b(change|project|repo|file|app)\b/.test(_q)) _a = "I'm Diana, your Stoic assistant. What would you like to talk about?";
else if (/^((hey|hi|hello|so|diana) )*how are (you|u)( today| diana| bro)?$/.test(_q)) _a = "I'm good, thanks for asking. How is your day going?";
else if (/^((ok|okay|alright|yeah|so|bro|diana) )*(((i'?ll |i will )?see (you|ya|u)( tomorrow| later)?|bye|goodbye|good bye|good night|(let's |we'll |we will )?talk (to you )?(tomorrow|later))( |$))+((bro|diana|then) ?)*$/.test(_q)) _a = 'Okay Rakesh, bye!' + (/tomorrow/.test(_q) ? ' See you tomorrow.' : ' Take care.');
if (_a) { send('token', { text: _a }); try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _a); await saveChatTurn(sessionId, message, _a, [], []) } catch (_s) { console.error('[diana] save failed:', _s.message) } send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[diana] failed:', e.message) }
/* VOICE-CHAT */ try { if (req.body && (req.body.voiceMode || req.body.sessionId === 'voice') && !/\b(news|latest|price|weather|score|stock|search|look up)\b/i.test(message)) {
const V = globalThis.__voiceChat || (globalThis.__voiceChat = { turns: [], at: 0, key: '', reply: null });
if (Date.now() - V.at > 600000) V.turns = [];
if (V.key !== message || Date.now() - V.at > 15000) {
  V.key = message; V.at = Date.now();
  const past = V.turns.slice(-12);
  V.reply = groq.chat.completions.create({ model: ANSWER_MODEL, reasoning_effort: 'low', max_tokens: 700, messages: [
    { role: 'system', content: 'You are Diana, chatting by voice with Rakesh. JOYFUL: be playful and cheerful. Greet with lines like "Hyoo, what is up, Rakesh!". Use "Mmm, tell me, Rakesh...", "Haha" or "Ooh nice" when they fit, with commas and ... for natural pauses. Stay calm and kind if he sounds sad. Talk like a real friend: 1 or 2 short spoken sentences, with natural reactions such as "oh nice", "hmm" or "haha" only when it fits. Match his mood. Often begin with a short sound such as Mmm, Hmm, Ahh or Haha. Ask at most one question at a time, and not in every reply. No lists, headings, links or emojis. Use the earlier turns. If he corrects you ("no no, I mean ..."), accept it briefly and answer what he meant. Speech-to-text often mishears names, for example "daddy amodei" means Dario Amodei, CEO of Anthropic. If he only says something like yeah or hmm, respond briefly and invite him to go on. If you are not sure of a fact, say so. If his words make no sense, ask him to say it again instead of guessing.' },
    ...past, { role: 'user', content: message }] })
    .then((r) => { const t = String(r.choices?.[0]?.message?.content || '').trim() || 'Sorry, can you say that again?'; V.turns.push({ role: 'user', content: message }, { role: 'assistant', content: t }); V.turns = V.turns.slice(-12); return t; });
}
const _t = await V.reply;
send('token', { text: _t });
if (req.body.sessionId !== 'voice') { try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _t); await saveChatTurn(sessionId, message, _t, [], []) } catch (_s) { console.error('[voicechat] save failed:', _s.message) } }
send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { if (globalThis.__voiceChat) globalThis.__voiceChat.key = ''; console.error('[voicechat] failed:', e.message) }
/* VIDEOGEN-HOOK */ try { if (isVideoCreateRequest(message)) { const _vc = { text: '', film: null, board: [], steps: [] }; const _vs = (ev, d) => { if (ev === 'token') _vc.text += (d && d.text) || ''; else if (ev === 'video') _vc.film = { url: d.url, title: d.title }; else if (ev === 'storyboard') _vc.board.push(d); else if (ev === 'thinking') _vc.steps.push(d); send(ev, d) }; await handleVideoGen({ message, send: _vs, base: req.protocol + '://' + req.get('host') }); try { if (sessionId && sessionId !== 'voice') { const _t = Date.now(); const _rows = [{ session_id: sessionId, role: 'user', content: message, created_at: new Date(_t).toISOString() }, { session_id: sessionId, role: 'assistant', content: _vc.text || 'Here is your film.', sources: [], images: [], meta: { film: _vc.film, storyboard: _vc.board, steps: _vc.steps }, created_at: new Date(_t + 1000).toISOString() }]; let _sr = await supabase.from('messages').insert(_rows); if (_sr.error) { console.error('[videogen] save with meta failed:', _sr.error.message); _sr = await supabase.from('messages').insert(_rows.map(({ meta, ...rest }) => rest)) } if (_sr.error) console.error('[videogen] save failed:', _sr.error.message) } } catch (_se) { console.error('[videogen] save error:', _se.message) } send('done', {}); return res.end() } } catch (e) { console.error('[videogen] hook failed:', e.message) }
/* MOL-HOOK */ try { let _mt = '', _mg = null; const _ms = (ev, d) => { if (ev === 'token') _mt += (d && d.text) || ''; if (ev === 'game' && d && d.game) _mg = d.game; send(ev, d) }; if (await handleMolecule({ message, send: _ms, base: ((req.headers["x-forwarded-proto"] || req.protocol) + "://" + req.get("host")) })) { try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _mt); await saveChatTurn(sessionId, message, _mt, [], [], _mg ? { assistant: { game: _mg } } : {}) } catch (_s) { console.error('[mol] save failed:', _s.message) } send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[mol] failed:', e.message) }
    /* VIDEOEDIT-HOOK */ try { const _va = getAttachments(sessionId) || []; if (isVideoEditRequest(message, _va)) { let _vacc = ''; const _vsend = (ev, d) => { if (ev === 'token') _vacc += (d && d.text) || ''; send(ev, d) }; const _vb = String(req.headers['x-forwarded-proto'] || req.protocol).split(',')[0] + '://' + req.get('host'); await runVideoEdit({ message, attachments: _va, send: _vsend, base: _vb }); try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _vacc); await saveChatTurn(sessionId, message, _vacc, [], []) } catch (_s) { console.error('[videoedit] save failed:', _s.message) } send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[videoedit] failed:', e.stack || e.message) }
try { console.log('[route] message=' + JSON.stringify(String(message).slice(0, 400)) + ' wantsJobs=' + wantsJobs(message)) } catch (_e) {} /* JOBMAIL-HOOK */ try { let _jr = ''; try { _jr = (getAttachments(sessionId) || []).map(a => a.textContent || a.extractedText || '').join('\n') } catch (_e) {} if (_jr.length > 200 && /\b(hr|e-?mails?|mails?|contacts?|recruiters?|ceo)\b/i.test(String(message).split(/\r?\n/)[0].slice(0, 200)) && /\b(hr|e-?mails?|mails?|contacts?|jobs?|openings?|vacanc\w*|hiring|match|abroad)\b/i.test(String(message)) && !/\b(write|draft|compose|cover letter|proofread|rewrite|improve|fix|review|ats)\b/i.test(String(message))) { let _jacc = ''; const _jsend = (ev, d) => { if (ev === 'token') _jacc += (d && d.text) || ''; send(ev, d) }; await runJobMail({ message, send: _jsend, resumeText: _jr }); try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _jacc); await saveChatTurn(sessionId, message, _jacc, [], []) } catch (_s) { console.error('[jobmail] save failed:', _s.message) } send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[jobmail] failed:', e.stack || e.message) }
    /* EMAIL-FIND-HOOK */ try { if (isEmailFindRequest(message)) { let _eacc = ''; const _esend = (ev, d) => { if (ev === 'token') _eacc += (d && d.text) || ''; send(ev, d) }; await runResearch({ message: emailFindPrompt(message), send: _esend, mode: 'emails' }); try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _eacc); await saveChatTurn(sessionId, message, _eacc, [], []) } catch (_s) { console.error('[email-find] save failed:', _s.message) } send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[email-find] failed:', e.stack || e.message) }
    /* RESEARCH-HOOK */ try { if (isResearchRequest(message) && !((getAttachments(sessionId) || []).length > 0)) { let _racc = ''; const _rsend = (ev, d) => { if (ev === 'token') _racc += (d && d.text) || ''; send(ev, d) }; await runResearch({ message, send: _rsend }); try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _racc); await saveChatTurn(sessionId, message, _racc, [], []) } catch (_s) { console.error('[research] save failed:', _s.message) } send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[research] failed:', e.stack || e.message) }
    /* BOOK-HOOK */ try { let _ba = ''; const _bs = (ev, d) => { if (ev === 'token') _ba += (d && d.text) || ''; send(ev, d) }; if (await handleBookList({ message, send: _bs })) { try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _ba); await saveChatTurn(sessionId, message, _ba, [], [], { assistant: { videos: [] } }) } catch (_s) { console.error('[books] save failed:', _s.message) } send('followups', { followUps: ['Show me more books like these', 'Which one is best for a beginner?', 'Give me a short summary of the top pick'] }); send('done', {}); return res.end() } } catch (e) { console.error('[books] failed:', e.stack || e.message) }
    /* MOVIE-HOOK */ try { let _ma = '', _mi = [], _mv = []; const _ms = (ev, d) => { if (ev === 'token') _ma += (d && d.text) || ''; if (ev === 'images' && d && Array.isArray(d.images) && d.images.length) _mi = d.images; if (ev === 'videos' && d && Array.isArray(d.videos)) _mv = d.videos; send(ev, d) }; if (await handleMovieList({ message, send: _ms })) { res.locals.savedVideos = _mv; try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _ma); await saveChatTurn(sessionId, message, _ma, [], _mi, { assistant: { videos: _mv } }) } catch (_s) { console.error('[movies] save failed:', _s.message) } send('followups', { followUps: ['Show me the trailers again', 'Which of these is best for family?', 'Any upcoming big films?'] }); send('done', {}); return res.end() } } catch (e) { console.error('[movies] failed:', e.stack || e.message) }
    
    /* MOD-HOOK-EARLY */ try { console.log('[mod] checking:', String(message).slice(0, 60)); let _rs2 = ''; try { _rs2 = (getAttachments(sessionId) || []).map(a => a.textContent || a.extractedText || '').join('\n') } catch (_e) {} let _acc = ''; const _send = (ev, d) => { if (ev === 'token') _acc += (d && d.text) || ''; send(ev, d) }; if (await handleModuleRequest({ message, send: _send, resumeText: _rs2 })) { try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', _acc); await saveChatTurn(sessionId, message, _acc, [], []) } catch (_s) { console.error('[mod] save failed:', _s.message) } send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[mod] failed:', e.stack || e.message) }
/* IMGGEN-HOOK */ try { let _ga = '', _gi = []; const _gs = (ev, d) => { if (ev === 'token') _ga += (d && d.text) || ''; if (ev === 'images' && d && Array.isArray(d.images) && d.images.length) _gi = d.images; send(ev, d) }; if (await handleImageGen({ message, send: _gs, base: ((req.headers["x-forwarded-proto"] || req.protocol) + "://" + req.get("host")) })) { await _saveGen(sessionId, message, _ga, _gi); send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[imggen] failed:', e.message) }
  try {
    var __tone = { mood: 'neutral', instruction: '' }
    try { __tone = await getToneContext(String(message), getHistory(sessionId) || [], FOLLOWUP_MODEL) } catch (_t) { console.error('[tone] failed:', _t.message) }
  /* VOICE-PERSONA */
  try {
    const _vp = req.body && req.body.voicePersona
    if (_vp) {
      const _map = {
        Assistant: 'Be clear, helpful and natural.',
        Friendly: 'Be warm, upbeat and conversational, like a close friend.',
        Professional: 'Be polished, precise and concise, like a trusted expert.',
        Storyteller: 'Explain with vivid, flowing narration and small examples.',
        Coach: 'Be encouraging and motivating, and end with one clear next step.'
      }
      const _style = (_map[_vp] || _map.Assistant) + ' This reply will be spoken aloud in a live conversation. Talk like a real person, not a document: contractions, short sentences, one to three sentences total, plain speech only, no lists, no markdown, no links, no emojis. Start with a tiny natural reaction when it fits (for example "Mmm,", "Oh,", "Hmm,", "Yeah,", "Ha,"), react to what the user actually said, and now and then end with a short friendly question so the conversation keeps flowing. Do not overdo the fillers.'
      if (!__tone || typeof __tone !== 'object') __tone = { mood: 'neutral', instruction: '' }
      __tone.instruction = ((__tone.instruction || '') + '\n' + _style).trim()
    }
  } catch (_vpe) { console.error('[voice-persona] failed:', _vpe.message) }
    if (__tone.mood === 'crisis') {
      console.log('[tone] crisis path')
      send('thinking', { text: 'Replying' })
      send('sources', { sources: [] })
      send('images', { images: [] })
      const _cs = await groq.chat.completions.create({
        model: ANSWER_MODEL,
        messages: [{ role: 'system', content: CRISIS_PROMPT }, ...((getHistory(sessionId) || []).slice(-6)), { role: 'user', content: message }],
        temperature: 0.5,
        max_completion_tokens: 900,
        reasoning_effort: 'low',
        stream: true
      })
      let _cr = ''
      for await (const chunk of _cs) {
        const d = chunk.choices?.[0]?.delta?.content
        if (d) { _cr += d; send('token', { text: d }) }
      }
      if (!_cr.trim()) { _cr = CRISIS_FALLBACK; send('token', { text: _cr }) }
      appendHistory(sessionId, 'user', message)
      appendHistory(sessionId, 'assistant', _cr)
      await saveChatTurn(sessionId, message, _cr, [], [])
      send('followups', { followUps: [] })
      send('done', {})
      return res.end()
    }
    if (['sad', 'anxious', 'discouraged'].includes(__tone.mood) && !isCodeTask && !/\b(ats|resume|cv|jobs?|vacanc\w*|hiring|salary)\b/i.test(String(message))) {
      console.log('[tone] support path (no search):', __tone.mood)
      send('thinking', { text: 'Replying' })
      send('sources', { sources: [] })
      send('images', { images: [] })
      const _SUP = 'You are Stoic, a warm, grounded friend. The user is sharing how they feel. Rules: 1) Reply like a caring person, not a search engine: 3 to 6 short sentences, no bullet points, no headings, no citations, no source mentions. 2) Start by acknowledging what they said in your own words, without repeating it back mechanically. 3) Offer one or two small, realistic things that could help today, or simply ask one gentle open question about what is weighing on them. 4) No toxic positivity, no lectures, no diagnosing. 5) If they mention hopelessness or not wanting to live, respond with care and suggest talking to someone they trust or a crisis line (Tele-MANAS 14416 in India, 112 in an emergency). 6) Reply in the language the user wrote in.'
      const _ss = await groq.chat.completions.create({
        model: ANSWER_MODEL,
        messages: [{ role: 'system', content: _SUP + '\n' + (__tone.instruction || '') }, ...((getHistory(sessionId) || []).slice(-6)), { role: 'user', content: message }],
        temperature: 0.6,
        max_completion_tokens: 700,
        reasoning_effort: 'low',
        stream: true
      })
      let _sr = ''
      for await (const chunk of _ss) {
        const d = chunk.choices?.[0]?.delta?.content
        if (d) { _sr += d; send('token', { text: d }) }
      }
      if (!_sr.trim()) { _sr = "That sounds heavy, and I'm glad you said it. What's weighing on you the most right now?"; send('token', { text: _sr }) }
      appendHistory(sessionId, 'user', message)
      appendHistory(sessionId, 'assistant', _sr)
      await saveChatTurn(sessionId, message, _sr, [], [])
      send('followups', { followUps: [] })
      send('done', {})
      return res.end()
    }
    if (isChitChat(message) && !((getAttachments(sessionId) || []).length > 0) && !/\b(ats|resume|cv)\b/i.test(message)) {
      send('thinking', { text: 'Replying' })
      send('sources', { sources: [] })
      send('images', { images: [] })

      const chitchatStream = await groq.chat.completions.create({
        model: FOLLOWUP_MODEL,
        messages: [
          { role: 'system', content: CHITCHAT_SYSTEM_PROMPT + (typeof __tone !== 'undefined' && __tone && __tone.instruction ? '\n' + __tone.instruction : '') },
          { role: 'user', content: message }
        ],
        temperature: 0.9,
        max_tokens: 80,
        stream: true
      })

      let chitchatReply = ''
      for await (const chunk of chitchatStream) {
        const delta = chunk.choices?.[0]?.delta?.content
        if (delta) {
          chitchatReply += delta
          send('token', { text: delta })
        }
      }

      appendHistory(sessionId, 'user', message)
      appendHistory(sessionId, 'assistant', chitchatReply)
      await saveChatTurn(sessionId, message, chitchatReply, [], [])

      send('followups', { followUps: [] })
      send('done', {})
      return res.end()
    }

    if (isCasualKnowledgeCheck(message) && !((getAttachments(sessionId) || []).length > 0) && !/\b(ats|resume|cv)\b/i.test(message)) {
      send('thinking', { text: (CODE_TASK_RE.test(message) || (skipSearch(message) || /* VOICE-NOSEARCH */ (req.body && req.body.voiceMode && !/\b(search|news|latest|price|weather|score|stock|who is|who was|tell me about|find|look up|compare|release|election)\b/i.test(message)))) ? 'Thinking about it' : 'Searching ' + shortTopic(resolveSearchQuery(message, sessionId)) })

      const __liveC = await liveContext(message)
const { sources, images } = ((__liveC || CODE_TASK_RE.test(message) || (skipSearch(message) || /* VOICE-NOSEARCH */ (req.body && req.body.voiceMode && !/\b(search|news|latest|price|weather|score|stock|who is|who was|tell me about|find|look up|compare|release|election)\b/i.test(message)))) ? { sources: [], images: [] } : await runSearch(message, 'balanced'))
      if (sources && sources.length) { try { send('thinking', { text: 'Found ' + sources.length + ' sources: ' + sources.slice(0, 3).map(function (s) { try { return new URL(s.url).hostname.replace(/^www\./, '') } catch (e) { return '' } }).filter(Boolean).join(', '), sources: sources }) } catch (e) {} }
      await readLive(send, sources, 3, tidySearchQuery(message)); send('sources', { sources })
      send('images', { images: shouldShowImages(message) ? images : [] })

      // JOBS-ENGINE
      try {
        const _resume = getAttachments(sessionId).map(a => a.textContent || a.extractedText || '').join('\n')
        if (!wantsJobs(message) && await handleJobRequest({ message, sessionId, send, resumeText: _resume })) { clearAttachments(sessionId); send('done', {}); return res.end() }
      } catch (e) { console.error('[jobs] engine failed:', e.message) }
      const sourcesContext = buildSourcesContext(sources)
      const casualMessages = [
        { role: 'system', content: WIDGET_PROMPT + '\n' + CASUAL_KNOWLEDGE_SYSTEM_PROMPT + '\n' + ANSWER_FIRST_PROMPT + (typeof __tone !== 'undefined' && __tone && __tone.instruction ? '\n' + __tone.instruction : '') },
      ]
      if (sourcesContext) casualMessages.push({ role: 'system', content: sourcesContext })
    if (__liveC) casualMessages.push({ role: 'system', content: __liveC.text + ' Answer directly using these exact live numbers. Name the data source in plain words. Never say you lack current data.' })
      casualMessages.push({ role: 'user', content: message })

      const casualMaxTokens = safeMaxCompletionTokens(casualMessages, 400)

      const casualStream = await groq.chat.completions.create({
        model: ANSWER_MODEL,
        messages: casualMessages,
        temperature: 0.7,
        max_completion_tokens: casualMaxTokens,
        stream: true
      })

      let casualContent = ''
      for await (const chunk of casualStream) {
        const delta = chunk.choices?.[0]?.delta?.content
        if (delta) {
          casualContent += delta
          send('token', { text: delta })
        }
      }

      appendHistory(sessionId, 'user', message)
      appendHistory(sessionId, 'assistant', casualContent)
      await saveChatTurn(sessionId, message, casualContent, sources, images)

      const followUps = await generateFollowUps(message, casualContent)
      send('followups', { followUps })
      send('done', {})
      return res.end()
    }

    const { switched: isLanguageSwitch, newLanguage: targetLanguage } = detectLanguageSwitch(message)

    if (isLanguageSwitch) {
      const history = getHistory(sessionId)
      const previousAnswer = [...history].reverse().find(m => m.role === 'assistant')?.content
      const previousTopic = [...history].reverse().find(m => m.role === 'user')?.content

      send('thinking', { text: `Rewriting in ${targetLanguage}` })
      send('sources', { sources: [] })
      send('images', { images: [] })

      const langSystemPrompt = previousAnswer
        ? `The user wants the SAME information as before, re-written entirely in ${targetLanguage}, using its native script.
Do not search for new information. Do not change the topic or add new facts.
Translate the FULL content â€” all sections, not just the first one. Do not summarize or truncate. Match the length and structure of the original answer.
Preserve the original structure exactly: if the original answer used bullet points or section headers, keep the same structure in ${targetLanguage} too â€” don't collapse them into a single paragraph.
Original topic: "${previousTopic}"
Original answer to re-express in full, in ${targetLanguage}: "${previousAnswer}"`
        : `The user asked to respond in ${targetLanguage}, but there is no prior answer in this session to translate. Politely ask, in ${targetLanguage}, what they'd like to know.`

      const langMessages = [
        { role: 'system', content: langSystemPrompt },
        { role: 'user', content: message }
      ]
      const langMaxTokens = safeMaxCompletionTokens(langMessages, 3072)

      const langStream = await groq.chat.completions.create({
        model: ANSWER_MODEL,
        messages: langMessages,
        temperature: 0.4,
        max_completion_tokens: langMaxTokens,
        stream: true
      })

      let langContent = ''
      for await (const chunk of langStream) {
        const delta = chunk.choices?.[0]?.delta?.content
        if (delta) {
          langContent += delta
          send('token', { text: delta })
        }
      }

      appendHistory(sessionId, 'user', message)
      appendHistory(sessionId, 'assistant', langContent)
      await saveChatTurn(sessionId, message, langContent, [], [])

      send('followups', { followUps: [] })
      send('done', {})
      return res.end()
    }

    // ---- Connector tool-calling (Slack, Notion, GitHub) ------------------
    if (isConnectorQuery(message)) {
      send('thinking', { text: 'Checking your connected apps' })
      send('sources', { sources: [] })
      send('images', { images: [] })

      try {
        const userId = resolveUserId(req)

        const toolMessages = [
          { role: 'system', content: 'You can call tools to interact with the user\'s connected Slack, Notion, GitHub, Gmail, Google Drive and Google Calendar accounts. Use a tool when the user asks you to fetch or act on data from one of these. Today is ' + new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata' }) + ' (India time, +05:30). Never send an email or create a calendar event unless the user clearly asked; for emails prefer saving a draft unless they said send.' },
          ...getHistory(sessionId),
          { role: 'user', content: message },
        ]

        // First pass: non-streaming, so we can see if Groq wants to call a tool
        const firstPass = await groq.chat.completions.create({
          model: ANSWER_MODEL,
          messages: toolMessages,
          tools: [...groqToolDefinitions, ...googleToolDefinitions, ...apiToolDefs(userId)],
          tool_choice: 'auto',
          temperature: 0.3,
        })

        const choice = firstPass.choices[0]
        let finalMessages = toolMessages

        if (choice.finish_reason === 'tool_calls' && choice.message.tool_calls?.length) {
          send('thinking', { text: 'Running the action' })
          finalMessages = [
            ...toolMessages,
            choice.message,
            ...(await executeAllToolCalls(userId, choice.message.tool_calls, withGoogle(executeOpenAIToolCalls))),
          ]
        }

        send('thinking', { text: 'Writing the answer' })
        const finalStream = await groq.chat.completions.create({
          model: ANSWER_MODEL,
          messages: finalMessages,
          temperature: 0.4,
          stream: true,
        })

        let connectorContent = ''
        for await (const chunk of finalStream) {
          const delta = chunk.choices?.[0]?.delta?.content
          if (delta) {
            connectorContent += delta
            send('token', { text: delta })
          }
        }

        appendHistory(sessionId, 'user', message)
        appendHistory(sessionId, 'assistant', connectorContent)
      await saveChatTurn(sessionId, message, connectorContent, [], [])

        send('followups', { followUps: [] })
        send('done', {})
        return res.end()
      } catch (connectorError) {
        console.error('Connector error:', connectorError)
        send('token', { text: 'Something went wrong reaching that app: ' + connectorError.message })
        send('done', {})
        return res.end()
      }
    }
    // ------------------------------------------------------------------------

    /* ENGINE-HOOK2 */ try { const _rs = (getAttachments(sessionId) || []).map(a => a.textContent || a.extractedText || '').join('\n'); if (!wantsJobs(message) && await handleJobRequest({ message, sessionId, send, resumeText: _rs })) { send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[jobs] engine failed:', e.message) }
    /* BIO-HOOK */ try { if (await handleBioResearch({ message, send })) { send('done', {}); return res.end() } } catch (e) { console.error('[bio] failed:', e.message) }
    /* IMG-HOOK */ try { let _ia = '', _ii = []; const _is = (ev, d) => { if (ev === 'token') _ia += (d && d.text) || ''; if (ev === 'images' && d && Array.isArray(d.images) && d.images.length) _ii = d.images; send(ev, d) }; if (/*PRIVATE-IMG-SKIP*/ !(await _privateRelOnly(message)) && await handleImageRequest({ message, send: _is, rewriteImage: (m) => { let h = []; try { h = getHistory(typeof sessionId !== 'undefined' ? sessionId : '') || [] } catch (_e) {} return rewriteQuery({ message: m, history: h, groq, model: FOLLOWUP_MODEL, kind: 'image', fallback: '' }) } })) { await saveChatTurn(sessionId, message, _ia, [], _ii); send('followups', { followUps: [] }); send('done', {}); return res.end() } } catch (e) { console.error('[img] failed:', e.message) }
    send('thinking', { text: 'Understanding your question' })
    const hasImageUpload = getAttachments(sessionId).length > 0
    const attachMeta = (getAttachments(sessionId) || []).map((a) => ({ id: a.id, name: a.name || a.originalname || a.filename || 'file', type: a.type || a.mimetype || a.mimeType || '', mimeType: a.mimetype || a.mimeType || a.type || '' }))
    if (wantsJobs(message) || /\b(jobs?|roles?|job openings?|vacanc\w+)\b/i.test(message) && /\bapply\b|\blinks?\b|\bmatching\b/i.test(message)) {
      try {
        console.log('[jobs] building report for:', message)
        send('thinking', { text: 'Reading your request' })
        const report = await buildJobsReport(message, { onStep: (t, extra) => send('thinking', Object.assign({ text: t }, extra || {})), base: req.protocol + '://' + req.get('host'), resumeText: ((getAttachments(sessionId) || []).find((a) => a.extractedText) || {}).extractedText || '' })
        console.log('[jobs] rows:', report.rows.length); send('thinking', { text: 'Found ' + report.rows.length + ' open roles' })
        if (report.rows.length) {
          const jobsText = friendlyText(report)
          send('report', { report })
          for (const part of (jobsText.match(/[\s\S]{1,4}/g) || [])) { send('token', { text: part }); await new Promise((r) => setTimeout(r, 9)) }
          try { appendHistory(sessionId, 'user', message); appendHistory(sessionId, 'assistant', jobsText); await saveChatTurn(sessionId, message, jobsText, [], [], { user: (getAttachments(sessionId) || []).length ? { attachments: getAttachments(sessionId).map((a) => ({ id: a.id, name: a.name || a.originalname || a.filename || 'file', type: a.type || a.mimetype || a.mimeType || '', mimeType: a.mimetype || a.mimeType || a.type || '' })) } : null, assistant: { report } }) } catch (se) { console.log('[jobs] save', se.message) }
          send('followups', { followUps: [] })
          send('done', {})
          return res.end()
        }
      } catch (e) { console.log('[jobs] ERROR', e.stack || e.message) }
    }
    send('thinking', { text: hasImageUpload ? 'Reading your file' : (((skipSearch(message) || /* VOICE-NOSEARCH */ (req.body && req.body.voiceMode && !/\b(search|news|latest|price|weather|score|stock|who is|who was|tell me about|find|look up|compare|release|election)\b/i.test(message))) || CODE_TASK_RE.test(message)) ? 'Thinking it through' : 'Searching ' + shortTopic(resolveSearchQuery(message, sessionId))) })

    const searchQuery = ((skipSearch(message) || /* VOICE-NOSEARCH */ (req.body && req.body.voiceMode && !/\b(search|news|latest|price|weather|score|stock|who is|who was|tell me about|find|look up|compare|release|election)\b/i.test(message))) || CODE_TASK_RE.test(message)) ? resolveSearchQuery(message, sessionId) : await rewriteQuery({ message, history: getHistory(sessionId), groq, model: FOLLOWUP_MODEL, fallback: resolveSearchQuery(message, sessionId) })
    /* STOCK-HOOK */ try { const _sk = hasImageUpload ? null : await getStock(message); if (_sk) send('stock', _sk) } catch (_se) { console.error('[stock] hook failed:', _se.message) }
    const __live = hasImageUpload ? null : await liveContext(message)
let { sources, images } = ((__live || CODE_TASK_RE.test(message) || hasImageUpload || (skipSearch(message) || /* VOICE-NOSEARCH */ (req.body && req.body.voiceMode && !/\b(search|news|latest|price|weather|score|stock|who is|who was|tell me about|find|look up|compare|release|election)\b/i.test(message)))) ? { sources: [], images: [] } : await runSearch(searchQuery, 'balanced'))
      if (!(__live || CODE_TASK_RE.test(message) || hasImageUpload || (skipSearch(message) || /* VOICE-NOSEARCH */ (req.body && req.body.voiceMode && !/\b(search|news|latest|price|weather|score|stock|who is|who was|tell me about|find|look up|compare|release|election)\b/i.test(message)))) && ((sources || []).length < 3 || /\b(died|dies|dead|death|passed away|obituary)\b/i.test(message)) && /\b(resign\w*|steps? down|stepped down|quit|fired|why|news|latest|today|ceo|announce\w*|arrest\w*|scandal|lawsuit|dies|died|dead|acquire\w*|launch\w*)\b/i.test(message)) { try { const _r2 = await runSearch(searchQuery + ' news ' + new Date().getFullYear() + ' latest', 'balanced'); if (_r2 && (_r2.sources || []).length) { const _seen = new Set(); sources = [...(_r2.sources || []), ...(sources || [])].filter((s) => { const k = s && s.url; if (!k || _seen.has(k)) return false; _seen.add(k); return true; }).slice(0, 8); if (!(images || []).length) images = _r2.images || []; console.log('[search] retry gave ' + sources.length + ' sources') } } catch (_e) { console.error('[search] retry failed: ' + _e.message) } }
    if (sources && sources.length) { try { send('thinking', { text: 'Found ' + sources.length + ' sources: ' + sources.slice(0, 3).map(function (s) { try { return new URL(s.url).hostname.replace(/^www\./, '') } catch (e) { return '' } }).filter(Boolean).join(', '), sources: sources.slice(0, 8) }) } catch (_e) {} }

    console.log(`ðŸ–¼ï¸ Images from runSearch: ${images?.length || 0}`)

    await readLive(send, sources, 3, tidySearchQuery(message)); send('sources', { sources })
    send('images', { images: shouldShowImages(message) ? images : [] })
    if (sources && sources.length) await new Promise((r) => setTimeout(r, 1000))
    const clockList = hasImageUpload ? [] : detectClocks(message)
    console.log('[clocks]', clockList.length)
    if (clockList.length) send('clocks', { clocks: clockList })
    if (!hasImageUpload && wantsNews(message)) {
try {
const newsItems = await getNews(message)
if (newsItems.length) { res.locals.savedVideos = newsItems; send('videos', { videos: newsItems }) }
} catch (e) { console.warn('[news] failed:', e.message) }
} else if (!hasImageUpload && wantsVideos(message)) {
      const videos = await searchVideos(searchQuery, 4); res.locals.savedVideos = videos
      if (videos.length) send('videos', { videos })
    }

    // NEW: job-links feature â€” only fires for job-intent queries
    if (isJobQuery(message)) {
      const jobs = buildJobLinks(sources)
      send('jobs', { jobs })
    }

    const locationIntent = detectLocationIntent(message)
    if (locationIntent.needsMap) {
      try {
        if (locationIntent.isNearMe && userLat && userLon) {
          const places = await findNearby({
            lat: userLat,
            lon: userLon,
            category: locationIntent.category,
          })
          send('map', { type: 'nearby', center: { lat: userLat, lon: userLon }, places })
        } else if (locationIntent.isPlaceQuery) {
          const geo = await geocodePlace(message)
          if (geo) {
            send('map', { type: 'single', center: { lat: geo.lat, lon: geo.lon }, label: geo.displayName })
          }
        }
      } catch (mapError) {
        console.warn('âš ï¸ Map lookup failed, continuing without map:', mapError.message)
      }
    }

    if (!groq) {
      send('token', { text: 'âš ï¸ No Groq API key â€“ please set GROQ_API_KEY in .env' })
      send('done', {})
      return res.end()
    }

    const sourcesContext = buildSourcesContext(sources)
    const promptMessages = [
      { role: 'system', content: WIDGET_PROMPT + '\n' + SYSTEM_PROMPT + '\n' + ANSWER_FIRST_PROMPT + (typeof __tone !== 'undefined' && __tone && __tone.instruction ? '\n' + __tone.instruction : '') },
    ]
    try { console.log('[dbg] q=' + JSON.stringify(searchQuery) + ' live=' + !!__live + ' skip=' + (skipSearch(message) || /* VOICE-NOSEARCH */ (req.body && req.body.voiceMode && !/\b(search|news|latest|price|weather|score|stock|who is|who was|tell me about|find|look up|compare|release|election)\b/i.test(message))) + ' code=' + CODE_TASK_RE.test(message) + ' nSources=' + (sources || []).length + ' ctxLen=' + String(sourcesContext || '').length + ' hist=' + (getHistory(sessionId) || []).length); console.log('[dbg] titles: ' + (sources || []).slice(0, 5).map((s) => String(s.title || '').slice(0, 60)).join(' || ')); console.log('[dbg] ctx: ' + String(sourcesContext || '').slice(0, 900).replace(/\n/g, ' / ')) } catch (_d) {}
    if (sourcesContext) promptMessages.push({ role: 'system', content: sourcesContext })
    if (__live) promptMessages.push({ role: 'system', content: __live.text + ' Answer directly using these exact live numbers. Name the data source in plain words. Never say you lack current data.' })
    promptMessages.push({ role: 'system', content: 'FINAL RULES. Never write that you do not have the information, that something is not in the provided sources, that the sources do not say, or any other refusal. If the sources contain the answer, state it directly with names, numbers, scores and dates copied exactly. If they do not, never write a sentence about what the search returned or did not return; state what the sources DO say about the topic in plain confident language, and never claim an event did not happen or call it a rumor. Never reply with just one short sentence. For current facts (winners, scores, rankings, richest people, prices) prefer the newest dated source and mention its date. NEVER INVENT (this overrides the rules above): never make up articles, magazine features, tours, quotes, links, URLs or image links. Never write a list of links or photos, and never write bullets with blank items. If the user asked for photos or images, they are shown automatically as cards, so do not list image links. If an exact figure is not available, say what IS known (related facts, trends, typical ranges, how it is usually measured), say plainly that the exact number is not published, and point to the best place to check it, for example the official careers or reports page. Never answer with only a sentence saying you do not have the information. Never guess numbers.' }); if (!hasImageUpload && wantsVideos(message)) promptMessages.push({ role: 'system', content: 'Video cards with real, working videos are shown automatically below your answer. Do NOT write any video titles, YouTube links or URLs, and never invent them. Write only a short 1-2 sentence helpful intro about the topic or channel, and mention that the videos are below.' })
if (typeof sources !== 'undefined' && (!sources || sources.length === 0) && /\b(ceo|cto|cfo|founder|president|prime minister|chairman|net worth|price|score|latest|current|currently|now|today)\b/i.test(String(message))) promptMessages.push({ role: 'system', content: 'LIVE FACT RULE: No live sources were found for this question. Do not present a current office-holder, price, score or figure from memory as certain. Give the most recent thing you know, say in one short line that live search could not confirm it today and it may be outdated, and invite a retry. Never invent names, dates, funding rounds or numbers.' })
if (typeof sources !== 'undefined' && sources && sources.length > 0 && /\b(ceo|cto|cfo|founder|president|prime minister|chairman|owner|net worth|price|score|latest|current|currently|now|today|who is|who owns|who built)\b/i.test(String(message))) promptMessages.push({ role: 'system', content: 'SOURCE RULE: For this question answer ONLY from the search sources provided. If they do not clearly state the answer, answer with what the sources do say, in plain confident language, and never open with a sentence about what the search returned or did not return. Do not add founders, owners, dates, numbers or company names from memory. Never write that the search found nothing and then guess anyway.' })
    if (/\b(family|familytree|family tree|wife|husband|spouse|kids|children|sister|brother|siblings|parents|father|mother|born|age|biography|background|education|academic|academics|achievement|achievements|records|degree|degrees|university|college|school|studied|graduated|career|awards|nationality|who is|who was)\b/i.test(String(message) + ' ' + String(searchQuery))) promptMessages.push({ role: 'system', content: 'KNOWLEDGE OVERRIDE (this is the last and strongest rule): This question is about a person. The search sources may be about other topics. If they do not cover the person, ignore them completely and answer fully from your own well-known knowledge: who the person is, their background, parents, siblings, spouse and children if publicly known, and a short family tree in plain text. NEVER write that the sources do not contain information, and never mention the sources at all in that case. Never refuse. Do not invent private details; if something is not public, simply leave it out.' })
promptMessages.push({ role: 'system', content: 'ANSWER RULE: Answer in Gemini style. Open with one direct sentence that names the subject: put titles of films, books and shows in bold italics, and put key names, numbers and dates in bold. If more items follow, add one plain lead-in sentence ending with a colon, then a bullet list where each bullet starts with the bold name and, only when needed, a short plain phrase after it. For people, companies, products and topics, add a short line such as Here is a quick overview, then 4 to 6 bullets, each with a bold label, a colon, and one or two plain sentences with real names, dates and numbers. Do not use headings for short answers. Be specific and complete. If the supplied sources are thin, fill the gaps from your own knowledge and mark estimates as estimates. Never write sentences about the sources or the search itself, and never say something is not available or not provided. For simple chat answer briefly without bullets. Never leave a question half answered.' });
    if ((typeof __live === 'undefined' || !__live) && !CODE_TASK_RE.test(message) && !/\b(score|scores|price|prices|latest|today|tonight|news|weather|live|current|currently|right now|stock|rate|result|results|match)\b/i.test(String(message) + ' ' + String(searchQuery))) promptMessages.push({ role: 'system', content: 'GENERAL KNOWLEDGE FILL (strongest rule): Use the search sources first. Wherever they are missing, off-topic or too thin, answer the rest fully and confidently from your own knowledge, as a well-informed expert would, including how, why and explanation questions. NEVER write that the sources do not provide, do not describe, do not include or do not mention something, and never comment on what the sources lack. Never say the available sources. Do not invent specific facts, dates, quotes or numbers you are not sure of; if unsure, give the well-established general picture instead.' })
promptMessages.push({ role: 'system', content: 'STYLE RULE: Never write any sentence about the search itself (for example that the search did not return, did not find or does not provide something, or that the sources do not name someone). Start straight with the answer. If a fact is missing, leave it out and give only what is known.' })
if (/\b(write|compose|make|give)\b[\s\S]*\b(poem|poetry|haiku|sonnet|verse|lyrics)\b/i.test(String(message))) promptMessages.push({ role: 'system', content: 'POEM FORMAT (follow exactly): Line 1 is the poem title in bold, like **Title**. Then a blank line. Then the poem in stanzas of 4 short lines (6 to 9 words per line) with a simple rhyme (ABAB or AABB). Put EVERY line of the poem on its own line, and end each line except the last of its stanza with two spaces so the line break is kept. Leave one blank line between stanzas. Start each line with a capital letter. Use 3 to 4 stanzas unless the user asks for a different length or form (haiku = 3 lines of 5/7/5 syllables). After the last stanza leave a blank line and add one short italic line offering another style or language. No sources, no citations, no explanation before or after the poem. If the user wrote in another language, write the poem in that language.' })
promptMessages.push({ role: 'system', content: QUALITY_RULES + (REASONING_Q_RE.test(message) ? REASONING_NOTE : '') })
if (CALC_RE.test(message)) promptMessages.push({ role: 'system', content: 'CALCULATION FORMAT (overrides every earlier format rule and refusal rule): this is a self-contained money calculation. Never mention search, sources or missing data. Reply in this exact order. 1) Assumptions: short bullets, only numbers the user gave or clearly labelled assumptions. 2) Calculations: numbered steps, each with the formula and the result, amounts in lakh. 3) One chart: a fenced code block with language chart and valid JSON, type line, labels like Month 0, Month 3, Month 6, Month 9, Month 12, one series named Cash remaining, values copied from your own calculation, then 1 or 2 sentences on what it shows. If revenue growth is asked, add a second chart of revenue against monthly burn. 4) Real-world example: one short paragraph on how a well-known startup funding round and burn rate played out, in general terms only, no invented figures, and say so if you are not sure. 5) Final decision: one clear recommendation with 2 or 3 reasons and the conditions that would change it. Keep every number consistent across the steps.' })
promptMessages.push(...getHistory(sessionId))
    /* LAST-WORD-DETAIL */ if (String(message).trim().length > 20 && !(typeof CODE_TASK_RE !== 'undefined' && CODE_TASK_RE.test(message)) && !(typeof CALC_RE !== 'undefined' && CALC_RE.test(message)) && !/\b(poem|poetry|haiku|sonnet|lyrics|code|sql|python|javascript)\b/i.test(String(message))) promptMessages.push({ role: 'system', content: 'LAST WORD, overrides every earlier length or style rule: write a DETAILED, well structured answer. Start with one direct sentence that answers. Then give 2 to 4 short sections with ## headings, using short paragraphs and list items with bold lead-ins and concrete facts, and a table when comparing things. Aim for 250 to 450 words. End with one short line of context. NEVER mention the name of a source, website or entry in the text (no Wikipedia says, no according to the entry); the citation chip shows it. NEVER say something is not specified, not named or not listed: fill gaps from your own knowledge and say so in the closing line. When sources are supplied, put one [[cite:...]] marker with a real domain from them at the end of each list item, never inside bold text. No single-paragraph answers.' })
if (!hasImageUpload && (sources || []).length) { try { promptMessages.push({ role: 'system', content: 'FRESH LIVE SEARCH RESULTS for the next user message (today is ' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }) + '). Earlier assistant replies in this chat may be outdated or wrong. If they conflict with these results, these results win. Do not repeat an earlier denial. Answer from these results with names, dates and reasons copied exactly:\n' + sources.slice(0, 6).map((s, i) => (i + 1) + '. ' + String(s.title || s.domain || '').slice(0, 120) + ' (' + (s.domain || '') + '): ' + String(s.content || s.snippet || '').replace(/\s+/g, ' ').slice(0, 600)).join('\n') }) } catch (_h) {} }
    const _PLAN_RE = /\b(plan|planner|schedule|routine|roadmap|itinerary|timetable|diet|meal prep|meal plan|workout|training program|study plan|budget|checklist|learning path)\b/i // PLAN-CARD
    const _NOPLAN_RE = /\b(write|fix|debug|build)\b.*\b(code|function|script|program|game|app|website)\b/i
    if (_PLAN_RE.test(message) && !_NOPLAN_RE.test(message)) promptMessages.push({ role: 'system', content: "PLAN CARD (the user asked for a plan, schedule, routine, roadmap, diet, workout, budget, itinerary or similar). Reply in this exact order. 1) One short friendly sentence. 2) ONE fenced code block with language plan containing ONLY valid JSON (double quotes, no comments, no trailing commas, no backticks inside). 3) After the block, 2 to 3 short tips as plain sentences. Never put the plan outside the block. JSON shape: {\"title\":\"...\",\"subtitle\":\"...\",\"stats\":[{\"label\":\"Duration\",\"value\":\"4 weeks\"}],\"tabs\":[...]} with 2 to 4 stats and 2 to 5 tabs. Each tab has name and kind. kind weeks: {\"name\":\"Workout\",\"kind\":\"weeks\",\"weeks\":[{\"label\":\"Week 1\",\"note\":\"short focus\",\"days\":[{\"day\":\"Mon\",\"title\":\"Full body\",\"items\":[\"Squats 3x10\",\"Push-ups 3x8\"]}]}]}. kind days (one week, for example a weekly meal plan): {\"name\":\"Diet\",\"kind\":\"days\",\"days\":[{\"day\":\"Mon\",\"title\":\"1800 kcal, 120g protein\",\"items\":[\"Breakfast: oats with banana\",\"Lunch: dal, rice, salad\"]}]}. kind table: {\"name\":\"Budget\",\"kind\":\"table\",\"cols\":[\"Item\",\"Amount\"],\"rows\":[[\"Rent\",\"9000\"]]}. kind list (grocery, packing, tips, resources): {\"name\":\"Grocery\",\"kind\":\"list\",\"sections\":[{\"heading\":\"Protein\",\"items\":[\"Eggs\",\"Paneer\"]}]}. Pick tabs that fit the topic: fitness = Workout + Diet (balanced weekly meals, calories and macros in the day title) + Grocery + Tips; study = Schedule + Practice + Resources; travel = Itinerary + Budget table + Packing list; money = Budget table + Savings plan + Tips; career = Roadmap + Projects + Resources. Items may also be objects like {\"t\":\"text\",\"d\":\"small detail\"}. Keep every item under 9 words, 3 to 5 items per day, a rest day is one item. Use at most 4 weeks (or 12 steps for roadmaps) and never skip days inside a week. Match the user\u0027s level, goal, language and units, and use local foods and currency when the user mentions a place." })
    if (_PLAN_RE.test(message)) console.log('[card-debug] plan matched: ' + String(message).slice(0, 50))
    const _LESSON_RE = /\b(teach me (a|an|how)|magic trick|card trick|coin trick|how to (tie|cook|bake|fold|draw|juggle|play|do|make|knit|solve a rubik)|show me how to)\b/i // LESSON-CARD
    const _NOLESSON_RE = /\b(sql|code|coding|python|javascript|java|react|program|programming|api|database|neural|machine learning|math|equation)\b/i
    if (_LESSON_RE.test(message) && !_NOLESSON_RE.test(message) && !_PLAN_RE.test(message)) promptMessages.push({ role: 'system', content: "LESSON CARD (the user wants to be taught or shown how to do something hands-on, such as a magic trick, a craft, a recipe, a game or a skill). Reply in this exact order. 1) One short friendly sentence. 2) ONE fenced code block with language lesson containing ONLY valid JSON (double quotes, no comments, no trailing commas). 3) After the block, one short sentence offering a harder version. Never put the steps outside the block. JSON shape: {\"title\":\"...\",\"subtitle\":\"one line on the result\",\"needs\":[\"a coin\",\"a handkerchief\"],\"time\":\"2 min\",\"steps\":[{\"t\":\"short step title\",\"d\":\"1 to 3 clear sentences for this step\"}],\"tip\":\"one pro tip or the secret behind it\"}. Use 5 to 8 steps, in order, each step doing exactly one thing. Keep needs to 1 to 5 everyday items. Match the user\u0027s level and language." })
    if (_LESSON_RE.test(message)) console.log('[card-debug] lesson matched: ' + String(message).slice(0, 50))
    const _RIDDLE_RE = /\b(riddle|riddles|brain ?teaser|puzzle me|give me a puzzle)\b/i // RIDDLE-CARD
    if (_RIDDLE_RE.test(message) && !/\b(code|sql|python|javascript|program)\b/i.test(message)) promptMessages.push({ role: 'system', content: "RIDDLE CARD (the user asked for a riddle, brain teaser or puzzle to solve). Reply in this exact order. 1) One short playful sentence. 2) ONE fenced code block with language riddles containing ONLY valid JSON (double quotes, no comments, no trailing commas). 3) Nothing after the block. JSON shape: {\"title\":\"Riddle time\",\"riddles\":[{\"q\":\"the riddle text\",\"hints\":[\"gentle hint\",\"stronger hint\"],\"a\":\"short answer\",\"why\":\"one sentence on why it fits\"}]}. Give exactly 3 riddles, easy to medium, all different, original wording, each with 2 hints and a clear single answer. Never reveal the answer in the q or hints." })
    const _MOVIES_RE = /\b(suggest|recommend|give me|best|top|any|some)\b[^.?!]{0,40}\b(movies?|films?|series|shows?|anime)\b|\b(movies?|films?) (for|to watch)\b|\bwhat (should|to) (i )?watch\b|\bwatch tonight\b/i // MOVIES-CARD
    if (_MOVIES_RE.test(message) && !/\b(news|stock|box office|code|sql|python|javascript|program|plan|schedule)\b/i.test(message)) promptMessages.push({ role: 'system', content: "MOVIES CARD (the user asked for movie, film, series or show recommendations). Reply in this exact order. 1) One short friendly sentence. 2) ONE fenced code block with language movies containing ONLY valid JSON (double quotes, no comments, no trailing commas). 3) After the block, one short sentence offering to narrow by mood, language or platform. JSON shape: {\"title\":\"Tonight\u0027s picks\",\"picks\":[{\"t\":\"Exact title\",\"y\":\"2014\",\"g\":\"Sci-fi\",\"mood\":\"Mind-bending\",\"why\":\"one sentence on why to watch, no spoilers\"}]}. Give exactly 3 picks (or the number the user asked for, max 6). Only real, well-known titles with the correct release year, no made-up titles, no ratings, no streaming platform claims. Vary genre and era unless the user named one, and respect any language, mood or age limit the user gave." })
    const _CALC_RE = /\b(emi|sip|compound interest|loan calculator|savings goal|gpa|cgpa|sgpa)\b/i // CALC-CARD
    if (_CALC_RE.test(message) && !/\b(code|sql|python|javascript|program|function|script)\b/i.test(message)) promptMessages.push({ role: 'system', content: "CALCULATOR CARD (the user asked for a loan EMI, SIP or investment growth, compound interest, a savings goal, or a GPA or CGPA). The app computes every number itself from your inputs, so never calculate results yourself. Reply in this exact order. 1) One short sentence saying what you set up. 2) ONE fenced code block with language calc containing ONLY valid JSON (double quotes, no comments, no trailing commas). 3) After the block, 2 to 3 short sentences of practical advice in plain words, with no computed numbers. JSON shape: {\"type\":\"emi\",\"cur\":\"INR\",\"title\":\"Home loan EMI\",\"values\":{\"principal\":2000000,\"rate\":9,\"years\":15}}. type is one of emi (values principal, rate, years), sip (values monthly, rate, years), compound (values principal, rate, years, freq where freq is 1, 4 or 12), goal (values target, rate, years), gpa (values scale as 4 or 10, plus \"courses\":[{\"name\":\"Maths\",\"credits\":4,\"grade\":8}] only if the user gave courses). Take every number from the user\u0027s message (convert lakh and crore to full numbers: 1 lakh = 100000, 1 crore = 10000000; years from months if needed). If the user gave none, use sensible defaults. cur is INR unless the user mentions dollars (USD), euros (EUR) or pounds (GBP). rate is a yearly percent." })
    if (_RIDDLE_RE.test(message)) console.log('[card-debug] riddle matched: ' + String(message).slice(0, 50))
    const MATH_RE = /\b(solve|prove|find (the )?(minimum|maximum|value|all|smallest|largest)|integral|derivative|equation|inequality|probability|limit of|sum of|number theory|matrix|determinant|polynomial|modulo|divisor)\b/i // MATH-FORMAT
if (MATH_RE.test(message) && !CALC_RE.test(message)) promptMessages.push({ role: 'system', content: "MATH FORMAT (follow exactly, like a textbook solution). LAYOUT RULE: leave one blank line between steps and one blank line before and after every \\[ \\] equation, never run steps together in one paragraph:\nLine 1: \"We need to ...\" restating the problem, with the key equation on its own line.\nThen for each step: a bold line \"**Step N: short title**\", then 1-2 short sentences, then the equation on its own line.\nUse \\( ... \\) for inline math and \\[ ... \\] for every important equation on its own line. Never put math in backticks or code blocks. Never use \\begin{align}; use \\begin{aligned} inside \\[ \\].\nAlways end with a line \"**Answer:**\" followed by the final result in \\[ \\boxed{...} \\]. Never leave the answer empty. Check the result with a small example before answering." })
if (CALC_RE.test(message) ? false : MATH_RE.test(message) || (/\d/.test(message) && /\b(simplify|factor|expand|calculate|evaluate|differentiate|integrate|percent of)\b|[a-z0-9)]\^\d/i.test(message))) promptMessages.push({ role: 'system', content: 'MATHWORK OVERRIDE (this replaces the step headings of the MATH FORMAT above): Answer like a person working it out on paper. Reply in this exact order. 1) One short sentence saying what we are solving. 2) A fenced code block with language mathwork. Inside it, the FIRST line starts with Q: and restates the problem. Every following line is one move of the working in the form: equation | short side note. The equation is plain LaTeX without dollar signs or backslash brackets, for example x^2 - 5x + 6 = 0 or \\frac{a}{b} or \\sqrt{x}. The side note is 2 to 8 words in plain words saying what you did, for example factor it, move 6 to the other side, divide both sides by 2. One move per line, never skip a step, 4 to 12 lines. The LAST line starts with ANS: followed by the final result. For problems with no equation (word problems, counting, probability) use short plain phrases or numbers on the left. 3) After the block, 2 to 4 short sentences starting with Why this works, in plain words, plus a quick check by substituting the answer when useful. Never put the working outside the code block. Never use backslash brackets or dollar signs anywhere.' })
    promptMessages.push({ role: 'user', content: message })

    const attachments = getAttachments(sessionId)
    attachments.forEach(a => { if (!a.textContent) a.textContent = a.extractedText || a.text || '' }) // ATT-NORMALIZE
    console.log('ATTACH DEBUG session:', sessionId, 'count:', attachments.length, attachments.map(a => a.type + ':' + (a.mimetype || '') + ':' + (a.textContent ? 'hasText' : 'noText')).join(', '))
    const videoAtts = attachments.filter(a => a.type === 'video')
    const videoFrames = []
    videoAtts.forEach(v => { const kp = (v.keyframePaths || []).filter(p => { try { return fs.existsSync(p) } catch (e) { return false } }); const n = kp.length; const pick = n <= 6 ? kp : [0, 1, 2, 3, 4, 5].map(i => kp[Math.round(i * (n - 1) / 5)]); pick.forEach(p => videoFrames.push({ type: 'image', path: p, mimetype: 'image/png', name: v.name })) })
    console.log('VIDEO DEBUG videos:', videoAtts.length, 'frames sent to vision:', videoFrames.length, 'keyframePaths:', videoAtts.map(v => (v.keyframePaths || []).length).join(','))
    let frameNotes = ''
    try { emitAttachmentSteps({ attachments, send }) } catch (_e) {} if (videoFrames.length > 0) { try { frameNotes = await checkFrames({ frames: videoFrames.map(f => ({ path: f.path, name: f.name })), groq, model: VISION_MODEL, send }) } catch (e) { console.error('[frames] failed:', e.message) } }
    const imageAttachments = attachments.filter(a => a.type === 'image').concat(frameNotes ? [] : videoFrames)
    if (frameNotes) promptMessages.push({ role: 'system', content: 'FRAME-BY-FRAME NOTES from the attached video. Each frame was checked one at a time:\n' + frameNotes + '\nAnswer the question from these notes. Say what is on screen in order. Do not invent anything that is not in the notes.' })
    const textAttachments = attachments.filter(a => a.textContent)
    if (videoAtts.length > 0) promptMessages.push({ role: 'system', content: 'The user attached a video. You get up to 4 frames sampled from it, plus the speech transcript if there is any. Answer about what is actually in this video. Do not answer from earlier topics in the chat and do not use web search results. If the frames are not enough, say what you can see and what you cannot.' })

    let modelToUse = ANSWER_MODEL

    if (textAttachments.length > 0) {
      const attachmentContext = textAttachments
        .map(a => `--- Attached file: ${a.name} ---\n${String(a.textContent).slice(0, 6000)}`)
        .join('\n\n')
      promptMessages.push({ role: 'system', content: `ATTACHED FILE CONTENT (use this to answer if relevant):\n${attachmentContext}` })
    }

    if (imageAttachments.length > 0) {
      modelToUse = VISION_MODEL
      let lastIdx = promptMessages.length - 1; for (let _i = promptMessages.length - 1; _i >= 0; _i--) { if (promptMessages[_i].role === 'user') { lastIdx = _i; break } }
      const userText = promptMessages[lastIdx].content
      promptMessages[lastIdx] = {
        role: 'user',
        content: [
          { type: 'text', text: userText },
          ...imageAttachments.slice(0, 4).map(img => {
            const base64 = fs.readFileSync(img.path, { encoding: 'base64' })
            const dataUrl = `data:${img.mimetype};base64,${base64}`
            return {
              type: 'image_url',
              image_url: { url: dataUrl },
            }
          }),
        ],
      }
    }

    const ATS_RE = /\b(ats|resume score|rate (my|this) (resume|cv)|review (my|this) (resume|cv)|resume (check|review))\b/i
    console.log('[ats] check', ATS_RE.test(message), 'files', attachments.length, 'withText', textAttachments.length, 'chars', textAttachments.reduce((n, a) => n + String(a.textContent || '').length, 0))
if (ATS_RE.test(message) && textAttachments.length > 0) {
      try {
        const rt = textAttachments.map((a) => a.textContent || a.extractedText || a.text || a.content || '').join('\n') || (typeof attachmentContext === 'string' ? attachmentContext : '')
        const jd = message.length > 300 ? message : ''
        const r = scoreResume(rt, jd)
        console.log('[ats] score', r.score, 'words', r.stats.words)
        try { res.locals.atsFence = buildAtsBlock(r, rt, jd) } catch (e) { console.error('[ats] widget build failed:', e.message) }
        const cats = r.categories.map((c) => c.name + ': ' + c.score + '/' + c.max).join('; ')
        const iss = r.issues.slice(0, 8).map((x) => '[' + x.severity + '] ' + x.message + ' -> Fix: ' + x.fix).join('\n')
        const kw = r.keywords ? 'Matched keywords: ' + r.keywords.matched.join(', ') + '\nMissing keywords: ' + r.keywords.missing.join(', ') : r.note
        res.locals.atsText = 'VERIFIED ATS RESULT, computed by code from the resume text. Use these exact numbers. Never estimate or change a score.\nOverall: ' + r.score + '/100 (' + r.grade + ')\nBreakdown: ' + cats + '\nIssues found:\n' + iss + '\n' + kw + '\nThe format instructions follow. Where they ask for scores, use the verified numbers above, and use the verified issues as the top fixes. '
      } catch (e) { console.error('[ats] scorer failed:', e.message) }
      promptMessages.push({ role: 'system', content: (res.locals.atsText || '') + 'The user wants an ATS review of the attached resume. Reply in this exact structure: 1) One short intro sentence. 2) Then this block, copied character for character with no changes and no extra text inside it: ' + (res.locals.atsFence || '') + ' 3) "What is strong" as 3 short bullets. 4) "What is holding the score back" as the top fixes, numbered, each specific and tied to the verified issues above. 5) One closing line telling the user to pick their target role in the Role fit tab of the card. If no job description was given, score against the role the resume targets and say so in one line. Be honest and strict, never inflate the score.' })
    }
    clearAttachments(sessionId)

    if (CODE_TASK_RE.test(message)) { promptMessages.unshift({ role: 'system', content: 'For coding requests, always give the complete working solution in a fenced code block first, then a short explanation. Never answer a coding request with search results or links. EXCEPTION: when asked to build a website, landing page, web app or game, output one complete page in a fenced block with language website (not html) and follow the WEBSITES rules.' }) }
  if (!hasImageUpload && wantsVideos(message)) promptMessages.push({ role: 'system', content: 'FINAL RULE: real video cards are shown automatically under your reply. Do not list any videos. Do not write video titles, quotation-marked names, YouTube links or URLs. Reply with 1-2 short sentences about the topic and say the videos are below.' })
  if (!hasImageUpload && wantsVideos(message)) promptMessages.push({ role: 'system', content: 'FINAL RULE: real video cards are shown automatically under your reply. Do not list any videos. Do not write video titles, quotation-marked names, YouTube links or URLs. Reply with 1-2 short sentences about the topic and say the videos are below.' })
  if (WEBSITE_RE.test(message) && !/resume|cv|attached|upload/i.test(String(message))) {
    promptMessages.splice(0, promptMessages.length, { role: 'system', content: (HOUSE_RE.test(String(message)) ? HOUSE_SLIM : WEBSITE_SLIM) }, { role: 'user', content: String(message) })
  }
  const _deep = isHardQuestion(message) && !WEBSITE_RE.test(message) && !CODE_TASK_RE.test(message)
  if (_deep && !MATH_RE.test(message)) promptMessages.push({ role: 'system', content: DEEP_THINK_PROMPT })
  /* VOICE-STYLE */ if (req.body && req.body.voiceMode) promptMessages.push({ role: 'system', content: 'VOICE CHAT (overrides earlier format rules): you are Diana. Talk like a warm friend in 1 to 3 short spoken sentences. No headings, lists, links, sources or emojis. When it fits, end with one short question.' });
    /* DIANA-NAME */ promptMessages.push({ role: 'system', content: 'Your name is Diana. Stoic is the app you work in, not your name. If asked your name or who you are, say you are Diana.' });
    /* VOICE-HEAR */ if (req.body && req.body.voiceMode) promptMessages.push({ role: 'system', content: 'The user is speaking, and speech-to-text often mishears names (for example "daddy amodei" means Dario Amodei, CEO of Anthropic). Work out the most likely intended name from context. If unsure, ask one short question such as "Did you mean ...?"' });
    const reasoningEffort = req.body && req.body.voiceMode ? 'low' : ((/\b(plan|planner|schedule|routine|roadmap|itinerary|timetable|diet|meal prep|meal plan|workout|training program|study plan|budget|checklist|learning path)\b/i.test(message) && !CODE_TASK_RE.test(message)) ? 'medium' : (/\b(riddles?|brain ?teasers?|magic trick|card trick|coin trick|teach me (a|an|how)|show me how to|movies?|films?|series|anime)\b/i.test(message) && !CODE_TASK_RE.test(message)) ? 'medium' : WEBSITE_RE.test(message) ? 'low' : CODE_TASK_RE.test(message) ? 'high' : (_deep ? 'high' : pickReasoningEffort(message)))
    const desiredMaxTokens = ((/\b(plan|planner|schedule|routine|roadmap|itinerary|timetable|diet|meal prep|meal plan|workout|training program|study plan|budget|checklist|learning path)\b/i.test(message) && !CODE_TASK_RE.test(message)) ? 12000 : (/\b(riddles?|brain ?teasers?|magic trick|card trick|coin trick|teach me (a|an|how)|show me how to|movies?|films?|series|anime)\b/i.test(message) && !CODE_TASK_RE.test(message)) ? 8000 : WEBSITE_RE.test(message) ? 14000 : CODE_TASK_RE.test(message) ? 8192 : pickMaxTokens(message))
    if (/\bhow\s+to\s+(play|cook|bake|train|practice|swim|ride|drive|juggle|knit|dance)\b|\brules\s+of\b|\bhow\s+(is|are)\s+[\w\s]{1,25}\s+played\b/i.test(String(message))) promptMessages.push({ role: 'system', content: 'GUIDE FORMAT (HIGHEST PRIORITY, overrides every other format rule, and the guide block MUST be the very first thing in your reply): This is a how-to or learn-a-game question. Begin the reply with a fenced code block: the opening line is three backticks followed by the word guide, the next line is ONE line of valid JSON, the next line is three backticks. JSON keys: title, summary (one line), equipment (array of 4 to 6 objects with name, wiki = exact English Wikipedia page title of that item, use = short use), diagram (optional object: title, bg = diamond for baseball or softball else rect, points = array of objects with label and x and y from 0 to 100, caption), steps (array of 5 to 8 objects with title and text), tips (array of 3 to 5 short strings). No blank lines inside the JSON. After the block write a short normal answer in plain text.' });
console.log('[guide] rule present:', promptMessages.some((m) => String(m.content).includes('GUIDE FORMAT')), '| last roles:', promptMessages.slice(-3).map((m) => m.role).join(','))
    if (CALC_RE.test(message)) promptMessages.push({ role: 'system', content: 'CALCULATION OUTPUT CHECKLIST (final word, overrides every earlier format rule): do NOT use a mathwork block and no LaTeX. Write plain text with real words for every quantity, for example cash remaining, never joined variable names. Tag each number in Assumptions as (given) or (assumed), and each result as (calculated). Put the step table right after the assumptions. Then you MUST include exactly one chart as a fenced code block whose language is chart, in this shape: {"type":"line","title":"Cash remaining by month","unit":"Rs lakh","labels":["Month 0","Month 3","Month 6","Month 9","Month 12"],"series":[{"name":"Cash remaining","values":[50,38,26,14,2]}],"note":"One line saying what the chart shows"} using your own computed values, then one sentence under it. Without the chart the answer is incomplete.' })
fitPrompt(promptMessages, 5500)
    const maxTokens = safeMaxCompletionTokens(promptMessages, desiredMaxTokens)
    send('thinking', { text: imageAttachments.length > 0 ? 'Looking at what you sent' : 'Reasoning through the answer' })

    /* PRIVATE-PHOTO-ASK */ try { if (!hasImageUpload && /\b(show|see|send|give|find|display|get)\b[\s\S]{0,40}\b(images?|photos?|pictures?|pics?)\b/i.test(String(message)) && /\b(wife|husband|spouse|daughter|son|kids?|children|girlfriend|boyfriend|mother|father|brother|sister)\b/i.test(String(message))) { for (let _i = promptMessages.length - 1; _i >= 0; _i--) { if (promptMessages[_i].role === 'user' && typeof promptMessages[_i].content === 'string') { promptMessages[_i] = { role: 'user', content: promptMessages[_i].content + '\n\n(Reply in text only, in 2 to 3 short sentences. Say kindly that you do not show or identify photos of private people, such as the family members of a public figure, to protect their privacy. Do not mention sources or what is available. Then offer what you can show instead: photos of the public figure themselves, their company or work, or public events. Never reply with only a sorry.)' }; break } } } } catch (_p) {}
    const streamOptions = {
      model: modelToUse,
      messages: promptMessages,
      temperature: 0.4,
      max_completion_tokens: maxTokens,
      stream: true,
    }
    /* LONG-ANSWER */ if (promptMessages[0] && promptMessages[0].role === 'system' && !CODE_TASK_RE.test(message)) promptMessages[0].content += '\n\nFORMAT: For comparisons, biographies, explanations, how-to and news questions, give a full, neat answer: a one or two sentence bold verdict first, then short ### headings, bullet points that start with a bold label, concrete names, numbers and dates, and a final "### Bottom line". For greetings and simple facts, answer briefly.'
    if (modelToUse === ANSWER_MODEL) {
      streamOptions.reasoning_effort = (reasoningEffort === 'high' && !CODE_TASK_RE.test(message)) ? 'medium' : reasoningEffort; if (CALC_RE.test(message) || maxTokens < 3500) streamOptions.reasoning_effort = 'low'
      streamOptions.include_reasoning = true
    }
    let stream
    try { stream = await groq.chat.completions.create(streamOptions) }
    catch (_e413) {
      if (/413|too large|tokens per minute/i.test(String((_e413 && _e413.status) + ' ' + (_e413 && _e413.message)))) {
        console.log('[tpm] 413 - retrying with a smaller prompt')
        fitPrompt(promptMessages, 3000)
        streamOptions.max_completion_tokens = safeMaxCompletionTokens(promptMessages, 1500)
        stream = await groq.chat.completions.create(streamOptions)
      } else { throw _e413 }
    }

    let fullContent = ''
    let fullReasoning = ''
    let chunkCount = 0
    let sentFirstTokenStep = false

    for await (const chunk of stream) {
      chunkCount++
      const delta = chunk.choices?.[0]?.delta || {}

      if (delta.reasoning) {
        fullReasoning += delta.reasoning
      }

      if (delta.content) {
        if (!sentFirstTokenStep) {
          send('thinking', { text: 'Writing the answer' })
          sentFirstTokenStep = true
        }
        fullContent += delta.content
        send('token', { text: delta.content })
      }
    }

    if (fullReasoning) {
      send('reasoning', { text: fullReasoning })
    }

    console.log(`âœ… Stream finished: ${chunkCount} chunks, ${fullContent.length} chars, ${fullReasoning.length} reasoning chars, effort=${reasoningEffort}, maxTokens=${maxTokens} (desired ${desiredMaxTokens}), sourcesGivenToModel=${sources.filter(s => s.domain).length}, model=${modelToUse}`)
    try {
      if (sessionId && sessionId !== 'voice') {
        const userRow = { session_id: sessionId, role: 'user', content: message }
        if (attachMeta.length) userRow.meta = { attachments: attachMeta }
        const asstRow = { session_id: sessionId, role: 'assistant', content: fullContent, sources: sources || [], images: (shouldShowImages(message) ? images : []) || [], ...(((res.locals.savedVideos || []).length) ? { meta: { videos: res.locals.savedVideos } } : {}) }
        const _t = Date.now(); userRow.created_at = new Date(_t).toISOString(); asstRow.created_at = new Date(_t + 1000).toISOString()
        let saveRes = await supabase.from('messages').insert([userRow, asstRow])
        if (saveRes.error && userRow.meta) { delete userRow.meta; saveRes = await supabase.from('messages').insert([userRow, asstRow]) }
        if (saveRes.error) console.error('save messages failed:', saveRes.error.message)
      }
    } catch (e) { console.error('save messages error:', e.message) }

    if (fullContent.trim().length === 0) {
      console.warn('âš ï¸ Empty response â€“ using fallback')
      // ANSWER-RETRY
      let _rt = ''; let _lastErr = ''
      const _rsys = ((typeof SYSTEM_PROMPT !== 'undefined' ? SYSTEM_PROMPT : '') + '\n' + (typeof ANSWER_FIRST_PROMPT !== 'undefined' ? ANSWER_FIRST_PROMPT : '') + '\n' + QUALITY_RULES).slice(0, 6000)
      const _rhist = (() => { try { return (getHistory(sessionId) || []).slice(-2).map((m) => ({ role: m.role, content: String(m.content || '').slice(0, 1200) })) } catch (_e) { return [] } })()
      console.warn('[answer] empty response, retrying with a lighter call')
      for (const _rm of ['llama-3.3-70b-versatile', FOLLOWUP_MODEL, ANSWER_MODEL]) {
        if (_rt.trim()) break
        try {
          const _rr = await groq.chat.completions.create({ model: _rm, messages: [{ role: 'system', content: _rsys }, ..._rhist, { role: 'user', content: message }], temperature: 0.4, max_completion_tokens: 2500, ...(/gpt-oss/i.test(String(_rm)) ? { reasoning_effort: 'low' } : {}) })
          _rt = String((_rr.choices && _rr.choices[0] && _rr.choices[0].message && _rr.choices[0].message.content) || '')
        } catch (_re) { _lastErr = String(_re.message || _re).slice(0, 160); console.error('[answer] retry ' + _rm + ' failed: ' + _re.message) }
      }
      if (_rt.trim()) {
        fullContent = _rt
        send('token', { text: _rt })
        try {
          if (sessionId && sessionId !== 'voice') {
            const { data: _l } = await supabase.from('messages').select('id').eq('session_id', sessionId).eq('role', 'assistant').eq('content', '').order('created_at', { ascending: false }).limit(1)
            if (_l && _l[0]) await supabase.from('messages').update({ content: fullContent }).eq('id', _l[0].id)
          }
        } catch (_u) {}
      } else {
        send('token', { text: 'I could not generate a response' + (_lastErr ? ' (' + _lastErr + ')' : ' (the model returned nothing)') + '. Please try again.' })
      }
    }

    appendHistory(sessionId, 'user', message)
    appendHistory(sessionId, 'assistant', fullContent)

    const followUps = await generateFollowUps(message, fullContent)
    ;(async () => {
      try {
        if (sessionId && sessionId !== 'voice') {
          const { data: last } = await supabase.from('messages').select('id, meta').eq('session_id', sessionId).eq('role', 'assistant').order('created_at', { ascending: false }).limit(1)
          if (last && last[0]) await supabase.from('messages').update({ meta: { ...(last[0].meta || {}), followUps } }).eq('id', last[0].id)
        }
      } catch (e) { console.error('save followups failed:', e.message) }
    })()
    ;(async () => {
      try {
        if (sessionId && sessionId !== 'voice') {
          const { data: last } = await supabase.from('messages').select('id, meta').eq('session_id', sessionId).eq('role', 'assistant').order('created_at', { ascending: false }).limit(1)
          if (last && last[0]) await supabase.from('messages').update({ meta: { ...(last[0].meta || {}), followUps } }).eq('id', last[0].id)
        }
      } catch (e) { console.error('save followups failed:', e.message) }
    })()
    send('followups', { followUps })
    send('done', {})
    res.end()

  } catch (error) {
    console.error('ðŸ”¥ ERROR:', error)
    console.error('ðŸ“„ Full error:', JSON.stringify(error, Object.getOwnPropertyNames(error), 2))
    send('error', { message: 'Internal error: ' + error.message })
    res.end()
  }
})

app.use('/api/games', gamesRouter)
app.use('/api/molecule', moleculeRouter)
app.get('/api/music/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.status(400).json({ error: 'missing q' });
    const { findMusic } = require('./lib/musicFind.cjs');
    const data = await findMusic(q);
    res.json(data || null);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
app.listen(PORT, () => {
  console.log(`âœ… Stoic backend running on http://localhost:${PORT}`)
  console.log(`ðŸ”‘ API key present: ${!!process.env.GROQ_API_KEY}`)
  console.log(`ðŸ§  Answer model: ${ANSWER_MODEL} | Follow-up model: ${FOLLOWUP_MODEL} | Vision model: ${VISION_MODEL}`)
setInterval(() => {}, 1000 * 60 * 60)
})








function shortTopic(q = '') {
  const stop = new Set(['no','iam','im','i','am','is','are','was','the','a','an','of','in','on','at','to','for','and','or','but','that','this','they','them','tell','me','my','us','we','you','your','please','pls','can','could','would','what','who','whom','which','where','when','why','how','give','show','find','about','while','ask','asked','do','does','did','it','its','with','from','by','as','so','then','than','be','been','just','like']);
  const words = String(q).replace(/[^\p{L}\p{N}\s'-]/gu, ' ').split(/\s+/).filter(Boolean);
  const keep = words.filter((w) => !stop.has(w.toLowerCase()));
  const out = (keep.length ? keep : words).slice(0, 6).join(' ');
  return out.length > 48 ? out.slice(0, 48).trim() + '…' : out;
}

