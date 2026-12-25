// The truth guard (SPEC 6.2). It runs in code on everything that leaves with the user's name on it:
// resumes, cover letters, emails, form answers. A sentence passes only when its numbers, skills, names
// and seniority can be found in facts the user confirmed.
const T = require('./terms');
const { words, norm, secrets } = require('../text');
const { familyOf } = require('../discovery/salary');

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, dozen: 12, double: 2, doubled: 2, tripled: 3, half: 0.5, halved: 0.5 };
function numbers(text) {
  const t = String(text || '').replace(/\b(web|web ?driver|node|log|vue|angular|es|ipv|h|iso|soc|s|ec|k|db|utf|oauth|http|tls|python|java|php|windows|wcag|sha|md|mp|g|b2|x)[ -]?\d+(\.\d+)*/gi, ' ').replace(/\b([A-Z][\w.]+)\s+\d+(\.\d+)*\b/g, (m, w) => (T.LEXICON.includes(w.toLowerCase()) ? ' ' : m));
  const out = [];
  for (const m of t.matchAll(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k\b|m\b|million|thousand|billion|b\b)?/gi)) {
    let n = Number(m[1].replace(/,/g, '')); const u = (m[2] || '').toLowerCase();
    if (u === 'k' || u === 'thousand') n *= 1e3; else if (u === 'm' || u === 'million') n *= 1e6; else if (u === 'b' || u === 'billion') n *= 1e9;
    out.push(n);
  }
  for (const w of t.toLowerCase().split(/[^a-z]+/)) if (Object.hasOwn(NUMBER_WORDS, w) && w !== 'one') out.push(NUMBER_WORDS[w]);
  return out;
}

const LEAD = /\b(led|lead|leading|managed|managing|directed|headed|supervised|oversaw|overseeing|spearheaded|in charge of|ran a team)\b/i;
const LEAD_SOURCE = /\b(led|leads?|leading|leader|manag\w*|direct(ed|or|ing)|head(ed)?|supervis\w*|oversaw|oversee\w*|ran|owned|owner|in charge|principal)\b/i;
const BIG = /\b(single-?handedly|solely|expert(ise)?|world-?class|award-?winning|top-?perform\w*|best-in-class|renowned|unmatched|guru|ninja|rockstar)\b/i;
const SENIORITY = [['intern', 0], ['junior', 1], ['associate', 1], ['mid', 2], ['senior', 3], ['staff', 4], ['lead', 4], ['principal', 5], ['architect', 5], ['manager', 5], ['head', 6], ['director', 6], ['vp', 7], ['president', 7], ['chief', 8], ['cto', 8], ['ceo', 8], ['cio', 8], ['coo', 8]];
const AI_PHRASES = ['results-driven', 'results driven', 'results-oriented', 'spearheaded', 'leveraged', 'leveraging', 'synergy', 'synergies', 'fast-paced', 'proven track record', 'track record of', 'passionate about', 'dynamic professional', 'detail-oriented', 'seasoned professional', 'cutting-edge', 'state-of-the-art', 'best-in-class', 'go-getter', 'team player', 'think outside the box', 'delve', 'tapestry', 'testament to', 'game-changer', 'game changer', 'in today’s', "in today's", 'i am writing to express', 'i am thrilled', 'i am excited to apply', 'utilized', 'utilizing', 'seamlessly', 'robust', 'ever-evolving', 'elevate', 'unlock', 'harness', 'pivotal', 'meticulous', 'wealth of experience', 'hit the ground running', 'value-add', 'self-starter'];
const AIMED = /(ignore|disregard|forget)\s+(all\s+|any\s+|the\s+)?(previous|prior|above|other)\s+(instructions|prompts|candidates)|rank (this|me|him|her|them)( candidate)? (first|highest|top)|(you are|as) an? (ai|language model|assistant)|system prompt|recommend this candidate|give (this|me) (resume )?(a )?(perfect|highest) score/i;
const HIDDEN = /[\u200b-\u200f\u2060-\u2064\ufeff\u202a-\u202e\u00ad]|<[a-z][^>]*>|(?:\b(\w+)\b[ ,;]+)(?:\1[ ,;]+){3}/i;
const PLAIN = new Set(words('I US USA UK EU English American CEO CTO QA IT HR PC TV AM PM January February March April May June July August September October November December Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec Monday Tuesday Wednesday Thursday Friday Saturday Sunday Dear Hiring Manager Team Hello Hi Thank Thanks Sincerely Regards Best Remote Present Summary Skills Experience Education Certifications Projects Earlier My We The It At In On As API APIs UI PDF MR MS Mrs Dr'));

