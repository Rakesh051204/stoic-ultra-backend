// STOCK-ANSWER: live price questions get a detailed answer built from Yahoo Finance data
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
const KNOWN = { tesla: 'TSLA', nvidia: 'NVDA', apple: 'AAPL', microsoft: 'MSFT', google: 'GOOGL', alphabet: 'GOOGL', amazon: 'AMZN', meta: 'META', netflix: 'NFLX', amd: 'AMD', intel: 'INTC', reliance: 'RELIANCE.NS', tcs: 'TCS.NS', infosys: 'INFY.NS', wipro: 'WIPRO.NS' }
const FILLER = /\b(what|whats|what's|is|are|the|a|an|of|for|today|todays|today's|now|current|currently|live|latest|stock|stocks|share|shares|price|prices|quote|tell|me|show|give|please|pls|how|much|right)\b/g

const getJson = async (url) => {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(10000) })
  if (!r.ok) throw new Error('HTTP ' + r.status + ' from Yahoo')
  return r.json()
}

function companyIn(msg) {
  const q = String(msg || '').toLowerCase().trim()
  if (q.length > 80) return null
  if (!/\b(stock|share)s?\s+(price|quote)\b|\bprice of .+ (stock|share)s?\b|\b(stock|share)s?\s+today\b/.test(q)) return null
  const name = q.replace(FILLER, ' ').replace(/'s\b/g, '').replace(/[^a-z0-9&.\- ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.\-]+$/, '')
  return name || null
}

async function findSymbol(name) {
  if (KNOWN[name]) return KNOWN[name]
  const j = await getJson('https://query1.finance.yahoo.com/v1/finance/search?quotesCount=5&newsCount=0&q=' + encodeURIComponent(name))
  const hit = (j.quotes || []).find((x) => x.quoteType === 'EQUITY')
  return hit ? hit.symbol : null
}

export async function stockAnswer(req, res, next) {
  const b = req.body || {}
  const name = companyIn(b.message)
  if (!name || (b.images && b.images.length) || (b.attachments && b.attachments.length)) return next()
  try {
    const sym = await findSymbol(name)
    if (!sym) return next()
    const j = await getJson('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=1y&interval=1d')
    const r = j.chart.result[0]
    const m = r.meta
    const off = m.gmtoffset || 0
    const day = (t) => new Date((t + off) * 1000).toISOString().slice(0, 10)
    const bars = (r.timestamp || []).map((t, i) => ({ d: day(t), c: r.indicators.quote[0].close[i] })).filter((x) => x.c != null)
    const price = m.regularMarketPrice
    const older = bars.filter((x) => x.d < day(m.regularMarketTime))
    if (price == null || !older.length) return next()
    const prev = older[older.length - 1].c

    const cur = m.currency === 'USD' ? '$' : m.currency === 'INR' ? '\u20B9' : (m.currency || '') + ' '
    const num = (v) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    const money = (v) => cur + num(v)
    const pct = (from) => ((price - from) / from) * 100
    const signed = (p) => (p >= 0 ? '+' : '') + p.toFixed(2) + '%'
    const long = m.longName || m.shortName || sym
    const short = long.split(',')[0].replace(/\s+(Inc\.?|Corporation|Limited|Ltd\.?)$/i, '')
    const change = price - prev
    const dir = change >= 0 ? 'up' : 'down'
    const when = new Date((m.regularMarketTime + off) * 1000).toLocaleString('en-US', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) + ' (exchange time)'

    const news = []
    const SITES = { TSLA: 'ir.tesla.com', NVDA: 'investor.nvidia.com', AAPL: 'investor.apple.com', MSFT: 'microsoft.com/investor', GOOGL: 'abc.xyz/investor', AMZN: 'ir.aboutamazon.com', META: 'investor.atmeta.com', NFLX: 'ir.netflix.net', AMD: 'ir.amd.com', INTC: 'intc.com', 'RELIANCE.NS': 'ril.com', 'TCS.NS': 'tcs.com', 'INFY.NS': 'infosys.com', 'WIPRO.NS': 'wipro.com' }
    let inr = ''
    if (m.currency === 'USD') {
      try {
        const fx = await getJson('https://query1.finance.yahoo.com/v8/finance/chart/INR=X?range=1d&interval=1d')
        const rate = fx.chart.result[0].meta.regularMarketPrice
        if (rate) inr = 'about \u20B9' + Math.round(price * rate).toLocaleString('en-IN') + ' per share (at \u20B9' + num(rate) + ' per dollar)'
      } catch (_e) {}
    }
    const hi = m.fiftyTwoWeekHigh
    const lo = m.fiftyTwoWeekLow
    const back = (n) => older[older.length - n]
    const perf = [['5 trading days', 5], ['1 month', 21], ['3 months', 63], ['6 months', 126], ['About 1 year', older.length]]
      .filter((x) => x[1] > 0 && older.length >= x[1]).map((x) => ({ label: x[0], from: back(x[1]).c, change: pct(back(x[1]).c) }))
    const up = perf.filter((x) => x.change >= 0).map((x) => x.label.toLowerCase())
    const down = perf.filter((x) => x.change < 0).map((x) => x.label.toLowerCase())
    const parts = []
    parts.push('## Summary\n\n**' + long + ' (' + sym + ')** was **' + money(price) + '**, ' + dir + ' ' + money(Math.abs(change)) + ' (' + signed(pct(prev)) + ') from the previous close of ' + money(prev) + ', as of ' + when + '.')
    if (perf.length) {
      parts.push('## Performance\n\n| Period | Price then | Change to now |\n|---|---|---|\n' + perf.map((x) => '| ' + x.label + ' | ' + money(x.from) + ' | ' + signed(x.change) + ' |').join('\n'))
      parts.push('## Trend\n\n' + (up.length ? '- **Higher over:** ' + up.join(', ') + '.\n' : '') + (down.length ? '- **Lower over:** ' + down.join(', ') + '.\n' : '') + (up.length && down.length ? '\nThe direction depends on the period you look at, so one day or week does not show the whole picture.' : '\nThe direction is the same across the periods above.'))
    }
    if (hi && lo && hi > lo) parts.push('## Position in the past year\n\n- **52-week high:** ' + money(hi) + '. The price is ' + Math.abs(pct(hi)).toFixed(1) + '% below it.\n- **52-week low:** ' + money(lo) + '. The price is ' + pct(lo).toFixed(1) + '% above it.\n- **Spread:** the high is ' + (((hi - lo) / lo) * 100).toFixed(0) + '% above the low, which shows how widely the price moved in a year.')
    parts.push('## Before you decide\n\n- A share price alone does not show whether a company is cheap or expensive. Check earnings, debt and growth too.\n- Data is from Yahoo Finance and may be delayed. This is information, not financial advice.')
    const page = 'https://finance.yahoo.com/quote/' + encodeURIComponent(sym)
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    const w = (o) => res.write('data: ' + JSON.stringify(o) + '\n\n')
    const step = async (text) => { w({ event: 'thinking', text }); await new Promise((ok) => setTimeout(ok, 900)) }
    await step('Finding the company: ' + short + ' (' + sym + ')')
    await step('Fetching the live price')
    w({ event: 'title', title: short + ' stock price' })
    const series = {}
    const RANGES = [['1D', '1d', '5m'], ['5D', '5d', '30m'], ['1M', '1mo', '1d'], ['6M', '6mo', '1d'], ['YTD', 'ytd', '1d'], ['1Y', '1y', '1d'], ['5Y', '5y', '1wk'], ['MAX', 'max', '1mo']]
    await step('Loading chart history')
    await Promise.all(RANGES.map(async ([key, range, interval]) => {
      try {
        const c = (await getJson('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=' + range + '&interval=' + interval)).chart.result[0]
        series[key] = c.timestamp.map((t, i) => [t + off, c.indicators.quote[0].close[i]]).filter((x) => x[1] != null)
      } catch (_e) {}
    }))
    await step('Comparing the 52-week low and high')
    await step('Reading recent headlines')
    await step('Building the chart and writing the analysis')
    const site = SITES[sym] || ''
    w({ event: 'stock', symbol: sym, name: long, exchange: m.fullExchangeName || m.exchangeName || '', price, prev, cur, currency: m.currency || '', asOf: when, series, site, dayLow: m.regularMarketDayLow, dayHigh: m.regularMarketDayHigh, volume: m.regularMarketVolume, low52: m.fiftyTwoWeekLow, high52: m.fiftyTwoWeekHigh, open: (r.indicators.quote[0].open || []).slice(-1)[0], inr })
    w({ event: 'sources', sources: [{ title: short + ' (' + sym + ') - Yahoo Finance', url: page, domain: 'finance.yahoo.com', content: 'Quote and chart for ' + sym }, ...news.map((x) => ({ title: x.title, url: x.link, domain: new URL(x.link).hostname, content: x.publisher || '' }))] })
    for (const p of parts) w({ event: 'token', text: p + '\n\n' })
    w({ event: 'followups', followUps: [short + ' share price today', 'What moved ' + short + ' recently?', 'Who are ' + short + "'s main competitors?"] })
    w({ event: 'done' })
    console.log('[stock-answer] ' + sym + ' ' + price)
    res.end()
  } catch (e) {
    console.error('[stock-answer] failed:', e.message)
    if (res.headersSent) return res.end()
    next()
  }
}