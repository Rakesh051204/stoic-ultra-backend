import express from 'express'
import { requireAuth } from '../middleware/requireAuth.js'
import { createClient } from '@supabase/supabase-js'
import { detectLocationIntent } from '../utils/locationIntent.js';
import { geocodePlace, findNearby } from '../services/geoService.js';
import { randomUUID } from 'node:crypto'
import dotenv from 'dotenv'
dotenv.config()

const router = express.Router()

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY)

// NOTE: there's no auth/session-user wiring yet in this backend (no JWT/user
// context middleware found in index.js), so for now we scope by a fixed
// placeholder user id pulled from query/body if provided, falling back to
// listing everything. Once real auth exists, replace DEV_USER_ID usage with
// the authenticated user's id.
function scopeToUser(query, req) {
  const userId = req.query?.userId || req.body?.userId || process.env.DEV_USER_ID
  return userId ? query.eq('user_id', userId) : query
}

// GET /api/conversations — list all sessions for the sidebar
router.get('/', async (req, res) => {
  let query = supabase
    .from('sessions')
    .select('*')
    .order('pinned', { ascending: false })
    .order('updated_at', { ascending: false })

  query = scopeToUser(query, req)

  const { data, error } = await query
  if (error) return res.status(500).json({ error: error.message })
  res.json({ conversations: data })
})

// POST /api/conversations/:id/share
router.post('/:id/share', async (req, res) => {
  res.json({ id: req.params.id, shared: true, url: `${req.protocol}://${req.get('host')}/shared/${req.params.id}` })
})

// PATCH /api/conversations/:id/rename
router.patch('/:id/rename', async (req, res) => {
  const { title } = req.body
  if (!title || !title.trim()) return res.status(400).json({ error: 'title is required' })

  const { data, error } = await supabase
    .from('sessions')
    .update({ title: title.trim(), updated_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })
  res.json({ conversation: data })
})

// PATCH /api/conversations/:id/pin
router.patch('/:id/pin', async (req, res) => {
  const { pinned } = req.body
  const { data, error } = await supabase
    .from('sessions')
    .update({ pinned: !!pinned, updated_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })
  res.json({ conversation: data })
})

// PATCH /api/conversations/:id/favorite
router.patch('/:id/favorite', async (req, res) => {
  const { favorite } = req.body
  const { data, error } = await supabase
    .from('sessions')
    .update({ favorite: !!favorite, updated_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })
  res.json({ conversation: data })
})

// PATCH /api/conversations/:id/archive
router.patch('/:id/archive', async (req, res) => {
  const { archived } = req.body
  const { data, error } = await supabase
    .from('sessions')
    .update({ archived: !!archived, updated_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })
  res.json({ conversation: data })
})

// PATCH /api/conversations/:id/move-to-project
router.patch('/:id/move-to-project', async (req, res) => {
  const { projectId } = req.body
  const { data, error } = await supabase
    .from('sessions')
    .update({ project_id: projectId ?? null, updated_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })
  res.json({ conversation: data })
})

// DELETE /api/conversations/:id
router.delete('/:id', async (req, res) => {
  const { error } = await supabase
    .from('sessions')
    .delete()
    .eq('id', req.params.id)

  if (error) return res.status(500).json({ error: error.message })
  res.json({ success: true })
})

// GET /api/conversations/:id/messages
router.get('/:id/messages', async (req, res) => {
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('session_id', req.params.id)
    .order('created_at', { ascending: true })
  if (error) return res.status(500).json({ error: error.message })
  res.json({
    messages: fixTurnOrder(data || []).map(m => ({
      id: m.id, role: m.role, content: m.content, timestamp: m.created_at, videos: (m.meta && m.meta.videos) ? m.meta.videos : undefined, followUps: (m.meta && m.meta.followUps) ? m.meta.followUps : undefined, game: (m.meta && m.meta.game) ? m.meta.game : undefined, film: (m.meta && m.meta.film) ? m.meta.film : undefined, storyboard: (m.meta && m.meta.storyboard) ? m.meta.storyboard : undefined, steps: (m.meta && m.meta.steps) ? m.meta.steps : undefined,
      sources: m.sources || [], images: m.images || [], report: (m.meta && m.meta.report) ? m.meta.report : null, attachments: (m.meta && m.meta.attachments) ? m.meta.attachments : undefined,
    })),
  })
})

// POST /api/conversations/:id/branch - copy the first `count` messages into a new chat
router.post('/:id/branch', async (req, res) => {
  try {
    const count = Math.max(1, parseInt(req.body && req.body.count, 10) || 1)
    const { data: src, error: e1 } = await supabase.from('sessions').select('*').eq('id', req.params.id).single()
    if (e1 || !src) return res.status(404).json({ error: (e1 && e1.message) || 'chat not found' })
    const newId = randomUUID()
    const now = new Date().toISOString()
    const copy = { ...src, id: newId }
    if ('title' in copy) copy.title = 'Branch \u2022 ' + String(src.title || 'chat').replace(/^Branch \u2022 /, '') /* branch-name */
    if ('pinned' in copy) copy.pinned = false
    if ('created_at' in copy) copy.created_at = now
    if ('updated_at' in copy) copy.updated_at = now
    const { data: made, error: e2 } = await supabase.from('sessions').insert(copy).select().single()
    if (e2) return res.status(500).json({ error: e2.message })
    const { data: rows, error: e3 } = await supabase.from('messages').select('*').eq('session_id', req.params.id).order('created_at', { ascending: true }).limit(count)
    if (e3) return res.status(500).json({ error: e3.message })
    const clones = (rows || []).map((r) => { const c = { ...r }; delete c.id; c.session_id = newId; return c })
    if (clones.length) {
      const { error: e4 } = await supabase.from('messages').insert(clones)
      if (e4) return res.status(500).json({ error: e4.message })
    }
    res.json({ conversation: made })
  } catch (err) {
    res.status(500).json({ error: String((err && err.message) || err) })
  }
})
export default router

// Reopened chats: make sure each question comes before its answer
// An assistant row that follows another assistant row (or opens the chat) and is
// directly followed by a user row was saved in the wrong order, so swap that pair.
function fixTurnOrder(rows) {
  const r = rows.slice()
  for (let i = 0; i + 1 < r.length; i++) {
    if (r[i].role === 'assistant' && r[i + 1].role === 'user') {
      const prevIsAssistant = i === 0 || r[i - 1].role === 'assistant'
      if (prevIsAssistant) { const tmp = r[i]; r[i] = r[i + 1]; r[i + 1] = tmp }
    }
  }
  return r
}