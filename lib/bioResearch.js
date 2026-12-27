const UA = { 'User-Agent': 'StoicBio/1.0 (research assistant)' }
export const BIO_RE = /^\s*biology research\s*:?\s*/i
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const enc = encodeURIComponent
const EU = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils'

async function get(url, asText = false, ms = 14000) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), ms)
  try {
    const r = await fetch(url, { signal: c.signal, headers: UA })
    if (!r.ok) return null
    return asText ? await r.text() : await r.json()
  } catch (e) { return null } finally { clearTimeout(t) }
}

async function llm(messages, json = false, maxTokens = 2600) {
  const key = process.env.GROQ_API_KEY
  const models = [process.env.BIO_MODEL, 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'llama-3.1-8b-instant'].filter(Boolean)
  for (const model of models) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: maxTokens, ...(json ? { response_format: { type: 'json_object' } } : {}) }),
      })
      const d = await r.json()
      const t = d?.choices?.[0]?.message?.content
      if (r.ok && t) return t
      console.error('[bio] model', model, 'failed:', d?.error?.message || r.status)
    } catch (e) { console.error('[bio] llm error', e.message) }
  }
  return ''
}

async function pubmed(term) {
  if (!term) return { items: [], text: '' }
  const s = await get(`${EU}/esearch.fcgi?db=pubmed&retmode=json&retmax=8&sort=relevance&term=${enc(term + ' AND hasabstract')}`)
  const ids = s?.esearchresult?.idlist || []
  if (!ids.length) return { items: [], text: '' }
  const [sum, abs] = await Promise.all([
    get(`${EU}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`),
    get(`${EU}/efetch.fcgi?db=pubmed&rettype=abstract&retmode=text&id=${ids.join(',')}`, true),
  ])
  const items = ids.map((id) => {
    const r = sum?.result?.[id]
    return { id, title: r?.title || ('PubMed ' + id), journal: r?.source || '', year: String(r?.pubdate || '').slice(0, 4) }
  })
  return { items, text: String(abs || '').slice(0, 7000) }
}

async function uniprot(q) {
  if (!q) return []
  const d = await get(`https://rest.uniprot.org/uniprotkb/search?query=${enc(q)}&format=json&size=3`)
  return (d?.results || []).map((p) => {
    const fn = (p.comments || []).find((c) => c.commentType === 'FUNCTION')
    return {
      acc: p.primaryAccession,
      name: p.proteinDescription?.recommendedName?.fullName?.value || p.uniProtkbId,
      gene: p.genes?.[0]?.geneName?.value || '',
      organism: p.organism?.scientificName || '',
      fn: (fn?.texts?.[0]?.value || '').slice(0, 400),
    }
  })
}

async function trials(q) {
  if (!q) return []
  const d = await get(`https://clinicaltrials.gov/api/v2/studies?query.term=${enc(q)}&pageSize=5&format=json`)
  return (d?.studies || []).map((s) => {
    const p = s.protocolSection || {}
    return { id: p.identificationModule?.nctId, title: p.identificationModule?.briefTitle, status: p.statusModule?.overallStatus, phase: (p.designModule?.phases || []).join('/') }
  }).filter((x) => x.id)
}

async function chembl(q) {
  if (!q) return []
  const d = await get(`https://www.ebi.ac.uk/chembl/api/data/molecule/search.json?q=${enc(q)}&limit=3`)
  return (d?.molecules || []).map((m) => ({ id: m.molecule_chembl_id, name: m.pref_name || m.molecule_chembl_id, phase: m.max_phase }))
}

async function species(q) {
  if (!q) return []
  const d = await get(`https://api.gbif.org/v1/species/search?q=${enc(q)}&limit=3`)
  return (d?.results || []).map((s) => ({ key: s.key, name: s.scientificName, kingdom: s.kingdom, family: s.family }))
}

const PLAN = 'You plan biology literature searches. Return JSON only with keys "pubmed" (a PubMed search query with the key scientific terms), "protein" (one protein or gene name to look up in UniProt, or empty), "drug" (one drug or compound name, or empty), "condition" (a disease or condition for clinical trial search, or empty), "organism" (a species name if the question is about a specific animal, plant or microbe, or empty). Use empty strings when not relevant.'

