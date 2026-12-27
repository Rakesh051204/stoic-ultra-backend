import express from 'express'

const UA = { 'User-Agent': 'StoicMolecule/1.0' }
const PUG = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug'
export const MOL_RE = /^\s*(?:molecule builder|3d molecule(?: of)?|build (?:a |the |me )?(?:3d )?molecule(?: of| for)?|show (?:me )?(?:the )?(?:3d )?molecule(?: of)?)\s*:?\s*(.*)$/i
const cache = new Map()
const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

async function get(url, asText = false, ms = 15000) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), ms)
  try {
    const r = await fetch(url, { signal: c.signal, headers: UA })
    if (!r.ok) return null
    return asText ? await r.text() : await r.json()
  } catch (e) { return null } finally { clearTimeout(t) }
}

async function resolve(name) {
  const key = String(name || '').trim().toLowerCase()
  if (!key) return null
  if (cache.has(key)) return cache.get(key)
  const ids = await get(`${PUG}/compound/name/${encodeURIComponent(name)}/cids/JSON`)
  const cid = ids && ids.IdentifierList && ids.IdentifierList.CID && ids.IdentifierList.CID[0]
  if (!cid) return null
  const pr = await get(`${PUG}/compound/cid/${cid}/property/MolecularFormula,MolecularWeight,IUPACName,Title/JSON`)
  const p = (pr && pr.PropertyTable && pr.PropertyTable.Properties && pr.PropertyTable.Properties[0]) || {}
  let sdf = await get(`${PUG}/compound/cid/${cid}/SDF?record_type=3d`, true)
  let dim = '3D'
  if (!sdf || sdf.length < 30) { sdf = await get(`${PUG}/compound/cid/${cid}/SDF`, true); dim = '2D' }
  if (!sdf) return null
  const out = { cid, title: p.Title || name, formula: p.MolecularFormula || '', weight: p.MolecularWeight || '', sdf, dim }
  cache.set(key, out)
  return out
}

function page(m) {
  const data = JSON.stringify(m.sdf).replace(/</g, '\\u003c')
  const note = m.dim === '2D' ? '2D layout only (PubChem has no 3D data for this one)' : 'Drag to rotate, scroll to zoom'
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(m.title)}</title>
<style>
html,body{margin:0;height:100%;background:#0d0d0c;color:#f2f2f0;font-family:system-ui,-apple-system,Segoe UI,sans-serif;overflow:hidden}
#v{position:absolute;inset:0}
.bar{position:absolute;left:10px;top:10px;z-index:5;display:flex;gap:6px;flex-wrap:wrap}
.bar button{background:#ffffff14;color:#f2f2f0;border:1px solid #ffffff26;border-radius:8px;padding:5px 10px;font-size:12px;font-weight:600;cursor:pointer}
.bar button.on{background:#7C83DB;border-color:#7C83DB;color:#fff}
.info{position:absolute;left:12px;bottom:10px;z-index:5;font-size:12px;line-height:1.5;opacity:.85;max-width:90%}
.info b{font-size:14px}
#err{display:none;position:absolute;inset:0;z-index:6;align-items:center;justify-content:center;text-align:center;padding:20px}
</style>
<script src="https://3dmol.org/build/3Dmol-min.js"></script></head><body>
<div id="v"></div>
<div class="bar"><button id="b1" class="on">Ball and stick</button><button id="b2">Space-fill</button><button id="b3">Sticks</button><button id="b4">Labels</button><button id="b5" class="on">Spin</button></div>
<div class="info"><b>${esc(m.title)}</b><br>${esc(m.formula)} &middot; ${esc(m.weight)} g/mol &middot; PubChem CID ${Number(m.cid)}<br>${note}</div>
<div id="err">Could not load the 3D library. Check your internet connection and reload.</div>
<script>
var sdf = ${data};
var mode = 'ball', labels = false, spin = true, v = null;
function applyStyle() {
  if (mode === 'ball') v.setStyle({}, { stick: { radius: 0.14, colorscheme: 'Jmol' }, sphere: { scale: 0.28, colorscheme: 'Jmol' } });
  else if (mode === 'space') v.setStyle({}, { sphere: { colorscheme: 'Jmol' } });
  else v.setStyle({}, { stick: { radius: 0.2, colorscheme: 'Jmol' } });
  v.removeAllLabels();
  if (labels) v.addPropertyLabels('elem', {}, { fontColor: 'white', fontSize: 13, showBackground: false, alignment: 'center' });
  v.render();
}
function mark() {
  document.getElementById('b1').className = mode === 'ball' ? 'on' : '';
  document.getElementById('b2').className = mode === 'space' ? 'on' : '';
  document.getElementById('b3').className = mode === 'stick' ? 'on' : '';
  document.getElementById('b4').className = labels ? 'on' : '';
  document.getElementById('b5').className = spin ? 'on' : '';
}
window.onload = function () {
  if (!window.$3Dmol) { document.getElementById('err').style.display = 'flex'; return }
  v = $3Dmol.createViewer('v', { backgroundColor: '#0d0d0c' });
  v.addModel(sdf, 'sdf');
  applyStyle(); v.zoomTo(); v.render(); v.spin('y');
  document.getElementById('b1').onclick = function () { mode = 'ball'; applyStyle(); mark() };
  document.getElementById('b2').onclick = function () { mode = 'space'; applyStyle(); mark() };
  document.getElementById('b3').onclick = function () { mode = 'stick'; applyStyle(); mark() };
  document.getElementById('b4').onclick = function () { labels = !labels; applyStyle(); mark() };
  document.getElementById('b5').onclick = function () { spin = !spin; v.spin(spin ? 'y' : false); mark() };
};
</script></body></html>`
}

export const moleculeRouter = express.Router()
moleculeRouter.get('/view', async (req, res) => {
  const name = String(req.query.name || '').slice(0, 120)
  const m = await resolve(name)
  res.set('Content-Type', 'text/html; charset=utf-8')
  if (!m) return res.status(404).send('<body style="background:#0d0d0c;color:#f2f2f0;font-family:system-ui;padding:24px">Molecule not found on PubChem.</body>')
  res.send(page(m))
})

export async function handleMolecule({ message, send, base }) {
  const mt = String(message || '').match(MOL_RE)
  if (!mt) return false
  const explicit = /^\s*molecule builder/i.test(String(message))
  const name = mt[1].trim().replace(/[?.!]+$/, '').slice(0, 120)
  if (name.length < 2) {
    if (!explicit) return false
    send('token', { text: 'Tell me which molecule to build, for example: "Molecule builder: caffeine" or "Molecule builder: glucose".' })
    return true
  }
  send('thinking', { text: 'Looking up ' + name + ' on PubChem' })
  const m = await resolve(name)
  if (!m) {
    if (!explicit) return false
    send('token', { text: 'I could not find "' + name + '" on PubChem. Try the common name, for example caffeine, aspirin or glucose.' })
    return true
  }
  const url = `${base}/api/molecule/view?name=${encodeURIComponent(name)}`
  const headline = [m.formula, m.weight ? m.weight + ' g/mol' : ''].filter(Boolean).join(' · ')
  send('game', { game: { url, name: m.title, headline, kind: 'molecule' } })
  send('token', { text: 'Here is ' + m.title + (m.formula ? ' (' + m.formula + ')' : '') + ' built from real PubChem data. Drag to rotate, scroll to zoom, and use the buttons to change the style or show atom labels.' })
  return true
}