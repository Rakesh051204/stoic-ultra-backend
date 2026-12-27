const ADULT = /\b(porn\w*|xxx|nsfw|hentai|xvideos|xnxx|xhamster|brazzers|redtube|onlyfans|nudes?|erotic\w*|blue film|camgirls?|adult (film|movie|video|actress|actor|content|site)s?|sex (video|tape|scene|movie|chat)s?)\b/i;
export const isAdultQuery = (m = '') => ADULT.test(String(m));
export const ADULT_REPLY = "I don't cover adult content. Ask me anything else and I'll help.";
