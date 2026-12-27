const express = require('express');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const router = express.Router();
router.use(express.json());

const BASE = 'https://api.atlascloud.ai/api/v1/model';
const OUT = path.join(__dirname, '..', 'public', 'videos');
fs.mkdirSync(OUT, { recursive: true });
const jobs = new Map();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = () => process.env.ATLASCLOUD_API_KEY || '';
const model = () => process.env.VIDEO_MODEL || 'pixverse/v6/text-to-video';

function pick(obj, paths) {
  for (const p of paths) {
    let v = obj;
    for (const k of p.split('.')) v = v == null ? undefined : v[k];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

function findUrl(o) {
  if (typeof o === 'string') return /^https?:\/\/[^\s]+\.(mp4|webm|mov)(\?|$)/i.test(o) ? o : '';
  if (Array.isArray(o)) { for (const x of o) { const u = findUrl(x); if (u) return u; } return ''; }
  if (o && typeof o === 'object') { for (const k of Object.keys(o)) { const u = findUrl(o[k]); if (u) return u; } }
  return '';
}

async function direct(idea, n) {
  const fallback = { title: 'Short film', scenes: [{ title: 'Scene 1', prompt: idea }] };
  if (!process.env.GROQ_API_KEY) return fallback;
  try {
    const sys = 'You are a film director and VFX supervisor. First fix any spelling mistakes in the idea (names of people, places, things) and understand what the user really means. Return ONLY JSON: {"title": string, "scenes": [{"title": string, "prompt": string}]} with exactly ' + n + ' scenes. Each prompt is 40-80 words describing ONE continuous shot: subject, action and choreography beat, camera move, lens, lighting, colour grade, realistic physical detail, and any VFX or animation style the user asked for. Keep the same characters, setting and look across all scenes so they cut together. No text, logos or subtitles in frame.';
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.GROQ_API_KEY },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: sys }, { role: 'user', content: idea }],
      }),
    });
    const j = await r.json();
    const data = JSON.parse(j.choices[0].message.content);
    const scenes = (data.scenes || []).slice(0, n).filter((s) => s && s.prompt);
    if (!scenes.length) return fallback;
    return { title: data.title || 'Short film', scenes };
  } catch (e) {
    return fallback;
  }
}

async function renderScene(prompt, o) {
  const r = await fetch(BASE + '/generateVideo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key() },
    body: JSON.stringify({ model: model(), prompt, duration: o.seconds, quality: o.quality, aspect_ratio: o.ratio, sound: o.sound }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Video API ' + r.status + ': ' + JSON.stringify(j).slice(0, 300));
  const direct = findUrl(j);
  if (direct) return direct;
  const id = pick(j, ['data.id', 'id', 'data.prediction_id', 'prediction_id']);
  if (!id) throw new Error('No prediction id in response: ' + JSON.stringify(j).slice(0, 300));
  const t0 = Date.now();
  while (Date.now() - t0 < 8 * 60 * 1000) {
    await sleep(4000);
    const pr = await fetch(BASE + '/prediction/' + id, { headers: { Authorization: 'Bearer ' + key() } });
    const pj = await pr.json().catch(() => ({}));
    const st = String(pick(pj, ['data.status', 'status']) || '').toLowerCase();
    if (['failed', 'error', 'canceled', 'cancelled'].includes(st)) throw new Error('Render failed: ' + JSON.stringify(pj).slice(0, 300));
    if (['completed', 'succeeded', 'success'].includes(st)) {
      const u = findUrl(pj);
      if (u) return u;
      throw new Error('Completed but no video url: ' + JSON.stringify(pj).slice(0, 300));
    }
  }
  throw new Error('Render timed out');
}

async function download(url, file) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Download failed ' + r.status);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

function join(files, out, sound) {
  return new Promise((resolve, reject) => {
    if (files.length === 1) { fs.copyFileSync(files[0], out); return resolve(); }
    const list = out + '.txt';
    fs.writeFileSync(list, files.map((f) => "file '" + f.replace(/\\/g, '/') + "'").join('\n'));
    const args = ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-pix_fmt', 'yuv420p'];
    if (sound) args.push('-c:a', 'aac'); else args.push('-an');
    args.push(out);
    const p = spawn('ffmpeg', args);
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject);
    p.on('close', (c) => { try { fs.unlinkSync(list); } catch (e) {} c === 0 ? resolve() : reject(new Error('ffmpeg: ' + err.slice(-300))); });
  });
}

async function run(job, idea, o) {
  const step = (title, status) => { const s = { title, status: status || 'active' }; job.steps.push(s); return s; };
  try {
    const s1 = step('Understanding your idea');
    const plan = await direct(idea, o.scenes);
    s1.status = 'done';
    job.title = plan.title;
    job.scenes = plan.scenes.map((s) => ({ title: s.title, prompt: s.prompt, status: 'queued', url: '' }));
    step('Wrote the script: ' + plan.scenes.length + ' scene(s)', 'done');
    const files = [];
    await Promise.all(job.scenes.map(async (sc, i) => {
      const st = step('Rendering scene ' + (i + 1) + ': ' + (sc.title || ''));
      sc.status = 'rendering';
      const url = await renderScene(sc.prompt, o);
      const f = path.join(OUT, job.id + '-s' + (i + 1) + '.mp4');
      await download(url, f);
      files[i] = f;
      sc.status = 'done';
      sc.url = '/api/video/files/' + path.basename(f);
      st.status = 'done';
    }));
    const sj = step('Joining scenes into your film');
    const out = path.join(OUT, job.id + '.mp4');
    await join(files, out, o.sound);
    sj.status = 'done';
    job.url = '/api/video/files/' + job.id + '.mp4';
    job.status = 'done';
  } catch (e) {
    job.status = 'error';
    job.error = String(e.message || e);
  }
}

router.use('/files', express.static(OUT));

router.post('/create', (req, res) => {
  const b = req.body || {};
  const idea = String(b.prompt || '').trim();
  if (!idea) return res.status(400).json({ error: 'prompt required' });
  if (!key()) return res.status(400).json({ error: 'ATLASCLOUD_API_KEY is missing in .env' });
  const id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const o = {
    scenes: Math.max(1, Math.min(6, parseInt(b.scenes || process.env.VIDEO_SCENES || 3, 10))),
    seconds: Math.max(1, Math.min(15, parseInt(b.seconds || process.env.VIDEO_SECONDS || 5, 10))),
    quality: String(b.quality || process.env.VIDEO_QUALITY || '540p'),
    ratio: String(b.ratio || '16:9'),
    sound: process.env.VIDEO_SOUND === '1',
  };
  const job = { id, status: 'running', title: '', steps: [], scenes: [], url: '', error: '' };
  jobs.set(id, job);
  run(job, idea, o);
  res.json({ id });
});

router.get('/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'not found' });
  res.json(job);
});

module.exports = router;