import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const NODE_MODULES = path.join(HERE, '..', 'node_modules')
const ROOT = path.join(os.homedir(), 'stoic-projects')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const OK_EXT = /\.(html|css|js|json|md)$/i
const stripAnsi = (s) => String(s || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
const clean = (c) => String(c || '').replace(/^\s*\x60{3}[a-z]*\r?\n/i, '').replace(/\r?\n\x60{3}\s*$/, '').replace(/^\r?\n/, '')
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28).replace(/-+$/, '') || 'app'

const PLAN_SYS = 'You plan a small web app that runs in a browser with plain HTML, CSS and JavaScript. Write PLAN.md in markdown, under 180 words, no code fences. Use exactly these headings: # Build plan, ## Goal (one sentence), ## Features (5 to 8 bullets), ## Screens (what the user sees), ## Look (3 or 4 hex colors and one font).'
const CODE_SYS = 'You are a senior front-end engineer. Write a complete, working app as exactly three files, in this exact format and nothing else:\n=== index.html ===\n(a full HTML document that links style.css in the head and loads script.js at the end of the body)\n=== style.css ===\n(all styles, responsive, colors as CSS variables)\n=== script.js ===\n(all logic)\nRules: no code fences, no explanations, no external libraries, no network calls, no external images. Wrap localStorage use in try/catch. Every feature in the plan must really work and every button must do something. Include a viewport meta tag and a title. Guard every document query against null.'
const PLAN_SITE = 'You plan a modern marketing homepage built with plain HTML, CSS and JavaScript. Write PLAN.md in markdown, under 200 words, no code fences. Use exactly these headings: # Build plan, ## Goal (one sentence), ## Sections (8 to 10 sections in page order), ## Interactions (4 to 6 working behaviors), ## Look (4 hex colors, one system font stack, the mood in a few words).'
const CODE_SITE = 'You are a senior front-end designer and engineer. Build a complete, polished, realistic marketing homepage as exactly three files, in this exact format and nothing else:\n=== index.html ===\n(a full HTML document that links style.css in the head and loads script.js at the end of the body)\n=== style.css ===\n(all styles, responsive, colors as CSS variables)\n=== script.js ===\n(all logic)\nRules: no code fences, no explanations, no external libraries, no network calls, no external images or fonts (use a system font stack, inline SVG and CSS gradients for visuals). Use an original brand name and never copy a real company logo or text. Include: a sticky nav with working anchor links and a mobile menu button, a hero with headline, subtext and two buttons, a speed or stats card, a feature grid, a how it works section, a code snippet block with a copy button, pricing cards, testimonials, an FAQ accordion, a call to action band and a footer. Every button and link must do something. Keep each file compact. Responsive, CSS variables, smooth scroll, subtle reveal animations. Include a viewport meta tag and a title. Guard every document query against null.'
const SITE_UPGRADES = [
  'Add a customer logos row made of text and SVG, a stats band with count-up numbers, and a comparison table.',
  'Add a dark and light theme toggle in the nav with a saved choice, plus a back to top button.',
  'Add polish: hover effects, gradient accents, an animated hero background, and active nav link highlighting while scrolling.',
  'Add a working newsletter signup form with validation messages and a footer with link columns.',
]
const FIX_SYS = 'You fix bugs in a small web app made of index.html, style.css and script.js. You get the current files and the real error output from running them. Return all three files again in the same format (=== name === lines) with the bugs fixed. No code fences, no explanations.'

