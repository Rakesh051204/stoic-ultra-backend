import { chromium } from 'playwright'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isJunk } from './junkFilter.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const PROFILE = path.join(HERE, '..', 'browser-profile')
export const APPS = {
  gmail: 'https://mail.google.com',
  drive: 'https://drive.google.com',
  calendar: 'https://calendar.google.com',
  github: 'https://github.com',
  notion: 'https://www.notion.so',
  slack: 'https://app.slack.com'
}

let ctx = null
let starting = null

export async function launch(headless) {
  const base = {
    headless: headless,
    viewport: { width: 1280, height: 800 },
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--disable-blink-features=AutomationControlled']
  }
  try {
    return await chromium.launchPersistentContext(PROFILE, Object.assign({ channel: 'chrome' }, base))
  } catch (e) {
    console.log('[live] real Chrome not found, using Chromium: ' + String(e.message).slice(0, 80))
    return await chromium.launchPersistentContext(PROFILE, base)
  }
}

async function getCtx() {
  if (ctx) return ctx
  if (starting) return starting
  starting = launch(process.env.STOIC_BROWSER_HEADLESS === '1').then((c) => {
    ctx = c
    c.on('close', () => { ctx = null })
    return c
  })
  try { return await starting } finally { starting = null }
}

export async function closeLive() { try { if (ctx) await ctx.close() } catch (e) {} ctx = null }

export async function visit(url, opts) {
  const o = opts || {}
  if (!/^https?:/i.test(String(url)) || isJunk(url)) return null
  let page = null
  let timer = null
  let last = ''
  try {
    const c = await getCtx()
    page = await c.newPage()
    const emit = async () => {
      try {
        const buf = await page.screenshot({ type: 'jpeg', quality: 38 })
        last = 'data:image/jpeg;base64,' + buf.toString('base64')
        if (o.onFrame) o.onFrame(last, page.url())
      } catch (e) {}
    }
    timer = setInterval(emit, 900)
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 14000 })
    await page.waitForTimeout(1000)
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
      return { desc: md ? (md.getAttribute('content') || '').slice(0, 140) : '', heads: heads, colors: colors, fonts: fonts }
    })
    const scrolls = o.scrolls == null ? 3 : o.scrolls
    for (let i = 0; i < scrolls; i++) {
      await page.mouse.wheel(0, 600)
      await page.waitForTimeout(900)
    }
    await emit()
    return { url: page.url(), title: await page.title(), desc: info.desc, heads: info.heads, colors: info.colors, fonts: info.fonts, frame: last }
  } catch (e) {
    console.log('[live] ' + url + ' failed: ' + String(e.message).slice(0, 100))
    return null
  } finally {
    if (timer) clearInterval(timer)
    try { if (page) await page.close() } catch (e) {}
  }
}