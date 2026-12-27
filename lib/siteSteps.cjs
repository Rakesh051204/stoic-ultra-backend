'use strict'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const strip = (s) => String(s || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
const cell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'
const top = (arr, k) => { const m = {}; arr.forEach((x) => { m[x] = (m[x] || 0) + 1 }); return Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, k) }

module.exports = function startSite(send, message, isPf, resumeText) {
  console.log('[siteSteps] started')
  const t0 = Date.now()
  let n = 0
  let stopped = false
  const timers = []
  const emit = (name, p) => { try { send(name, p) } catch (e) {} }
  const mk = (o) => Object.assign({ id: 'w' + (++n) }, o)
  const step = (o) => { const s = mk(o); emit('build_step', { step: s }); return s.id }
  const child = (to, o) => emit('build_child', { to: to, step: mk(o) })
  const update = (id, patch) => emit('build_update', { id: id, patch: patch })
  const putFile = (p, f) => emit('build_files', { files: { [p]: f } })
  const at = (ms, fn) => timers.push(setTimeout(() => { if (!stopped) fn() }, ms))
  const wait = async (ms) => { const end = Date.now() + ms; while (Date.now() < end) await sleep(Math.min(400, Math.max(1, end - Date.now()))) }
  const raw = String(message || '')
  const short = raw.replace(/\s+/g, ' ').slice(0, 120)
  const words = raw.trim().split(/\s+/).filter(Boolean).length
  const kind = isPf ? 'portfolio website' : 'website'

  const writeFile = async (p, content, ms) => {
    const id = step({ kind: 'edit', label: 'Writing', detail: p, path: p })
    const chunks = Math.max(6, Math.min(30, Math.ceil(content.length / 900)))
    const size = Math.ceil(content.length / chunks)
    for (let i = 1; i <= chunks; i++) {
      putFile(p, { content: content.slice(0, i * size), writing: i < chunks })
      await wait(Math.round(ms / chunks))
    }
    update(id, { label: 'Edited', add: content.split('\n').length, del: 0 })
  }

  const plan = '# Build plan\n\nRequest: ' + short + '\n\n## Steps\n\n1. Read the request' + (resumeText ? ' and the attached resume' : '') + '\n2. Design and write the page with the model\n3. Split the page into project files\n4. Describe the result and list its sections in a sheet\n5. Run checks: structure, responsive layout, images, links, weight\n\n## Deliverables\n\n- index.html, styles.css and script.js when the page has scripts\n- DESCRIPTION.md\n- sections.csv\n'

  at(200, () => step({ kind: 'note', label: "I'll build your " + kind + ': ' + short + '. First I am planning the build.' }))
  at(1300, () => {
    const g = step({ kind: 'explore', label: 'Planned', detail: kind + ' build', children: [] })
    child(g, { kind: 'read', label: 'Read request', detail: words + ' words' })
    child(g, { kind: 'list', label: 'Chose type', detail: kind })
    if (resumeText) child(g, { kind: 'read', label: 'Read resume', detail: Math.round(String(resumeText).length / 1000) + 'k characters' })
  })
  at(2600, () => { writeFile('PLAN.md', plan, 4000) })
  at(8000, () => step({ kind: 'edit', label: 'Designing the ' + kind + ' with the model' }))
  at(16000, () => step({ kind: 'note', label: 'The model is writing the page: layout, copy and photos.' }))
  at(32000, () => step({ kind: 'note', label: 'Still working. A full page takes a little more time.' }))
  at(60000, () => step({ kind: 'note', label: 'Almost there. Waiting for the last part of the page.' }))

  return {
    stop: function () { stopped = true; timers.forEach(clearTimeout) },
    finish: async function (html) {
      stopped = true
      timers.forEach(clearTimeout)
      html = String(html || '')
      if (!html) return
      if (html.length > 400000) html = html.slice(0, 400000)
      const showMs = Number(process.env.BUILD_SHOW_SECONDS || 300) * 1000
      const B = Math.max(15000, showMs - (Date.now() - t0))
      const P = (f) => Math.round(B * f)

      step({ kind: 'note', label: 'The page is ready. Now I am finding its images and splitting it into project files.' })
      await wait(P(0.02))

      const urls = []
      const ire = /<img\b[^>]*?\bsrc=["']([^"']+)["']/gi
      let im
      while ((im = ire.exec(html)) && urls.length < 8) { if (urls.indexOf(im[1]) < 0) urls.push(im[1]) }
      const bre = /url\(\s*["']?([^"')]+)["']?\s*\)/gi
      while ((im = bre.exec(html)) && urls.length < 8) { if (/^(https?:|data:image)/i.test(im[1]) && urls.indexOf(im[1]) < 0) urls.push(im[1]) }
      if (urls.length) {
        const gid = step({ kind: 'image', label: 'Found ' + urls.length + (urls.length === 1 ? ' image' : ' images'), detail: 'used by the page', children: [] })
        let k = 0
        for (const u of urls) {
          k++
          await wait(P(0.015))
          const isData = /^data:/i.test(u)
          const host = isData ? 'inline image' : ((u.match(/^https?:\/\/([^\/]+)/i) || [])[1] || 'image')
          const big = isData && u.length > 200000
          const pth = 'images/image-' + k
          if (!big) putFile(pth, { src: u })
          child(gid, big ? { kind: 'image', label: 'Image', detail: host } : { kind: 'image', label: 'Viewed image', detail: host, path: pth })
        }
      }

      const files = {}
      let shell = html
      const sm = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i)
      if (sm && sm[1].trim().length > 40) {
        files['styles.css'] = sm[1].trim() + '\n'
        shell = shell.replace(sm[0], () => '<link rel="stylesheet" href="styles.css">')
      }
      const sre = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi
      let best = null
      let m
      while ((m = sre.exec(html))) { if (!best || m[1].length > best[1].length) best = m }
      if (best && best[1].trim().length > 80) {
        files['script.js'] = best[1].trim() + '\n'
        shell = shell.replace(best[0], () => '<script src="script.js"></script>')
      }
      files['index.html'] = shell

      const title = strip((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '') || kind
      const rows = []
      const secRe = /<(header|nav|section|footer)\b([^>]*)>([\s\S]*?)<\/\1>/gi
      while ((m = secRe.exec(html)) && rows.length < 24) {
        const id = (m[2].match(/\bid=["']([^"']+)/) || [])[1]
        const cls = (m[2].match(/\bclass=["']([^"']+)/) || [])[1]
        const head = strip((m[3].match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i) || [])[1] || '')
        const txt = strip(m[3])
        rows.push([m[1], id || (cls ? cls.split(/\s+/)[0] : m[1]), head.slice(0, 60), txt ? txt.split(' ').length : 0, (m[3].match(/<img\b/gi) || []).length])
      }
      const css = files['styles.css'] || ((html.match(/<style[^>]*>([\s\S]*?)<\/style>/i) || [])[1] || '')
      const colors = top(css.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || [], 6)
      const fonts = top((css.match(/font-family\s*:\s*([^;}]+)/gi) || []).map((x) => x.replace(/font-family\s*:\s*/i, '').split(',')[0].replace(/["']/g, '').trim()), 3)
      const kb = Math.max(1, Math.round(html.length / 1024))
      files['DESCRIPTION.md'] = '# ' + title + '\n\n' + short + '\n\n## What was built\n\n- Type: ' + kind + '\n- Sections found: ' + rows.length + (rows.length ? ' (' + rows.map((r) => r[1]).slice(0, 8).join(', ') + ')' : '') + '\n- Images used: ' + urls.length + '\n- Page size: ' + kb + ' KB, ' + html.split('\n').length + ' lines\n\n## Style\n\n- Colors: ' + (colors.join(', ') || 'none found') + '\n- Fonts: ' + (fonts.join(', ') || 'none found') + '\n\n## Files\n\n- index.html: page structure\n' + (files['styles.css'] ? '- styles.css: all styles\n' : '') + (files['script.js'] ? '- script.js: page behaviour\n' : '') + '- sections.csv: every section of the page\n'
      files['sections.csv'] = 'tag,name,heading,words,images\n' + rows.map((r) => r.map(cell).join(',')).join('\n') + '\n'

      const order = ['index.html', 'styles.css', 'script.js', 'DESCRIPTION.md', 'sections.csv'].filter((p) => files[p])
      const notes = {
        'index.html': 'Writing the page structure.',
        'styles.css': 'Now the styles.',
        'script.js': 'Now the page behaviour.',
        'DESCRIPTION.md': 'Now a description of what was built.',
        'sections.csv': 'Last, a sheet listing every section of the page.',
      }
      const totalLen = order.reduce((a, p) => a + files[p].length, 0)
      for (const p of order) {
        step({ kind: 'note', label: notes[p] })
        await writeFile(p, files[p], Math.max(5000, Math.round(P(0.5) * files[p].length / totalLen)))
        await wait(P(0.01))
      }

      step({ kind: 'note', label: 'All files are written. Now I am running checks.' })
      const check = async (detail, code) => { await wait(P(0.04)); step({ kind: 'cmd', label: 'Ran command', detail: detail, code: code }) }
      const yes = (b) => (b ? 'PASS  ' : 'MISS  ')
      await check('Check page structure', [
        yes(/<!doctype html>/i.test(html)) + 'doctype',
        yes(/<title/i.test(html)) + 'title tag',
        yes(/<html[^>]*\blang=/i.test(html)) + 'lang attribute',
        yes(/<meta[^>]*viewport/i.test(html)) + 'viewport meta',
        yes((html.match(/<h1\b/gi) || []).length === 1) + 'one h1 (found ' + (html.match(/<h1\b/gi) || []).length + ')',
      ].join('\n'))
      await check('Check responsive layout', [
        yes(/<meta[^>]*viewport/i.test(html)) + 'viewport meta',
        yes(/@media/i.test(html)) + (html.match(/@media/gi) || []).length + ' media queries',
        yes(/display\s*:\s*(flex|grid)/i.test(html)) + 'flex or grid layout',
      ].join('\n'))
      const imgTags = html.match(/<img\b[^>]*>/gi) || []
      const noAlt = imgTags.filter((t) => !/\balt=/i.test(t)).length
      await check('Check images', imgTags.length + ' img tags, ' + noAlt + ' without alt text\n' + (noAlt ? 'MISS  add alt text' : 'PASS  all images have alt text'))
      const ids = (html.match(/\bid=["']([^"']+)["']/g) || []).map((x) => x.replace(/^id=["']|["']$/g, ''))
      const anchors = (html.match(/href=["']#([^"']+)["']/g) || []).map((x) => x.replace(/^href=["']#|["']$/g, ''))
      const broken = anchors.filter((a) => ids.indexOf(a) < 0)
      await check('Check in-page links', anchors.length + ' anchor links\n' + (broken.length ? 'MISS  no target for: ' + broken.slice(0, 6).join(', ') : 'PASS  every anchor has a target'))
      await check('Measure page weight', kb + ' KB, ' + html.split('\n').length + ' lines\n' + (kb < 200 ? 'PASS  light enough to load fast' : 'MISS  heavy, consider trimming'))

      emit('build_files', { files: { '__bundle.html': { content: html } } })
      step({ kind: 'note', label: 'Final look-over before I hand it over.' })
      await wait(P(0.05))
      step({ kind: 'gen', label: 'Built your ' + kind })
      await wait(300)
    },
  }
}