const ANSWER = 'You are the biology research assistant inside Stoic. Use the EVIDENCE block as your primary source and cite papers inline as [PMID 123456], only with PMIDs that appear in the evidence. Never invent papers, numbers, trial ids or citations. If the evidence is thin or missing, say so plainly. Label anything that is your own inference as "Hypothesis". Use exactly these markdown headings: "## Short answer", "## What the evidence shows", "## Key genes, proteins and drugs", "## Clinical trials" (skip if none), "## What is still unknown", "## Experiments that could test this". Be precise and plain, no filler. For medical topics add one closing line that this is research information, not medical advice.'

export async function handleBioResearch({ message, send }) {
  if (!BIO_RE.test(message || '')) return false
  const q = message.replace(BIO_RE, '').trim()
  if (q.length < 3) {
    send('token', { text: 'Tell me what to research, for example: "Biology research: how does CRISPR base editing work and where does it fail?"' })
    return true
  }
  send('thinking', { text: 'Planning the research' })
  let plan = {}
  try { plan = JSON.parse((await llm([{ role: 'system', content: PLAN }, { role: 'user', content: q }], true, 400)) || '{}') } catch (e) { plan = {} }

  send('thinking', { text: 'Searching PubMed, UniProt, ClinicalTrials and ChEMBL' })
  const [pub, prot, tri, drug, sp] = await Promise.all([
    pubmed(plan.pubmed || q), uniprot(plan.protein), trials(plan.condition), chembl(plan.drug), species(plan.organism),
  ])

  let ev = ''
  if (pub.text) ev += 'PAPERS (PubMed abstracts):\n' + pub.text + '\n\n'
  if (prot.length) ev += 'PROTEINS (UniProt):\n' + prot.map((p) => `- ${p.name} (${p.gene}, ${p.organism}, ${p.acc}): ${p.fn}`).join('\n') + '\n\n'
  if (tri.length) ev += 'CLINICAL TRIALS:\n' + tri.map((t) => `- ${t.id}: ${t.title} [${t.status}${t.phase ? ', ' + t.phase : ''}]`).join('\n') + '\n\n'
  if (drug.length) ev += 'COMPOUNDS (ChEMBL):\n' + drug.map((d) => `- ${d.name} (${d.id}, max phase ${d.phase ?? 'n/a'})`).join('\n') + '\n\n'
  if (sp.length) ev += 'SPECIES (GBIF):\n' + sp.map((s) => `- ${s.name} (${s.kingdom || ''}, ${s.family || ''})`).join('\n') + '\n\n'
  if (!ev) ev = 'No database results came back. Answer from general knowledge and say clearly that no live sources were found.'

  send('thinking', { text: 'Writing the research report' })
  let ans = await llm([{ role: 'system', content: ANSWER }, { role: 'user', content: 'QUESTION: ' + q + '\n\nEVIDENCE:\n' + ev.slice(0, 10000) }])
  if (!ans) ans = 'I could not write the report right now. Please try again in a moment.'

  const src = []
  pub.items.forEach((p) => src.push(`- [PMID ${p.id}](https://pubmed.ncbi.nlm.nih.gov/${p.id}/) ${p.title} (${p.journal}, ${p.year})`))
  prot.forEach((p) => src.push(`- [UniProt ${p.acc}](https://www.uniprot.org/uniprotkb/${p.acc}) ${p.name}`))
  tri.forEach((t) => src.push(`- [${t.id}](https://clinicaltrials.gov/study/${t.id}) ${t.title}`))
  drug.forEach((d) => src.push(`- [${d.id}](https://www.ebi.ac.uk/chembl/compound_report_card/${d.id}/) ${d.name}`))
  if (src.length) ans += '\n\n## Sources\n' + src.join('\n')

  for (let i = 0; i < ans.length; i += 24) {
    send('token', { text: ans.slice(i, i + 24) })
    await sleep(6)
  }
  send('followups', { followUps: ['What are the biggest unsolved problems here?', 'Which experiments would test this first?', 'Explain the key proteins in more detail'] })
  return true
}