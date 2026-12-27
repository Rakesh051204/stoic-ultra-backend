import { visit } from './liveSession.js'
import { snapPage } from './liveBrowser.js'
import { isJunk } from './junkFilter.js'
import vm from 'node:vm'
import { runSearch } from '../searchPipeline.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const strip = (s) => String(s || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
const cell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'
const FENCE = /\x60{3}[a-z]*\s*([\s\S]*?)\x60{3}/i
const unfence = (s) => { const m = String(s || '').match(FENCE); return (m ? m[1] : String(s || '')).trim() }
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section'
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch (e) { return '' } }
const imgUrl = (im) => (im && (im.url || im.src || im.image || im.imageUrl || im.thumbnail)) || ''
const bullets = (plan, head) => {
  const m = String(plan).match(new RegExp('##\\s*' + head + '[^\\n]*\\n([\\s\\S]*?)(?=\\n##\\s|$)', 'i'))
  if (!m) return []
  return m[1].split('\n').map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*/, '').trim()).filter((l) => l && !/^#/.test(l))
}
const PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="#cfcac2"/></svg>')
const BASE_CSS = '*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;line-height:1.6;color:#1a1a1a}img{max-width:100%;height:auto}section{padding:64px 24px;max-width:1000px;margin:0 auto}\n'
const SAFE_CSS = '\n/* safety defaults, zero specificity so the page styles always win */\n:where(header){display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px;padding:16px 24px}\n:where(header nav ul,nav ul){display:flex;flex-wrap:wrap;gap:20px;list-style:none;margin:0;padding:0}\n:where(nav a){text-decoration:none;color:inherit}\n:where(.hero,#hero){min-height:60vh;display:flex;flex-direction:column;justify-content:center}\n:where(img){max-width:100%;height:auto;display:block}\n:where(footer){padding:32px 24px;text-align:center}\n'
const PLAN_SYS = 'You plan a website build. Write PLAN.md in markdown, under 220 words, no code fences. Use exactly these headings: # Build plan, ## Goal, ## Sections (4 to 7 bullets in page order, each just a short section name), ## Style (3 or 4 hex colors and 2 Google font names), ## Searches (3 short web search queries for design ideas), ## Photos (4 short photo search queries).'
const CSS_SYS = 'You write styles.css for the HTML you are given. Return only CSS, no code fences, no explanation. Use the class names and ids that exist in the HTML. Put the colors from the plan in CSS variables on :root. Use flex or grid, make it responsive with at least one @media (max-width: 768px) block, and keep it under 260 lines.'
const JS_SYS = 'You write script.js for the HTML you are given. Return only JavaScript, no code fences, no explanation. Cover only what the HTML has: mobile menu toggle, smooth scrolling for in-page links, a gentle reveal on scroll, and a contact form handler that shows a thank-you message. Guard every query with a null check. Keep it under 120 lines.'

