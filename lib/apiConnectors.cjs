// Registry-driven connector engine. To add a connector, add ONE entry to REG (or to apiConnectorsExtra.cjs).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const STORE = path.join(__dirname, '..', 'data', 'connector-keys.json');
const KEY = crypto.createHash('sha256').update(process.env.CONNECTOR_SECRET || 'change-me').digest();
const enc = (t) => { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', KEY, iv); const e = Buffer.concat([c.update(t, 'utf8'), c.final()]); return [iv, c.getAuthTag(), e].map((b) => b.toString('base64')).join('.'); };
const dec = (s) => { const [iv, tag, e] = s.split('.').map((x) => Buffer.from(x, 'base64')); const d = crypto.createDecipheriv('aes-256-gcm', KEY, iv); d.setAuthTag(tag); return Buffer.concat([d.update(e), d.final()]).toString('utf8'); };
const read = () => { try { return JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch (e) { return {}; } };
const write = (o) => { fs.mkdirSync(path.dirname(STORE), { recursive: true }); fs.writeFileSync(STORE, JSON.stringify(o)); };

const T = (name, desc, url, params, query) => ({ name, desc, url, params: params || {}, query: query || {} });
const C = (id, name, category, desc, auth, tools) => ({ id, name, category, desc, auth, tools });
const NONE = { type: 'none' };

const REG = [
  C('openmeteo', 'Open-Meteo', 'Weather', 'Free weather forecasts, no key needed', NONE, [
    T('geocode', 'Find latitude/longitude of a city', 'https://geocoding-api.open-meteo.com/v1/search', { name: { req: 1 } }, { count: '1' }),
    T('forecast', 'Current weather for a latitude/longitude', 'https://api.open-meteo.com/v1/forecast', { latitude: { req: 1 }, longitude: { req: 1 } }, { current: 'temperature_2m,wind_speed_10m,weather_code' })]),
  C('coingecko', 'CoinGecko', 'Finance', 'Live crypto prices, no key needed', NONE, [
    T('price', 'Price of coins, ids like bitcoin,ethereum and vs_currencies like usd,inr', 'https://api.coingecko.com/api/v3/simple/price', { ids: { req: 1 }, vs_currencies: { req: 1 } }),
    T('search', 'Search a coin by name', 'https://api.coingecko.com/api/v3/search', { query: { req: 1 } })]),
  C('frankfurter', 'Currency Exchange', 'Finance', 'Currency exchange rates, no key needed', NONE, [
    T('rate', 'Latest rate from base currency to symbols, e.g. base USD symbols INR', 'https://api.frankfurter.dev/v1/latest', { base: { req: 1 }, symbols: {} })]),
  C('wikipedia', 'Wikipedia', 'Knowledge', 'Article summaries, no key needed', NONE, [
    T('summary', 'Summary of a Wikipedia article by title', 'https://en.wikipedia.org/api/rest_v1/page/summary/{title}', { title: { req: 1 } })]),
  C('hackernews', 'Hacker News', 'News', 'Search Hacker News stories, no key needed', NONE, [
    T('search', 'Search stories', 'https://hn.algolia.com/api/v1/search', { query: { req: 1 } }, { tags: 'story', hitsPerPage: '8' })]),
  C('restcountries', 'REST Countries', 'Knowledge', 'Country facts, no key needed', NONE, [
    T('country', 'Facts about a country by name', 'https://restcountries.com/v3.1/name/{name}', { name: { req: 1 } })]),
  C('openweather', 'OpenWeather', 'Weather', 'Current weather by city', { type: 'query', name: 'appid', hint: 'Free key at openweathermap.org/api' }, [
    T('weather', 'Current weather for a city name', 'https://api.openweathermap.org/data/2.5/weather', { city: { req: 1, as: 'q' } }, { units: 'metric' })]),
  C('newsapi', 'NewsAPI', 'News', 'Headlines and news search', { type: 'header', name: 'X-Api-Key', hint: 'Free key at newsapi.org' }, [
    T('headlines', 'Top headlines, country code like us or in', 'https://newsapi.org/v2/top-headlines', { country: {}, category: {} }),
    T('search', 'Search news articles', 'https://newsapi.org/v2/everything', { q: { req: 1 } }, { pageSize: '8', sortBy: 'publishedAt' })]),
  C('alphavantage', 'Alpha Vantage', 'Finance', 'Stock quotes', { type: 'query', name: 'apikey', hint: 'Free key at alphavantage.co' }, [
    T('quote', 'Latest stock quote for a ticker symbol', 'https://www.alphavantage.co/query', { symbol: { req: 1 } }, { function: 'GLOBAL_QUOTE' })]),
  C('nasa', 'NASA', 'Science', 'Astronomy picture of the day', { type: 'query', name: 'api_key', hint: 'Free key at api.nasa.gov' }, [
    T('apod', 'Astronomy picture of the day, optional date YYYY-MM-DD', 'https://api.nasa.gov/planetary/apod', { date: {} })]),
  C('tmdb', 'TMDB', 'Entertainment', 'Movie search', { type: 'header', name: 'Authorization', prefix: 'Bearer ', hint: 'Use the API Read Access Token from themoviedb.org' }, [
    T('search_movie', 'Search movies by title', 'https://api.themoviedb.org/3/search/movie', { query: { req: 1 } })]),
  C('pexels', 'Pexels', 'Media', 'Free stock photos', { type: 'header', name: 'Authorization', hint: 'Free key at pexels.com/api' }, [
    T('search_photos', 'Search photos', 'https://api.pexels.com/v1/search', { query: { req: 1 } }, { per_page: '6' })]),
  C('giphy', 'Giphy', 'Media', 'GIF search', { type: 'query', name: 'api_key', hint: 'Free key at developers.giphy.com' }, [
    T('search_gifs', 'Search GIFs', 'https://api.giphy.com/v1/gifs/search', { q: { req: 1 } }, { limit: '5' })]),
  C('unsplash', 'Unsplash', 'Media', 'Free photos', { type: 'header', name: 'Authorization', prefix: 'Client-ID ', hint: 'Free Access Key at unsplash.com/developers' }, [
    T('search_photos', 'Search photos', 'https://api.unsplash.com/search/photos', { query: { req: 1 } }, { per_page: '6' })]),
];

try { REG.push(...require('./apiConnectorsExtra.cjs')(T, C, NONE)); } catch (e) { console.error('[connectors] extras not loaded:', e.message); }

const getKey = (u, id) => { const all = read(); const v = (all[u] || {})[id] || (all.local || {})[id]; return v ? dec(v) : null; };
const list = (u) => { const all = read(); const m = Object.assign({}, all.local || {}, all[u] || {}); return REG.map((c) => ({ id: c.id, name: c.name, category: c.category, desc: c.desc, needsKey: c.auth.type !== 'none', hint: c.auth.hint || '', connected: c.auth.type === 'none' || !!m[c.id], tools: c.tools.length })); };
const saveKey = (u, id, key) => { const all = read(); all[u] = all[u] || {}; all[u][id] = enc(String(key).trim()); write(all); };
const removeKey = (u, id) => { const all = read(); if (all[u]) delete all[u][id]; if (all.local) delete all.local[id]; write(all); };

async function runTool(u, id, toolName, args) {
  args = args || {};
  const c = REG.find((x) => x.id === id); if (!c) throw new Error('Unknown connector');
  const t = c.tools.find((x) => x.name === toolName); if (!t) throw new Error('Unknown tool');
  let key = null;
  if (c.auth.type !== 'none') { key = getKey(u, id); if (!key) throw new Error(c.name + ' is not connected'); }
  let url = t.url; const q = new URLSearchParams(t.query);
  for (const [p, m] of Object.entries(t.params)) {
    const v = args[p];
    if (v == null || v === '') { if (m.req) throw new Error('Missing ' + p); continue; }
    if (url.includes('{' + p + '}')) url = url.replace('{' + p + '}', encodeURIComponent(v)); else q.set(m.as || p, String(v));
  }
  const headers = { 'User-Agent': 'StoicApp/1.0' };
  if (c.auth.type === 'query') q.set(c.auth.name, key);
  if (c.auth.type === 'header') headers[c.auth.name] = (c.auth.prefix || '') + key;
  const qs = q.toString();
  const r = await fetch(url + (qs ? (url.includes('?') ? '&' : '?') + qs : ''), { headers, signal: AbortSignal.timeout(15000) });
  const txt = await r.text();
  if (!r.ok) throw new Error(c.name + ' error ' + r.status + ': ' + txt.slice(0, 200));
  return txt.slice(0, 6000);
}

// Tool definitions for the LLM: only the most relevant connected connectors for this message.
const STOP = new Set(['the','and','for','what','whats','how','who','are','you','can','tell','show','get','give','please','about','with','this','that','from','have','has','was','were','does','did','today','now','current','latest','your','like','need','want','know','find','check','just','some','any','all']);
function toolDefs(u, text) {
  const toks = [...new Set((String(text || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter((w) => !STOP.has(w)))];
  if (!toks.length) return [];
  const scored = [];
  for (const c of REG) {
    if (c.auth.type !== 'none' && !getKey(u, c.id)) continue;
    const hay = (c.id + ' ' + c.name + ' ' + c.category + ' ' + c.desc + ' ' + c.tools.map((t) => t.name + ' ' + t.desc).join(' ')).toLowerCase();
    let s = 0;
    for (const w of toks) { const w2 = w.replace(/s$/, ''); if (hay.includes(w) || (w2.length > 2 && hay.includes(w2))) s += (c.id === w || c.name.toLowerCase() === w) ? 5 : 1; }
    if (s) scored.push([s, c]);
  }
  scored.sort((x, y) => y[0] - x[0]);
  const out = [];
  for (const [, c] of scored.slice(0, 4)) {
    for (const t of c.tools) {
      const props = {}; const req = [];
      for (const [p, m] of Object.entries(t.params)) { props[p] = { type: 'string' }; if (m.req) req.push(p); }
      out.push({ type: 'function', function: { name: c.id + '__' + t.name, description: c.name + ': ' + t.desc, parameters: { type: 'object', properties: props, required: req } } });
    }
  }
  return out;
}
const callByName = (u, full, args) => { const [id, ...rest] = full.split('__'); return runTool(u, id, rest.join('__'), args); };

module.exports = { REG, list, saveKey, removeKey, runTool, toolDefs, callByName };