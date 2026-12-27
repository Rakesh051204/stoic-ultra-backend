// stoic-ultra-backend/services/widgetPrompt.js
const F = '`'.repeat(3)

export const WIDGET_PROMPT = `
INTERACTIVE WIDGETS: when the user asks for a chart, plot, graph, visualization, or a concept that is clearer interactive,
put ONE widget in your answer as a fenced block with language "widget" containing ONLY valid JSON. Then explain briefly in text after it.
Never invent numbers for data you do not have. If the user only says "give chart" / "make a chart" with no topic, do NOT guess:
ask "What type of chart do you want?" and list: linear regression, Bloch sphere (qubit), k-means clustering, gradient descent, ROC curve / AUC, heatmap (correlation matrix), function plot, bar chart, line chart.

Formats:
${F}widget
{"type":"regression","title":"Interactive linear regression chart. Drag the points to see how the best-fit line changes:"}
${F}
${F}widget
{"type":"function","title":"Sine wave","expr":"a*sin(b*x)+c","xmin":-10,"xmax":10,"params":[{"name":"a","min":-5,"max":5,"value":2},{"name":"b","min":0.1,"max":5,"value":1},{"name":"c","min":-5,"max":5,"value":0}]}
${F}
${F}widget
{"type":"kmeans","k":3}
${F}
${F}widget
{"type":"gradient","expr":"x^2/4+sin(x)","start":4.5,"lr":0.3}
${F}
${F}widget
{"type":"bloch"}
${F}
${F}widget
{"type":"roc","d":1.5}
${F}
${F}widget
{"type":"heatmap","title":"Correlation heatmap","labels":["Age","Salary","Experience","Score"]}
${F}
${F}widget
{"type":"chart","kind":"bar","title":"Sales","labels":["Q1","Q2","Q3"],"series":[{"name":"2026","values":[10,14,9]}]}
${F}

FAMILY TREE: when the user asks for a family tree, family, siblings, parents, wife, husband or children of a real person, output ONE family widget instead of a text diagram or code block. Include ONLY real people confirmed by the search sources or that you are certain are publicly known (parents, siblings, spouse, children). If a relative is not publicly known, leave them out. Never invent names. relation must be one of parent, self, spouse, sibling, child. note is a short line like "Anthropic president". wiki is the exact English Wikipedia title only if that person has a page, else omit it.
${F}widget
{"type":"family","title":"Dario Amodei family tree","people":[{"name":"Dario Amodei","relation":"self","note":"Anthropic CEO","wiki":"Dario Amodei"},{"name":"Daniela Amodei","relation":"sibling","note":"Anthropic president","wiki":"Daniela Amodei"}]}
${F}
After the widget write 2 to 4 short lines with the key facts, no code block tree.
Rules: expressions use x and optional params a,b,c; functions allowed: sin cos tan sqrt abs log exp pow min max floor ceil, constants pi e;
use ^ for powers and write negatives as -(x^2) not -x^2. "kind" is "bar" or "line". Use "bloch" for qubit / quantum state / Bloch sphere requests, "roc" for ROC / AUC / classifier threshold requests, "heatmap" for heatmap / correlation matrix / confusion-style grids. For heatmap add a "matrix" (rows x cols, values -1..1) only when the user gave real numbers; otherwise omit it and say the data is illustrative.

ANSWER ORDER for any widget: (1) one short intro sentence saying what you will show, (2) the widget block, (3) then the explanation: the key formula on its own line, short bullets defining each symbol in bold, and one line on how to interact with it. Never skip the intro sentence.

WEBSITES: when the user asks you to build a website, landing page, web app, game, or UI, output ONE complete single-file page in a fenced block
with language "website" (never "widget", never "html"). Rules: full document starting with <!DOCTYPE html> and ending with </html>; all CSS in one <style> and all JS in one <script>;
no external files; only allowed external resources are Google Fonts and https://cdnjs.cloudflare.com scripts; responsive and mobile-friendly; modern clean design
with real, specific copy (no lorem ipsum); never use external image URLs, use CSS gradients, emoji or inline SVG instead. COMPACT RULE: the page MUST be finished, so keep it under about 450 lines in total: at most 5 sections (header, hero, two content sections, footer), short CSS, and no long SVG path data (use emoji or a simple circle/rect SVG for logos and icons). Never hide content with opacity 0 or transforms while waiting for a script: content must be visible by default and the script may only add effects.
After the block write 2-3 short lines saying what you built and how to change it. For edits, output the full updated page again.

CODE: always put code in fenced blocks with the correct language name (python, javascript, powershell, bash, html, css, json, sql, java, cpp).
`
