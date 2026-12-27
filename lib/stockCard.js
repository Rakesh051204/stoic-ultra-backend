const H = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept': 'application/json,text/plain,*/*', 'Accept-Language': 'en-US,en;q=0.9' }
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(10000), headers: H }); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + u.slice(0, 70)); return r.json() }
const DOM = { TSLA: 'tesla.com', AAPL: 'apple.com', MSFT: 'microsoft.com', GOOGL: 'google.com', GOOG: 'google.com', AMZN: 'amazon.com', META: 'meta.com', NVDA: 'nvidia.com', NFLX: 'netflix.com', AMD: 'amd.com', INTC: 'intel.com', IBM: 'ibm.com', ORCL: 'oracle.com', DIS: 'disney.com', NKE: 'nike.com', KO: 'coca-cola.com', PEP: 'pepsico.com', WMT: 'walmart.com', V: 'visa.com', MA: 'mastercard.com', JPM: 'jpmorganchase.com', BAC: 'bankofamerica.com', UBER: 'uber.com', ABNB: 'airbnb.com', SPOT: 'spotify.com', PYPL: 'paypal.com', SHOP: 'shopify.com', BABA: 'alibaba.com', TSM: 'tsmc.com', SONY: 'sony.com', INFY: 'infosys.com', 'RELIANCE.NS': 'ril.com', 'TCS.NS': 'tcs.com', 'INFY.NS': 'infosys.com', 'HDFCBANK.NS': 'hdfcbank.com', 'WIPRO.NS': 'wipro.com', 'ITC.NS': 'itcportal.com', 'SBIN.NS': 'sbi.co.in' }
const SYM = { USD: '$', INR: '\u20b9', EUR: '\u20ac', GBP: '\u00a3', JPY: '\u00a5' }
const SKIP = /\b(market|exchange|crash|invest\w*|portfolio|dashboard|build|app|website|code|predict\w*|forecast|ipo|etfs?|penny|options?)\b/i
const STOP = /\b(what|whats|is|are|the|of|an|current|currently|today|todays|now|live|latest|right|me|tell|show|give|check|please|price|prices|stock|stocks|share|shares|quote|worth|value|trading|at|for|how|much|does|do|cost|in|usd|inr|and|chart|graph|ticker|its|it)\b/gi
const RANGES = [['1D', '1d', '5m'], ['5D', '5d', '30m'], ['1M', '1mo', '1d'], ['6M', '6mo', '1d'], ['YTD', 'ytd', '1d'], ['1Y', '1y', '1d'], ['5Y', '5y', '1wk'], ['MAX', 'max', '1mo']]
const cache = new Map()

export function parseQ(q) {
  const s = String(q || '')
  if (!/\b(stock|stocks|shares?|ticker)\b/i.test(s)) return ''
  if (SKIP.test(s)) return ''
  const rest = s.replace(/["'\u201c\u201d\u2018\u2019]/g, ' ').replace(STOP, ' ').replace(/[^A-Za-z0-9&.\- ]+/g, ' ').replace(/\s+/g, ' ').trim()
  const w = rest.split(' ').filter(Boolean)
  return (w.length >= 1 && w.length <= 4) ? w.join(' ') : ''
}
async function chart(sym, range, interval) {
  const j = await get('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=' + range + '&interval=' + interval)
  const r = j && j.chart && j.chart.result && j.chart.result[0]
  if (!r) throw new Error('no chart result')
  const ts = r.timestamp || []
  const cl = ((r.indicators && r.indicators.quote && r.indicators.quote[0]) || {}).close || []
  const pts = []
  for (let i = 0; i < ts.length; i++) if (cl[i] != null) pts.push([ts[i], Math.round(cl[i] * 100) / 100])
  return { meta: r.meta || {}, pts }
}
function thin(p, n) { if (p.length <= n) return p; const o = []; for (let i = 0; i < n; i++) o.push(p[Math.round(i * (p.length - 1) / (n - 1))]); return o }
const f2 = (v) => (v == null || isNaN(v)) ? '-' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fv = (v) => { if (v == null || isNaN(v)) return '-'; if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B'; if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M'; if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K'; return String(v) }
const exName = (m) => { const x = String(m.fullExchangeName || m.exchangeName || ''); if (/nasdaq|NMS|NGM|NCM/i.test(x)) return 'NASDAQ'; if (/nyse|NYQ/i.test(x)) return 'NYSE'; if (/NSE|NSI/i.test(x)) return 'NSE'; if (/BSE|BOM/i.test(x)) return 'BSE'; return x }

async function build(q) {
  const rest = parseQ(q)
  console.log('[stock] step1 parsed name =', JSON.stringify(rest))
  if (!rest) return null
  const sr = await get('https://query2.finance.yahoo.com/v1/finance/search?quotesCount=6&newsCount=0&q=' + encodeURIComponent(rest))
  const hit = ((sr && sr.quotes) || []).find((x) => x.symbol && (x.quoteType === 'EQUITY' || x.quoteType === 'ETF'))
  console.log('[stock] step2 symbol =', hit ? hit.symbol : 'NONE')
  if (!hit) return null
  const res = await Promise.allSettled(RANGES.map((r) => chart(hit.symbol, r[1], r[2])))
  res.forEach((r, i) => { if (r.status === 'rejected') console.log('[stock] range', RANGES[i][0], 'failed:', r.reason && r.reason.message) })
  const ok = res.map((r) => (r.status === 'fulfilled' ? r.value : null))
  const base = ok[2] || ok.find(Boolean)
  console.log('[stock] step3 ranges ok =', ok.filter(Boolean).length)
  if (!base || !base.pts.length) return null
  const m = base.meta
  const d = base.pts
  const price = m.regularMarketPrice != null ? m.regularMarketPrice : d[d.length - 1][1]
  const prev = d.length > 1 ? d[d.length - 2][1] : (m.chartPreviousClose || price)
  const change = price - prev
  const pct = prev ? (change / prev) * 100 : 0
  const ranges = {}
  RANGES.forEach((r, i) => { if (ok[i] && ok[i].pts.length > 1) ranges[r[0]] = thin(ok[i].pts, 90) })
  const cur = m.currency || 'USD'
  const sym = hit.symbol
  const asOf = new Date((m.regularMarketTime || Date.now() / 1000) * 1000).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  return {
    symbol: sym, name: hit.longname || hit.shortname || m.longName || m.shortName || sym, exchange: exName(m), currency: cur, cur: SYM[cur] || '',
    price: Math.round(price * 100) / 100, prev: Math.round(prev * 100) / 100, change: Math.round(change * 100) / 100, pct: Math.round(pct * 100) / 100, asOf,
    domain: DOM[sym] || '', ranges,
    details: [['Symbol', sym], ['Exchange', exName(m)], ['Previous close', f2(prev)], ['Volume', fv(m.regularMarketVolume)], ['Day low', f2(m.regularMarketDayLow)], ['Day high', f2(m.regularMarketDayHigh)], ['52-week low', f2(m.fiftyTwoWeekLow)], ['52-week high', f2(m.fiftyTwoWeekHigh)]],
    source: 'Yahoo Finance',
  }
}
export async function getStock(q) {
  const k = String(q || '').toLowerCase().trim()
  const c = cache.get(k)
  if (c && Date.now() - c.t < 60000 && c.v) return c.v
  let v = null
  try { v = await build(q) } catch (e) { console.error('[stock] FAILED:', e.message) }
  console.log('[stock] result =', v ? (v.symbol + ' ' + v.price) : 'null')
  cache.set(k, { t: Date.now(), v })
  return v
}
export async function stockText(q) {
  const s = await getStock(q)
  if (!s) return null
  const d = Object.fromEntries(s.details)
  return { title: 'Live stock quote: ' + s.symbol, text: 'LIVE STOCK QUOTE (source: Yahoo Finance, fetched just now): ' + s.name + ' (' + s.symbol + ') trades at ' + s.price + ' ' + s.currency + ', change ' + s.change + ' (' + s.pct + '%) versus previous close ' + s.prev + '. 52-week range ' + d['52-week low'] + ' to ' + d['52-week high'] + '. A price card with chart and details table is already shown to the user, so answer in 2 to 4 short lines: state the price and the change, add one line of context about the company, and do not repeat a table. Not financial advice.' }
}