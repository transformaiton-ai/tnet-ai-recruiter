// Turns a text into the sounds the natural voice needs. The engine itself silently drops every number and every word
// that is not in its dictionary, so this file reads numbers, money, times and dates as words, takes unknown names
// apart (Brightpay, LinkedIn), and sounds out what is left letter by letter. English only, no internet, no AI.
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' '), BIG = ['', 'thousand', 'million', 'billion', 'trillion'];
function number(n) {
  n = Math.floor(Math.abs(n)); if (n < 20) return ONES[n]; if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + number(n % 100) : ''); if (n >= 1e15) return [...String(n)].map(d => ONES[d] || '').join(' ');
  const out = []; for (let i = 0; n; i++, n = Math.floor(n / 1000)) if (n % 1000) out.unshift(number(n % 1000) + (BIG[i] ? ' ' + BIG[i] : '')); return out.join(' ');
}
const year = n => (n % 1000 < 10 ? number(n) : number(Math.floor(n / 100)) + ' ' + (n % 100 === 0 ? 'hundred' : n % 100 < 10 ? 'oh ' + number(n % 100) : number(n % 100)));
const NTH = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' }, nth = n => number(n).replace(/\w+$/, w => NTH[w] || (w.endsWith('y') ? w.slice(0, -1) + 'ieth' : w + 'th'));
const plain = s => { const [a, b] = String(s).replace(/,/g, '').split('.'); return number(Number(a)) + (b ? ' point ' + [...b].map(d => ONES[d]).join(' ') : ''); };
const SIZE = { k: ' thousand', m: ' million', b: ' billion' };
const money = (a, c, size) => { const n = Number(a.replace(/,/g, '')); if (size) return `${plain(a + (c ? '.' + c : ''))}${SIZE[size.toLowerCase()]} dollars`; const cents = c ? Number(c.padEnd(2, '0').slice(0, 2)) : 0; return `${number(n)} dollar${n === 1 ? '' : 's'}${cents ? ` and ${number(cents)} cent${cents === 1 ? '' : 's'}` : ''}`; };
const MONTHS = 'January February March April May June July August September October November December'.split(' '), DAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
const SHORT = { mr: 'mister', mrs: 'missus', ms: 'miz', dr: 'doctor', inc: 'incorporated', ltd: 'limited', corp: 'corporation', jr: 'junior', sr: 'senior', vs: 'versus', etc: 'et cetera', approx: 'about', dept: 'department', mgr: 'manager', hrs: 'hours', hr: 'hour', mins: 'minutes', min: 'minutes', yrs: 'years', yr: 'year', no: 'number', st: 'street', ave: 'avenue', blvd: 'boulevard' };
const month = '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)(?:[a-z]*)\\.?';

