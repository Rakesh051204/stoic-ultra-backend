function kindOf(a) {
  const n = String(a.name || a.originalname || a.filename || '').toLowerCase()
  const t = (String(a.mimetype || '') + ' ' + String(a.mimeType || '') + ' ' + String(a.type || '')).toLowerCase()
  if (t.includes('video') || /\.(mp4|mov|webm|mkv|avi)$/.test(n)) return 'video'
  if (t.includes('audio') || /\.(mp3|wav|m4a|ogg|flac|aac|opus)$/.test(n)) return 'audio'
  if (t.includes('pdf') || n.endsWith('.pdf')) return 'pdf'
  if (/wordprocessingml|msword/.test(t) || /\.docx?$/.test(n)) return 'docx'
  if (t.includes('zip') || /\.(zip|rar|7z|tar|gz)$/.test(n)) return 'zip'
  if (t.includes('image') || /\.(png|jpe?g|webp|gif)$/.test(n)) return 'image'
  return 'file'
}

export function emitAttachmentSteps({ attachments, send }) {
  const list = Array.isArray(attachments) ? attachments : []
  list.forEach((a, i) => {
    const kind = kindOf(a)
    if (kind === 'video') return
    const name = a.name || a.originalname || a.filename || 'file'
    const text = typeof a.textContent === 'string' ? a.textContent.trim() : ''
    let title = 'Reading ' + name
    let detail = ''
    if (kind === 'audio') {
      title = 'Transcribing ' + name
      const words = text ? text.split(/\s+/).length : 0
      detail = words ? 'Transcript ready (' + words + ' words)' : 'No speech could be transcribed'
    } else if (kind === 'zip') {
      title = 'Opening ' + name
      detail = text ? text.length + ' characters read from the archive' : 'Could not read inside the archive'
    } else if (kind === 'image') {
      title = 'Looking at ' + name
      detail = 'Sending it to the vision model'
    } else {
      detail = text ? text.length + ' characters of text extracted' : 'No readable text found'
    }
    send('filestep', { step: { id: 'file-' + i, title, detail, status: 'done', ms: 0 } })
  })
}