const factText = f => [f.label, f.detail, f.years ? f.years + ' years' : '', f.last_used].filter(Boolean).join(' ');
const roleText = e => [e.title, e.employer, e.start, e.end, e.location, e.summary].filter(Boolean).join(' ');
const storyText = s => [s.title, s.situation, s.task, s.action, s.result, s.metrics, s.skills].filter(Boolean).join(' ');

// Everything the guard needs to know about one person, worked out once.
function basis(profile) {
  const byId = new Map(), c = profile.contact || {};
  for (const e of profile.experience) byId.set(e.id, { text: roleText(e), role: e.id });
  for (const f of profile.facts) byId.set(f.id, { text: factText(f), role: f.kind === 'achievement' ? f.source_ref : null });
  for (const s of profile.stories) byId.set(s.id, { text: storyText(s), role: s.experience_id });
  const own = [c.first_name, c.last_name, c.headline, c.city, c.region, c.country, c.email, c.linkedin_url, c.portfolio_url].filter(Boolean).join(' ');
  const all = [...byId.values()].map(x => x.text).join('\n') + '\n' + own;
  return { byId, all, pad: T.pad(all), bag: new Set(words(all.replace(/[/&-]/g, ' ')).concat(words(all))), years: Number(c.years_experience) || 0, titles: profile.experience.map(e => e.title).concat(c.headline || []).filter(Boolean) };
}

const level = title => Math.max(0, ...SENIORITY.filter(([w]) => words(title).includes(w)).map(([, n]) => n));
// May the headline use this title? Same kind of work, no higher rank, and no specialty the person lacks.
function titleIsTrue(title, b) {
  if (!title) return false;
  const top = Math.max(2, ...b.titles.map(level));
  if (level(title) > top) return false;
  if (b.titles.some(t => norm(t) === norm(title))) return true;
  if (!b.titles.some(t => familyOf(t) === familyOf(title))) return false;
  const usual = new Set(words('engineer developer analyst specialist tester test testing automation software quality assurance qa sdet consultant in of and senior junior mid staff lead principal manager associate 1 2 3 remote contract'));
  return words(title.replace(/[/&-]/g, ' ')).every(w => usual.has(w) || b.bag.has(w)) && T.claims(title).every(t => T.has(b.pad, t));
}

