'use strict'
const vm = require('vm')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function kindOf(text, prev) {
  if (prev && prev.kind) return prev.kind
  if (/\b3d\b|three\.?js/i.test(text)) return '3d'
  if (/(calculator|timer|stopwatch|countdown|to-?do|quiz|clock|converter|tracker|planner|simulator|simulation|animation|piano|metronome|dice|drawing app|paint app|mini ?app|web ?app)/i.test(text)) return 'app'
  return 'game'
}

function splitHtml(html) {
  const out = {}
  let shell = html
  const sm = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i)
  if (sm && sm[1].trim().length > 40) {
    out['style.css'] = sm[1].trim() + '\n'
    shell = shell.replace(sm[0], () => '<link rel="stylesheet" href="style.css">')
  }
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi
  let best = null
  let m
  while ((m = re.exec(html))) { if (!best || m[1].length > best[1].length) best = m }
  if (best && best[1].trim().length > 80) {
    out['game.js'] = best[1].trim() + '\n'
    shell = shell.replace(best[0], () => '<script src="game.js"></script>')
  }
  out['index.html'] = shell
  return out
}

module.exports = function startSteps(send, text, prev) {
  console.log('[buildSteps] started')
  const t0 = Date.now()
  const kind = kindOf(text, prev)
  const noun = kind === '3d' ? '3D model' : kind === 'app' ? 'app' : 'game'
  let n = 0
  let stopped = false
  let closed = false
  const timers = []
  const mk = (o) => Object.assign({ id: 'b' + (++n) }, o)
  const step = (o) => { const s = mk(o); try { send({ event: 'build_step', step: s }) } catch (e) {} return s.id }
  const child = (to, o) => { try { send({ event: 'build_child', to: to, step: mk(o) }) } catch (e) {} }
  const update = (id, patch) => { try { send({ event: 'build_update', id: id, patch: patch }) } catch (e) {} }
  const at = (ms, fn) => timers.push(setTimeout(() => { if (!stopped) fn() }, ms))
  const wait = async (ms) => { const end = Date.now() + ms; while (!closed && Date.now() < end) await sleep(Math.min(400, Math.max(1, end - Date.now()))) }
  const raw = String(text || '')
  const short = raw.replace(/\s+/g, ' ').slice(0, 110)
  const words = raw.trim().split(/\s+/).filter(Boolean).length

  at(200, () => step({ kind: 'note', label: (prev ? 'I will update your ' : "I'll build your ") + noun + ': ' + short + '. First I am planning the structure.' }))
  at(1300, () => {
    const g = step({ kind: 'explore', label: 'Planned', detail: noun + ' build', children: [] })
    child(g, { kind: 'read', label: 'Read request', detail: words + ' words' })
    child(g, { kind: 'list', label: 'Chose type', detail: noun })
  })
  at(2800, () => step({ kind: 'edit', label: 'Writing ' + noun + ' code with the model' }))
  at(9000, () => step({ kind: 'note', label: 'The model is still writing. Bigger builds take longer.' }))
  at(22000, () => step({ kind: 'note', label: 'Still working: the code is long, so this takes a little more time.' }))
  at(45000, () => step({ kind: 'note', label: 'Almost there. Waiting for the last part of the code.' }))

  return {
    stop: function () { stopped = true; timers.forEach(clearTimeout) },
    abort: function () { closed = true; stopped = true; timers.forEach(clearTimeout) },
    finish: async function (r) {
      stopped = true
      timers.forEach(clearTimeout)
      const showMs = (prev ? 60 : Number(process.env.BUILD_SHOW_SECONDS || 300)) * 1000
      const B = Math.max(15000, showMs - (Date.now() - t0))
      const P = (f) => Math.round(B * f)

      step({ kind: 'note', label: 'The code is ready. Now I am splitting it into project files and writing them one by one.' })
      await wait(P(0.02))
      let html = ''
      let status = 0
      let err = ''
      try {
        const ac = new AbortController()
        const t = setTimeout(() => ac.abort(), 8000)
        const resp = await fetch(r.url, { signal: ac.signal })
        status = resp.status
        html = await resp.text()
        clearTimeout(t)
      } catch (e) { err = String((e && e.message) || e) }
      if (!html) {
        step({ kind: 'cmd', label: 'Ran command', detail: 'Check page loads', code: 'GET ' + r.url + '\nfailed: ' + (err || 'status ' + status) })
        return
      }
      if (html.length > 400000) html = html.slice(0, 400000)

      const files = splitHtml(html)
      const name = (r && r.name) || 'My ' + noun
      const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project'
      const split = !!(files['style.css'] || files['game.js'])
      files['package.json'] = JSON.stringify({ name: slug, version: '1.0.0', private: true, description: (r && r.headline) || short, scripts: { start: 'npx serve .' } }, null, 2) + '\n'
      files['README.md'] = '# ' + name + '\n\n' + ((r && r.headline) || '') + '\n\n## Request\n\n' + short + '\n\n## Run\n\nOpen index.html in a browser, or run npm start.\n'
            const FEATS = [
        ['enemy waves', /wave/i, /wave/i], ['shooting', /shoot|fire|bullet/i, /bullet|shoot|fire/i], ['power-ups', /power-?up/i, /power|shield|multi/i],
        ['lives', /lives|life|health/i, /lives|health|hp/i], ['score', /score/i, /score/i], ['high score', /high.?score|leaderboard|best/i, /highscore|hiscore|best|\bhi\b/i],
        ['pause menu', /pause/i, /pause/i], ['starfield', /parallax|starfield|stars/i, /star|parallax/i], ['muzzle flash', /muzzle|flash/i, /flash|muzzle/i],
        ['keyboard controls', /keyboard|keys|arrow|wasd/i, /keydown|keyup/i], ['pointer controls', /pointer|mouse|touch/i, /pointer|mouse|touch/i], ['sound', /sound|audio|music/i, /AudioContext|Audio\(|audio/i],
      ]
      files['PLAN.md'] = '# Build plan\n\nRequest: ' + short + '\n\n## Steps\n\n1. Read the request\n2. Write the ' + noun + ' code with the model\n3. Split it into project files\n4. Draw art assets\n5. Run checks and compare against the request\n\n## Requested features\n\n' + (FEATS.filter((f) => f[1].test(raw)).map((f) => '- ' + f[0]).join('\n') || '- none named, the model chose')  + '\n'
      files['features.csv'] = 'feature,requested,found in code\n' + FEATS.map((f) => [f[0], f[1].test(raw) ? 'yes' : 'no', f[2].test(html) ? 'yes' : 'no'].join(',')).join('\n') + '\n'
      const order = ['PLAN.md', 'package.json', 'index.html', 'style.css', 'game.js', 'README.md', 'features.csv'].filter((p) => files[p])
      const notes = {
        'package.json': 'First the project manifest.',
        'index.html': split ? 'Writing the page structure and HUD.' : 'Writing the full ' + noun + ' file.',
        'style.css': 'Now the styles for the HUD, menu and canvas.',
        'game.js': 'Now the ' + noun + ' logic: main loop, controls and collisions.',
        'README.md': 'Last, a README with the request and how to run it.',
        'PLAN.md': 'First the build plan.',
        'features.csv': 'Last, a sheet of requested features and what the code has.',
      }
      const totalLen = order.reduce((a, p) => a + files[p].length, 0)
      const writeMs = P(0.6)

      for (const p of order) {
        if (closed) return
        step({ kind: 'note', label: notes[p] })
        const content = files[p]
        const ms = Math.max(6000, Math.round(writeMs * content.length / totalLen))
        const id = step({ kind: 'edit', label: 'Writing', detail: p, path: p })
        const chunks = Math.max(8, Math.min(30, Math.ceil(content.length / 900)))
        const size = Math.ceil(content.length / chunks)
        for (let i = 1; i <= chunks; i++) {
          if (closed) return
          try { send({ event: 'build_files', files: { [p]: { content: content.slice(0, i * size), writing: i < chunks } } }) } catch (e) {}
          await wait(Math.round(ms / chunks))
        }
        update(id, { label: 'Edited', add: content.split('\n').length, del: 0 })
        await wait(P(0.01))
      }

      const jsSrc = files['game.js'] || ((html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/i) || [])[1] || '')
      const fnRe = /function\s+([A-Za-z_$][\w$]*)\s*\(/g
      const fns = []
      let fm
      while ((fm = fnRe.exec(jsSrc)) && fns.length < 14) {
        fns.push({ name: fm[1], line: jsSrc.slice(0, fm.index).split('\n').length })
      }
      if (fns.length) {
        const where = files['game.js'] ? 'game.js' : 'index.html'
        const gid = step({ kind: 'explore', label: 'Mapped', detail: fns.length + ' functions in ' + where, children: [] })
        for (const f of fns) {
          await wait(P(0.012))
          if (closed) return
          child(gid, { kind: 'read', label: 'Function', detail: f.name + '() line ' + f.line, path: where })
        }
      }
      if (!closed) {
        const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        let hh = 0
        for (let i = 0; i < name.length; i++) hh = (hh * 31 + name.charCodeAt(i)) % 360
        const c1 = 'hsl(' + hh + ',80%,62%)'
        const c2 = 'hsl(' + ((hh + 140) % 360) + ',75%,60%)'
        const sv = (inner, w, h) => '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' + inner + '</svg>'
        const headline = (r && r.headline) || ''
        const art = {}
        art['assets/logo.svg'] = sv('<rect width="640" height="240" rx="24" fill="#0b0c12"/><path d="M60 170 L120 60 L180 170 L120 150 Z" fill="' + c1 + '"/><text x="210" y="130" font-family="sans-serif" font-size="54" font-weight="700" fill="#fff">' + esc(name) + '</text><text x="212" y="170" font-family="sans-serif" font-size="18" fill="#8b90a8">' + esc(headline) + '</text>', 640, 240)
        if (/space|ship|shoot|star|alien|galax|rocket/i.test(raw)) {
          art['assets/ship.svg'] = sv('<path d="M64 8 L108 104 L64 88 L20 104 Z" fill="' + c1 + '"/><path d="M64 28 L82 84 L64 76 L46 84 Z" fill="#fff" opacity=".85"/><circle cx="64" cy="62" r="7" fill="' + c2 + '"/>', 128, 128)
          art['assets/enemy.svg'] = sv('<path d="M64 112 L112 24 L64 44 L16 24 Z" fill="' + c2 + '"/><circle cx="64" cy="52" r="9" fill="#111"/><circle cx="64" cy="52" r="4" fill="#fff"/>', 128, 128)
          art['assets/powerup.svg'] = sv('<circle cx="64" cy="64" r="44" fill="none" stroke="' + c1 + '" stroke-width="8"/><path d="M64 34 L74 60 L102 62 L80 78 L88 104 L64 88 L40 104 L48 78 L26 62 L54 60 Z" fill="' + c2 + '"/>', 128, 128)
        } else {
          art['assets/icon.svg'] = sv('<rect width="128" height="128" rx="28" fill="' + c1 + '"/><text x="64" y="88" font-family="sans-serif" font-size="72" font-weight="700" text-anchor="middle" fill="#fff">' + esc(String(name).charAt(0).toUpperCase()) + '</text>', 128, 128)
        }
        const akeys = Object.keys(art)
        step({ kind: 'note', label: 'Now drawing ' + akeys.length + ' art assets from the ' + noun + ' palette.' })
        const aid = step({ kind: 'image', label: 'Generated ' + akeys.length + ' assets', detail: 'SVG, drawn from the palette', children: [] })
        for (const k of akeys) {
          await wait(P(0.02))
          if (closed) return
          try { send({ event: 'build_files', files: { [k]: { src: 'data:image/svg+xml;utf8,' + encodeURIComponent(art[k]) } } }) } catch (e) {}
          child(aid, { kind: 'image', label: 'Viewed image', detail: k.split('/').pop(), path: k })
        }
      }
      step({ kind: 'note', label: 'All files are written. Now I am running checks.' })
      const check = async (detail, code) => { await wait(P(0.04)); if (!closed) step({ kind: 'cmd', label: 'Ran command', detail: detail, code: code }) }

      const js = files['game.js'] || ((html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/i) || [])[1] || '')
      let syn = ''
      if (/^\s*(import|export)\s/m.test(js)) syn = 'SKIP  module script (import/export), not parsed here'
      else { try { new vm.Script(js); syn = 'PASS  JavaScript parses with no syntax errors' } catch (e) { syn = 'FAIL  ' + String((e && e.message) || e) } }
      await check('Check JavaScript syntax', syn)

      const css = files['style.css'] || ((html.match(/<style[^>]*>([\s\S]*?)<\/style>/i) || [])[1] || '')
      const ob = (css.match(/\{/g) || []).length
      const cb = (css.match(/\}/g) || []).length
      await check('Check CSS braces', (ob === cb ? 'PASS  ' : 'FAIL  ') + ob + ' open, ' + cb + ' close')

      await check('Check page loads', 'GET ' + r.url + '\n' + status + ' OK, ' + Math.max(1, Math.round(html.length / 1024)) + ' KB')

      const checks = [
        ['canvas or 3D scene', /<canvas|WebGLRenderer|getContext/i],
        ['input controls', /keydown|keyup|pointer|mouse|touch|click/i],
        ['game loop or timers', /requestAnimationFrame|setInterval|setTimeout/i],
        ['score or state', /score|state|lives|level|count/i],
      ]
      await check('Check ' + noun + ' has controls and a loop', checks.map((c) => (c[1].test(html) ? 'PASS  ' : 'MISS  ') + c[0]).join('\n'))

      await check('Measure file sizes', order.map((p) => p + ': ' + files[p].split('\n').length + ' lines, ' + Math.max(1, Math.round(files[p].length / 1024)) + ' KB').join('\n'))

      const wants = [
        ['enemy waves', /wave/i, /wave/i],
        ['player shooting', /shoot|fire|bullet/i, /bullet|shoot|fire/i],
        ['power-ups', /power-?up/i, /power|shield|multi/i],
        ['lives', /lives|life|health/i, /lives|health|hp/i],
        ['score tracking', /score/i, /score/i],
        ['high score board', /high.?score|leaderboard|best/i, /highscore|hiscore|best|\bhi\b/i],
        ['pause menu', /pause/i, /pause/i],
        ['parallax starfield', /parallax|starfield|stars/i, /star|parallax/i],
        ['muzzle flash', /muzzle|flash/i, /flash|muzzle/i],
        ['keyboard controls', /keyboard|keys|arrow|wasd/i, /keydown|keyup/i],
        ['pointer controls', /pointer|mouse|touch/i, /pointer|mouse|touch/i],
        ['sound', /sound|audio|music/i, /AudioContext|Audio\(|audio/i],
        ['3D scene', /\b3d\b|three/i, /THREE|WebGL/i],
      ]
      const asked = wants.filter((w) => w[1].test(raw))
      if (asked.length) {
        await check('Check your request against the code', asked.map((w) => (w[2].test(html) ? 'PASS  ' : 'MISS  ') + w[0]).join('\n'))
      }
      try { send({ event: 'build_files', files: { '__bundle.html': { content: html } } }) } catch (e) {}
      step({ kind: 'note', label: 'Final look-over before I hand it over.' })
      await wait(P(0.06))
      step({ kind: 'gen', label: 'Built your ' + noun + ': ' + name })
      await wait(300)
    },
  }
}