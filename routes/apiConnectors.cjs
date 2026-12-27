const express = require('express')
const E = require('../lib/apiConnectors.cjs')
const router = express.Router()
router.use(express.json())

const uid = (req) => (req.user && req.user.id) || req.headers['x-user-id'] || 'local'

const hostOf = (id) => { try { const c = E.REG.find((x) => x.id === id); const t = c && c.tools && c.tools[0]; if (!t || !t.url) return ''; const p = new URL(t.url).hostname.split('.'); const n = p.length >= 3 && p[p.length - 1].length === 2 && p[p.length - 2].length <= 3 ? 3 : 2; return p.slice(-n).join('.'); } catch (e) { return ''; } };
router.get('/', (req, res) => {
  try { res.json(E.list(uid(req)).map((c) => ({ ...c, domain: hostOf(c.id) }))) }
  catch (e) { res.status(500).json({ error: e.message }) }
})

router.post('/:id/key', (req, res) => {
  try {
    const key = req.body && (req.body.key || req.body.apiKey)
    if (!key) return res.status(400).json({ error: 'key required' })
    E.saveKey(uid(req), req.params.id, key)
    res.json({ ok: true })
  } catch (e) { res.status(500).json({ error: e.message }) }
})

router.delete(['/:id', '/:id/key'], (req, res) => {
  try {
    E.removeKey(uid(req), req.params.id)
    res.json({ ok: true })
  } catch (e) { res.status(500).json({ error: e.message }) }
})

module.exports = router