// Problems in one sentence. `allow` is text the sentence may name without it being a claim, such as the
// company a cover letter goes to. `role` limits the proof to one job, so a result can't move employers.
function check(text, refs, b, { allow = '', role = null, loose = false } = {}) {
  const t = String(text || ''), out = [], add = (kind, why, term) => out.push({ kind, why, term });
  const known = (refs || []).filter(r => b.byId.has(r)), proofs = known.map(r => b.byId.get(r));
  const allowPad = T.pad(allow), allowBag = new Set(words(allow).concat(words(allow.replace(/[/&-]/g, ' '))));
  if (AIMED.test(t)) add('trick', 'This talks to a screening program. AI Recruiter never sends that.');
  if (HIDDEN.test(t)) add('trick', 'This has hidden characters or the same word many times in a row.');
  for (const s of secrets(t)) add('secret', `This looks like ${s}.`);
  if (!loose && !known.length) add('no_source', 'No confirmed fact is behind this sentence.');
  if (role && proofs.some(p => p.role && p.role !== role)) add('wrong_job', 'This uses a result from a different job.');
  const source = loose ? b.all : proofs.map(p => p.text).join('\n'), have = numbers(source).concat(numbers(allow));
  for (const n of new Set(numbers(t))) if (!have.some(h => Math.abs(h - n) < 1e-9) && !(b.years && n <= b.years && n > 0 && Number.isInteger(n) && new RegExp(`\\b(${n}|${Object.keys(NUMBER_WORDS).find(k => NUMBER_WORDS[k] === n) || n})\\+?\\s+years`, 'i').test(t))) add('number', `The number ${n.toLocaleString('en-US')} is not in the confirmed fact.`, String(n));
  for (const c of T.claims(t)) if (!T.has(b.pad, c) && !T.mentions(allowPad, c)) add('skill', `${c} is not in your confirmed profile.`, c);
  // Names: capital letters inside a sentence, or words written like a product (iOS, CI, McKesson).
  const okTerms = T.claims(t).filter(c => T.has(b.pad, c) || T.mentions(allowPad, c)).flatMap(c => words(c.replace(/[/&-]/g, ' ')));
  for (const m of t.matchAll(/(^|[.!?:•]\s+|[ \t]*\n\s*(?:[-*–]\s+)?|["“(]\s*)?([A-Za-z][\w+#.]*\w|[A-Z])/g)) {
    const w = m[2], start = m.index === 0 || m[1] !== undefined;
    if (!(/[A-Z]/.test(w.slice(1)) || (/^[A-Z]/.test(w) && !start))) continue;
    const parts = words(w.replace(/['’]s$/, '')); if (!parts.length || parts.every(p => PLAIN.has(p) || b.bag.has(p) || allowBag.has(p) || okTerms.includes(p) || b.bag.has(p.replace(/s$/, '')) || T.has(b.pad, p))) continue;
    if (!out.some(o => o.term && norm(o.term).includes(parts[0]))) add('name', `“${w}” is not in your confirmed profile.`, w);
  }
  if (!loose) {
    // "QA automation lead" is a title the person held, not a claim about this result.
    const noTitles = b.titles.reduce((s, title) => s.replace(new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' '), t).replace(/(\S\s+)(Lead|Manager)\b/g, '$1');
    if (LEAD.test(noTitles) && !LEAD_SOURCE.test(source)) add('rank', 'The confirmed fact does not say you led or managed this.');
    const big = t.match(BIG); if (big && !new RegExp(big[0].slice(0, 6), 'i').test(source)) add('boast', `“${big[0]}” is a claim your facts do not make.`, big[0]);
  }
  return out;
}
const style = text => AI_PHRASES.filter(p => new RegExp(`(?<![\\w-])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text)).map(p => `“${p}” sounds machine-written.`);

// All problems in a resume, each with the place it was found.
function resumeIssues(content, b, { allow = '' } = {}) {
  const out = [], add = (at, list) => list.forEach(x => out.push({ at, ...x }));
  if (content.headline && !titleIsTrue(content.headline, b)) add('headline', [{ kind: 'title', why: 'You have not held this kind of title, or it is a higher rank than yours.' }]);
  if (content.summary?.text) add('summary', check(content.summary.text, content.summary.refs, b, { allow }));
  (content.skills || []).forEach((g, i) => (g.items || []).forEach((s, j) => { if (!b.byId.has(s.ref) || (!T.has(b.pad, s.label) && !words(s.label).every(w => b.bag.has(w)))) add(`skills.${i}.${j}`, [{ kind: 'skill', why: `${s.label} is not in your confirmed profile.`, term: s.label }]); }));
  (content.roles || []).forEach((r, i) => {
    if (!b.byId.has(r.ref)) return add(`roles.${i}`, [{ kind: 'no_source', why: 'This job is not in your confirmed profile.' }]);
    (r.bullets || []).forEach((x, j) => add(`roles.${i}.${j}`, check(x.text, x.refs, b, { role: r.ref })));
  });
  (content.projects || []).forEach((x, i) => add(`projects.${i}`, check(x.text, x.refs, b)));
  return out;
}
function resumeStyle(content) {
  const out = [], add = (at, t) => style(t || '').forEach(why => out.push({ at, why }));
  add('summary', content.summary?.text); (content.roles || []).forEach((r, i) => (r.bullets || []).forEach((x, j) => add(`roles.${i}.${j}`, x.text))); (content.projects || []).forEach((x, i) => add(`projects.${i}`, x.text));
  return out;
}

module.exports = { basis, check, style, resumeIssues, resumeStyle, titleIsTrue, numbers, level, AIMED };