const UP_SYS = 'You upgrade a small web app made of index.html, style.css and script.js. Add the requested upgrade while keeping everything that already works. Return all three files again in full, in the same format (=== name === lines). No code fences, no explanations, no external libraries, no network calls. Wrap localStorage use in try/catch and guard every document query against null.'
async function streamChat(system, user, maxTok, onText) {
  const key = process.env.GROQ_API_KEY
  if (!key) throw new Error('GROQ_API_KEY is missing in .env')
  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b'
  let tok = maxTok
  let lastErr = ''
  for (let attempt = 0; attempt < 3; attempt++) {
    const body = { model: model, temperature: 0.6, max_completion_tokens: tok, stream: true, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }
    if (/gpt-oss/i.test(model)) body.reasoning_effort = 'low'
    let r
    try {
      r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180000),
      })
    } catch (e) { lastErr = e.message; await sleep(1500); continue }
    if (!r.ok) {
      lastErr = 'Groq ' + r.status + ' ' + String(await r.text().catch(() => '')).slice(0, 160)
      console.error('[realApp] ' + lastErr)
      if (r.status === 413 || r.status === 429) { tok = Math.round(tok * 0.7); await sleep(3000 * (attempt + 1)); continue }
      if (r.status >= 500) { await sleep(2000); continue }
      break
    }
    let out = ''
    let buf = ''
    const reader = r.body.getReader()
    const dec = new TextDecoder()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        let i
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim()
          buf = buf.slice(i + 1)
          if (line.indexOf('data:') !== 0) continue
          const d = line.slice(5).trim()
          if (!d || d === '[DONE]') continue
          try {
            const j = JSON.parse(d)
            const t = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content
            if (t) { out += t; onText(out) }
          } catch (e) {}
        }
      }
    } catch (e) { lastErr = e.message }
    if (out.trim()) return out
    lastErr = lastErr || 'empty reply'
  }
  throw new Error(lastErr || 'the model call failed')
}

function parseFiles(text) {
  const re = /^=== ([A-Za-z0-9._-]+) ===[ \t]*\r?$/gm
  const marks = []
  let m
  while ((m = re.exec(text))) marks.push({ name: m[1], start: m.index, body: m.index + m[0].length })
  return marks.map((mk, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].start : text.length
    return { name: mk.name, content: text.slice(mk.body, end), done: i + 1 < marks.length }
  })
}

function grabHtml(s) {
  let h = clean(s)
  const i = h.search(/<!DOCTYPE html>|<html/i)
  if (i > 0) h = h.slice(i)
  const e = h.search(/<\/html>/i)
  if (e >= 0) h = h.slice(0, e + 7)
  return h
}

function collect(full) {
  const out = {}
  parseFiles(full).forEach((f) => {
    const nm = path.basename(f.name)
    if (OK_EXT.test(nm)) out[nm] = clean(f.content).replace(/\s+$/, '') + '\n'
  })
  if (!out['index.html']) {
    const h = grabHtml(full)
    if (/<html|<body/i.test(h)) out['index.html'] = h + '\n'
  }
  return out
}

