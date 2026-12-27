const GREET = /^\s*(hi+|hello+|hey+|hola|yo|sup|namaste|vanakkam|good\s+(morning|afternoon|evening|night)|how\s+are\s+you|what'?s\s+up)\b[\s!.?,]*(there|stoic|bro|buddy|man)?[\s!.?]*$/i

function clean(t) {
  let s = String(t || '').split('\n')[0].trim()
  s = s.replace(/^["'`*#\s]+|["'`*#\s.!?:,;]+$/g, '').replace(/\s+/g, ' ')
  if (s.length > 48) s = s.slice(0, 48).replace(/\s+\S*$/, '')
  return s
}

function ruleTitle(message) {
  const m = String(message || '').trim()
  if (GREET.test(m)) return 'Greeting'
  const words = m.replace(/^(who|what|when|where|why|how)\s+(is|are|was|were|do|does|did|to|can|should)\s+(the\s+|a\s+|an\s+)?/i, '').replace(/[^\p{L}\p{N}\s'-]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 5)
  if (!words.length) return ''
  const s = words.join(' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

async function llmTitle(message) {
  const key = process.env.GROQ_API_KEY
  if (!key) return ''
  const models = [process.env.TITLE_MODEL, 'llama-3.1-8b-instant', 'openai/gpt-oss-20b'].filter(Boolean)
  const sys = 'You name chats. Write a short title of 2 to 5 words that says what the user message is about, in the same language as the message, like a note-taking app would. Plain text only: no quotes, no markdown, no trailing punctuation. Greetings like hi or hello get exactly: Greeting. Reply with the title only.'
  for (const model of models) {
    const c = new AbortController()
    const to = setTimeout(() => c.abort(), 9000)
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        signal: c.signal,
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, temperature: 0.2, max_tokens: 120, messages: [{ role: 'system', content: sys }, { role: 'user', content: String(message).slice(0, 600) }] }),
      })
      const d = await r.json()
      const t = clean(d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content)
      if (r.ok && t) return t
      console.log('[title] ' + model + ' failed: ' + r.status + ' ' + JSON.stringify((d && d.error) || (d && d.choices && d.choices[0] && d.choices[0].finish_reason) || '').slice(0, 200))
    } catch (e) { console.log('[title] ' + model + ' error: ' + e.message) } finally { clearTimeout(to) }
  }
  return ''
}

export async function titleSession({ supabase, sessionId, message, send }) {
  try {
    if (!supabase || !sessionId || sessionId === 'voice' || sessionId === 'default') return
    const msg = String(message || '').trim()
    if (!msg) return
    const raw = msg.length > 60 ? msg.slice(0, 60) + '...' : msg
    let row = null
    for (let i = 0; i < 9; i++) {
      const r = await supabase.from('sessions').select('id,title').eq('id', sessionId).maybeSingle()
      if (r.data) { row = r.data; break }
      await new Promise((res) => setTimeout(res, 700))
    }
    if (!row) return
    const norm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    const cur = norm(row.title), mm = norm(msg)
    if (cur && !mm.startsWith(cur) && !cur.startsWith(mm.slice(0, 40))) { console.log('[title] skipped, saved title differs: ' + row.title); return }
    const title = GREET.test(msg) ? 'Greeting' : ((await llmTitle(msg)) || ruleTitle(msg))
    if (!title || title === raw) return
    const u = await supabase.from('sessions').update({ title }).eq('id', sessionId).eq('title', row.title)
    if (u.error) { console.error('[title] update failed:', u.error.message); return }
    console.log('[title] ' + sessionId + ' -> ' + title)
    try { if (send) send('title', { title }) } catch (e) { /* stream already closed */ }
  } catch (e) { console.error('[title] error:', e.message) }
}