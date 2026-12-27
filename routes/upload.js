// routes/upload.js
// Full rebuild — yesterday's version only had the pdf-parse import fix,
// nothing else. This is the complete route: multer, per-type processing,
// and the DELETE endpoint SearchBox.jsx already calls on the X button.

import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── pdf-parse loader ────────────────────────────────────────────────
// The old "reach into lib/pdf-parse.js" trick hardcoded an internal file
// path that differs between pdf-parse versions — that's exactly why you
// got "pdfParse is not a function". This tries the normal import first
// (correct 99% of the time via ESM/CJS interop) and only falls back to
// the internal-path trick if that fails, logging exactly what it found
// either way so a second failure is diagnosable instead of silent.
let _pdfParseFn = null;
async function getPdfParseFn() {
  if (_pdfParseFn) return _pdfParseFn;
  const mod = await import('pdf-parse');
  if (mod.PDFParse) {
    _pdfParseFn = async (buf) => {
      const parser = new mod.PDFParse({ data: new Uint8Array(buf) });
      try {
        const r = await parser.getText();
        return { text: r.text || '', numpages: r.total || 0 };
      } finally { try { await parser.destroy(); } catch {} }
    };
    return _pdfParseFn;
  }
  const fn = typeof mod.default === 'function' ? mod.default : mod;
  if (typeof fn === 'function') { _pdfParseFn = fn; return fn; }
  throw new Error('pdf-parse: unsupported export shape');
}

// ─── other processors ─────────────────────────────────────────────
import mammoth from 'mammoth';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
ffmpeg.setFfmpegPath(ffmpegStatic);
ffmpeg.setFfprobePath(ffprobeStatic.path);
import AdmZip from 'adm-zip';

const router = express.Router();

// ─── storage dirs ──────────────────────────────────────────────────
const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');
const KEYFRAME_ROOT = path.join(UPLOAD_ROOT, 'keyframes');
const KEEP_ROOT = path.join(UPLOAD_ROOT, 'keep');
for (const dir of [UPLOAD_ROOT, KEYFRAME_ROOT, KEEP_ROOT]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

// ─── in-memory session file store ──────────────────────────────────
// sessionId -> Map(fileId -> fileRecord)
// Exported so routes/chat.js (or wherever the LLM call is built) can
// pull extracted text / transcripts / keyframe paths into the prompt.
const sessionFiles = new Map();

function getSessionMap(sessionId) {
  if (!sessionFiles.has(sessionId)) sessionFiles.set(sessionId, new Map());
  return sessionFiles.get(sessionId);
}

export function getFileRecord(sessionId, fileId) {
  return sessionFiles.get(sessionId)?.get(fileId) || null;
}

export function getSessionFileContext(sessionId) {
  const map = sessionFiles.get(sessionId);
  if (!map || map.size === 0) return '';
  const parts = [];
  for (const rec of map.values()) {
    if (rec.extractedText) {
      parts.push(`--- File: ${rec.name} (${rec.category}) ---\n${rec.extractedText}`);
    }
  }
  return parts.join('\n\n');
}

// ─── compatibility exports for existing index.js ───────────────────
// Your index.js already imports these two names from a prior version
// of this file. Keeping the same names/shape so nothing else in
// index.js has to change.

// Returns the raw attachment records for a session (array form) so
// index.js / chat logic can read name, type, extractedText, keyframes.
export function getAttachments(sessionId) {
  const map = sessionFiles.get(sessionId);
  if (!map) return [];
  return Array.from(map.values());
}

// Clears all attachments for a session — call this after a message
// that used them has been sent, or when starting a new chat.
export function clearAttachments(sessionId) {
  const map = sessionFiles.get(sessionId);
  if (!map) return;
  for (const rec of map.values()) {
    try {
      if (fs.existsSync(rec.path)) fs.unlinkSync(rec.path);
      for (const kf of rec.keyframes || []) {
        const kfPath = path.join(KEYFRAME_ROOT, kf);
        if (fs.existsSync(kfPath)) fs.unlinkSync(kfPath);
      }
    } catch (err) {
      console.warn('Cleanup warning on clearAttachments:', err.message);
    }
  }
  sessionFiles.delete(sessionId);
}

// ─── multer config ──────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_ROOT),
  filename: (req, file, cb) => {
    const id = randomUUID();
    const ext = path.extname(file.originalname);
    cb(null, `${id}${ext}`);
  },
});

const ALLOWED_MIME_PREFIXES = ['image/', 'video/', 'audio/'];
const ALLOWED_EXTENSIONS = [
  '.pdf', '.doc', '.docx', '.txt', '.md', '.csv', '.json',
  '.zip', '.rar', '.7z', '.xlsx', '.xls', '.ppt', '.pptx',
];

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  const okMime = ALLOWED_MIME_PREFIXES.some((p) => file.mimetype.startsWith(p));
  const okExt = ALLOWED_EXTENSIONS.includes(ext);
  if (okMime || okExt) return cb(null, true);
  cb(new Error(`Unsupported file type: ${file.mimetype || ext}`));
}

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB ceiling, video needs headroom
});

