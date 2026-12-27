import { chromium } from 'playwright'
import { isJunk } from './junkFilter.js'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
const BLOCKED = /just a moment|security verification|verify you are (a )?human|are you a robot|attention required|access denied|captcha|checking your browser|enable javascript and cookies|performing security/i
let browser = null
async function getBrowser() {
  if (!browser || !browser.isConnected()) browser = await chromium.launch({ headless: true })
  return browser
}
export async function closeBrowser() { try { if (browser) await browser.close() } catch (e) {} browser = null }

export async function snapPage(url, opts = {}) {
  if (!/^https?:/i.test(String(url)) || isJunk(url)) return null
  const shots = opts.shots || 2
  const budget = opts.budget || (shots > 1 ? 16000 : 8500)
  const t0 = Date.now()
  const left = () => budget - (Date.now() - t0)
  const cap = (ms) => Math.max(250, Math.min(ms, left()))
  const ctx = await (await getBrowser()).newContext({ viewport: { width: 1280, height: 800 }, userAgent: UA })
  const page = await ctx.newPage()
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: cap(opts.timeout || 12000) })
    try { await page.waitForLoadState('load', { timeout: cap(3000) }) } catch (e) {}
    try { await page.waitForLoadState('networkidle', { timeout: cap(1500) }) } catch (e) {}
    try { await page.waitForFunction(() => { const b = document.body; return !!b && (b.innerText || '').trim().length > 200 }, null, { timeout: cap(2500) }) } catch (e) {}
    await page.waitForTimeout(500)
    const info = await page.evaluate(() => {
      const css = (el) => (el ? getComputedStyle(el) : null)
      const fam = (s) => (s ? String(s.fontFamily).split(',')[0].replace(/["']/g, '').trim() : '')
      const hex = (c) => {
        const m = String(c).match(/[\d.]+/g)
        if (!m || m.length < 3) return ''
        if (m.length > 3 && +m[3] === 0) return ''
        return '#' + m.slice(0, 3).map((x) => Math.round(+x).toString(16).padStart(2, '0')).join('')
      }
      const body = css(document.body)
      const h = document.querySelector('h1') || document.querySelector('h2')
      const btn = document.querySelector('button, .btn, a[class*=button], a[class*=btn]')
      const raw = [body && body.backgroundColor, body && body.color, h && css(h).color, btn && css(btn).backgroundColor, btn && css(btn).color]
      const colors = raw.map(hex).filter((c, i, a) => c && a.indexOf(c) === i)
      const fonts = [fam(body), fam(css(h))].filter((f, i, a) => f && a.indexOf(f) === i)
      const md = document.querySelector('meta[name=description]')
      const heads = Array.from(document.querySelectorAll('h1,h2')).slice(0, 5).map((x) => (x.innerText || '').trim().slice(0, 80)).filter(Boolean)
      const root = document.querySelector('article, main, [role=main]') || document.body
      const text = ((root && root.innerText) || '').replace(/\s+/g, ' ').trim().slice(0, 700)
      return { desc: md ? (md.getAttribute('content') || '').slice(0, 140) : '', heads: heads, colors: colors, fonts: fonts, text: text }
    })
    const title = await page.title()
    const blocked = BLOCKED.test(title + ' ' + String(info.text || '').slice(0, 400))
    const frames = []
    if (!blocked) {
      for (let i = 0; i < shots; i++) {
        if (i > 0 && left() < 700) break
        try { await page.evaluate(() => (document.fonts && document.fonts.ready) || null) } catch (e) {}
        const buf = await page.screenshot({ type: 'jpeg', quality: 45, timeout: 5000 })
        frames.push('data:image/jpeg;base64,' + buf.toString('base64'))
        if (i < shots - 1) {
          try { await page.evaluate(() => window.scrollBy(0, 600)) } catch (e) {}
          await page.waitForTimeout(450)
        }
      }
    }
    return { url: page.url(), title: title, desc: info.desc, heads: info.heads, colors: info.colors, fonts: info.fonts, text: blocked ? '' : info.text, blocked: blocked, frames: frames }
  } catch (e) {
    console.log('[liveBrowser] ' + url + ' failed: ' + e.message)
    return null
  } finally {
    try { await ctx.close() } catch (e) {}
  }
}