import express from 'express';
import multer from 'multer';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

router.post('/', upload.single('audio'), async (req, res) => {
  try {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return res.status(500).json({ error: 'GROQ_API_KEY not set' });
    if (!req.file || !req.file.buffer || req.file.buffer.length < 1000) return res.json({ text: '' });
    const type = req.file.mimetype || 'audio/webm';
    const ext = type.indexOf('mp4') !== -1 ? 'mp4' : type.indexOf('ogg') !== -1 ? 'ogg' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([req.file.buffer], { type }), 'dictation.' + ext);
    form.append('model', 'whisper-large-v3-turbo');
    form.append('response_format', 'json');
    form.append('temperature', '0');
    const lang = String((req.body && req.body.language) || '').split('-')[0].toLowerCase();
    if (lang) form.append('language', lang);
    const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey },
      body: form,
    });
    if (!r.ok) {
      const errText = await r.text().catch(() => '');
      console.error('Dictation whisper failed:', r.status, errText);
      return res.status(502).json({ error: 'Whisper failed (' + r.status + ')' });
    }
    const j = await r.json();
    res.json({ text: String(j.text || '').trim() });
  } catch (e) {
    console.error('Dictation error:', e);
    res.status(500).json({ error: String((e && e.message) || e) });
  }
});

export default router;