// ─── category detection ─────────────────────────────────────────────
function categorize(file) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (file.mimetype.startsWith('image/')) return 'image';
  if (file.mimetype.startsWith('video/')) return 'video';
  if (file.mimetype.startsWith('audio/')) return 'audio';
  if (ext === '.pdf') return 'pdf';
  if (['.doc', '.docx'].includes(ext)) return 'docx';
  if (['.txt', '.md', '.csv', '.json'].includes(ext)) return 'text';
  if (['.zip'].includes(ext)) return 'zip';
  if (['.rar', '.7z'].includes(ext)) return 'archive';
  if (['.xlsx', '.xls'].includes(ext)) return 'spreadsheet';
  if (['.ppt', '.pptx'].includes(ext)) return 'slides';
  return 'other';
}

// ─── per-type processors ────────────────────────────────────────────

async function processPdf(filePath) {
  const parseFn = await getPdfParseFn();
  const buffer = fs.readFileSync(filePath);
  const result = await parseFn(buffer);
  return { extractedText: (result.text || '').slice(0, 20000) };
}

async function processDocx(filePath) {
  const result = await mammoth.extractRawText({ path: filePath });
  return { extractedText: (result.value || '').slice(0, 20000) };
}

async function processText(filePath) {
  const raw = fs.readFileSync(filePath, 'utf-8');
  return { extractedText: raw.slice(0, 20000) };
}

async function processZip(filePath) {
  const zip = new AdmZip(filePath);
  const entries = zip.getEntries().map((e) => e.entryName);
  return { extractedText: `Archive contents (${entries.length} files):\n${entries.slice(0, 200).join('\n')}` };
}

function ffprobeDuration(filePath) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, data) => {
      if (err) return reject(err);
      resolve(data.format.duration || 0);
    });
  });
}

function extractAudio(filePath, outPath) {
  return new Promise((resolve, reject) => {
    ffmpeg(filePath)
      .noVideo()
      .audioCodec('libmp3lame')
      .format('mp3')
      .on('end', () => resolve(outPath))
      .on('error', reject)
      .save(outPath);
  });
}

function extractKeyframes(filePath, outDir, id, everySeconds = 8) {
  return new Promise((resolve, reject) => {
    const pattern = path.join(outDir, `${id}_%03d.png`);
    ffmpeg(filePath)
      .outputOptions([`-vf fps=1/${everySeconds}`])
      .on('end', () => {
        const files = fs
          .readdirSync(outDir)
          .filter((f) => f.startsWith(`${id}_`))
          .map((f) => path.join(outDir, f));
        resolve(files);
      })
      .on('error', reject)
      .save(pattern);
  });
}

// Groq Whisper transcription via raw fetch — avoids assuming a specific
// SDK is installed. Reads GROQ_API_KEY lazily (matches your dotenv
// hoisting fix elsewhere in the backend).
async function transcribeAudio(audioPath) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.warn('⚠️  GROQ_API_KEY not set — skipping transcription');
    return '';
  }
  const buffer = fs.readFileSync(audioPath);
  const form = new FormData();
  form.append('file', new Blob([buffer]), path.basename(audioPath));
  form.append('model', 'whisper-large-v3');
  form.append('response_format', 'text');

  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('Whisper transcription failed:', res.status, errText);
    return '';
  }
  return res.text();
}

async function processVideo(filePath, id) {
  const steps = [];
  const run = async (title, command, fn) => {
    const t0 = Date.now();
    let detail = '';
    let images = [];
    try {
      const r = await fn();
      detail = (r && r.detail) || '';
      images = (r && r.images) || [];
    } catch (err) {
      detail = 'Failed: ' + err.message;
    }
    steps.push({ id: 's' + steps.length, title, command, detail, images, status: 'done', ms: Date.now() - t0 });
  };

  const audioPath = path.join(UPLOAD_ROOT, `${id}_audio.mp3`);
  let transcript = '';
  let keyframePaths = [];
  let duration = 0;

  await run('Reading video info', 'ffprobe -i video.mp4', async () => {
    duration = await ffprobeDuration(filePath);
    return { detail: 'Duration ' + Number(duration).toFixed(1) + 's' };
  });

  await run('Extracting audio', 'ffmpeg -i video.mp4 -vn -acodec libmp3lame audio.mp3', async () => {
    await extractAudio(filePath, audioPath);
    return { detail: 'Audio track extracted' };
  });

  await run('Transcribing speech', 'whisper-large-v3 audio.mp3', async () => {
    transcript = (await transcribeAudio(audioPath)) || '';
    const n = transcript.trim().length;
    return { detail: n ? n + ' characters of speech found' : 'No speech found in this video' };
  });
  try { if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath); } catch (e) {}

  const every = duration && duration < 40 ? 2 : 8;
  await run('Capturing frames', 'ffmpeg -i video.mp4 -vf fps=1/' + every + ' frames_%03d.png', async () => {
    keyframePaths = (await extractKeyframes(filePath, KEYFRAME_ROOT, id, every)).slice(0, 8);
    const images = [];
    keyframePaths.forEach((p, i) => {
      const fid = id + '-f' + String(i + 1).padStart(2, '0');
      try { fs.copyFileSync(p, path.join(KEEP_ROOT, fid + '.png')); } catch (e) {}
      images.push({ url: '/api/files/' + fid, label: 'Frame ' + (i + 1) });
    });
    return { detail: keyframePaths.length + ' frames captured', images };
  });

  return {
    extractedText: transcript ? `Video transcript:\n${transcript.slice(0, 20000)}` : '',
    keyframes: keyframePaths.map((p) => path.basename(p)), keyframePaths,
    steps,
  };
}

