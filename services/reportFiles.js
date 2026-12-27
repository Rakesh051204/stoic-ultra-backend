import ExcelJS from 'exceljs'
import PDFDocument from 'pdfkit'
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ExternalHyperlink, PageOrientation } from 'docx'

const ascii = (s = '') => String(s).replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim()

export async function toXlsx(r) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Jobs')
  ws.columns = [
    { header: '#', key: 'n', width: 5 }, { header: 'Company', key: 'company', width: 24 },
    { header: 'Role (click to apply)', key: 'title', width: 50 }, { header: 'Location', key: 'location', width: 30 },
    { header: 'Source', key: 'source', width: 22 }, { header: 'Posted', key: 'posted', width: 12 },
    { header: 'Apply link', key: 'url', width: 60 },
  ]
  ws.getRow(1).font = { bold: true }
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  r.rows.forEach((x) => {
    const row = ws.addRow({ n: x.n, company: x.company, title: { text: x.title, hyperlink: x.url }, location: x.location, source: x.source, posted: x.posted, url: x.url })
    row.getCell('title').font = { color: { argb: 'FF0563C1' }, underline: true }
  })
  ws.autoFilter = 'A1:G' + (r.rows.length + 1)
  return Buffer.from(await wb.xlsx.writeBuffer())
}

const txt = (t, o = {}) => new TextRun({ text: String(t == null ? '' : t), size: 18, ...o })
const link = (t, url) => new ExternalHyperlink({ link: url, children: [new TextRun({ text: String(t), size: 18, color: '0563C1', underline: {} })] })
const cell = (children) => new TableCell({ children: [new Paragraph({ children })] })

export async function toDocx(r) {
  const head = ['#', 'Company', 'Role (apply link)', 'Location', 'Source', 'Posted']
  const rows = [new TableRow({ tableHeader: true, children: head.map((h) => cell([txt(h, { bold: true })])) })]
  r.rows.forEach((x) => rows.push(new TableRow({ children: [cell([txt(x.n)]), cell([txt(x.company)]), cell([link(x.title, x.url)]), cell([txt(x.location)]), cell([txt(x.source)]), cell([txt(x.posted)])] })))
  const doc = new Document({
    sections: [{
      properties: { page: { size: { orientation: PageOrientation.LANDSCAPE } } },
      children: [
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: r.title })] }),
        new Paragraph({ children: [new TextRun({ text: 'Search checked: ' + r.checkedAt + '  |  Rows in this report: ' + r.rows.length, bold: true })] }),
        new Paragraph({ children: [new TextRun({ text: r.note, italics: true })], spacing: { before: 120, after: 120 } }),
        new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: 'Summary' })] }),
        new Paragraph({ children: [new TextRun({ text: r.summary })], spacing: { after: 200 } }),
        new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }),
      ],
    }],
  })
  return Packer.toBuffer(doc)
}

export function toPdf(r) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4', bufferPages: true })
    const bufs = []
    doc.on('data', (b) => bufs.push(b))
    doc.on('end', () => resolve(Buffer.concat(bufs)))
    doc.on('error', reject)
    const W = doc.page.width - 80
    doc.rect(0, 0, doc.page.width, 92).fill('#0f172a')
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(18).text(ascii(r.title), 40, 28, { width: W, height: 24, ellipsis: true })
    doc.fillColor('#94a3b8').font('Helvetica').fontSize(9).text('Checked ' + ascii(r.checkedAt) + '   |   ' + r.rows.length + ' roles', 40, 62, { width: W })
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(12).text('Summary', 40, 110)
    doc.moveDown(0.3).fillColor('#334155').font('Helvetica').fontSize(9.5).text(ascii(r.summary), { width: W })
    const ny = doc.y + 8
    doc.font('Helvetica-Oblique').fontSize(8.5)
    const nh = doc.heightOfString(ascii(r.note), { width: W - 14 })
    doc.rect(40, ny, 3, nh).fill('#f59e0b')
    doc.fillColor('#64748b').text(ascii(r.note), 52, ny, { width: W - 14 })
    doc.y = ny + nh + 16
    r.rows.forEach((x) => {
      if (doc.y > 735) doc.addPage()
      const y = doc.y
      doc.roundedRect(40, y, W, 58, 6).fill('#f8fafc')
      doc.fillColor('#94a3b8').font('Helvetica-Bold').fontSize(10).text(String(x.n), 50, y + 10, { width: 24 })
      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10.5).text(ascii(x.company), 78, y + 9, { width: W - 150, height: 13, ellipsis: true })
      doc.fillColor('#1d4ed8').font('Helvetica').fontSize(10).text(ascii(x.title), 78, y + 24, { width: W - 150, height: 13, ellipsis: true, link: x.url, underline: true })
      doc.fillColor('#64748b').font('Helvetica').fontSize(8.5).text(ascii(x.location) + '  |  ' + ascii(x.source) + '  |  ' + ascii(x.posted), 78, y + 40, { width: W - 150, height: 11, ellipsis: true, underline: false })
      if (x.match != null) {
        const col = x.match >= 75 ? '#16a34a' : x.match >= 55 ? '#d97706' : '#64748b'
        doc.roundedRect(W + 40 - 70, y + 10, 62, 18, 9).fill(col)
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5).text(x.match + '% match', W + 40 - 70, y + 15, { width: 62, align: 'center' })
      }
      doc.y = y + 66
    })
    const range = doc.bufferedPageRange()
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i)
      doc.page.margins.bottom = 0
      doc.fillColor('#94a3b8').font('Helvetica').fontSize(8).text('Page ' + (i + 1) + ' of ' + range.count + '   |   Generated by Stoic', 40, doc.page.height - 28, { width: W, align: 'center' })
    }
    doc.end()
  })
}