// Everything that is not a plain word becomes words.
function words(text) {
  return ` ${String(text || '')} `.replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d«»]/g, '"').replace(/[\u2010\u2011]/g, '-').replace(/[\u2013\u2014]/g, ' — ').replace(/\u2026|\.{3,}/g, '… ')
    .replace(/\bhttps?:\/\/(www\.)?/gi, '').replace(/([\w-])@([\w-])/g, '$1 at $2').replace(/([a-z\d])\.(com|net|org|io|ai|co|edu|gov|dev|app)\b(?!\w)/gi, (_m, a, b) => `${a} dot ${b.length < 3 && b !== 'co' ? [...b.toUpperCase()].join(' ') : b}`)
    .replace(new RegExp(`\\b${month} (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)`, 'g'), (_m, a, d) => `${MONTHS.find(x => x.startsWith(a.slice(0, 3)))} ${nth(Number(d))}`).replace(new RegExp(`\\b${month}(?= \\d{4}\\b)`, 'g'), (_m, a) => MONTHS.find(x => x.startsWith(a.slice(0, 3))))
    .replace(/\b(Sun|Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat)\b\.?(?=[ ,])/g, (_m, a) => DAYS.find(x => x.startsWith(a.slice(0, 3))))
    .replace(/\b(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([ap])\.?m\b\.?)?/gi, (_m, h, m, ap) => `${number(Number(h))}${m === '00' ? (ap ? '' : " o'clock") : ' ' + (m[0] === '0' ? 'oh ' : '') + number(Number(m))}${ap ? ` ${ap.toUpperCase()} M` : ''}`).replace(/\b(\d{1,2})\s*([ap])\.?m\b\.?/gi, (_m, h, ap) => `${number(Number(h))} ${ap.toUpperCase()} M`)
    .replace(/\$\s?(\d[\d,]*)(?:\.(\d{1,2})(?!\d))?(?:\s?([kmb])\b)?(?:\s?(?:-|to|—)\s?\$?(\d[\d,]*)(?:\.(\d{1,2})(?!\d))?(?:\s?([kmb])\b)?)?/gi, (_m, a, b, s, c, d, e) => (c ? `${money(a, b, s || e).replace(/ dollars?$/, '')} to ${money(c, d, e || s)}` : money(a, b, s)))
    .replace(/(\d)%/g, '$1 percent').replace(/\b(\d+)(?:st|nd|rd|th)\b/gi, (_m, n) => nth(Number(n))).replace(/\b24\/7\b/g, 'twenty four seven').replace(/(\d)\s?-\s?(?=\d)/g, '$1 to ')
    .replace(/\b(\d+(?:\.\d+)?)([kmb])\b/gi, (_m, n, s) => plain(n) + SIZE[s.toLowerCase()]).replace(/\b(19|20)(\d\d)\b(?![,.]\d)/g, (_m, a, b) => year(Number(a + b))).replace(/\d[\d,]*(?:\.\d+)?/g, n => ` ${/^0\d/.test(n) ? [...n.replace(/\D/g, '')].map(d => ONES[d]).join(' ') : plain(n.replace(/,$/, ''))}${n.endsWith(',') ? ', ' : ' '}`)
    .replace(/\be\.g\.,?/gi, 'for example,').replace(/\bi\.e\.,?/gi, 'that is,').replace(/\b([A-Za-z]{2,6})\.(?=\s)/g, (m, w) => { const s = SHORT[w.toLowerCase()]; return s && (w.toLowerCase() !== 'no' && w.toLowerCase() !== 'min' && w.toLowerCase() !== 'ms') ? s : m; }).replace(/\b(Mr|Mrs|Ms|Dr)\b/g, w => SHORT[w.toLowerCase()]).replace(/\b(vs|hrs|yrs|mins)\b/gi, w => SHORT[w.toLowerCase()])
    .replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/#/g, ' number ').replace(/C plus\s+plus/g, 'C plus plus').replace(/\//g, ' ').replace(/[*_~^|\\<>{}[\]=]/g, ' ').replace(/\s+/g, ' ').replace(/ ([,.!?;:])/g, '$1').trim();
}

