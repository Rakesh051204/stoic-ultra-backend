import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ffmpegStatic from 'ffmpeg-static'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(__dirname, '..', 'public', 'videos')
try { fs.mkdirSync(OUT, { recursive: true }) } catch (_e) {}
const FFMPEG = ffmpegStatic || 'ffmpeg'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const MAKE = /\b(create|make|generate|produce|build|shoot|render|direct|animate|craft|design|turn)\b/i
const MEDIA = /\b(video|videos|short film|film|movie|movies|clip|cinematic|animation|animated|anime|webtoon|manhwa|cartoon|vfx|trailer|reel)\b/i
const NOT = /\b(how (to|do|can|does|is)|explain|tutorial|what is|why|difference|code|script for|python|javascript|react|software|editor|editing|app|website|youtube channel|download|convert|trim|compress|subtitle|recommend|best|top \d+|which)\b/i

export function isVideoCreateRequest(message) {
  const m = String(message || '').trim()
  /* IMAGE-NOT-VIDEO */ if (/^(please\s+|can you\s+|could you\s+)?(create|make|generate|draw|design)\b((?!\b(video|film|movie|clip|animation|reel|trailer)s?\b)[^.?!]){0,60}\b(image|picture|photo|poster|wallpaper|logo|illustration)s?\b/i.test(m) && !/\b(into|to)\s+(a\s+|an\s+)?(short\s+)?(video|film|movie|clip|animation|reel)\b/i.test(m)) return false
  if (m.length < 8 || m.length > 6000) return false
  const head = m.slice(0, 220)
  if (NOT.test(m.length > 600 ? head.slice(0, 160) : m)) return false
  return (MAKE.test(head) && MEDIA.test(head)) || /^\s*(a |an )?(short film|cinematic video|video) of\b/i.test(m)
}

/* ---------- style, script mode, language ---------- */
function styleFor(msg) {
  const m = String(msg || '').toLowerCase()
  if (/\b(real life|real-life|realistic|live[- ]action|photoreal\w*|lifelike|real people)\b/.test(m))
    return { key: 'real', label: 'Live action', anim: false, text: 'Cinematic live-action photograph, ultra realistic, 35mm film, natural skin and fabric detail, shallow depth of field, dramatic lighting' }
  if (/\b(korean|manhwa|webtoon|k-?anim\w*)\b/.test(m))
    return { key: 'korean', label: 'Korean animation', anim: true, text: 'Korean animated film look, clean webtoon-inspired character design, soft cel shading, expressive eyes, delicate painterly backgrounds with glowing light, gentle film colour grade, consistent character designs, high quality 2D animation frame' }
  if (/\banime\b|\bjapanese\b/.test(m))
    return { key: 'anime', label: 'Anime', anim: true, text: 'Japanese anime film look, crisp linework, painterly skies and backgrounds, dramatic lighting, cel shading, high quality animation frame' }
  if (/\b(3d|cgi)\b/.test(m))
    return { key: '3d', label: '3D animation', anim: true, text: '3D animated feature film look, soft global illumination, appealing stylised characters, rich textures, cinematic framing' }
  if (/\b(cartoon|2d|animation|animated|animate)\b/.test(m))
    return { key: '2d', label: 'Animation', anim: true, text: 'Beautiful 2D animated film frame, clean linework, soft cel shading, painterly backgrounds, expressive characters, cinematic framing' }
  return { key: 'real', label: 'Cinematic', anim: false, text: 'Cinematic live-action photograph, ultra realistic, 35mm film, dramatic lighting, shallow depth of field' }
}
const isScript = (m) => String(m || '').length > 350 || /\b(my script|my story|the story is|story is|script is|characters?:|scene \d|narrat\w+)\b/i.test(String(m || ''))
const langFor = (m) => (/\b(in korean|korean (narration|voice|language|audio))\b/i.test(String(m || '')) ? 'ko' : 'en')
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const wordsOf = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length
const durFor = (sc) => clamp(wordsOf(sc.narration) / 2.4 + 1.0, 5, 12)

