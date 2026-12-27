const WANT = /\b(find|give|get|need|want|list|show|search|where|collect|provide|ask)\b/i;
const MAIL = /\be-?mails?\b|\bmail ?ids?\b|\bcontact (details|info|information)\b/i;
const WHO = /\b(hr|human resources|recruit\w*|talent|careers?|ceo|founders?|hiring|referral|startups?|compan(y|ies))\b/i;
const DRAFT = /\b(write|draft|compose|template|proofread|rewrite|improve|reply to)\b/i;
export const isEmailFindRequest = (m = '') => { const t = String(m); return MAIL.test(t) && WHO.test(t) && WANT.test(t) && !DRAFT.test(t) && !/\b(resume|cv|jobs?|vacanc\w*|ats|match|attached|pdf)\b/i.test(t); };
export const emailFindPrompt = (m = '') => {
  const core = String(m).replace(/["\u201c\u201d]/g, ' ')
    .replace(/\b(please|find|give|get|me|direct|directly|show|list|need|want|i|a|an|the|so|to|my|it|and ask)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 160);
  return 'official company contact emails, HR and careers emails, CEO or founder email: ' + core;
};
