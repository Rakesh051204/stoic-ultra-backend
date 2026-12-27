const SYS = 'You turn the latest user message into ONE clean web search query. Fix typos and broken grammar. Use the recent conversation to resolve words like he, she, it, they, that, his, her and short follow-ups. Keep every name, product, number and place exactly. Keep time words such as latest, today, price, score, net worth. Remove filler, anger, swearing and request words like show me, can you, tell me. If the message is already a clean query, return it unchanged. Reply with ONLY the query, 2 to 10 words, no quotes, no explanation.'
const IMG_RULE = ' The user wants pictures: return ONLY the subject to find pictures of (a person, place or thing) with its key context, for example Aravind Srinivas Perplexity CEO. If the message names no subject, use the main subject of the recent conversation. If it uses his, her, their, its or him, replace that word with the real name from the recent conversation and keep the extra thing asked for. Example: after talking about Dario Amodei, the message i want his cars images becomes Dario Amodei cars. Never return only a pronoun or only a generic word like cars.'

function clean(s) {
  let t = String(s || '').split('\n').map((x) => x.trim()).filter(Boolean)[0] || ''
  t = t.replace(/^(search query|query)\s*:\s*/i, '').replace(/^["'`\u201c\u2018]+|["'`\u201d\u2019]+$/g, '').replace(/\s+/g, ' ').trim()
  return t.length >= 2 && t.length <= 120 ? t : ''
}

export async function rewriteQuery({ message, history, groq, model, kind, fallback }) {
  const fb = fallback === undefined ? message : fallback
  const m = String(message || '').trim()
  if (!groq || m.length < 3) return fb
  try {
    const h = (Array.isArray(history) ? history : [])
      .filter((x) => x && (x.role === 'user' || x.role === 'assistant') && x.content)
      .slice(-6)
      .map((x) => ({ role: x.role, content: String(x.content).replace(/\s+/g, ' ').slice(0, 300) }))
    if (h.length && h[h.length - 1].role === 'user' && h[h.length - 1].content.trim() === m.replace(/\s+/g, ' ')) h.pop()
    const convo = h.map((x) => (x.role === 'user' ? 'User: ' : 'Assistant: ') + x.content).join('\n')
    const call = groq.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: SYS + (kind === 'image' ? IMG_RULE : '') },
        { role: 'user', content: (convo ? 'Recent conversation:\n' + convo + '\n\n' : '') + 'Latest message: ' + m },
      ],
      temperature: 0,
      max_completion_tokens: 300,
      reasoning_effort: 'low',
    })
    const r = await Promise.race([call, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000))])
    const out = clean(r && r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content)
    if (!out) return fb
    console.log('[rewrite]', kind || 'search', JSON.stringify(m.slice(0, 80)), '=>', JSON.stringify(out))
    return out
  } catch (e) {
    console.error('[rewrite] failed:', e.message)
    return fb
  }
}