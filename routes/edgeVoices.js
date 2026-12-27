import express from 'express';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const router = express.Router();

export const EDGE_VOICES = [
  { id: 'en-US-AriaNeural', label: 'Aria', gender: 'Female', lang: 'English (US)' },
  { id: 'en-US-JennyNeural', label: 'Jenny', gender: 'Female', lang: 'English (US)' },
  { id: 'en-US-AvaNeural', label: 'Ava', gender: 'Female', lang: 'English (US)' },
  { id: 'en-US-EmmaNeural', label: 'Emma', gender: 'Female', lang: 'English (US)' },
  { id: 'en-US-MichelleNeural', label: 'Michelle', gender: 'Female', lang: 'English (US)' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia', gender: 'Female', lang: 'English (UK)' },
  { id: 'en-AU-NatashaNeural', label: 'Natasha', gender: 'Female', lang: 'English (AU)' },
  { id: 'en-IN-NeerjaNeural', label: 'Neerja', gender: 'Female', lang: 'English (India)' },
  { id: 'ta-IN-PallaviNeural', label: 'Pallavi', gender: 'Female', lang: 'Tamil' },
  { id: 'en-US-GuyNeural', label: 'Guy', gender: 'Male', lang: 'English (US)' },
  { id: 'en-US-DavisNeural', label: 'Davis', gender: 'Male', lang: 'English (US)' },
  { id: 'en-US-AndrewNeural', label: 'Andrew', gender: 'Male', lang: 'English (US)' },
  { id: 'en-US-BrianNeural', label: 'Brian', gender: 'Male', lang: 'English (US)' },
  { id: 'en-US-ChristopherNeural', label: 'Christopher', gender: 'Male', lang: 'English (US)' },
  { id: 'en-US-EricNeural', label: 'Eric', gender: 'Male', lang: 'English (US)' },
  { id: 'en-US-RogerNeural', label: 'Roger', gender: 'Male', lang: 'English (US)' },
  { id: 'en-GB-RyanNeural', label: 'Ryan', gender: 'Male', lang: 'English (UK)' },
  { id: 'en-AU-WilliamNeural', label: 'William', gender: 'Male', lang: 'English (AU)' },
  { id: 'en-IN-PrabhatNeural', label: 'Prabhat', gender: 'Male', lang: 'English (India)' },
  { id: 'ta-IN-ValluvarNeural', label: 'Valluvar', gender: 'Male', lang: 'Tamil' },
];
const ALLOWED = new Set(EDGE_VOICES.map((v) => v.id));

router.get('/list', (req, res) => res.json({ voices: EDGE_VOICES }));

router.post('/speak', async (req, res) => {
  try {
    const { text, voice } = req.body || {};
    if (!text || !String(text).trim()) return res.status(400).json({ error: 'text is required' });
    const v = ALLOWED.has(voice) ? voice : 'en-US-AriaNeural';
    const tts = new MsEdgeTTS();
    await tts.setMetadata(v, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const out = tts.toStream(String(text).slice(0, 4000));
    const stream = out && out.audioStream ? out.audioStream : out;
    const chunks = [];
    await new Promise((resolve, reject) => {
      stream.on('data', (c) => chunks.push(Buffer.from(c)));
      stream.on('end', resolve);
      stream.on('close', resolve);
      stream.on('error', reject);
    });
    const buf = Buffer.concat(chunks);
    if (!buf.length) return res.status(502).json({ error: 'empty audio from edge tts' });
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', buf.length);
    res.send(buf);
  } catch (e) {
    console.error('[edgeVoices] error:', e);
    res.status(500).json({ error: String((e && e.message) || e) });
  }
});

export default router;
export async function synthEdge(text, voice) {
  const v = ALLOWED.has(voice) ? voice : 'en-US-AriaNeural';
  const tts = new MsEdgeTTS();
  await tts.setMetadata(v, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const out = tts.toStream(String(text).slice(0, 4000));
  const stream = out && out.audioStream ? out.audioStream : out;
  const chunks = [];
  await new Promise((resolve, reject) => {
    stream.on('data', (c) => chunks.push(Buffer.from(c)));
    stream.on('end', resolve);
    stream.on('close', resolve);
    stream.on('error', reject);
  });
  return Buffer.concat(chunks);
}