function normalize(F) {
  const o = Object.assign({}, F)
  let idx = o['index.html'] || ''
  if (!idx) return o
  if (!o['style.css']) {
    const sm = idx.match(/<style[^>]*>([\s\S]*?)<\/style>/i)
    if (sm && sm[1].trim().length > 20) { o['style.css'] = sm[1].trim() + '\n'; idx = idx.replace(sm[0], () => '') }
  }
  if (!o['script.js']) {
    const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi
    let best = null
    let m
    while ((m = re.exec(idx))) { if (!best || m[1].length > best[1].length) best = m }
    if (best && best[1].trim().length > 40) { o['script.js'] = best[1].trim() + '\n'; idx = idx.replace(best[0], () => '') }
  }
  if (o['style.css'] && !/href=["']style\.css/i.test(idx)) idx = idx.replace(/<\/head>/i, () => '<link rel="stylesheet" href="style.css">\n</head>')
  if (o['script.js'] && !/src=["']script\.js/i.test(idx)) idx = idx.replace(/<\/body>/i, () => '<script src="script.js"></script>\n</body>')
  o['index.html'] = idx
  return o
}

function bundle(F) {
  let h = F['index.html'] || ''
  if (F['style.css']) h = h.replace(/<link[^>]*href=["']style\.css["'][^>]*>/i, () => '<style>\n' + F['style.css'] + '\n</style>')
  if (F['script.js']) h = h.replace(/<script[^>]*src=["']script\.js["'][^>]*><\/script>/i, () => '<script>\n' + F['script.js'] + '\n</script>')
  return h
}

function runCmd(cmd, args, cwd, onOut, opts) {
  return new Promise((resolve) => {
    let out = ''
    let finished = false
    let to = null
    const fin = (code) => { if (finished) return; finished = true; clearTimeout(to); resolve({ code: code, out: out }) }
    let p
    try {
      p = spawn(cmd, args, { cwd: cwd, shell: !!(opts && opts.shell), windowsHide: true, env: Object.assign({}, process.env, { NODE_PATH: NODE_MODULES, NO_COLOR: '1', FORCE_COLOR: '0' }) })
    } catch (e) { return resolve({ code: 1, out: String(e.message) }) }
    to = setTimeout(() => { out += '\ntimed out after 40 seconds'; try { p.kill() } catch (e) {} fin(1) }, 40000)
    p.stdout.on('data', (d) => { out += d; onOut(out) })
    p.stderr.on('data', (d) => { out += d; onOut(out) })
    p.on('error', (e) => { out += '\n' + e.message; fin(1) })
    p.on('close', (c) => fin(c == null ? 1 : c))
  })
}

export async function buildRealApp({ message, send, isClosed, publish }) {
  console.log('[realApp] build started')
  let n = 0
  const emit = (name, p) => { try { send(name, p) } catch (e) {} }
  const mk = (o) => Object.assign({ id: 'r' + (++n) }, o)
  const step = (o) => { const s = mk(o); emit('build_step', { step: s }); return s.id }
  const child = (to, o) => emit('build_child', { to: to, step: mk(o) })
  const update = (id, patch) => emit('build_update', { id: id, patch: patch })
  const putFile = (p, f) => emit('build_files', { files: { [p]: f } })
  const gone = () => { if (isClosed && isClosed()) throw new Error('closed') }
  const raw = String(message || '')
  const isSite = /\b(home ?page|landing page|web ?site|portfolio|pricing page)\b/i.test(raw)
  const short = raw.replace(/\s+/g, ' ').slice(0, 120)
  const dir = path.join(ROOT, slugify(short) + '-' + Date.now().toString(36).slice(-4))
  fs.mkdirSync(dir, { recursive: true })

  const generate = async (sys, user) => {
    const ids = {}
    const closedF = {}
    let lastEmit = 0
    const sync = (full, final) => {
      parseFiles(full).forEach((f) => {
        const nm = path.basename(f.name)
        const body = clean(f.content)
        if (!ids[nm]) ids[nm] = step({ kind: 'edit', label: 'Writing', detail: nm, path: nm })
        const done = final || f.done
        putFile(nm, { content: body, writing: !done })
        if (done && !closedF[nm]) { closedF[nm] = 1; update(ids[nm], { label: 'Edited', add: body.split('\n').length, del: 0 }) }
      })
    }
    const full = await streamChat(sys, user, (isSite ? 7500 : 6000), (t) => { const now = Date.now(); if (now - lastEmit > 250) { lastEmit = now; sync(t, false) } })
    sync(full, true)
    return full
  }

  const term = async (shown, cmd, args, opts) => {
    gone()
    const id = step({ kind: 'cmd', label: 'Running ' + shown, detail: shown, code: '' })
    let lastU = 0
    const r = await runCmd(cmd, args, dir, (o) => { const now = Date.now(); if (now - lastU > 200) { lastU = now; update(id, { code: stripAnsi(o).trim() }) } }, opts)
    const body = stripAnsi(r.out).trim()
    const verdict = r.code === 0 ? 'PASS  exit code 0' : (r.code === 2 ? 'SKIP  exit code 2' : 'MISS  exit code ' + r.code)
    update(id, { label: 'Ran ' + shown, code: (body ? body + '\n' : '') + verdict })
    return { code: r.code, out: body }
  }

  step({ kind: 'note', label: "I'll build your app: " + short + '. First I write a plan.' })
  const g = step({ kind: 'explore', label: 'Read', detail: 'your request', children: [] })
  child(g, { kind: 'read', label: 'Read request', detail: raw.trim().split(/\s+/).length + ' words' })

  const pid = step({ kind: 'edit', label: 'Writing', detail: 'PLAN.md', path: 'PLAN.md' })
  let plan = ''
  try {
    let lastP = 0
    plan = clean(await streamChat((isSite ? PLAN_SITE : PLAN_SYS), raw, 700, (t) => { const now = Date.now(); if (now - lastP > 250) { lastP = now; putFile('PLAN.md', { content: clean(t), writing: true }) } }))
  } catch (e) { console.log('[realApp] plan failed: ' + e.message) }
  if (!plan) plan = '# Build plan\n\n## Goal\n\n' + short
  putFile('PLAN.md', { content: plan, writing: false })
  update(pid, { label: 'Edited', add: plan.split('\n').length, del: 0 })
  fs.writeFileSync(path.join(dir, 'PLAN.md'), plan + '\n', 'utf8')

  gone()
  step({ kind: 'note', label: 'Plan is ready. Now the model writes the files and you can watch the code appear live.' })
  let full = await generate((isSite ? CODE_SITE : CODE_SYS), 'Request: ' + raw + '\n\nPlan:\n' + plan.slice(0, 1600))
  let F = normalize(collect(full))
  if (!F['index.html']) throw new Error('the model returned no index.html')
  if (!parseFiles(full).length) Object.keys(F).forEach((k) => step({ kind: 'edit', label: 'Edited', detail: k, path: k, add: F[k].split('\n').length, del: 0 }))

  const writeAll = () => {
    Object.keys(F).forEach((k) => { if (OK_EXT.test(k)) fs.writeFileSync(path.join(dir, k), F[k], 'utf8') })
    Object.keys(F).forEach((k) => putFile(k, { content: F[k], writing: false }))
    putFile('__bundle.html', { content: bundle(F) })
  }
  writeAll()
  step({ kind: 'note', label: 'The files are saved for real in ' + dir + '. Now I run real commands in that folder.' })

  await term('npm init -y', 'npm init -y', [], { shell: true })
  try {
    const pj = path.join(dir, 'package.json')
    const j = JSON.parse(fs.readFileSync(pj, 'utf8'))
    j.description = short
    j.scripts = { start: 'npx serve .', test: 'node smoke.cjs' }
    const txt = JSON.stringify(j, null, 2) + '\n'
    fs.writeFileSync(pj, txt, 'utf8')
    putFile('package.json', { content: txt, writing: false })
  } catch (e) { console.log('[realApp] package.json patch skipped: ' + e.message) }
  try {
    const sm = fs.readFileSync(path.join(HERE, 'smokeTest.cjs'), 'utf8')
    fs.writeFileSync(path.join(dir, 'smoke.cjs'), sm, 'utf8')
    step({ kind: 'edit', label: 'Edited', detail: 'smoke.cjs', path: 'smoke.cjs', add: sm.split('\n').length, del: 0 })
    putFile('smoke.cjs', { content: sm, writing: false })
  } catch (e) { console.log('[realApp] smoke copy failed: ' + e.message) }

  let passed = false
  let skipped = false
  for (let round = 0; round < 3; round++) {
    gone()
    let errs = ''
    if (F['script.js']) {
      const c1 = await term('node --check script.js', process.execPath, ['--check', 'script.js'])
      if (c1.code !== 0) errs += 'node --check script.js failed:\n' + c1.out + '\n'
    }
    const c2 = await term('node smoke.cjs', process.execPath, ['smoke.cjs'])
    if (c2.code === 2) skipped = true
    if (c2.code === 1) errs += 'node smoke.cjs output:\n' + c2.out + '\n'
    if (!errs) { passed = true; break }
    if (round === 2) { step({ kind: 'note', label: 'It still reports errors after 2 fixes. I stop here, the real output is in the Terminal tab.' }); break }
    step({ kind: 'note', label: 'The real run found a problem. Sending the exact error back to the model to fix it.' })
    const filesText = Object.keys(F).filter((k) => /\.(html|css|js)$/i.test(k)).map((k) => '=== ' + k + ' ===\n' + F[k]).join('\n').slice(0, 14000)
    full = await generate(FIX_SYS, 'Current files:\n' + filesText + '\n\nReal errors:\n' + errs.slice(0, 1800))
    F = normalize(Object.assign({}, F, collect(full)))
    writeAll()
  }
  if (skipped) step({ kind: 'note', label: 'jsdom is not installed, so the click-through test was skipped.' })
  const UPGRADES = isSite ? SITE_UPGRADES : [
    'Add search, filtering, sorting and an undo button for the last action.',
    'Add a stats dashboard with progress bars and counts, plus export and import of all data as JSON.',
    'Add a settings panel with a dark and light theme toggle, saved choice, and keyboard shortcuts with a help list.',
    'Add polish: smooth animations, empty states, toast messages for every action, and a mobile friendly layout.',
  ]
  for (let u = 0; u < UPGRADES.length; u++) {
    gone()
    step({ kind: 'note', label: 'Upgrade ' + (u + 1) + ' of ' + UPGRADES.length + ': ' + UPGRADES[u] })
    const backup = Object.assign({}, F)
    const filesText = Object.keys(F).filter((k) => /\.(html|css|js)$/i.test(k)).map((k) => '=== ' + k + ' ===\n' + F[k]).join('\n').slice(0, 14000)
    try {
      full = await generate(UP_SYS, 'Original request: ' + raw + '\n\nUpgrade to add now: ' + UPGRADES[u] + '\n\nCurrent files:\n' + filesText)
      F = normalize(Object.assign({}, F, collect(full)))
      writeAll()
    } catch (e) {
      F = backup
      writeAll()
      step({ kind: 'note', label: 'Upgrade ' + (u + 1) + ' failed (' + String(e.message).slice(0, 80) + '). Kept the previous version.' })
      continue
    }
    let bad = ''
    const k1 = await term('node --check script.js', process.execPath, ['--check', 'script.js'])
    if (k1.code !== 0) bad += k1.out
    const k2 = await term('node smoke.cjs', process.execPath, ['smoke.cjs'])
    if (k2.code === 1) bad += k2.out
    if (bad) {
      F = backup
      writeAll()
      step({ kind: 'note', label: 'Upgrade ' + (u + 1) + ' broke the tests. Rolled back to the last working version.' })
    } else {
      step({ kind: 'note', label: 'Upgrade ' + (u + 1) + ' passed all commands.' })
    }
  }

  gone()
  const html = bundle(F)
  const url = publish ? await publish(html) : ''
  if (url) {
    step({ kind: 'note', label: (passed ? 'All commands passed.' : 'Commands finished.') + ' Now I open the app in a real browser.' })
    let visit = null
    try { visit = (await import('./liveSession.js')).visit } catch (e) { console.log('[realApp] browser module missing: ' + e.message) }
    const bid = step({ kind: 'explore', label: 'Opened in browser', detail: url, children: [] })
    if (!visit) {
      child(bid, { kind: 'read', label: 'No browser available', detail: 'liveSession.js did not load' })
    } else {
      let res = null
      let why = ''
      try {
        res = await Promise.race([
          visit(url, { onFrame: (fr, u) => emit('build_files', { files: { __live: { src: fr }, __livemeta: { content: JSON.stringify({ url: u || url, host: 'localhost', q: 'your app', t: Date.now() }) } } }), scrolls: 2 }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timed out after 30 seconds')), 30000)),
        ])
      } catch (e) { why = e.message }
      child(bid, res ? { kind: 'read', label: 'Loaded the page', detail: res.title || 'no title' } : { kind: 'read', label: 'The browser could not open it', detail: why || 'no frames came back' })
    }
  }

  step({ kind: 'gen', label: 'Built your app' })
  await sleep(300)
  const title = String(((F['index.html'] || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s+/g, ' ').trim() || 'My app'
  const goal = String((plan.match(/##\s*Goal[^\n]*\n+([^\n#]+)/i) || [])[1] || short).trim()
  return { html: html, name: title.slice(0, 60), headline: goal.slice(0, 110), dir: dir }
}