export async function buildLive({ send, llm, message, isPf, resumeText, baseSys }) {
  console.log('[siteLive] build started')
  const kind = isPf ? 'portfolio website' : 'website'
  let n = 0
  const emit = (name, p) => { try { send(name, p) } catch (e) {} }
  const mk = (o) => Object.assign({ id: 'l' + (++n) }, o)
  const step = (o) => { const s = mk(o); emit('build_step', { step: s }); return s.id }
  const child = (to, o) => emit('build_child', { to: to, step: mk(o) })
  const update = (id, patch) => emit('build_update', { id: id, patch: patch })
  const putFile = (p, f) => emit('build_files', { files: { [p]: f } })
  const raw = String(message || '')
  const short = raw.replace(/\s+/g, ' ').slice(0, 120)
  const words = raw.trim().split(/\s+/).filter(Boolean).length
  const resume = (isPf && resumeText) ? '\n\nUse this resume as the content source:\n' + String(resumeText).slice(0, 6000) : ''

  const ask = async (sys, user, max) => {
    try { return await llm(sys, user, max) } catch (e) { console.log('[siteLive] retry: ' + e.message); await sleep(1500); return await llm(sys, user, max) }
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
  const okImage = new Map()
  const checkImage = async (u) => {
    if (okImage.has(u)) return okImage.get(u)
    let res = { ok: true, detail: 'inline image' }
    if (!/^data:/i.test(u)) {
      const host = hostOf(u) || 'image'
      try {
        const ctl = new AbortController()
        const tm = setTimeout(() => ctl.abort(), 7000)
        const r = await fetch(u, { signal: ctl.signal, redirect: 'follow' })
        clearTimeout(tm)
        res = { ok: r.ok && /^image\//i.test(r.headers.get('content-type') || ''), detail: host + ' ' + r.status }
        try { if (r.body) await r.body.cancel() } catch (e) {}
      } catch (e) { res = { ok: false, detail: host + ' did not respond' } }
    }
    okImage.set(u, res)
    return res
  }
  const searches = []
  const readSite = async (s) => {
    const host = hostOf(s.url)
    const res = { url: s.url, host: host, title: '', facts: [], colors: [], fonts: [] }
    try {
      const ctl = new AbortController()
      const tm = setTimeout(() => ctl.abort(), 8000)
      const r = await fetch(s.url, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36', Accept: 'text/html' } })
      if (!r.ok || !/html/i.test(r.headers.get('content-type') || '')) { clearTimeout(tm); try { await r.body.cancel() } catch (e) {} return res }
      const html = String(await r.text()).slice(0, 300000)
      clearTimeout(tm)
      const tt = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
      res.title = tt ? strip(tt[1]).slice(0, 90) : ''
      const md = html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*name=["']description["']/i)
      const facts = []
      if (md) facts.push(strip(md[1]).slice(0, 110))
      const hs = html.match(/<h[12][^>]*>[\s\S]*?<\/h[12]>/gi) || []
      hs.slice(0, 8).forEach((h) => { const x = strip(h).slice(0, 80); if (x.length > 3 && facts.indexOf(x) < 0) facts.push(x) })
      res.facts = facts.slice(0, 4)
      const cnt = {}
      ;(html.match(/#[0-9a-fA-F]{6}\b/g) || []).forEach((c) => {
        c = c.toLowerCase()
        const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
        if (Math.max.apply(null, v) - Math.min.apply(null, v) < 22) return
        cnt[c] = (cnt[c] || 0) + 1
      })
      res.colors = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, 5)
      const fonts = []
      if (/fonts\.googleapis\.com/i.test(html)) {
        const fm = html.match(/family=[A-Za-z0-9+%]+/g) || []
        fm.forEach((x) => { const n = decodeURIComponent(x.slice(7)).replace(/\+/g, ' ').trim(); if (n && fonts.indexOf(n) < 0) fonts.push(n) })
      }
      if (fonts.length < 2) {
        const GEN = /^(sans-serif|serif|system-ui|inherit|initial|monospace|arial|helvetica|georgia|times|segoe|apple|blinkmacsystemfont|roboto)/i
        ;(html.match(/font-family:\s*['"]?[A-Za-z][A-Za-z0-9 -]+/g) || []).forEach((x) => { const n = x.replace(/font-family:\s*['"]?/, '').trim(); if (n && !GEN.test(n) && fonts.indexOf(n) < 0) fonts.push(n) })
      }
      res.fonts = fonts.slice(0, 3)
    } catch (e) { console.log('[siteLive] read failed ' + host + ': ' + e.message) }
    return res
  }
  let shotN = 0
  const liveFrame = (q) => (fr, u) => { emit('build_files', { files: { __live: { src: fr }, __livemeta: { content: JSON.stringify({ url: u, host: hostOf(u), q: q, t: Date.now() }) } } }) }
  const readTop = async (gid, entry, sources) => {
    if (/ photo$/i.test(entry.q)) return
    try { await visit('https://www.bing.com/search?q=' + encodeURIComponent(entry.q) + '&adlt=strict&setlang=en', { onFrame: liveFrame(entry.q), scrolls: 1 }) } catch (e) {}
    const picks = sources.filter((s) => s && s.url && !isJunk(s.url)).slice(0, 3)
    for (const s of picks) {
      const live = await visit(s.url, { onFrame: liveFrame(entry.q) }); const p = live ? { url: s.url, host: hostOf(s.url), title: live.title, facts: [live.desc].concat(live.heads).filter(Boolean).slice(0, 4), colors: live.colors, fonts: live.fonts, shots: [] } : await readSite(s)
      entry.pages.push(p)
      child(gid, { kind: 'read', label: 'Read ' + p.host, detail: p.facts.length + ' facts, ' + p.colors.length + ' colours, ' + p.fonts.length + ' fonts' })
      putFile('__searches', { content: JSON.stringify(searches) })
    }
  }
  const search = async (q) => {
    const gid = step({ kind: 'explore', label: 'Searched the web', detail: q, children: [] })
    let r = null
    try { r = await Promise.race([runSearch(q, 'balanced'), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 25000))]) } catch (e) { console.log('[siteLive] search failed: ' + e.message) }
    const sources = (r && Array.isArray(r.sources)) ? r.sources.slice(0, 6) : []
    const images = (r && Array.isArray(r.images)) ? r.images.map(imgUrl).filter((u) => /^https?:/i.test(u)).slice(0, 8) : []
    sources.slice(0, 5).forEach((s) => child(gid, { kind: 'list', label: String(s.title || s.url || '').slice(0, 70), detail: hostOf(s.url) }))
    if (!sources.length && !images.length) child(gid, { kind: 'list', label: 'No results', detail: '' })
    const entry = { q: q, results: sources.map((s) => ({ title: s.title || '', url: s.url || '', snippet: String(s.snippet || s.content || s.description || '').slice(0, 200) })), images: images, pages: [] }; searches.push(entry)
    putFile('__searches', { content: JSON.stringify(searches) })
    await readTop(gid, entry, sources)
    return { sources: sources, images: images }
  }

  step({ kind: 'note', label: "I'll build your " + kind + ': ' + short + '. First a plan.' })
  const g = step({ kind: 'explore', label: 'Read', detail: 'your request', children: [] })
  child(g, { kind: 'read', label: 'Read request', detail: words + ' words' })
  if (resume) child(g, { kind: 'read', label: 'Read resume', detail: Math.round(resume.length / 1000) + 'k characters' })

  // 1. plan
  step({ kind: 'edit', label: 'Planning the ' + kind })
  let plan = ''
  try { plan = unfence(await ask(PLAN_SYS, raw + resume, 800)) } catch (e) { console.log('[siteLive] plan failed: ' + e.message) }
  if (!plan) plan = '# Build plan\n\n## Goal\n\n' + short + '\n'
  await writeFile('PLAN.md', plan)
  let names = bullets(plan, 'Sections').map((s) => s.split(/\s*[:\u2013\u2014]\s*|\s+-\s+/)[0].replace(/[*_`]/g, '').trim()).filter(Boolean).slice(0, 7)
  if (names.length < 3) names = ['Hero', 'Work', 'About', 'Contact']
  const used = {}
  const ids = names.map((nm) => { let s = slug(nm); if (used[s]) s = s + '-' + (Object.keys(used).length + 1); used[s] = 1; return s })
  let designQs = bullets(plan, 'Searches').slice(0, 3)
  if (!designQs.length) designQs = [short.slice(0, 60) + ' website design', short.slice(0, 60) + ' layout ideas']
  let photoQs = bullets(plan, 'Photos').slice(0, 4)
  if (!photoQs.length) photoQs = [short.slice(0, 60) + ' photo']

  // 2. web searches for design ideas
  step({ kind: 'note', label: 'Plan is ready. Now searching the web for design ideas.' })
  let refs = ''
  for (const q of designQs) {
    const r = await search(q)
    refs += r.sources.slice(0, 3).map((s) => s.title).filter(Boolean).join('; ') + '; '
  }
  refs = refs.slice(0, 500)

  // 3. photo searches, then load every candidate for real
  step({ kind: 'note', label: 'Now searching for photos and checking that each one loads.' })
  const cand = []
  for (const q of photoQs) {
    const r = await search(q + ' photo')
    r.images.forEach((u) => { if (cand.indexOf(u) < 0) cand.push(u) })
  }
  const tryList = cand.slice(0, 14)
  const verified = []
  for (let i = 0; i < tryList.length; i += 4) {
    const batch = tryList.slice(i, i + 4)
    const rs = await Promise.all(batch.map((u) => checkImage(u)))
    batch.forEach((u, j) => { if (rs[j].ok && verified.length < 10) verified.push(u) })
  }
  if (tryList.length) {
    const gid = step({ kind: 'image', label: 'Loaded ' + verified.length + ' of ' + tryList.length + ' photos', detail: 'from the searches', children: [] })
    verified.forEach((u, k) => {
      const pth = 'images/image-' + (k + 1)
      putFile(pth, { src: u })
      child(gid, { kind: 'image', label: 'Viewed image', detail: hostOf(u), path: pth })
    })
  }

  // 4. page shell, then each section on its own
  step({ kind: 'note', label: 'Now writing the page shell: head, header, menu and footer.' })
  const shellSys = baseSys + '\n\nSTAGE RULE: write only the page shell this time. Return one complete HTML document with: <html lang="en">, a <head> with a title, a viewport meta tag and <link rel="stylesheet" href="styles.css">; a <header> with a brand name (not an h1) and a menu whose links point to these section ids: ' + ids.map((s) => '#' + s).join(', ') + '; then <main id="main"><!--SECTIONS--></main>; then a <footer>; then <script src="script.js"></script> before </body>. No <style> block, no other script, no h1 and no sections.'
  let shell = unfence(await ask(shellSys, raw + resume + '\n\nFollow this plan:\n' + plan.slice(0, 1800), 1800))
  const di = shell.search(/<!DOCTYPE html>|<html/i)
  if (di > 0) shell = shell.slice(di)
  if (!/<html|<body/i.test(shell)) throw new Error('the page shell came back empty')
  if (shell.indexOf('<!--SECTIONS-->') < 0) shell = /<\/main>/i.test(shell) ? shell.replace(/<\/main>/i, () => '<!--SECTIONS--></main>') : shell.replace(/<\/body>/i, () => '<main id="main"><!--SECTIONS--></main></body>')
  if (!/href=["']styles\.css/i.test(shell)) shell = shell.replace(/<\/head>/i, () => '<link rel="stylesheet" href="styles.css">\n</head>')
  if (!/src=["']script\.js/i.test(shell)) shell = shell.replace(/<\/body>/i, () => '<script src="script.js"></script>\n</body>')

  const parts = []
  const render = () => shell.replace('<!--SECTIONS-->', () => parts.join('\n'))
  let pi = 0
  for (let i = 0; i < names.length; i++) {
    step({ kind: 'note', label: 'Writing section ' + (i + 1) + ' of ' + names.length + ': ' + names[i] + '.' })
    const take = verified.slice(pi, pi + (i === 0 ? 1 : 2))
    pi += take.length
    const secSys = baseSys + '\n\nSTAGE RULE: write only one <section id="' + ids[i] + '"> element for the section named in the request, with real copy. No <html>, <head>, <style> or <script>. ' + (i === 0 ? 'This hero section holds the only h1 of the page.' : 'Use h2 for the heading and no h1.') + (take.length ? ' Use exactly these verified photo URLs in <img> tags, each with alt text: ' + take.join(' , ') : ' No verified photo is available for this section, so follow the photo rule above if it needs one.')
    let sec = ''
    try { sec = unfence(await ask(secSys, 'Section: ' + names[i] + '\nSite request: ' + raw + resume + '\nPlan:\n' + plan.slice(0, 1500) + (refs ? '\nDesign references found on the web (titles only): ' + refs : '') + '\nSections already written: ' + (ids.slice(0, i).join(', ') || 'none'), 1800)) } catch (e) { console.log('[siteLive] section failed: ' + e.message) }
    const sm0 = sec.match(/<section\b[\s\S]*<\/section>/i)
    sec = sm0 ? sm0[0] : '<section id="' + ids[i] + '"><h2>' + names[i] + '</h2></section>'
    sec = sec.replace(/<section\b([^>]*)>/i, (a0, at) => '<section' + at.replace(/\sid=["'][^"']*["']/i, '') + ' id="' + ids[i] + '">')
    if (i > 0) sec = sec.replace(/<h1\b/gi, '<h2').replace(/<\/h1>/gi, '</h2>')
    else if (!/<h1\b/i.test(sec)) sec = sec.replace(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/i, (a, at, inner) => '<h1' + at + '>' + inner + '</h1>')
    parts.push(sec)
    const sid = step({ kind: 'edit', label: 'Writing', detail: 'index.html: ' + names[i], path: 'index.html' })
    putFile('index.html', { content: render(), writing: true })
    update(sid, { label: 'Edited', add: sec.split('\n').length, del: 0 })
  }
  let html = render()

  // 5. really load every image the page uses, and repair what is broken
  const urls = []
  const ire = /<img\b[^>]*?\bsrc=["']([^"']+)["']/gi
  let im
  while ((im = ire.exec(html)) && urls.length < 16) { if (urls.indexOf(im[1]) < 0) urls.push(im[1]) }
  let broken = 0
  const todo = urls.filter((u) => !okImage.has(u))
  if (todo.length) step({ kind: 'note', label: 'Sections are written. Now loading every image the page uses.' })
  for (let i = 0; i < todo.length; i += 4) await Promise.all(todo.slice(i, i + 4).map((u) => checkImage(u)))
  for (const u of urls) {
    if (!okImage.get(u).ok) { broken++; html = html.split(u).join(PLACEHOLDER) }
  }
  if (broken) step({ kind: 'note', label: 'Replaced ' + broken + ' broken ' + (broken === 1 ? 'image' : 'images') + ' with a neutral placeholder.' })
  let altFixed = 0
  html = html.replace(/<img\b(?![^>]*\balt=)([^>]*)>/gi, (a, rest) => { altFixed++; return '<img alt="Photo"' + rest + '>' })
  if (altFixed) step({ kind: 'note', label: 'Added alt text to ' + altFixed + ' ' + (altFixed === 1 ? 'image' : 'images') + '.' })
  putFile('index.html', { content: html, writing: false })

  // 6. styles
  let css = ''
  step({ kind: 'note', label: 'Page structure is done. Now writing the styles to match it.' })
  const slim = html.replace(/data:image[^"')]{80,}/g, 'data:image/placeholder').slice(0, 14000)
  try { css = unfence(await ask(CSS_SYS, 'PLAN:\n' + plan + '\n\nHTML:\n' + slim, 3500)) } catch (e) { console.log('[siteLive] css failed: ' + e.message) }
  if (css.length < 100) css = BASE_CSS
  css += SAFE_CSS
  await writeFile('styles.css', css.endsWith('\n') ? css : css + '\n')

  // 7. behaviour
  let js = ''
  step({ kind: 'note', label: 'Styles are done. Now writing the page behaviour.' })
  try { js = unfence(await ask(JS_SYS, 'HTML:\n' + slim, 1800)) } catch (e) { console.log('[siteLive] js failed: ' + e.message) }
  if (js.length < 60) js = ''
  let jsErr = ''
  if (js) { try { new vm.Script(js) } catch (e) { jsErr = String(e.message || e).slice(0, 80) } }
  const jsLeftOut = !!jsErr
  if (jsErr) js = ''
  if (js) await writeFile('script.js', js.endsWith('\n') ? js : js + '\n')

  let finalHtml = html.replace(/<link[^>]*href=["']styles\.css["'][^>]*>/i, () => '<style>\n' + css + '\n</style>')
  finalHtml = finalHtml.replace(/<script[^>]*src=["']script\.js["'][^>]*><\/script>/i, () => (js ? '<script>\n' + js + '\n</script>' : ''))

  // 8. real checks
  step({ kind: 'note', label: 'All files are written. Now running checks on the finished page.' })
  await check('node --check script.js', [js ? yes(true) + 'script.js syntax is valid' : (jsLeftOut ? yes(false) + 'syntax error, script left out: ' + jsErr : yes(true) + 'no script needed')])
  const h1 = (finalHtml.match(/<h1\b/gi) || []).length
  await check('Check page structure', [
    yes(/<!doctype html>/i.test(finalHtml)) + 'doctype',
    yes(/<title/i.test(finalHtml)) + 'title tag',
    yes(/<html[^>]*\blang=/i.test(finalHtml)) + 'lang attribute',
    yes(/<meta[^>]*viewport/i.test(finalHtml)) + 'viewport meta',
    yes(h1 === 1) + 'one h1 (found ' + h1 + ')',
  ])
  await check('Check responsive layout', [
    yes(/@media/i.test(finalHtml)) + (finalHtml.match(/@media/gi) || []).length + ' media queries',
    yes(/display\s*:\s*(flex|grid)/i.test(finalHtml)) + 'flex or grid layout',
  ])
  const imgTags = finalHtml.match(/<img\b[^>]*>/gi) || []
  const noAlt = imgTags.filter((t) => !/\balt=/i.test(t)).length
  await check('Check images', [
    yes(noAlt === 0) + imgTags.length + ' img tags, ' + noAlt + ' without alt text',
    yes(true) + (broken ? broken + ' broken images were replaced with a placeholder' : 'every image loaded'),
  ])
  const idl = (finalHtml.match(/\bid=["']([^"']+)["']/g) || []).map((x) => x.replace(/^id=["']|["']$/g, ''))
  const anchors = (finalHtml.match(/href=["']#([^"']+)["']/g) || []).map((x) => x.replace(/^href=["']#|["']$/g, ''))
  const dead = anchors.filter((a) => idl.indexOf(a) < 0)
  await check('Check in-page links', [yes(dead.length === 0) + anchors.length + ' anchor links' + (dead.length ? ', no target for: ' + dead.slice(0, 6).join(', ') : ', every anchor has a target')])
  const kb = Math.max(1, Math.round(finalHtml.length / 1024))
  await check('Measure page weight', [yes(kb < 200) + kb + ' KB, ' + finalHtml.split('\n').length + ' lines'])

  // 9. sheet and agent notes from the real result
  const title = strip((finalHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '') || kind
  const rows = []
  const secRe = /<(header|nav|section|footer)\b([^>]*)>([\s\S]*?)<\/\1>/gi
  let m
  while ((m = secRe.exec(finalHtml)) && rows.length < 24) {
    const id = (m[2].match(/\bid=["']([^"']+)/) || [])[1]
    const cls = (m[2].match(/\bclass=["']([^"']+)/) || [])[1]
    const head = strip((m[3].match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i) || [])[1] || '')
    const txt = strip(m[3])
    rows.push([m[1], id || (cls ? cls.split(/\s+/)[0] : m[1]), head.slice(0, 60), txt ? txt.split(' ').length : 0, (m[3].match(/<img\b/gi) || []).length])
  }
  step({ kind: 'note', label: 'Checks are done. Last, a sheet of the sections and notes for the next edit.' })
  await writeFile('sections.csv', 'tag,name,heading,words,images\n' + rows.map((r) => r.map(cell).join(',')).join('\n') + '\n')
  const agents = '# AGENTS.md\n\nProject: ' + title + '\nBuilt from: ' + short + '\n\n## Files\n\n- PLAN.md: the plan this build followed\n- index.html: page structure\n- styles.css: all styles\n' + (js ? '- script.js: page behaviour\n' : '') + '- sections.csv: every section of the page\n\n## How it was built\n\n- Web searches run: ' + searches.length + '\n- Photos loaded from searches: ' + verified.length + ' of ' + tryList.length + '\n- Sections written one by one: ' + names.join(', ') + '\n\n## Rules for the next edit\n\n- Keep exactly one h1\n- Every img needs alt text\n- Change colors in the CSS variables at the top of styles.css\n- Keep the page under 200 KB\n\n## Last checks\n\n' + results.map((r) => '- ' + r[0] + ': ' + r[1] + ' pass, ' + r[2] + ' miss').join('\n') + '\n'
  await writeFile('AGENTS.md', agents)

  putFile('__bundle.html', { content: finalHtml })
  step({ kind: 'gen', label: 'Built your ' + kind })
  await sleep(300)
  return finalHtml
}