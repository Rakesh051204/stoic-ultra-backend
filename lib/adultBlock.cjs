"use strict";
const HOST = /(porn|xxx|xvideo|xnxx|xhamster|redtube|youporn|spankbang|hentai|nsfw|sexcam|camgirl|escort|erotic|brazzers|onlyfans|chaturbate|stripchat|tube8|beeg|hqporner|motherless|rule34|desitales|fuck)/i;
const TEXT = /\b(porn\w*|xxx|sex\s*(video|tape|cam|chat|stor(y|ies))|sexy|nudes?|naked|nsfw|hentai|erotic\w*|milf|camgirls?|blowjob|onlyfans|fuck\w*)\b/i;
const STOP = new Set(["the","and","for","with","what","who","how","are","was","this","that","from","about","into","your","you","can","does","next","plan","best"]);

function hostOf(u) { try { return new URL(u).hostname; } catch (e) { return String(u || ""); } }
function isAdultQuery(q) { return TEXT.test(String(q || "")); }
function isAdultResult(r) {
  const url = r.url || r.link || r.href || "";
  const title = r.title || "";
  const body = r.content || r.snippet || r.description || "";
  return HOST.test(hostOf(url)) || TEXT.test(title) || TEXT.test(body);
}
function cleanResults(results, query) {
  const safe = (results || []).filter(function (r) { return !isAdultResult(r); });
  const toks = String(query || "").toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length > 2 && !STOP.has(w); });
  if (!toks.length) return safe;
  const rel = safe.filter(function (r) {
    const hay = ((r.title || "") + " " + (r.content || r.snippet || r.description || "") + " " + hostOf(r.url || r.link || "")).toLowerCase();
    return toks.some(function (t) { return hay.indexOf(t) !== -1; });
  });
  return rel.length >= 3 ? rel : safe;
}
module.exports = { isAdultQuery, isAdultResult, cleanResults };