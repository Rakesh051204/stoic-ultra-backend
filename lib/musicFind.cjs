const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

function isMusicRequest(msg) {
  const m = String(msg || '').trim();
  if (!m || m.length > 180) return false;
  const words = /\b(songs?|music|soundtrack|playlist|album|ost|bgm|remix|lofi|instrumental|tracks?|theme|score)\b/i;
  const act = /\b(play|listen|hear|put on|queue|stream|want|wanna)\b/i;
  if (/^(who|what|when|why|how|where|which|is|are|does|did|tell|explain)\b/i.test(m)) return false;
  if (act.test(m)) return words.test(m) || /\bby\s+\w+/i.test(m) || /^(please\s+)?play\b/i.test(m);
  return /\b(i want|i wanna|want to|can i have|give me|show me)\b/i.test(m) && words.test(m);
}

const fmtDur = (ms) => {
  if (!ms || ms < 1000) return '';
  const s = Math.round(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const hiRes = (u, size = '600x600bb') => String(u || '').replace(/\/\d+x\d+bb\.(jpg|png|webp)/i, `/${size}.$1`);
const normKey = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function fetchJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { 'User-Agent': UA } });
  return r.json();
}

async function buildItunesPlaylist(query, isMovieLike) {
  const raw = String(query || '').trim();
  const clean = raw
    .replace(/^(please\s+)?(play|put on|queue up|queue)\s+/i, '')
    .replace(/\b(songs?|music|soundtrack|ost|score|theme|tracks?|movie|film|listen)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim() || raw;

  const albumRes = await fetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&entity=album&limit=8&country=US`);
  const albums = (albumRes.results || []).filter((x) => x.collectionId);
  const album =
    albums.find((x) => /soundtrack|score|motion picture|original/i.test((x.collectionName || '') + ' ' + (x.primaryGenreName || ''))) ||
    albums.find((x) => !/- Single/i.test(x.collectionName || '')) ||
    albums[0];

  let tracks = [];
  let title = clean.replace(/\b\w/g, (c) => c.toUpperCase());
  let artist = '';
  let cover = '';
  let genre = '';

  if (album) {
    title = String(album.collectionName || title).replace(/\s*-\s*Single$/i, '').trim();
    artist = album.artistName || '';
    cover = hiRes(album.artworkUrl100, '600x600bb');
    genre = album.primaryGenreName || '';
    const lookup = await fetchJson(`https://itunes.apple.com/lookup?id=${album.collectionId}&entity=song&limit=15&country=US`);
    const songs = (lookup.results || []).filter((x) => x.wrapperType === 'track' && x.trackName && x.previewUrl);
    tracks = songs.map((t) => ({
      title: t.trackName,
      artist: t.artistName || artist,
      duration: fmtDur(t.trackTimeMillis),
      thumb: hiRes(t.artworkUrl100 || album.artworkUrl100, '600x600bb'),
      preview: t.previewUrl,
      id: '',
    }));
  }

  // If single or too few tracks, expand to a real playlist
  if (tracks.length < 5) {
    const seen = new Set(tracks.map((t) => normKey(t.title + ' ' + t.artist)));
    const terms = [];
    if (artist) terms.push(`${artist} top songs`);
    if (artist) terms.push(`${artist} essentials`);
    if (clean) terms.push(`${clean} ${artist}`.trim());
    if (isMovieLike && clean) terms.push(`${clean} soundtrack`);
    if (!artist && clean) terms.push(`${clean} top songs`);

    for (const term of terms) {
      if (tracks.length >= 8) break;
      try {
        const sr = await fetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=12&country=US`);
        const list = (sr.results || []).filter((x) => x.trackName && x.previewUrl);
        for (const t of list) {
          const k = normKey(t.trackName + ' ' + (t.artistName || ''));
          if (seen.has(k)) continue;
          seen.add(k);
          const art = hiRes(t.artworkUrl100, '600x600bb');
          if (!cover && art) cover = art;
          if (!artist && t.artistName) artist = t.artistName;
          tracks.push({
            title: t.trackName,
            artist: t.artistName || artist || '',
            duration: fmtDur(t.trackTimeMillis),
            thumb: art || cover,
            preview: t.previewUrl || '',
            id: '',
          });
          if (tracks.length >= 8) break;
        }
      } catch (e) {}
    }
  }

  if (!tracks.length) return null;
  tracks = tracks.slice(0, 8).map((t) => ({ ...t, thumb: t.thumb || cover }));
  const isSoundtrack = isMovieLike || /soundtrack|score|motion picture|original/i.test(title + ' ' + genre);

  return {
    title,
    subtitle: isSoundtrack ? 'SOUNDTRACK' : 'PLAYLIST',
    description: (artist ? 'By ' + artist + ' · ' : '') + 'Official album artwork and verified tracks.',
    artist,
    cover: cover || tracks[0].thumb,
    banner: cover || tracks[0].thumb,
    tracks,
  };
}

async function buildDeezerPlaylist(query, isMovieLike) {
  const clean = String(query || '').replace(/^(please\s+)?(play|put on|queue up|queue)\s+/i, '').trim();
  const sr = await fetchJson(`https://api.deezer.com/search/album?q=${encodeURIComponent(clean)}&limit=6`);
  const albums = (sr.data || []).filter((x) => x.id);
  const album = albums.find((x) => /soundtrack|score|ost|original/i.test(x.title || '')) || albums[0];
  if (!album) return null;
  const dd = await fetchJson(`https://api.deezer.com/album/${album.id}`);
  const list = (dd.tracks && dd.tracks.data) || [];
  if (!list.length) return null;
  const cover = dd.cover_xl || dd.cover_big || dd.cover_medium || '';
  const tracks = list.slice(0, 8).map((t) => ({
    title: t.title,
    artist: (t.artist && t.artist.name) || (dd.artist && dd.artist.name) || '',
    duration: fmtDur((t.duration || 0) * 1000),
    thumb: cover,
    preview: t.preview || '',
    id: '',
  }));
  return {
    title: dd.title || clean,
    subtitle: isMovieLike || /soundtrack|score|ost|original/i.test(dd.title || '') ? 'SOUNDTRACK' : 'PLAYLIST',
    description: (dd.artist && dd.artist.name ? 'By ' + dd.artist.name + ' · ' : '') + 'Official album artwork and tracks.',
    artist: (dd.artist && dd.artist.name) || '',
    cover,
    banner: cover,
    tracks,
  };
}

async function findMusic(message) {
  const rawQ = String(message || '').trim();
  const isMovieLike = /\b(movie|film|soundtrack|score|ost|theme|cinema|trailer)\b/i.test(rawQ);
  let data = null;
  try { data = await buildItunesPlaylist(rawQ, isMovieLike); } catch (e) { console.warn('[music] itunes failed', e.message); }
  if (!data) { try { data = await buildDeezerPlaylist(rawQ, isMovieLike); } catch (e) { console.warn('[music] deezer failed', e.message); } }
  return data;
}

module.exports = { isMusicRequest, findMusic };