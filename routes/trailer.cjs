const express = require('express');
const router = express.Router();
const cache = new Map();
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

function withTimeout(ms) { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; }

async function fromYouTube(q) {
  const r = await fetch('https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '&sp=EgIQAQ%3D%3D', {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', 'Cookie': 'CONSENT=YES+1; SOCS=CAI' },
    signal: withTimeout(8000),
  });
  const html = await r.text();
  const m = /"videoId":"([\w-]{11})"/.exec(html);
  return m ? m[1] : '';
}

async function fromSearx(q) {
  const base = process.env.SEARXNG_URL || 'http://127.0.0.1:8080';
  const r = await fetch(base + '/search?q=' + encodeURIComponent(q) + '&format=json&categories=videos', { signal: withTimeout(6000) });
  const j = await r.json();
  for (const x of (j.results || [])) {
    const m = String(x.url || '').match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/);
    if (m) return m[1];
  }
  return '';
}

function variants(q) {
  const base = q.replace(/\s+/g, ' ').trim();
  const fixed = base.replace(/se7en/i, 'Seven');
  const short = base.replace(/\bofficial\b/i, '').replace(/\s+/g, ' ').trim();
  const title = base.replace(/\b(19|20)\d{2}\b.*$/, '').trim().replace(/se7en/i, 'Seven');
  const yr = (base.match(/\b(19|20)\d{2}\b/) || [''])[0];
  return Array.from(new Set([base, fixed, short, (title + ' ' + yr + ' movie trailer').trim(), (title + ' trailer').trim()]));
}

router.get('/', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  const q = String(req.query.q || '').trim().slice(0, 150);
  if (!q) return res.status(400).json({ error: 'q required' });
  const key = q.toLowerCase();
  let id = cache.get(key) || '';
  if (!id) {
    for (const v of variants(q)) {
      try { id = await fromYouTube(v); } catch (e) {}
      if (!id) { try { id = await fromSearx(v); } catch (e) {} }
      if (id) break;
    }
  }
  if (!id) return res.status(404).json({ error: 'not found' });
  cache.set(key, id);
  res.json({ id: id, embed: 'https://www.youtube.com/embed/' + id, thumb: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' });
});

module.exports = router;