/* ---------- director ---------- */
async function direct(idea, n, o) {
  const fb = { corrected: idea, title: 'Short film', logline: '', genre: '', mood: '', palette: '', characters: [], scenes: [{ title: 'Scene 1', prompt: idea, narration: '', cast: [] }] }
  const key = process.env.GROQ_API_KEY
  if (!key) return fb
  const W = o.script ? 28 : 16
  const sys = 'You are a film director, cinematographer and screenwriter. ' +
    (o.script ? 'The user gave their own story or script: keep their plot, characters, names and order faithfully, split it into scenes, and do not invent a different story. ' : 'Invent a story from the idea. ') +
    'Fix any spelling mistakes first. Return ONLY JSON: {"corrected": string, "title": string, "logline": string, "genre": string, "mood": string, "palette": string, "characters": [{"name": string, "look": string}], "scenes": [{"title": string, "location": string, "cast": [string], "lens": string, "camera": string, "lighting": string, "prompt": string, "narration": string}]} with exactly ' + n + ' scenes. ' +
    '"characters" has at most 4 entries; "look" is a fixed 25-35 word visual description (age, hair, clothes, colours, distinguishing details) that will be reused in every shot so the character looks identical. ' +
    '"palette" is 4-5 colours for the whole film. "prompt" is 35-60 words describing ONE continuous shot: subject and action, setting, framing and the visual style (' + o.style.label + '). Refer to characters by name only. ' +
    '"narration" is the narrator line for that scene, at most ' + W + ' words, written in ' + (o.lang === 'ko' ? 'Korean' : 'English') + '. The scenes tell one story with a beginning, middle and end. No text, logos or subtitles in frame. Never depict real named people: replace any real person with a fictional character.'
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
        temperature: 0.7,
        reasoning_effort: 'low',
        max_completion_tokens: 6000,
        messages: [{ role: 'system', content: sys }, { role: 'user', content: String(idea).slice(0, 3500) }],
      }),
      signal: AbortSignal.timeout(120000),
    })
    const j = await r.json()
    const txt = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || ''
    if (!txt || !r.ok) console.error('[videogen] director reply:', r.status, JSON.stringify(j).slice(0, 500))
    const data = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1))
    const scenes = (data.scenes || []).slice(0, n).filter((s) => s && s.prompt).map((s) => ({
      title: String(s.title || ''), location: String(s.location || ''), cast: Array.isArray(s.cast) ? s.cast.map(String) : [],
      lens: String(s.lens || ''), camera: String(s.camera || ''), lighting: String(s.lighting || ''),
      prompt: String(s.prompt), narration: String(s.narration || ''),
    }))
    if (!scenes.length) return fb
    const characters = (Array.isArray(data.characters) ? data.characters : []).slice(0, 4).filter((c) => c && c.name && c.look).map((c) => ({ name: String(c.name), look: String(c.look) }))
    return { corrected: String(data.corrected || idea), title: String(data.title || 'Short film'), logline: String(data.logline || ''), genre: String(data.genre || ''), mood: String(data.mood || ''), palette: String(data.palette || ''), characters, scenes }
  } catch (e) {
    console.error('[videogen] director failed:', e.message)
    return fb
  }
}

function shotPrompt(plan, sc, style) {
  const cast = (sc.cast || []).map((nm) => {
    const c = plan.characters.find((x) => x.name.toLowerCase() === String(nm).toLowerCase())
    return c ? c.name + ': ' + c.look : ''
  }).filter(Boolean).join('. ')
  return style.text + '. ' + (plan.palette ? 'Colour palette: ' + plan.palette + '. ' : '') + sc.prompt +
    (sc.location ? ' Location: ' + sc.location + '.' : '') +
    (sc.lens || sc.camera ? ' Camera: ' + [sc.lens, sc.camera].filter(Boolean).join(', ') + '.' : '') +
    (sc.lighting ? ' Lighting: ' + sc.lighting + '.' : '') +
    (cast ? ' Characters: ' + cast + '.' : '') + ' Wide 16:9 composition, no text, no watermark.'
}

