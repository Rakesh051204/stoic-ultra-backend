import { AsyncLocalStorage } from 'async_hooks'
import E from './apiConnectors.cjs'

const als = new AsyncLocalStorage()
const textOf = (b) => {
  try {
    if (!b) return ''
    if (typeof b.message === 'string') return b.message
    if (typeof b.query === 'string') return b.query
    if (typeof b.q === 'string') return b.q
    if (Array.isArray(b.messages)) {
      const l = [...b.messages].reverse().find((m) => m && m.role === 'user')
      if (l) return typeof l.content === 'string' ? l.content : JSON.stringify(l.content)
    }
    return JSON.stringify(b).slice(0, 1500)
  } catch (e) { return '' }
}
export const hintMiddleware = (req, res, next) => als.run({ text: textOf(req.body) }, next)

const ids = new Set(E.REG.map((c) => c.id))
const isMine = (n) => { const s = String(n || ''); return s.includes('__') && ids.has(s.split('__')[0]) }

export const apiToolDefs = (userId) => { try { return E.toolDefs(userId, (als.getStore() || {}).text || '') } catch (e) { return [] } }

export async function executeAllToolCalls(userId, calls, original) {
  const mine = calls.filter((c) => isMine(c.function && c.function.name))
  const rest = calls.filter((c) => !mine.includes(c))
  const out = rest.length ? await original(userId, rest) : []
  for (const c of mine) {
    let content
    try { content = await E.callByName(userId, c.function.name, JSON.parse(c.function.arguments || '{}')) }
    catch (e) { content = 'Error: ' + e.message }
    out.push({ role: 'tool', tool_call_id: c.id, content: String(content) })
  }
  return out
}