// ANSWER-STYLE: asks the main answer model for longer, neatly structured replies
import Groq from 'groq-sdk'

const STYLE = `
Writing style for normal explanations: start with a direct 1-2 sentence answer. Then give useful detail under short "##" headings, with short paragraphs, bullet lists, and a table when comparing things. Aim for 250-450 words. Keep greetings, small talk and simple one-fact questions short. If the instructions above ask for code, JSON or another fixed format, follow that format instead.
LINK REQUESTS: when the user asks for a link, website or download, write a 1-2 sentence direct answer, then a short "##" heading, then a bullet list. Each bullet: a bold label, then a named markdown link such as [developer.android.com](URL), never a bare URL, then a short note. Official site first. End with a one-line tip. Never invent a URL. Do not give links to pirated streaming apps, mirrors or cracked software; say so briefly and offer legal options.`

const proto = Object.getPrototypeOf(new Groq({ apiKey: 'style-patch' }).chat.completions)
const original = proto.create

proto.create = function (params, ...rest) {
  if (params && params.stream && /120b/.test(params.model || '') && Array.isArray(params.messages)) {
    const i = params.messages.findIndex((m) => m.role === 'system' && typeof m.content === 'string')
    if (i >= 0 && !/\bJSON\b|```plan/.test(params.messages[i].content)) {
      const messages = params.messages.slice()
      messages[i] = { ...messages[i], content: messages[i].content + '\n' + STYLE }
      params = { ...params, messages }
    }
  }
  return original.call(this, params, ...rest)
}