function paper(sc, i, N) {
  return 'SCENE ' + (i + 1) + ' of ' + N + ' - ' + (sc.title || '') +
    '\nLOCATION: ' + (sc.location || '-') +
    '\nSHOT: ' + ([sc.lens, sc.camera, sc.lighting].filter(Boolean).join(' | ') || '-') +
    '\nCAST: ' + ((sc.cast || []).join(', ') || '-') +
    '\nACTION: ' + String(sc.prompt || '').slice(0, 330) +
    '\nNARRATOR: ' + (sc.narration || '-')
}

/* ---------- helpers ---------- */
function pick(obj, paths) {
  for (const p of paths) {
    let v = obj
    for (const k of p.split('.')) v = v == null ? undefined : v[k]
    if (v !== undefined && v !== null && v !== '') return v
  }
  return undefined
}

function findUrl(o) {
  if (typeof o === 'string') return /^https?:\/\/[^\s]+\.(mp4|webm|mov)(\?|$)/i.test(o) ? o : ''
  if (Array.isArray(o)) { for (const x of o) { const u = findUrl(x); if (u) return u } return '' }
  if (o && typeof o === 'object') { for (const k of Object.keys(o)) { const u = findUrl(o[k]); if (u) return u } }
  return ''
}

async function atlasScene(prompt) {
  const key = process.env.ATLASCLOUD_API_KEY
  const base = 'https://api.atlascloud.ai/api/v1/model'
  const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }
  const r = await fetch(base + '/generateVideo', {
    method: 'POST',
    headers: H,
    body: JSON.stringify({
      model: process.env.VIDEO_MODEL || 'pixverse/v6/text-to-video',
      prompt,
      duration: parseInt(process.env.VIDEO_SECONDS || '5', 10),
      ...(/pixverse/i.test(process.env.VIDEO_MODEL || 'pixverse') ? { quality: process.env.VIDEO_QUALITY || '540p' } : {}),
      aspect_ratio: '16:9',
      sound: false,
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error('Video API ' + r.status + ' ' + String(j.msg || ''))
  const direct = findUrl(j)
  if (direct) return direct
  const id = pick(j, ['data.id', 'id', 'data.prediction_id', 'prediction_id'])
  if (!id) throw new Error('Video API gave no job id')
  const t0 = Date.now()
  while (Date.now() - t0 < 8 * 60 * 1000) {
    await sleep(4000)
    const pr = await fetch(base + '/prediction/' + id, { headers: { Authorization: 'Bearer ' + key } })
    const pj = await pr.json().catch(() => ({}))
    const st = String(pick(pj, ['data.status', 'status']) || '').toLowerCase()
    if (['failed', 'error', 'canceled', 'cancelled'].includes(st)) throw new Error('Render failed')
    if (['completed', 'succeeded', 'success'].includes(st)) {
      const u = findUrl(pj)
      if (u) return u
      throw new Error('Render finished without a video url')
    }
  }
  throw new Error('Render timed out')
}

async function cfImage(prompt) {
  const id = process.env.CLOUDFLARE_ACCOUNT_ID
  const tok = process.env.CLOUDFLARE_API_TOKEN
  if (!id || !tok) throw new Error('Cloudflare keys are missing')
  let last = ''
  for (let a = 0; a < 5; a++) {
    try {
      const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + id + '/ai/run/@cf/black-forest-labs/flux-1-schnell', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: String(prompt).slice(0, 1900), steps: 6 }),
        signal: AbortSignal.timeout(70000),
      })
      const j = await r.json()
      const b64 = j && j.result && j.result.image
      if (r.ok && b64) return Buffer.from(b64, 'base64')
      last = JSON.stringify((j && j.errors) || j).slice(0, 120)
    } catch (e) { last = e.message + (e.cause ? ' (' + (e.cause.code || e.cause.message) + ')' : ''); console.error('[videogen] image try ' + (a + 1) + ' failed:', last) }
    await sleep(1500 * (a + 1))
  }
  throw new Error('Image failed: ' + last)
}

