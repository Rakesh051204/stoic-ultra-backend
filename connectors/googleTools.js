// connectors/googleTools.js - Gmail, Drive and Calendar tools for the chat agent
import { getConnector } from '../lib/connectorsStore.js'

const tokenCache = new Map()

async function getAccessToken(userId) {
  const hit = tokenCache.get(userId)
  if (hit && hit.exp > Date.now()) return hit.token
  const c = await getConnector(userId, 'google')
  if (!c) throw new Error('Google is not connected. Connect it on the Plugins page first.')
  if (!c.refresh_token) throw new Error('Google needs to be reconnected (no refresh token). Disconnect and connect again.')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: c.refresh_token,
      grant_type: 'refresh_token',
    }).toString(),
  })
  const d = await res.json()
  if (!d.access_token) throw new Error('Google token refresh failed: ' + (d.error_description || d.error || res.status))
  tokenCache.set(userId, { token: d.access_token, exp: Date.now() + ((d.expires_in || 3600) - 120) * 1000 })
  return d.access_token
}

async function gfetch(userId, url, opts) {
  const token = await getAccessToken(userId)
  const o = opts || {}
  const res = await fetch(url, { ...o, headers: { Authorization: 'Bearer ' + token, ...(o.headers || {}) } })
  if (!res.ok) {
    const t = await res.text()
    throw new Error('Google API ' + res.status + ': ' + t.slice(0, 300))
  }
  return res
}
const gjson = async (userId, url, o) => (await gfetch(userId, url, o)).json()

const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '...' : s }
const b64urlDecode = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
const b64urlEncode = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const header = (msg, name) => {
  const h = ((msg.payload && msg.payload.headers) || []).find((x) => x.name.toLowerCase() === name.toLowerCase())
  return h ? h.value : ''
}