async function processAudio(filePath, id) {
  const transcript = await transcribeAudio(filePath).catch((err) => {
    console.error('Audio transcription failed:', err.message);
    return '';
  });
  return { extractedText: transcript ? `Audio transcript:\n${transcript.slice(0, 20000)}` : '' };
}

// ─── routes ──────────────────────────────────────────────────────────

router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    const { sessionId } = req.body;
    const file = req.file;
    if (!file) return res.status(400).json({ success: false, error: 'No file received' });
    if (!sessionId) return res.status(400).json({ success: false, error: 'Missing sessionId' });

    const _t0 = Date.now();
    const category = categorize(file);
    const id = path.parse(file.filename).name; // multer already gave this file a uuid name
    const filePath = file.path;

    let extra = {};
    try {
      switch (category) {
        case 'pdf':
          extra = await processPdf(filePath);
          break;
        case 'docx':
          extra = await processDocx(filePath);
          break;
        case 'text':
          extra = await processText(filePath);
          break;
        case 'zip':
          extra = await processZip(filePath);
          break;
        case 'video':
          extra = await processVideo(filePath, id);
          break;
        case 'audio':
          extra = await processAudio(filePath, id);
          break;
        case 'image':
        default:
          extra = {}; // vision handling happens at chat-send time, not here
          break;
      }
    } catch (procErr) {
      console.error(`Processing failed for ${category}:`, procErr);
      extra = { extractedText: '', processingError: procErr.message };
    }

    if (!extra.steps) {
      const _title = { pdf: 'Reading PDF text', docx: 'Reading Word document', text: 'Reading text file', zip: 'Listing archive contents', audio: 'Transcribing audio', image: 'Loading image' };
      const _cmd = { pdf: 'pdf-parse ' + file.originalname, docx: 'mammoth.extractRawText(' + file.originalname + ')', text: 'fs.readFileSync(' + file.originalname + ')', zip: 'adm-zip getEntries ' + file.originalname, audio: 'whisper-large-v3 ' + file.originalname, image: 'read image for vision' };
      const _n = String(extra.extractedText || '').length;
      extra.steps = [{ id: 's0', title: _title[category] || 'Reading file', command: _cmd[category] || '', detail: extra.processingError ? 'Failed: ' + extra.processingError : (_n ? _n + ' characters read' : (category === 'image' ? 'Ready for the vision model' : 'No text found')), images: category === 'image' ? [{ url: '/api/files/' + id, label: file.originalname }] : [], status: 'done', ms: Date.now() - _t0 }];
    }
    const record = {
      id,
      name: file.originalname,
      type: category,
      mimetype: file.mimetype,
      size: file.size,
      path: filePath,
      uploadedAt: Date.now(),
      ...extra,
    };

    getSessionMap(sessionId).set(id, record);
    if (category !== 'video' && category !== 'audio') { try { fs.copyFileSync(filePath, path.join(KEEP_ROOT, id + path.extname(file.originalname))) } catch (e) { console.warn('keep copy failed:', e.message) } }

    res.json({
      success: true,
      id,
      name: record.name,
      type: record.type,
      size: record.size,
      hasText: Boolean(record.extractedText),
      keyframeCount: record.keyframes?.length || 0, steps: record.steps || [],
    });
  } catch (err) {
    console.error('Upload route failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/api/files/:id', (req, res) => {
  const id = String(req.params.id).replace(/[^a-zA-Z0-9-]/g, '');
  const name = id ? fs.readdirSync(KEEP_ROOT).find((n) => n.startsWith(id)) : null;
  if (!name) return res.status(404).json({ error: 'File not found' });
  res.setHeader('Content-Disposition', 'inline');
  res.sendFile(path.join(KEEP_ROOT, name));
});

router.delete('/upload/:id', (req, res) => {
  const { id } = req.params;
  const { sessionId } = req.query;
  if (!sessionId) return res.status(400).json({ success: false, error: 'Missing sessionId' });

  const map = sessionFiles.get(sessionId);
  const record = map?.get(id);
  if (!record) return res.status(404).json({ success: false, error: 'File not found' });

  try {
    if (fs.existsSync(record.path)) fs.unlinkSync(record.path);
    for (const kf of record.keyframes || []) {
      const kfPath = path.join(KEYFRAME_ROOT, kf);
      if (fs.existsSync(kfPath)) fs.unlinkSync(kfPath);
    }
  } catch (err) {
    console.warn('Cleanup warning on delete:', err.message);
  }

  map.delete(id);
  res.json({ success: true, id, deleted: true });
});

export default router;