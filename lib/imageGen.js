import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const GEN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'generated')

const GEN = /\b(cre+a*t\w*|crete|bu[il]+d\w*|generat\w*|genrat\w*|mak(?:e|ing)|draw\w*|design\w*|paint\w*|render\w*|imagine|produc\w*)\b[^.?!]{0,50}\b(imag\w*|imge\w*|iamge\w*|img\w*|pics?|pictures?|photos?|logos?|posters?|illustrations?|art|artwork|wallpapers?|portraits?|icons?|sketch|drawing)\b/i
const AFTER = /^[\s\S]*?\b(?:imag\w*|imge\w*|iamge\w*|img\w*|pics?|pictures?|photos?|logos?|posters?|illustrations?|art|artwork|wallpapers?|portraits?|icons?|sketch|drawing)\b\s*(?:of|for|showing|with|about|:)?\s*/i

async function fixPrompt(p) {
  try {
    const key = process.env.GROQ_API_KEY
    if (!key || !p) return p
    const ctl = new AbortController()
    const to = setTimeout(() => ctl.abort(), 4000)
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: ctl.signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        temperature: 0,
        max_tokens: 200,
        messages: [
          { role: 'system', content: 'Fix spelling and grammar in the user text, which is an image request. Keep the meaning. Return ONLY the corrected text, no quotes, no explanation.' },
          { role: 'user', content: p },
        ],
      }),
    })
    clearTimeout(to)
    const j = await r.json()
    let o = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || ''
    o = o.split('\n')[0].trim().replace(/^["']+|["']+$/g, '')
    if (o.length >= 3 && o.length <= p.length * 2 + 20) { console.log('[imgfix]', JSON.stringify(p), '=>', JSON.stringify(o)); return o }
  } catch (e) { console.error('[imgfix] failed:', e.message) }
  return p
}
export async function handleImageGen({ message, send, base }) {
  if (!GEN.test(message || '')) return false
  let prompt = (message || '').replace(AFTER, '').trim()
  if (prompt.length < 3) prompt = (message || '').trim()
  prompt = prompt.slice(0, 900)
  prompt = await fixPrompt(prompt)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  send('thinking', { text: 'Understanding your image request' })
  send('images', { type: 'start', query: prompt, generating: true })

  const acc = process.env.CLOUDFLARE_ACCOUNT_ID
  const tok = process.env.CLOUDFLARE_API_TOKEN
  if (!acc || !tok) {
    send('images', { type: 'end' })
    send('token', { text: 'Image generation is not set up yet: the Cloudflare keys are missing on the server.' })
    return true
  }

  const run = async (p) => {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: p, steps: 4 }),
    })
    const j = await r.json().catch(() => ({}))
    const b64 = j && j.result && j.result.image
    const why = (j && j.errors && j.errors[0] && j.errors[0].message) || ('status ' + r.status)
    return { ok: r.ok && !!b64, b64, why }
  }

  try {
    await sleep(1200)
    send('thinking', { text: 'Planning the composition' })
    await sleep(1200)
    send('thinking', { text: 'Sketching the outline' }); await sleep(900); send('thinking', { text: 'Blocking in colors and light' }); await sleep(900); send('thinking', { text: 'Writing the image prompt' })
    await sleep(1200)
    send('thinking', { text: 'Generating the image' })
    let out = await run(prompt)
    if (!out.ok && /nsfw/i.test(out.why)) {
      send('thinking', { text: 'Rephrasing the prompt and trying again' })
      out = await run('Safe for work, fully clothed, family friendly illustration: ' + prompt)
    }
    if (!out.ok) {
      console.error('[imggen] cloudflare error:', out.why)
      send('images', { type: 'end' })
      const msg = /nsfw/i.test(out.why)
        ? 'The image filter blocked that prompt. Try rewording it, for example without real peoples names.'
        : 'I could not generate that image right now (' + out.why + '). Please try again.'
      send('token', { text: msg })
      return true
    }
    send('thinking', { text: 'Adding the final touches' })
    await sleep(1000)
    fs.mkdirSync(GEN_DIR, { recursive: true })
    const name = `gen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
    fs.writeFileSync(path.join(GEN_DIR, name), Buffer.from(out.b64, 'base64'))
    const url = `${base}/generated/${name}`
    send('images', {
      type: 'results',
      query: prompt,
      images: [{ url, thumb: url, title: prompt, page: url, by: 'Stoic', source: 'Stoic image generator', domain: 'stoic' }],
    })
    send('token', { text: `Here is the image I created for "${prompt}".` })
    console.log('[imggen] ok', name)
    return true
  } catch (e) {
    console.error('[imggen] error:', e.message)
    send('images', { type: 'end' })
    send('token', { text: 'I could not generate that image right now. Please try again.' })
    return true
  }
}
export function mountImageEdit(app, express) {
  const cors = (res) => {
    res.set('Access-Control-Allow-Origin', '*')
    res.set('Access-Control-Allow-Headers', 'Content-Type')
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
  }
  app.options('/api/image-edit', (req, res) => { cors(res); res.sendStatus(204) })
  app.post('/api/image-edit', express.json({ limit: '8mb' }), async (req, res) => {
    cors(res)
    try {
      const acc = process.env.CLOUDFLARE_ACCOUNT_ID
      const tok = process.env.CLOUDFLARE_API_TOKEN
      if (!acc || !tok) return res.status(500).json({ error: 'Cloudflare keys are missing on the server.' })
      const body = req.body || {}
      let src
      const _di = /^data:image\/(png|jpe?g|webp);base64,(.+)$/.exec(String(body.image || ''))
      if (_di) {
        fs.mkdirSync(GEN_DIR, { recursive: true })
        src = path.join(GEN_DIR, 'in-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.png')
        fs.writeFileSync(src, Buffer.from(_di[2], 'base64'))
      } else {
        const file = path.basename(String(body.url || '').split('?')[0])
        if (!/^gen-\d+-[a-z0-9]+\.jpg$/.test(file)) return res.status(400).json({ error: 'Bad image.' })
        src = path.join(GEN_DIR, file)
        if (!fs.existsSync(src)) return res.status(404).json({ error: 'Image not found on server.' })
      }
      const m = /^data:image\/png;base64,(.+)$/.exec(String(body.mask || ''))
      if (!m) return res.status(400).json({ error: 'Missing mask.' })
      const instr = String(body.prompt || '').trim().slice(0, 400)
      if (!instr) return res.status(400).json({ error: 'Missing instruction.' })

      const sharp = (await import('sharp')).default
      const N = 512
      const meta = await sharp(src).metadata()
      const W = meta.width || 1024
      const H = meta.height || 1024
      const maskIn = Buffer.from(m[1], 'base64')
      const maskPng = await sharp(maskIn).resize(N, N, { fit: 'fill' }).greyscale().blur(6).threshold(20).png().toBuffer()
      const imgPng = await sharp(src).resize(N, N, { fit: 'fill' }).removeAlpha().png().toBuffer()

      const removing = /\b(remov\w*|erase\w*|delet\w*|clean\w*|get rid|hide|clear)\b/i.test(instr)
      const prompt = removing ? 'empty natural background, seamless, matching the surrounding scene, photorealistic' : instr
      const neg = removing ? 'object, person, animal, text, watermark, blurry, deformed' : 'blurry, deformed, text, watermark'

      const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/ai/run/@cf/runwayml/stable-diffusion-v1-5-inpainting`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, negative_prompt: neg, image: [...imgPng], mask: [...maskPng], width: N, height: N, num_steps: 20, strength: 1, guidance: 7.5 }),
      })
      const ct = r.headers.get('content-type') || ''
      if (!r.ok || ct.includes('json')) {
        let why = 'status ' + r.status
        try { const j = await r.json(); why = (j.errors && j.errors[0] && j.errors[0].message) || why } catch {}
        console.error('[imgedit] cloudflare error:', why)
        return res.status(502).json({ error: 'Edit failed (' + why + ').' })
      }
      const out = Buffer.from(await r.arrayBuffer())

      const alpha = await sharp(maskPng).resize(W, H, { fit: 'fill' }).blur(3).extractChannel(0).raw().toBuffer()
      const patch = await sharp(out).resize(W, H, { fit: 'fill' }).removeAlpha()
        .joinChannel(alpha, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer()
      const final = await sharp(src).removeAlpha().composite([{ input: patch }]).jpeg({ quality: 92 }).toBuffer()

      fs.mkdirSync(GEN_DIR, { recursive: true })
      const name = `gen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
      fs.writeFileSync(path.join(GEN_DIR, name), final)
      const base = (req.headers['x-forwarded-proto'] || req.protocol) + '://' + req.get('host')
      console.log('[imgedit] ok', name)
      return res.json({ url: `${base}/generated/${name}` })
    } catch (e) {
      console.error('[imgedit] error:', e.message)
      return res.status(500).json({ error: 'Could not edit that image.' })
    }
  })
}
