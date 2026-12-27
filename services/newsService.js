// services/newsService.js - fetches fresh news articles + photos + videos from SearXNG for "today's news" style questions
import axios from 'axios';
import { searchVideos } from './videoService.js';

const SEARXNG_URL = process.env.SEARXNG_URL || 'http://localhost:8080';
const NEWS_RE = /\b(news|headlines|breaking|what'?s happening|whats happening|happening (today|now|in))\b/i;
const NOT_NEWS_RE = /\b(build|create|make|write|code|design|develop|generate)\b/i;
const BAD = /porn|xxx|xvideos|xnxx|redtube|onlyfans|hentai|escort|casino|betting/i;

export function wantsNews(message) {
  const m = String(message || '');
  return m.length < 200 && NEWS_RE.test(m) && !NOT_NEWS_RE.test(m);
}

async function searx(q, categories, timeRange) {
  const params = { q, format: 'json', safesearch: 2, categories, language: 'en' };
  if (timeRange) params.time_range = timeRange;
  const { data } = await axios.get(SEARXNG_URL + '/search', { params, timeout: 9000 });
  return Array.isArray(data && data.results) ? data.results : [];
}

function host(u) {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
}

export async function getNews(message) {
  const q = String(message || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  let raw = [];
  try { raw = await searx(q, 'news', 'day'); } catch (e) { raw = []; }
  if (raw.length < 4) { try { raw = raw.concat(await searx(q, 'news', 'week')); } catch (e) { /* ignore */ } }
  if (!raw.length) { try { raw = await searx(q, 'news'); } catch (e) { raw = []; } }

  const perHost = {};
  const seen = new Set();
  const articles = [];
  for (const r of raw) {
    if (!r || !r.url || !r.title || seen.has(r.url) || BAD.test(r.url + ' ' + r.title)) continue;
    const h = host(r.url);
    perHost[h] = (perHost[h] || 0) + 1;
    if (perHost[h] > 2) continue;
    seen.add(r.url);
    articles.push({
      kind: 'article',
      title: String(r.title).trim(),
      url: r.url,
      source: h,
      thumbnail: r.thumbnail || r.img_src || '',
      published: r.publishedDate || '',
      snippet: String(r.content || '').slice(0, 160)
    });
    if (articles.length >= 9) break;
  }

  let photos = [];
  try {
    const imgs = await searx(q, 'images');
    photos = imgs
      .filter((r) => r && (r.img_src || r.thumbnail_src) && !BAD.test(String(r.url || '') + ' ' + String(r.title || '')))
      .slice(0, 8)
      .map((r) => ({ kind: 'photo', thumbnail: r.thumbnail_src || r.img_src, image: r.img_src || r.thumbnail_src, url: r.url || r.img_src, title: String(r.title || '').trim(), source: host(r.url || '') }));
  } catch (e) { photos = []; }

  let videos = [];
  try { videos = (await searchVideos(q, 4)) || []; } catch (e) { videos = []; }
  videos = videos.map((v) => ({ ...v, kind: 'video' }));

  return articles.concat(photos, videos);
}