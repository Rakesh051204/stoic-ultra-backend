// Live data for questions that need a real number, not web pages. Returns {title, text} or null.
const WX = { 0: 'Clear sky', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 80: 'Rain showers', 81: 'Rain showers', 82: 'Violent rain showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail' }
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'StoicApp/1.0' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() }

async function weather(q) {
  if (!/\b(weather|temperature|forecast|rain(ing)?|humidity|hot|cold)\b/i.test(q)) return null
  const m = q.replace(/[?!.'"`]+/g, ' ').match(/\b(?:in|at|for|of|near)\s+([a-zA-Z][a-zA-Z\s\-]{1,40}?)(?:\s+(?:today|now|tomorrow|tonight|right now|please|currently))?\s*$/i)
  const place = m && m[1].trim()
  if (!place) return null
  const g = await get('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(place))
  const loc = g.results && g.results[0]
  if (!loc) return null
  const w = await get('https://api.open-meteo.com/v1/forecast?latitude=' + loc.latitude + '&longitude=' + loc.longitude + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3')
  const c = w.current, d = w.daily
  const days = d.time.map((t, i) => t + ': ' + d.temperature_2m_min[i] + ' to ' + d.temperature_2m_max[i] + ' C, rain chance ' + d.precipitation_probability_max[i] + '%').join('; ')
  return { title: 'Live weather: ' + loc.name, text: 'LIVE WEATHER DATA for ' + loc.name + ', ' + (loc.country || '') + ' (source: Open-Meteo, fetched just now). Now: ' + c.temperature_2m + ' C, feels like ' + c.apparent_temperature + ' C, ' + (WX[c.weather_code] || 'unknown conditions') + ', humidity ' + c.relative_humidity_2m + '%, wind ' + c.wind_speed_10m + ' km/h, precipitation ' + c.precipitation + ' mm. Next 3 days (min to max): ' + days + '.' }
}

const COINS = { bitcoin: 'bitcoin', btc: 'bitcoin', ethereum: 'ethereum', eth: 'ethereum', solana: 'solana', sol: 'solana', dogecoin: 'dogecoin', doge: 'dogecoin', xrp: 'ripple', ripple: 'ripple', bnb: 'binancecoin', cardano: 'cardano', litecoin: 'litecoin' }
async function crypto(q) {
  if (!/\b(price|worth|cost|rate|value|trading)\b/i.test(q)) return null
  const w = (q.toLowerCase().match(/[a-z]+/g) || []).find((x) => COINS[x])
  if (!w) return null
  const id = COINS[w]
  const j = await get('https://api.coingecko.com/api/v3/simple/price?ids=' + id + '&vs_currencies=usd,inr&include_24hr_change=true')
  const p = j[id]
  if (!p) return null
  return { title: 'Live price: ' + id, text: 'LIVE CRYPTO PRICE (source: CoinGecko, fetched just now): ' + id + ' = $' + p.usd + ' USD and Rs ' + p.inr + ' INR; 24h change ' + (p.usd_24h_change != null ? p.usd_24h_change.toFixed(2) : 'n/a') + '%.' }
}

async function currency(q) {
  const m = q.toUpperCase().match(/(\d+(?:\.\d+)?)?\s*\b(USD|INR|EUR|GBP|JPY|AUD|CAD|AED|SGD|CHF|CNY)\b\s*(?:TO|IN|INTO)\s*\b(USD|INR|EUR|GBP|JPY|AUD|CAD|AED|SGD|CHF|CNY)\b/)
  if (!m) return null
  const amt = m[1] ? Number(m[1]) : 1
  const j = await get('https://api.frankfurter.dev/v1/latest?base=' + m[2] + '&symbols=' + m[3])
  const rate = j.rates && j.rates[m[3]]
  if (!rate) return null
  return { title: 'Live exchange rate', text: 'LIVE EXCHANGE RATE (source: Frankfurter/ECB, date ' + j.date + '): 1 ' + m[2] + ' = ' + rate + ' ' + m[3] + '; ' + amt + ' ' + m[2] + ' = ' + (amt * rate).toFixed(2) + ' ' + m[3] + '.' }
}

import { stockText } from './stockCard.js'
async function stock(q) { return stockText(q) }

export async function liveContext(q) {
  const s = String(q || '')
  for (const fn of [weather, crypto, currency, stock]) {
    try { const r = await fn(s); if (r) return r } catch (e) { /* fall through to normal search */ }
  }
  return null
}