async function cfSpeech(text, lang) {
  const id = process.env.CLOUDFLARE_ACCOUNT_ID
  const tok = process.env.CLOUDFLARE_API_TOKEN
  if (!id || !tok || !String(text || '').trim()) return null
  const tryLang = async (lg) => {
    const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + id + '/ai/run/@cf/myshell-ai/melotts', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: String(text).slice(0, 400), lang: lg }),
      signal: AbortSignal.timeout(40000),
    })
    if (!r.ok) return null
    const ct = r.headers.get('content-type') || ''
    if (/audio/i.test(ct)) return Buffer.from(await r.arrayBuffer())
    const j = await r.json()
    const a = j && j.result && (j.result.audio || j.result)
    return typeof a === 'string' && a.length > 100 ? Buffer.from(a, 'base64') : null
  }
  try {
    const b = await tryLang(lang || 'en')
    if (b) return b
    return lang && lang !== 'en' ? await tryLang('en') : null
  } catch (_e) { return null }
}

function ff(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, args)
    let err = ''
    p.stderr.on('data', (d) => { err += d })
    p.on('error', reject)
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg: ' + err.slice(-300)))))
  })
}

const MOVES = (F) => {
  const E = '((1-cos(PI*on/' + F + '))/2)'
  const cx = 'iw/2-(iw/zoom/2)'
  const cy = 'ih/2-(ih/zoom/2)'
  return [
    { z: '1+0.25*' + E, x: cx + '+iw*0.03*' + E, y: cy },
    { z: '1.25-0.25*' + E, x: cx, y: cy },
    { z: '1.2', x: '(iw-iw/zoom)*' + E, y: cy },
    { z: '1.2', x: '(iw-iw/zoom)*(1-' + E + ')', y: cy },
    { z: '1+0.28*' + E, x: '(iw-iw/zoom)*(0.75-0.45*' + E + ')', y: '(ih-ih/zoom)*(0.75-0.5*' + E + ')' },
    { z: '1.2', x: cx, y: '(ih-ih/zoom)*(1-' + E + ')' },
    { z: '1.2', x: cx, y: '(ih-ih/zoom)*' + E },
    { z: '1.12+0.1*' + E, x: cx + '+14*sin(on/10)', y: cy + '+10*cos(on/13)' },
  ]
}

/* visual effects pass: move, grade, vignette, grain, letterbox */
async function kenBurns(img, audio, out, i, dur, fx) {
  const F = Math.round(dur * 25)
  const m = MOVES(F)[i % 8]
  const base = `scale=2560:1440:force_original_aspect_ratio=increase,crop=2560:1440,zoompan=z='${m.z}':x='${m.x}':y='${m.y}':d=${F}:s=1280x720:fps=25`
  const grade = fx.anim ? "eq=contrast=1.05:saturation=1.22:brightness='0.012*sin(2*PI*t/2.6)':eval=frame" : "eq=contrast=1.1:saturation=1.08:brightness='0.012*sin(2*PI*t/2.6)':eval=frame,noise=alls=7:allf=t"
  const lb = fx.letterbox ? ',crop=1280:536:0:92,pad=1280:720:0:92:black' : ''
  const vf = base + ',' + grade + ',vignette=PI/5' + lb + ',format=yuv420p'
  const a = audio ? ['-i', audio] : ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo']
  await ff(['-y', '-i', img, ...a, '-vf', vf, '-af', 'apad,aresample=44100', '-map', '0:v', '-map', '1:a', '-t', String(dur), '-r', '25', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '2', out])
}

