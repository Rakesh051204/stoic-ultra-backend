const UA = { 'User-Agent': 'StoicUltra/1.0', Accept: 'application/json' }
const FENCE = String.fromCharCode(96).repeat(3)
const BOOK = /\b(books?|novels?)\b/i
const REC = /\b(recommend|suggest|suggestions?|best|top|good|great|worth reading|should i read|what to read|which)\b/i
const BLOCK = /\b(write|writing|make|create|generate|build|draft|summar|pdf|chapter|essay|plot of|audiobook)/i
const FILLER = /\b(please|can you|could you|recommend|suggest|suggestions?|me|a|an|the|some|good|great|best|top|books?|novels?|about|on|for|to read|i want|i need|give|show|tell|what|which|should|read|is|are|worth|any)\b/gi

export function isBookRequest(m) {
  const t = String(m || '')
  return t.length < 220 && BOOK.test(t) && REC.test(t) && !BLOCK.test(t)
}

export async function handleBookList({ message, send }) {
  if (!isBookRequest(message)) return false
  const topic = String(message).replace(FILLER, ' ').replace(/[^\w\s&'-]/g, ' ').replace(/\s+/g, ' ').trim() || 'bestseller'
  send('thinking', { text: 'Searching: best books on ' + topic })
  let j = null
  try {
    const u = 'https://www.googleapis.com/books/v1/volumes?q=' + encodeURIComponent(topic) + '&printType=books&orderBy=relevance&maxResults=20&country=IN&langRestrict=en'
    const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(9000) })
    if (r.ok) j = await r.json()
  } catch (e) { console.error('[books] fetch failed:', e.message) }
  const items = ((j && j.items) || []).map((v) => {
    const i = v.volumeInfo || {}, s = v.saleInfo || {}
    const cover = ((i.imageLinks || {}).thumbnail || '').replace('http://', 'https://')
    const lp = s.retailPrice || s.listPrice || null
    return { title: i.title || '', author: (i.authors || []).slice(0, 2).join(', '), rating: i.averageRating || 0, ratings: i.ratingsCount || 0, price: lp && lp.amount ? lp.amount : 0, currency: lp && lp.currencyCode ? lp.currencyCode : '', cover, desc: String(i.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200), link: i.infoLink || '', buy: s.buyLink || '' }
  }).filter((b) => b.title && b.cover)
  const seen = new Set()
  const books = items.filter((b) => { const k = b.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true }).sort((a, b) => (b.ratings - a.ratings) || (b.rating - a.rating)).slice(0, 6)
  if (!books.length) {
    send('token', { text: 'I could not get a confirmed book list for "' + topic + '" right now, so I will not guess titles. Please try again in a minute.' })
    return true
  }
  send('thinking', { text: 'Found ' + books.length + ' books on Google Books', sources: [{ title: 'Google Books: ' + topic, url: 'https://www.google.com/books?q=' + encodeURIComponent(topic), domain: 'google.com', snippet: books.length + ' books with covers and ratings' }] })
  send('token', { text: 'Here are ' + books.length + ' books worth reading on ' + topic + '.\n\n' + FENCE + 'books\n' + JSON.stringify({ topic, books }) + '\n' + FENCE + '\n' })
  console.log('[books] ok', topic, books.length)
  return true
}