function extractBody(payload) {
  let plain = ''
  let html = ''
  const walk = (p) => {
    if (!p) return
    if (p.mimeType === 'text/plain' && p.body && p.body.data) plain += b64urlDecode(p.body.data)
    else if (p.mimeType === 'text/html' && p.body && p.body.data) html += b64urlDecode(p.body.data)
    if (p.parts) p.parts.forEach(walk)
  }
  walk(payload)
  if (plain.trim()) return plain
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildRaw(to, subject, body) {
  const lines = [
    'To: ' + to,
    'Subject: =?UTF-8?B?' + Buffer.from(subject || '', 'utf8').toString('base64') + '?=',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    body || '',
  ]
  return b64urlEncode(lines.join('\r\n'))
}

const HANDLERS = {
  async gmail_search(userId, a) {
    const limit = Math.min(Number(a.limit) || 8, 15)
    const list = await gjson(userId, 'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=' + limit + '&q=' + encodeURIComponent(a.query || ''))
    const ids = (list.messages || []).map((m) => m.id)
    const out = []
    for (const id of ids) {
      const m = await gjson(userId, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/' + id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date')
      out.push({ id, from: header(m, 'From'), subject: header(m, 'Subject'), date: header(m, 'Date'), snippet: clip(m.snippet, 200), unread: (m.labelIds || []).includes('UNREAD') })
    }
    return { count: out.length, messages: out }
  },

  async gmail_read_message(userId, a) {
    const m = await gjson(userId, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(a.messageId) + '?format=full')
    return { id: a.messageId, from: header(m, 'From'), to: header(m, 'To'), subject: header(m, 'Subject'), date: header(m, 'Date'), body: clip(extractBody(m.payload), 5000) }
  },

  async gmail_create_draft(userId, a) {
    const d = await gjson(userId, 'https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { raw: buildRaw(a.to, a.subject, a.body) } }),
    })
    return { ok: true, draftId: d.id, note: 'Draft saved in Gmail Drafts. Not sent.' }
  },

  async gmail_send_message(userId, a) {
    const r = await gjson(userId, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: buildRaw(a.to, a.subject, a.body) }),
    })
    return { ok: true, messageId: r.id, note: 'Email sent to ' + a.to }
  },

  async drive_search_files(userId, a) {
    const limit = Math.min(Number(a.limit) || 10, 20)
    const esc = String(a.query || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    const q = (esc ? "fullText contains '" + esc + "' and " : '') + 'trashed = false'
    const url = 'https://www.googleapis.com/drive/v3/files?pageSize=' + limit +
      '&orderBy=modifiedTime%20desc&q=' + encodeURIComponent(q) +
      '&fields=' + encodeURIComponent('files(id,name,mimeType,modifiedTime,webViewLink)')
    const d = await gjson(userId, url)
    return { count: (d.files || []).length, files: d.files || [] }
  },

  async drive_read_file(userId, a) {
    const id = encodeURIComponent(a.fileId)
    const meta = await gjson(userId, 'https://www.googleapis.com/drive/v3/files/' + id + '?fields=id,name,mimeType,webViewLink')
    const mt = meta.mimeType || ''
    let text = ''
    if (mt === 'application/vnd.google-apps.document' || mt === 'application/vnd.google-apps.presentation') {
      text = await (await gfetch(userId, 'https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text/plain')).text()
    } else if (mt === 'application/vnd.google-apps.spreadsheet') {
      text = await (await gfetch(userId, 'https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text/csv')).text()
    } else if (mt.startsWith('text/') || mt === 'application/json') {
      text = await (await gfetch(userId, 'https://www.googleapis.com/drive/v3/files/' + id + '?alt=media')).text()
    } else {
      return { name: meta.name, mimeType: mt, link: meta.webViewLink, note: 'This file type cannot be read as text here. Share the link instead.' }
    }
    return { name: meta.name, link: meta.webViewLink, content: clip(text, 7000) }
  },

  async calendar_list_events(userId, a) {
    const timeMin = a.timeMin || new Date().toISOString()
    const timeMax = a.timeMax || new Date(Date.now() + 7 * 86400000).toISOString()
    const limit = Math.min(Number(a.limit) || 15, 30)
    const url = 'https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=' + limit +
      '&timeMin=' + encodeURIComponent(timeMin) + '&timeMax=' + encodeURIComponent(timeMax)
    const d = await gjson(userId, url)
    return {
      count: (d.items || []).length,
      events: (d.items || []).map((e) => ({ id: e.id, title: e.summary || '(no title)', start: (e.start && (e.start.dateTime || e.start.date)) || '', end: (e.end && (e.end.dateTime || e.end.date)) || '', location: e.location || '', link: e.htmlLink })),
    }
  },

  async calendar_create_event(userId, a) {
    const tz = a.timeZone || 'Asia/Kolkata'
    const body = { summary: a.title, description: a.description || '', start: { dateTime: a.start, timeZone: tz }, end: { dateTime: a.end, timeZone: tz } }
    const e = await gjson(userId, 'https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return { ok: true, id: e.id, link: e.htmlLink, title: e.summary, start: e.start && e.start.dateTime }
  },
}

export const googleToolDefinitions = [
  { type: 'function', function: { name: 'gmail_search', description: 'Search the connected Gmail inbox. Uses Gmail search syntax, e.g. "is:unread", "from:name", "subject:invoice", "newer_than:2d". Empty query returns latest mail.', parameters: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number' } } } } },
  { type: 'function', function: { name: 'gmail_read_message', description: 'Read the full text of one Gmail message by id (ids come from gmail_search).', parameters: { type: 'object', properties: { messageId: { type: 'string' } }, required: ['messageId'] } } },
  { type: 'function', function: { name: 'gmail_create_draft', description: 'Save an email as a draft in Gmail. Does NOT send. Prefer this unless the user clearly said to send.', parameters: { type: 'object', properties: { to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } }, required: ['to', 'subject', 'body'] } } },
  { type: 'function', function: { name: 'gmail_send_message', description: 'Send an email from the connected Gmail. Only call when the user explicitly asked to send it and gave the recipient.', parameters: { type: 'object', properties: { to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } }, required: ['to', 'subject', 'body'] } } },
  { type: 'function', function: { name: 'drive_search_files', description: 'Search the connected Google Drive by file name or content.', parameters: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number' } } } } },
  { type: 'function', function: { name: 'drive_read_file', description: 'Read the text of a Google Drive file (Docs, Sheets, Slides, text files) by file id from drive_search_files.', parameters: { type: 'object', properties: { fileId: { type: 'string' } }, required: ['fileId'] } } },
  { type: 'function', function: { name: 'calendar_list_events', description: 'List upcoming Google Calendar events. Defaults to the next 7 days. timeMin/timeMax are ISO 8601 with offset, e.g. 2026-10-25T00:00:00+05:30.', parameters: { type: 'object', properties: { timeMin: { type: 'string' }, timeMax: { type: 'string' }, limit: { type: 'number' } } } } },
  { type: 'function', function: { name: 'calendar_create_event', description: 'Create a Google Calendar event. start and end are ISO 8601 date-times with offset, e.g. 2026-10-25T17:00:00+05:30. Default timezone Asia/Kolkata.', parameters: { type: 'object', properties: { title: { type: 'string' }, start: { type: 'string' }, end: { type: 'string' }, description: { type: 'string' }, timeZone: { type: 'string' } }, required: ['title', 'start', 'end'] } } },
]

export function withGoogle(original) {
  return async (userId, calls) => {
    const mine = calls.filter((c) => c.function && HANDLERS[c.function.name])
    const rest = calls.filter((c) => !mine.includes(c))
    const out = rest.length ? await original(userId, rest) : []
    for (const c of mine) {
      let content
      try {
        const args = JSON.parse(c.function.arguments || '{}')
        content = clip(JSON.stringify(await HANDLERS[c.function.name](userId, args)), 12000)
      } catch (e) {
        content = 'Error: ' + e.message
      }
      out.push({ role: 'tool', tool_call_id: c.id, content })
    }
    return out
  }
}