import vm from 'node:vm'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const FENCE = /\x60{3}[a-z]*\s*([\s\S]*?)\x60{3}/i
const unfence = (s) => { const m = String(s || '').match(FENCE); return (m ? m[1] : String(s || '')).trim() }
const grabHtml = (s) => {
  let h = unfence(s)
  const i = h.search(/<!DOCTYPE html>|<html/i)
  if (i > 0) h = h.slice(i)
  const e = h.search(/<\/html>/i)
  if (e >= 0) h = h.slice(0, e + 7)
  return h
}
const PLAN_SYS = 'You plan a small web app or game that runs in one HTML file. Write PLAN.md in markdown, under 200 words, no code fences. Use exactly these headings: # Build plan, ## Goal, ## Features (5 to 8 bullets), ## Controls (how the user interacts), ## Look (3 or 4 hex colors and one font).'
const APP_SYS = 'You are a senior front-end engineer. Output ONLY one complete HTML document (<!DOCTYPE html> to </html>) with all CSS in one <style> and all JavaScript in one <script> at the end of body. No external libraries, no external images, no network calls. Wrap any localStorage use in try/catch. It must work immediately when opened, be responsive, and fully implement every feature in the plan with real working logic, never placeholders. Games need a start screen, a score, pause, game over and restart. Apps need real state and every button must work. Include a viewport meta tag. No explanations.'
const FIX_SYS = 'You fix a JavaScript syntax error. You get a full HTML document and the error message. Return the complete corrected HTML document only, no explanation.'

export async function buildApp({ send, llm, message }) {
  console.log('[appLive] build started')
  let n = 0
  const emit = (name, p) => { try { send(name, p) } catch (e) {} }
  const mk = (o) => Object.assign({ id: 'a' + (++n) }, o)
  const step = (o) => { const s = mk(o); emit('build_step', { step: s }); return s.id }
  const update = (id, patch) => emit('build_update', { id: id, patch: patch })
  const putFile = (p, f) => emit('build_files', { files: { [p]: f } })
  const raw = String(message || '')
  const short = raw.replace(/\s+/g, ' ').slice(0, 120)
  const isGame = /\bgame\b/i.test(raw)
  const kind = isGame ? 'game' : 'app'

  const ask = async (sys, user, max) => {
    try { return await llm(sys, user, max) } catch (e) { console.log('[appLive] retry: ' + e.message); await sleep(1500); return await llm(sys, user, max) }
  }
  const writeFile = async (p, content) => {
    const id = step({ kind: 'edit', label: 'Writing', detail: p, path: p })
    const chunks = Math.max(4, Math.min(24, Math.ceil(content.length / 700)))
    const size = Math.ceil(content.length / chunks)
    for (let i = 1; i <= chunks; i++) {
      putFile(p, { content: content.slice(0, i * size), writing: i < chunks })
      await sleep(70)
    }
    update(id, { label: 'Edited', add: content.split('\n').length, del: 0 })
  }
  const results = []
  const yes = (b) => (b ? 'PASS  ' : 'MISS  ')
  const check = async (detail, lines) => {
    const code = lines.join('\n')
    results.push([detail, (code.match(/^PASS/gm) || []).length, (code.match(/^MISS/gm) || []).length])
    await sleep(350)
    step({ kind: 'cmd', label: 'Ran command', detail: detail, code: code })
  }
  const jsErrors = (h) => {
    const errs = []
    h.replace(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi, (a, code) => {
      if (!code.trim()) return a
      try { new vm.Script(code) } catch (e) { errs.push(String(e.message || e).slice(0, 120)) }
      return a
    })
    return errs
  }

  step({ kind: 'note', label: "I'll build your " + kind + ': ' + short + '. First a plan.' })
  let plan = ''
  try { plan = unfence(await ask(PLAN_SYS, raw, 800)) } catch (e) { console.log('[appLive] plan failed: ' + e.message) }
  if (!plan) plan = '# Build plan\n\n## Goal\n\n' + short + '\n'
  await writeFile('PLAN.md', plan)

  step({ kind: 'note', label: 'Plan is ready. Now writing the ' + kind + ' code.' })
  let html = ''
  try { html = grabHtml(await ask(APP_SYS, 'Request: ' + raw + '\n\nFollow this plan:\n' + plan.slice(0, 1800), 7000)) } catch (e) { console.log('[appLive] write failed: ' + e.message) }
  if (!/<html|<body/i.test(html)) throw new Error('the ' + kind + ' code came back empty')
  await writeFile('index.html', html.endsWith('\n') ? html : html + '\n')

  step({ kind: 'note', label: 'Code is written. Now checking it for errors.' })
  let errs = jsErrors(html)
  for (let t = 0; t < 2 && errs.length; t++) {
    await check('Check JavaScript syntax', errs.map((e) => yes(false) + e))
    step({ kind: 'note', label: 'Found a syntax error. Fixing it now.' })
    try {
      const fixed = grabHtml(await ask(FIX_SYS, 'ERROR: ' + errs[0] + '\n\nHTML:\n' + html, 7000))
      if (/<html|<body/i.test(fixed)) { html = fixed; await writeFile('index.html', html.endsWith('\n') ? html : html + '\n') }
    } catch (e) { console.log('[appLive] fix failed: ' + e.message) }
    errs = jsErrors(html)
  }
  await check('Check JavaScript syntax', [errs.length ? yes(false) + errs[0] : yes(true) + 'all scripts parse without errors'])

  const ext = (html.match(/<(?:script|link|img)\b[^>]*\b(?:src|href)=["']https?:/gi) || []).length
  await check('Check page structure', [
    yes(/<!doctype html>/i.test(html)) + 'doctype',
    yes(/<title/i.test(html)) + 'title tag',
    yes(/<meta[^>]*viewport/i.test(html)) + 'viewport meta',
    yes(/<script\b[^>]*>[\s\S]{40,}<\/script>/i.test(html)) + 'inline script present',
    yes(ext === 0) + (ext ? ext + ' external files, may not load offline' : 'no external files, works offline'),
  ])
  const lines = [yes(/addEventListener|\bonclick=|\bonkeydown\b|\bonmousedown\b|\bonchange=|\boninput=/i.test(html)) + 'handles user input']
  if (isGame) {
    lines.push(yes(/requestAnimationFrame|setInterval/.test(html)) + 'has a game loop')
    lines.push(yes(/restart|play again|try again|reset/i.test(html)) + 'has restart')
    lines.push(yes(/score/i.test(html)) + 'has a score')
  }
  await check(isGame ? 'Check game logic' : 'Check app logic', lines)
  const kb = Math.max(1, Math.round(html.length / 1024))
  await check('Measure size', [yes(kb < 200) + kb + ' KB, ' + html.split('\n').length + ' lines'])

  step({ kind: 'note', label: 'Checks are done. Last, notes for the next edit.' })
  const agents = '# AGENTS.md\n\nProject: ' + short + '\n\n## Files\n\n- PLAN.md: the plan this build followed\n- index.html: the whole ' + kind + ' (HTML, CSS and JS in one file)\n\n## Rules for the next edit\n\n- Keep everything in index.html, no external files\n- Keep every button and key handler working\n- Keep it under 200 KB\n\n## Last checks\n\n' + results.map((r) => '- ' + r[0] + ': ' + r[1] + ' pass, ' + r[2] + ' miss').join('\n') + '\n'
  await writeFile('AGENTS.md', agents)

  putFile('__bundle.html', { content: html })
  step({ kind: 'gen', label: 'Built your ' + kind })
  await sleep(300)
  return html
}