async function concat(files, out, reencode) {
  const list = out + '.txt'
  fs.writeFileSync(list, files.map((f) => "file '" + f.replace(/\\/g, '/').replace(/'/g, "'\\''") + "'").join('\n'))
  const args = ['-y', '-f', 'concat', '-safe', '0', '-i', list]
  if (reencode) args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an')
  else args.push('-c', 'copy')
  args.push('-movflags', '+faststart', out)
  try { await ff(args) } finally { try { fs.unlinkSync(list) } catch (_e) {} }
}

async function download(url, file) {
  const r = await fetch(url)
  if (!r.ok) throw new Error('Download failed ' + r.status)
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()))
}

/* crossfades with real clip lengths + fade in/out at the ends */
async function xfadeConcat(files, durs, out) {
  const n = files.length
  if (n < 2) return concat(files, out, false)
  const D = 0.6
  const args = ['-y']
  files.forEach((f) => args.push('-i', f))
  let fc = '', v = '[0:v]', a = '[0:a]', acc = durs[0]
  for (let k = 1; k < n; k++) {
    const off = (acc - D).toFixed(2)
    fc += v + '[' + k + ':v]xfade=transition=fade:duration=' + D + ':offset=' + off + '[v' + k + '];'
    fc += a + '[' + k + ':a]acrossfade=d=' + D + '[a' + k + '];'
    v = '[v' + k + ']'; a = '[a' + k + ']'
    acc = acc + durs[k] - D
  }
  fc += v + 'fade=t=in:st=0:d=0.8,fade=t=out:st=' + Math.max(0, acc - 1).toFixed(2) + ':d=1[vf];'
  fc += a + 'afade=t=in:st=0:d=0.5,afade=t=out:st=' + Math.max(0, acc - 1.2).toFixed(2) + ':d=1.2[af]'
  args.push('-filter_complex', fc, '-map', '[vf]', '-map', '[af]', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', out)
  await ff(args)
}

/* real AI clip -> same size, fps and audio as the other scenes, with narration */
async function normClip(src, audio, out, dur, fx) {
  const lb = fx.letterbox ? ',crop=1280:536:0:92,pad=1280:720:0:92:black' : ''
  const vf = 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=25,tpad=stop_mode=clone:stop_duration=' + Math.max(1, dur).toFixed(1) + lb + ',format=yuv420p'
  const a = audio ? ['-i', audio] : ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo']
  await ff(['-y', '-i', src, ...a, '-vf', vf, '-af', 'apad,aresample=44100', '-map', '0:v', '-map', '1:a', '-t', String(dur), '-r', '25', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '2', out])
}

/* ---------- main ---------- */
export async function handleVideoGen({ message, send, base }) {
  const t = (text, extra) => send('thinking', Object.assign({ text }, extra || {}))
  const tag = 'v' + Date.now().toString(36)
  const tmp = path.join(OUT, tag + '-work')
  const finalFile = path.join(OUT, tag + '.mp4')
  try {
    fs.mkdirSync(tmp, { recursive: true })
    t('Understanding your video request')
    const style = styleFor(message)
    const script = isScript(message)
    const lang = langFor(message)
    const words = wordsOf(message)
    const nScenes = script ? clamp(Math.ceil(words / 45), 6, 12) : clamp(parseInt(process.env.VIDEO_SCENES || '8', 10), 3, 14)
    t(script ? 'Reading your story and keeping it faithful' : 'Developing a story from your idea', { pill: style.label })
    const useAtlas = !!process.env.ATLASCLOUD_API_KEY && process.env.VIDEO_MODE !== 'free' && (!script || process.env.VIDEO_SCRIPT_AI === '1')

    t('Writing the script, cast and cinematography plan')
    const plan = await direct(message, (useAtlas ? Math.min(nScenes, parseInt(process.env.VIDEO_REAL_SCENES || '6', 10)) : nScenes), { script, style, lang })
    if (plan.corrected && plan.corrected.trim().toLowerCase() !== String(message).trim().toLowerCase() && !script) t('Understood your idea as: ' + plan.corrected)
    t('Script ready: "' + plan.title + '" with ' + plan.scenes.length + ' scene(s)', { pill: plan.scenes.length + ' scenes', detail: (plan.logline ? plan.logline + '\n\n' : '') + plan.scenes.map((s, k) => (k + 1) + '. ' + (s.title || 'Scene ' + (k + 1))).join('\n') })
    if (plan.characters.length) t('Cast designed: ' + plan.characters.map((c) => c.name).join(', '), { pill: 'Characters', detail: plan.characters.map((c) => c.name + ': ' + c.look).join('\n\n') })
    t('Cinematography plan ready' + (plan.palette ? ' (palette: ' + plan.palette.slice(0, 60) + ')' : ''), { pill: 'Cinematography', detail: plan.scenes.map((s, k) => (k + 1) + '. ' + ([s.lens, s.camera, s.lighting].filter(Boolean).join(' | ') || 'standard coverage')).join('\n') })

    let mode = ''
    if (useAtlas) {
      try {
        const N = plan.scenes.length
        const clipLen = clamp(parseInt(process.env.VIDEO_SECONDS || '5', 10), 3, 15)
        const fx = { anim: style.anim, letterbox: process.env.VIDEO_LETTERBOX !== '0' }
        t('Rendering ' + N + ' real AI video scenes, 3 at a time (about 1 to 3 minutes each)', { pill: 'AI video', cmd: 'POST api.atlascloud.ai/api/v1/model/generateVideo x ' + N })
        const clips = new Array(N)
        const durs = new Array(N)
        let real = 0
        let next = 0
        let fatal = null
        const worker = async () => {
          while (!fatal) {
            const i = next++
            if (i >= N) return
            const sc = plan.scenes[i]
            const dur = clamp(Math.max(clipLen, wordsOf(sc.narration) / 2.4 + 0.8), clipLen, 14)
            const c = path.join(tmp, 'n' + i + '.mp4')
            const vb = await cfSpeech(sc.narration, lang)
            let vf = null
            if (vb) { vf = path.join(tmp, 'v' + i + '.mp3'); fs.writeFileSync(vf, vb) }
            try {
              t('Rendering scene ' + (i + 1) + ' of ' + N + ': ' + (sc.title || ''), { pill: 'Scene ' + (i + 1) + '/' + N, detail: paper(sc, i, N) })
              const url = await atlasScene(shotPrompt(plan, sc, style))
              const raw = path.join(tmp, 'a' + i + '.mp4')
              await download(url, raw)
              try {
                const tn = tag + '-s' + i + '.jpg'
                await ff(['-y', '-i', raw, '-frames:v', '1', '-q:v', '3', path.join(OUT, tn)])
                const iu = String(base || '').replace(/\/$/, '') + '/api/video/files/' + tn
                send('storyboard', { index: i, total: N, title: sc.title || ('Scene ' + (i + 1)), narration: sc.narration || '', prompt: sc.prompt, shot: [sc.lens, sc.camera, sc.lighting].filter(Boolean).join(' | '), location: sc.location || '', image: iu })
              } catch (_e) {}
              await normClip(raw, vf, c, dur, fx)
              real++
            } catch (e) {
              if (/\b(401|402|403)\b|insufficient|balance/i.test(String(e.message))) { fatal = e; return }
              console.error('[videogen] scene ' + (i + 1) + ' video failed:', e.message)
              t('Scene ' + (i + 1) + ' video failed (' + String(e.message).slice(0, 60) + '). Using an animated still for this scene')
              const img = path.join(tmp, 'f' + i + '.jpg')
              fs.writeFileSync(img, await cfImage(shotPrompt(plan, sc, style)))
              await kenBurns(img, vf, c, i, dur, fx)
            }
            clips[i] = c
            durs[i] = dur
          }
        }
        await Promise.all(Array.from({ length: Math.min(3, N) }, worker))
        if (fatal) throw fatal
        t('Editing: crossfades, fade in and out, final render', { pill: 'ffmpeg', cmd: 'ffmpeg -filter_complex "xfade,acrossfade,fade" film.mp4' })
        try { await xfadeConcat(clips, durs, finalFile) } catch (e) { console.error('[videogen] xfade failed:', e.message); await concat(clips, finalFile, false) }
        mode = 'Real AI video (' + real + ' of ' + N + ' scenes)'
      } catch (e) {
        console.error('[videogen] AI render failed:', e.message)
        t('AI video is not available right now (' + String(e.message).slice(0, 70) + '). Switching to cinematic mode')
      }
    }
    if (!mode) {
      const N = plan.scenes.length
      const durs = plan.scenes.map(durFor)
      const imgs = []
      const voices = []
      for (let s = 0; s < N; s += 3) {
        const batch = plan.scenes.slice(s, s + 3).map((sc, k) => ({ sc, i: s + k }))
        await Promise.all(batch.map(async ({ sc, i }) => {
          const pr = shotPrompt(plan, sc, style)
          t('Shooting scene ' + (i + 1) + ' of ' + N + ': ' + (sc.title || ''), { pill: 'Scene ' + (i + 1) + '/' + N, detail: paper(sc, i, N), cmd: 'flux-1-schnell --steps 6 --prompt "' + pr.slice(0, 80).replace(/"/g, "'") + '..."' })
          const buf = await cfImage(pr)
          const f = path.join(tmp, 'i' + i + '.jpg')
          fs.writeFileSync(f, buf)
          imgs[i] = f
          try {
            const tn = tag + '-s' + i + '.jpg'
            fs.copyFileSync(f, path.join(OUT, tn))
            const iu = String(base || '').replace(/\/$/, '') + '/api/video/files/' + tn
            t('Scene ' + (i + 1) + ' drawn: ' + (sc.title || ''), { pill: 'Scene ' + (i + 1) + '/' + N, sources: [{ title: sc.title || '', url: iu, shot: iu }] })
            send('storyboard', { index: i, total: N, title: sc.title || ('Scene ' + (i + 1)), narration: sc.narration || '', prompt: sc.prompt, shot: [sc.lens, sc.camera, sc.lighting].filter(Boolean).join(' | '), location: sc.location || '', image: iu })
          } catch (_e) {}
          const vb = await cfSpeech(sc.narration, lang)
          if (vb) { const vf = path.join(tmp, 'v' + i + '.mp3'); fs.writeFileSync(vf, vb); voices[i] = vf }
        }))
      }
      t(voices.filter(Boolean).length ? 'Narration recorded for ' + voices.filter(Boolean).length + ' scene(s)' : 'Narration is not available, making a silent film', { pill: 'Narration' })
      const fx = { anim: style.anim, letterbox: process.env.VIDEO_LETTERBOX !== '0' }
      const clips = []
      for (let i = 0; i < N; i++) {
        t('Visual effects on scene ' + (i + 1) + ' of ' + N + ': camera move, colour grade, ' + (fx.anim ? 'bloom-soft look' : 'film grain') + (fx.letterbox ? ', cinema bars' : ''), { pill: 'VFX', cmd: 'ffmpeg -i scene' + (i + 1) + '.jpg -vf "zoompan,eq,vignette' + (fx.anim ? '' : ',noise') + (fx.letterbox ? ',letterbox 2.39:1' : '') + '" -t ' + durs[i].toFixed(1) + ' scene' + (i + 1) + '.mp4' })
        const c = path.join(tmp, 'c' + i + '.mp4')
        try { await kenBurns(imgs[i], voices[i], c, i, durs[i], fx) } catch (_e) { await kenBurns(imgs[i], null, c, i, durs[i], fx) }
        clips.push(c)
      }
      t('Editing: crossfades, fade in and out, final render', { pill: 'ffmpeg', cmd: 'ffmpeg -filter_complex "xfade,acrossfade,fade" film.mp4' })
      try { await xfadeConcat(clips, durs, finalFile) } catch (e) { console.error('[videogen] xfade failed:', e.message); await concat(clips, finalFile, false) }
      mode = style.label + ' cinematic mode (AI frames, camera moves, effects and narration)'
    }

    const url = String(base || '').replace(/\/$/, '') + '/api/video/files/' + path.basename(finalFile)
    const cast = plan.characters.map((c) => '- **' + c.name + '** - ' + c.look.replace(/\s+/g, ' ').slice(0, 110))
    const lines = plan.scenes.map((s, i) => (i + 1) + '. **' + (s.title || 'Scene ' + (i + 1)) + '** - ' + String(s.narration || s.prompt).replace(/\s+/g, ' ').slice(0, 160))
    send('video', { url, title: plan.title })
    send('token', { text: 'Here is your film **' + plan.title + '** (' + mode + ').\n' + (plan.logline ? '\n_' + plan.logline + '_\n' : '') + (cast.length ? '\n**Cast**\n' + cast.join('\n') + '\n' : '') + '\n**Scene paper**\n' + lines.join('\n') })
  } catch (e) {
    console.error('[videogen] failed:', e.stack || e.message)
    send('token', { text: 'I could not make that video right now: ' + String(e.message || e).slice(0, 160) })
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }) } catch (_e) {}
  }
  return true
}