// ---------- words to sounds ----------
// Small words sound different inside a sentence than alone, and these few the dictionary gets wrong for a job search.
const OWN = { resume: 'ɹˈɛzəmˌA', resumes: 'ɹˈɛzəmˌAz', miz: 'mˈɪz', a: 'ɐ', an: 'ən', and: 'ænd', hi: 'hˈI', alo: 'ˈɑlO', recruiter: 'ɹəkɹˈuTəɹ', github: 'ɡˈɪthˌʌb' };
const LETTERS = new Set(['AI', 'IT', 'HR', 'US', 'UK', 'EU', 'QA', 'UX', 'UI', 'PR', 'CV', 'OK', 'PM', 'AM', 'SEO', 'CRM', 'API', 'AWS', 'CI', 'CD']);
const VOWEL = /^[ˈˌ]*[AIOWYaiuæɑɐəɚɛɜɪɔʊʌᵻɒ]/;
// Sounding out: for each letter the first rule that fits what comes before and after it.
const V = '[aeiouy]', RULES = {
  a: [['augh', 'ɔ'], ['a[uw]', 'ɔ'], ['air', 'ɛɹ'], ['a[iy]', 'A'], ['are$', 'ɛɹ'], ['arr', 'æɹ'], [`ar(?=${V})`, 'ɑɹ'], ['ar', 'ɑɹ'], ['all', 'ɔl'], ['a(?=lk)', 'ɔ'], ['ah(?!' + V + ')', 'ɑ'], ['a(?=tion|[bcdfgklmnpstvz]e[sdr]?$)', 'A'], ['aa', 'ɑ'], ['ae', 'A'], ['a$', 'ə'], ['a(?=[bcdfghjklmnprstvz]' + V + ')', 'ɑ'], ['a', 'æ']],
  b: [['bb?', 'b']], c: [['ch(?=r)', 'k'], ['tch|ch', 'ʧ'], ['ck', 'k'], ['cc(?=[iey])', 'ks'], ['ci(?=[ao])', 'ʃ'], ['c(?=[iey])', 's'], ['cz', 'ʧ'], ['cc?', 'k']], d: [['dge', 'ʤ'], ['dd?', 'd']],
  e: [['eigh', 'A'], ['ee', 'i'], ['ear', 'ɪɹ'], ['ea', 'i'], ['e[uw]', 'u'], ['e[iy]$', 'i'], ['ei', 'I'], ['ey', 'A'], ['er(?!' + V + ')', 'əɹ'], ['er', 'ɛɹ'], ['es$', 'z', /[^sxzc]$/], ['ed$', 'd', /[^td]$/], ['e$', '', new RegExp(V + '.*[^aeiouy]+$')], ['e$', 'i'], ['e(?=[bcdfgklmnpstvz]e$)', 'i'], ['e(?=[lnm]$)', 'ə'], ['e', 'ɛ']],
  f: [['ff?', 'f']], g: [['gh(?=t)', ''], ['gh', 'ɡ'], ['gn$', 'n'], ['gg', 'ɡ'], ['g(?=e$|y|ia|io)', 'ʤ'], ['g', 'ɡ']], h: [['h', 'h']],
  i: [['igh', 'I'], ['ie$', 'i'], ['ie', 'i'], ['ir(?!' + V + ')', 'ɜɹ'], ['i(?=[bcdfgklmnpstvz]e[sdr]?$)', 'I'], ['ia$', 'iə'], ['i(?=' + V + ')', 'i'], ['i$', 'i'], ['i(?=nd$|ld$)', 'I'], ['i', 'ɪ']],
  j: [['j', 'ʤ']], k: [['^kn', 'n'], ['kk?', 'k']], l: [['ll?', 'l']], m: [['mm?', 'm']], n: [['ng$', 'ŋ'], ['n(?=[kg])', 'ŋ'], ['nn?', 'n']],
  o: [['ough', 'ʌf'], ['oo', 'u'], ['ou', 'W'], ['ow$', 'O'], ['ow', 'W'], ['o[iy]', 'Y'], ['oa', 'O'], ['or', 'ɔɹ'], ['o(?=[bcdfgklmnpstvz]e[sdr]?$)', 'O'], ['o$', 'O'], ['on$', 'ən'], ['o(?=[bcdfghjklmnprstvz]' + V + ')', 'O'], ['o', 'ɑ']],
  p: [['ph', 'f'], ['pp?', 'p']], q: [['qu', 'kw'], ['q', 'k']], r: [['rr?', 'ɹ']], s: [['sch', 'ʃ'], ['sh', 'ʃ'], ['ssion', 'ʃən'], ['sion', 'ʒən'], ['ss', 's'], ['s$', 'z', /[aeioubdgklmnrvwy]$/], ['s', 's']],
  t: [['tion', 'ʃən'], ['tch', 'ʧ'], ['th', 'θ'], ['tt?', 't']], u: [['ur(?!' + V + ')', 'ɜɹ'], ['u(?=[bcdfgklmnpstvz]e[sdr]?$)', 'u'], ['u$', 'u'], ['u(?=[bcdfghjklmnprstvz]' + V + ')', 'u'], ['u(?=' + V + ')', 'w'], ['u', 'ʌ']],
  v: [['vv?', 'v']], w: [['wh', 'w'], ['^wr', 'ɹ'], ['w', 'w']], x: [['^x', 'z'], ['x', 'ks']], y: [['^y', 'j'], ['y(?=[aeou])', 'j'], ['y$', 'i'], ['y', 'ɪ']], z: [['zz', 'ts'], ['z', 'z']],
};
for (const l of Object.values(RULES)) for (const r of l) r[0] = new RegExp('^(?:' + r[0].replace(/\^/g, '') + ')' + '', ''), r.start = false;
for (const [l, i] of [['k', 0], ['w', 1], ['x', 0], ['y', 0]]) RULES[l][i].start = true;
function sound(word) {
  let out = []; const w = word.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
  for (let p = 0; p < w.length;) { const before = w.slice(0, p), rest = w.slice(p), hit = RULES[w[p]].find(([re, , back, ], i) => !(RULES[w[p]][i].start && p) && re.test(rest) && (!back || back.test(before))); const len = hit ? hit[0].exec(rest)[0].length : 1; if (hit?.[1]) out.push(hit[1]); p += Math.max(1, len); }
  // The weight goes on the first syllable, in longer names on the last but one.
  const beats = out.map((s, i) => (VOWEL.test(s) ? i : -1)).filter(i => i >= 0), at = beats.length > 2 ? beats.at(-2) : beats.find(i => !/^ə/.test(out[i])) ?? beats[0]; if (at !== undefined) out[at] = 'ˈ' + out[at]; return out.join('');
}
const spell = (w, lex) => [...w.toLowerCase()].map(c => (c === 'a' ? 'ˈA' : lex.get(c) || '')).join(' ');
// One word to sounds: the dictionary first, then its parts, then letter by letter.
function one(w, lex, before, after) {
  const low = w.toLowerCase(), known = x => Object.hasOwn(OWN, x) ? OWN[x] : lex.get(x);
  if (low === 'the') return VOWEL.test(after) ? 'ði' : 'ðə'; if (low === 'to') return VOWEL.test(after) ? 'tʊ' : 'tə'; if (low === 'a' && w === 'A' && before) return 'ˈA'; if (w === 'I') return 'I';
  if (low === 'live' && /^(i|you|we|they|to|who|people)$/i.test(before)) return 'lˈɪv'; if (low === 'read' && /^(have|has|had|i've|was|were|already|been|be)$/i.test(before)) return 'ɹˈɛd'; if (low === 'close' && /^(to|and|please)$/i.test(before)) return 'klˈOz';
  if (LETTERS.has(w)) return spell(w, lex); if (known(low)) return known(low);
  const s = /^(.+)'s$/.exec(w) || /^(.+s)'$/.exec(w); if (s) { const b = one(s[1], lex, '', ''); return w.endsWith("'") ? b : b + (/[szʃʒʧʤ]$/.test(b) ? 'ᵻz' : /[ptkfθ]$/.test(b) ? 's' : 'z'); }
  if (/^[A-Z]{2,5}s?$/.test(w) && (w.length < 4 || !/[AEIOUY]/.test(w))) return spell(w.replace(/s$/, ''), lex) + (w.endsWith('s') ? 'z' : '');
  const humps = w.split(/(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/); if (humps.length > 1) return humps.map(x => one(x, lex, '', '')).join(' ');
  for (const [end, tail] of [['s', null], ['ing', 'ɪŋ'], ['er', 'əɹ'], ['ly', 'li']]) { const b = low.slice(0, -end.length); if (low.endsWith(end) && b.length > 2 && known(b)) return known(b) + (tail || (/[szʃʒʧʤ]$/.test(known(b)) ? 'ᵻz' : /[ptkfθ]$/.test(known(b)) ? 's' : 'z')); }
  // Two words in one. The most even split wins: bright pay, not brig htpay.
  let best = null; for (let i = 3; i <= low.length - 3; i++) { const a = known(low.slice(0, i)), b = known(low.slice(i)); if (a && b && (!best || Math.abs(low.length / 2 - i) < best.off)) best = { off: Math.abs(low.length / 2 - i), say: a + b.replace('ˈ', 'ˌ') }; } if (best) return best.say;
  if (/^[bcdfghjklmnpqrstvwxz]{1}[bcdfgjkmnpqstvxz]/.test(low) && !/^(s[cfkmnpqtv]|ps|kn|gn|pf|ts|tz|dv|dj|dm|mc|ng|ph|sz|cz|cs|cv)/.test(low) && known(low.slice(1))) return lex.get(low[0]) + ' ' + known(low.slice(1));
  return sound(low);
}
// The whole text, one string of sounds for each sentence or long part. lex: Map of word to sounds.
function sounds(text, lex) {
  const out = [], tokens = words(text).match(/[\p{L}][\p{L}']*|[,.!?;:…—"()]/gu) || []; let line = '';
  const say = [...tokens], list = new Array(tokens.length); for (let i = tokens.length - 1; i >= 0; i--) { const t = tokens[i], next = list[i + 1] || ''; list[i] = /[\p{L}]/u.test(t) ? one(t.normalize('NFC'), lex, /[\p{L}]/u.test(say[i - 1] || '') ? say[i - 1] : '', next) : t; }
  list.forEach((s, i) => { const mark = !/[\p{L}]/u.test(tokens[i]); if (mark) { if (/[.!?…]/.test(s)) { if (line) { line += s; out.push(line); } line = ''; } else if (line && s !== '"' && s !== '(' && s !== ')') line += s === ';' || s === ':' ? ',' : s === '—' ? ' —' : s; else if (line && s === ')') line += ','; } else if (s) { line += (line ? ' ' : '') + s; if (line.length > 330) { out.push(line); line = ''; } } });
  if (line) out.push(line + '.'); return out.map(x => x.replace(/,+(?=[,.!?…])/g, '').replace(/T/g, 'ɾ'));
}
const dictionary = text => { const m = new Map(); for (const l of text.split('\n')) { const i = l.indexOf(' '); if (i > 0) { const w = l.slice(0, i); if (!m.has(w)) m.set(w, l.slice(i + 1).replace(/\s+/g, '')); } } return m; };
module.exports = { words, sounds, sound, dictionary, number, nth };
