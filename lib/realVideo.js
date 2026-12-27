// lib/realVideo.js - real AI video clips via Atlas Cloud, joined with ffmpeg
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import ffmpegStatic from 'ffmpeg-static'

const BASE = 'https://api.atlascloud.ai/api/v1/model'
export const MODELS = { cheap: 'kwaivgi/kling-v3.0-std/text-to-video' }
export const OUT_DIR = path.resolve(process.cwd(), 'generated', 'real-video')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function key() {
  const k = process.env.ATLASCLOUD_API_KEY
  if (!k) throw new Error('ATLASCLOUD_API_KEY missing in .env')
  return k
}

export async function submitClip({ prompt, duration = 5, aspect = '16:9', sound = false, model = MODELS.cheap, imageUrl }) {
  const body = { model, prompt, duration, aspect_ratio: aspect, sound }
  if (imageUrl) body.image_url = imageUrl
  const r = await fetch(BASE + '/generateVideo', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const j = await r.json().catch(() => ({}))
  const id = j && j.data && j.data.id
  if (!r.ok || !id) throw new Error('submit failed: HTTP ' + r.status + ' ' + JSON.stringify(j).slice(0, 300))
  return id
}

export async function waitClip(id, { intervalMs = 5000, timeoutMs = 600000, onTick } = {}) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    const r = await fetch(BASE + '/prediction/' + id, { headers: { Authorization: 'Bearer ' + key() } })
    const j = await r.json().catch(() => ({}))
    const d = (j && j.data) || {}
    const st = String(d.status || '').toLowerCase()
    if (onTick) { try { onTick(st, Math.round((Date.now() - t0) / 1000)) } catch (e) {} }
    if ((st === 'completed' || st === 'succeeded') && d.outputs && d.outputs[0]) return d.outputs[0]
    if (st === 'failed') throw new Error('generation failed: ' + (d.error || 'unknown'))
    await sleep(intervalMs)
  }
  throw new Error('timeout waiting for clip')
}

export async function downloadTo(url, file) {
  const r = await fetch(url)
  if (!r.ok) throw new Error('download failed HTTP ' + r.status)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()))
  return file
}

export async function makeClip(opts, onTick) {
  const id = await submitClip(opts)
  const url = await waitClip(id, { onTick })
  const file = path.join(OUT_DIR, 'clip-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '.mp4')
  await downloadTo(url, file)
  return file
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegStatic, args, { windowsHide: true })
    let err = ''
    p.stderr.on('data', (d) => { err += d.toString(); if (err.length > 4000) err = err.slice(-4000) })
    p.on('error', reject)
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg exit ' + c + ': ' + err.slice(-400)))))
  })
}

export async function stitch(files, outFile, { keepAudio = false } = {}) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true })
  const list = outFile + '.txt'
  fs.writeFileSync(list, files.map((f) => "file '" + f.replace(/\\/g, '/') + "'").join('\n'))
  const args = ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-movflags', '+faststart']
  if (keepAudio) args.push('-c:a', 'aac'); else args.push('-an')
  args.push(outFile)
  await runFfmpeg(args)
  try { fs.unlinkSync(list) } catch (e) {}
  return outFile
}

// shots: [{ prompt, duration?, aspect?, imageUrl? }]
export async function makeFilm(shots, { concurrency = 3, onShot, onTick, sound = false } = {}) {
  const files = new Array(shots.length)
  let next = 0
  const worker = async () => {
    while (true) {
      const i = next++
      if (i >= shots.length) return
      const s = shots[i]
      files[i] = await makeClip(
        { prompt: s.prompt, duration: s.duration || 5, aspect: s.aspect || '16:9', sound, imageUrl: s.imageUrl },
        (st, sec) => { if (onTick) onTick(i, st, sec) }
      )
      if (onShot) onShot(i, files[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, shots.length) }, worker))
  const out = path.join(OUT_DIR, 'film-' + Date.now() + '.mp4')
  await stitch(files, out, { keepAudio: sound })
  return { file: out, clips: files }
}