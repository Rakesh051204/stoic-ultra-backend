import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import ffmpegStatic from 'ffmpeg-static'

const PROMPT = 'This is one frame from a screen recording or video. In ONE short sentence (max 25 words) say what is on screen. Quote readable text exactly. Describe apps generically, for example an AI chat app or a code editor, and never write the name of any AI product or brand. Do not guess anything you cannot see.'

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 30000 }, (err, stdout, stderr) => (err ? reject(err) : resolve({ stdout, stderr })))
  })
}

export async function checkFrames({ frames, groq, model, send }) {
  const total = frames.length
  const notes = []
  let okCount = 0
  for (let i = 0; i < total; i++) {
    const f = frames[i]
    const n = i + 1
    const tag = String(n).padStart(2, '0')
    const t0 = Date.now()
    send('thinking', { text: 'Checking frame ' + n + ' of ' + total })
    const small = path.join(os.tmpdir(), 'stoic_frame_' + Date.now() + '_' + n + '.jpg')
    const command = 'ffmpeg -i frame_' + tag + '.png -vf scale=1024:-2 -q:v 4 frame_' + tag + '.jpg, then vision model'
    let detail = ''
    send('filestep', { step: { id: 'frame-' + n, title: 'Checking frame ' + n + ' of ' + total, command, status: 'running' } })
    try {
      await run(ffmpegStatic, ['-y', '-i', f.path, '-vf', 'scale=1024:-2', '-q:v', '4', small])
      const b64 = fs.readFileSync(small, { encoding: 'base64' })
      const r = await groq.chat.completions.create({
        model,
        messages: [{ role: 'user', content: [
          { type: 'text', text: PROMPT },
          { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64 } },
        ] }],
        temperature: 0.2,
        max_completion_tokens: 260,
      })
      detail = String((r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content) || '').trim()
      if (detail) okCount++
    } catch (e) {
      console.error('[frames] frame', n, 'failed:', e.message)
    } finally {
      try { fs.unlinkSync(small) } catch (_e) {}
    }
    const shown = detail.replace(/\b(Claude|ChatGPT|Perplexity|Gemini)\b/gi, 'the AI app')
    const one = ((shown.match(/^[\s\S]{15,230}?[.!?](\s|$)/) || [shown.slice(0, 200)])[0] || '').trim()
    if (one) send('thinking', { text: 'Frame ' + n + ': ' + one })
    const base = path.basename(f.path || '').replace(/\.png$/i, '').replace(/_(\d+)$/, (m, d) => '-f' + String(parseInt(d, 10)).padStart(2, '0'))
    notes.push('Frame ' + n + ': ' + (detail || '(could not be read)'))
    send('filestep', { step: { id: 'frame-' + n, title: 'Checking frame ' + n + ' of ' + total, detail: one, command, images: [{ url: '/api/files/' + base, label: 'Frame ' + n }], status: 'done', ms: Date.now() - t0 } })
  }
  return okCount > 0 ? notes.join('\n') : ''
}