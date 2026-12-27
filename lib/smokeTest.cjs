const fs = require('fs')
const path = require('path')
let JSDOM, VirtualConsole
try { ({ JSDOM, VirtualConsole } = require('jsdom')) } catch (e) { console.log('jsdom is not installed, so the interactive test is skipped'); process.exit(2) }
const dir = __dirname
const rd = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8') } catch (e) { return '' } }
const css = rd('style.css')
const js = rd('script.js')
let html = rd('index.html')
if (!html) { console.log('index.html is missing'); process.exit(1) }
html = html.replace(/<link[^>]*href=["']style\.css["'][^>]*>/i, () => (css ? '<style>' + css + '</style>' : ''))
html = html.replace(/<script[^>]*src=["']script\.js["'][^>]*><\/script>/i, () => (js ? '<script>' + js + '</script>' : ''))
const errors = []
const noise = /not implemented|getContext|scrollTo|matchMedia|AudioContext|HTMLMediaElement/i
const add = (m) => { m = String(m || '').split('\n')[0].slice(0, 200); if (m && !noise.test(m)) errors.push(m) }
const vc = new VirtualConsole()
vc.on('jsdomError', (e) => add(e && e.message ? e.message : e))
vc.on('error', (...a) => add('console.error: ' + a.join(' ')))
let dom
try {
  dom = new JSDOM(html, {
    url: 'http://localhost/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(w) {
      w.alert = () => {}
      w.confirm = () => true
      w.prompt = () => 'test'
      w.scrollTo = () => {}
      if (!w.matchMedia) w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
    },
  })
} catch (e) { console.log('could not load page: ' + e.message); process.exit(1) }
const w = dom.window
w.addEventListener('error', (ev) => add(ev.message || ev.error))
setTimeout(() => {
  const d = w.document
  console.log('loaded index.html: ' + (d.title || 'no title'))
  const buttons = Array.from(d.querySelectorAll('button, [role=button], input[type=button], input[type=submit]'))
  const inputs = Array.from(d.querySelectorAll('input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]), textarea'))
  const selects = Array.from(d.querySelectorAll('select'))
  console.log('found ' + buttons.length + ' buttons, ' + inputs.length + ' inputs, ' + selects.length + ' selects')
  const before = d.body.innerHTML.length
  inputs.forEach((el) => {
    el.value = el.type === 'number' ? '5' : 'test item'
    el.dispatchEvent(new w.Event('input', { bubbles: true }))
    el.dispatchEvent(new w.Event('change', { bubbles: true }))
  })
  selects.forEach((s) => { if (s.options.length > 1) { s.selectedIndex = 1; s.dispatchEvent(new w.Event('change', { bubbles: true })) } })
  d.querySelectorAll('form').forEach((f) => f.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })))
  let clicked = 0
  buttons.forEach((b) => { try { b.click(); clicked++ } catch (e) { add('click failed: ' + e.message) } })
  inputs.forEach((el) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
  setTimeout(() => {
    const after = d.body.innerHTML.length
    console.log('clicked ' + clicked + ' buttons, typed in ' + inputs.length + ' inputs')
    console.log('page changed after interaction: ' + (after !== before ? 'yes (' + before + ' to ' + after + ' chars)' : 'no'))
    const uniq = Array.from(new Set(errors))
    console.log('runtime errors: ' + uniq.length)
    uniq.slice(0, 6).forEach((e) => console.log('  ERROR ' + e))
    process.exit(uniq.length ? 1 : 0)
  }, 500)
}, 700)