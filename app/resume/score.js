// The resume score, 0 to 100. Eighteen checks in five groups, counted by code from rules anyone can read
// here, so the same resume always gets the same number and no AI flatters the user. What the checks look at
// is what recruiters and screening software look at: results, the words of the job, whether a machine can
// read it, whether anything is missing, and how fast a person gets through it.
const { words, norm } = require('../text');
const { monthOf } = require('../profile/profile');
const G = require('./guard');
const T = require('./terms');

const VERBS = new Set(words('accelerated achieved adapted added administered advised aligned analyzed answered architected arranged assembled assessed audited authored automated balanced boosted briefed brought built calculated calibrated carried centralized chaired changed checked closed coached coded collected completed composed conducted configured connected consolidated constructed consulted converted coordinated corrected created cured cut debugged decreased defined delivered deployed designed detected determined developed devised diagnosed directed documented doubled drafted drove earned edited eliminated enabled enforced engineered ensured established estimated evaluated examined executed expanded explained extended facilitated filed fixed forecast formed found founded gathered generated grew guided halved handled headed hired identified implemented improved increased influenced initiated inspected installed integrated interviewed introduced investigated kept launched led lifted linked lowered maintained managed mapped measured mediated mentored merged met migrated modeled moderated modernized monitored moved negotiated opened operated optimized orchestrated ordered organized oversaw owned partnered performed piloted planned predicted prepared presented prevented prioritized processed produced programmed proposed protected proved provided published purchased raised ran reached rebuilt received recommended reconciled recorded recovered recruited redesigned reduced refactored refined released removed renewed reorganized repaired replaced reported represented researched resolved responded restored restructured retained reviewed revised rewrote rolled saved scaled scheduled scripted secured selected served set shaped shipped shortened simplified sold solved specified sped stabilized staffed standardized started streamlined strengthened structured supervised supplied supported surveyed taught tested tracked trained transformed translated treated trimmed tripled troubleshot tuned turned unified updated upgraded validated verified visited won wrote'));
const WEAK = /^(responsible for|helped|assisted|worked (on|with|as)|participated|involved in|was involved|duties|tasked with|in charge of|part of|contributed to|handled various|did )/i;
const ME = /\b(I|I’m|I'm|my|me|we|our)\b/;
const FLAGS = { tables: 'It uses tables, and some screening software reads them in the wrong order.', columns: 'It has two columns, and some screening software mixes them up.', 'text boxes': 'It has text boxes, which screening software often skips.', pictures: 'It has pictures. Screening software can’t read text in them.', 'hidden text': 'It has hidden text. Employers treat that as a trick, so take it out.', header: 'It has text in the page header, where some screening software doesn’t look.' };
const GROUPS = { impact: 'Results and strong wording', match: 'Fits the job you want', read: 'Screening software can read it', full: 'Nothing is missing', easy: 'Quick to read' };

const share = (l, f) => (l.length ? l.filter(f).length / l.length : 0), hasNumber = t => /\d/.test(String(t).replace(/\b(19|20)\d\d\b/g, '')), many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const datesOk = e => /(19|20)\d\d/.test(e.start || '') && (!e.end || /(19|20)\d\d|present|current|now|today/i.test(e.end)), monthOk = t => !t || /present|current|now|today/i.test(t) || /[a-z]{3}/i.test(t) || /\d[/.-]\d/.test(t);

// A summary of null means that nobody looked, so it costs nothing.
// d: { contact, headline, target, summary, lines: [{at, text, role}], roles: [{ref, title, employer, start, end, lines}], skills: [names], keywords: {of, shown} or null, words, layout, readBack }
function score(d) {
  const lines = d.lines, text = lines.map(l => l.text), at = f => lines.filter(f).map(l => l.at).filter(Boolean), c = d.contact || {}, parts = [];
  const add = (id, group, label, of, rate, fix, more = {}) => { const got = rate >= 0.999 ? of : Math.min(of - 1, Math.max(0, Math.round(of * rate))); parts.push({ id, group, label, got, of, fix: got < of ? fix : '', lines: got < of ? more.lines || [] : [], who: more.who || 'alo' }); };
  // results and wording
  const num = share(text, hasNumber), without = at(l => !hasNumber(l.text)), first = t => words(t)[0] || '', verbs = share(text, t => VERBS.has(first(t))), count = new Map(); for (const t of text) count.set(first(t), (count.get(first(t)) || 0) + 1);
  const again = [...count].filter(([w, n]) => n > 2 && VERBS.has(w)).map(([w]) => w), weak = at(l => WEAK.test(l.text.trim())), all = [d.summary || '', ...text], bad = all.filter(t => ME.test(t) || G.style(t).length), badAt = [...at(l => ME.test(l.text) || G.style(l.text).length), ...(d.summary && (ME.test(d.summary) || G.style(d.summary).length) ? ['summary'] : [])];
  add('numbers', 'impact', 'Lines with a number', 12, num / 0.5, text.length ? `${Math.round(num * 100)}% of your lines have a number. Aim for half: how many, how much, how fast.` : 'There are no lines about your work yet.', { lines: without, who: 'you' });
  add('verbs', 'impact', 'Lines start with what you did', 6, verbs / 0.9, 'Start each line with a strong verb: built, led, cut, launched.', { lines: at(l => !VERBS.has(first(l.text))) });
  add('variety', 'impact', 'Different first words', 4, text.length ? 1 - again.length / 2 : 0, `“${again.join('” and “')}” ${again.length === 1 ? 'starts' : 'start'} more than two lines. Change some.`, { lines: at(l => again.includes(first(l.text))) });
  add('weak', 'impact', 'No weak openings', 4, text.length ? 1 - weak.length / Math.max(2, text.length / 3) : 0, `${many(weak.length, 'line')} ${weak.length === 1 ? 'starts' : 'start'} with words like “responsible for” or “helped”.`, { lines: weak });
  add('clean', 'impact', 'No filler words, no “I”', 4, text.length ? 1 - bad.length / 3 : 0, 'Take out “I” and “my”, and worn phrases such as “results-driven” or “team player”.', { lines: badAt });
  // the job they want
  const target = new Set(words(d.target || '')), title = new Set(words(d.headline || '')), hits = target.size ? [...target].filter(w => title.has(w)).length / target.size : d.headline ? 1 : 0, body = T.pad([d.summary, ...text].join(' . ')), proven = d.skills.filter(s => T.mentions(body, s)), k = d.keywords?.of?.length ? d.keywords : null;
  add('title', 'match', d.target ? 'The title of the job you want' : 'A clear job title', 5, hits, d.target ? `Your title does not say “${d.target}”. Use it only if you truthfully do that work.` : 'Put your job title under your name.', { lines: ['headline'] });
  add('skills', 'match', 'Ten skills or more', 5, d.skills.length / 10, d.skills.length ? `${many(d.skills.length, 'skill is', 'skills are')} listed. Name 10 or more that you really have.` : 'No skills are listed.');
  add('keywords', 'match', 'Words those jobs ask for', 9, k ? k.shown.length / k.of.length : Math.min(1, proven.length / Math.max(3, Math.min(8, d.skills.length * 0.4))), k ? `You have these and the resume does not say so: ${k.of.filter(x => !k.shown.includes(x)).slice(0, 8).join(', ')}.` : 'Name your main skills in the lines about your work.');
  add('proof', 'match', 'Skills shown at work', 6, d.skills.length ? proven.length / Math.max(3, Math.min(8, d.skills.length * 0.4)) : 0, 'A skill counts more when a line shows how you used it. Name your main skills in the lines about your work.');
  // can a machine read it
  const flags = [...new Set(d.layout || [])], dated = d.roles.filter(e => datesOk(e) && monthOk(e.start) && monthOk(e.end)), missing = [!d.summary && d.summary !== null && 'a summary', !d.skills.length && 'skills', !d.roles.length && 'your jobs', !text.length && 'what you did at work'].filter(Boolean);
  add('readable', 'read', 'It reads back word for word', 12, d.readBack != null ? d.readBack / 100 : 1 - Math.min(1, flags.length * 0.4), flags.map(f => FLAGS[f] || f).join(' ') || 'Some of the text did not come through when it was read back.');
  add('sections', 'read', 'The usual sections', 4, 1 - missing.length / 4, `Missing: ${missing.join(', ')}.`, { who: missing.length === 1 && !d.summary ? 'alo' : 'you' });
  add('dates', 'read', 'Month and year for every job', 4, share(d.roles, e => dated.includes(e)), `Add month and year: ${d.roles.filter(e => !dated.includes(e)).map(e => e.employer).slice(0, 4).join(', ')}.`, { who: 'you' });
  // is anything missing
  const has = [c.first_name && c.last_name, c.email, c.phone, c.city, c.linkedin_url || c.portfolio_url], names = ['your name', 'your email', 'your phone number', 'your city', 'a LinkedIn or website link'], sw = words(d.summary || '').length, last = d.roles[0];
  add('contact', 'full', 'Ways to reach you', 6, share(has, Boolean), `Missing: ${names.filter((_, i) => !has[i]).join(', ')}.`, { who: 'you' });
  add('summary', 'full', 'A short summary with one result', 5, d.summary === null ? 1 : (sw ? 0.4 : 0) + (sw >= 18 && sw <= 90 ? 0.3 : 0) + (hasNumber(d.summary) ? 0.3 : 0), !sw ? 'Add two or three sentences at the top.' : !hasNumber(d.summary) ? 'Put one number in your summary.' : sw < 18 ? 'Your summary is very short. Two or three sentences are right.' : 'Your summary is long. Two or three sentences are enough.', { lines: ['summary'] });
  add('recent', 'full', 'Enough about your latest job', 4, (last?.lines || 0) / 4, last?.lines ? `Your latest job has ${many(last.lines, 'line')}. Give it at least 4.` : 'Your latest job says nothing about what you did.', { who: 'you' });
  // is it quick to read
  const low = d.roles.length > 2 ? 250 : 150, size = l => words(l.text).length, off = at(l => size(l) < 5 || size(l) > 34), old = new Date(); old.setFullYear(old.getFullYear() - 10);
  const lately = d.roles.filter((e, i) => !i || (monthOf(e.end, true) || new Date()) > old), thin = lately.filter((e, i) => e.lines < (i ? 2 : 3) || e.lines > 8);
  add('length', 'easy', 'One or two pages', 4, d.words < low / 2 ? 0.25 : d.words < low ? 0.6 : d.words <= 1000 ? 1 : 0.4, d.words < low ? 'It is short. Add what you did in each job.' : 'It is long. Two pages are enough.', { who: d.words < low ? 'you' : 'alo' });
  add('lines', 'easy', 'Lines of one or two rows', 4, text.length ? 1 - (off.length / text.length) * 2 : 0, `${many(off.length, 'line is', 'lines are')} too long or too short.`, { lines: off });
  add('jobs', 'easy', 'Two to eight lines per job', 2, lately.length ? 1 - thin.length / lately.length : 0, `Too few or too many lines: ${thin.map(e => e.employer).slice(0, 3).join(', ')}.`, { who: 'you' });
  const total = parts.reduce((n, p) => n + p.got, 0);
  return { score: total, label: total >= 90 ? 'Excellent' : total >= 75 ? 'Good' : total >= 55 ? 'Needs work' : 'Weak', parts, groups: Object.entries(GROUPS).map(([id, label]) => { const l = parts.filter(p => p.group === id); return { id, label, got: l.reduce((n, p) => n + p.got, 0), of: l.reduce((n, p) => n + p.of, 0) }; }), fixes: parts.filter(p => p.fix).sort((a, b) => b.of - b.got - (a.of - a.got)) };
}

// What the jobs this person fits best ask for most, out of what they really have. Read from the jobs already found.
const kept = new WeakMap();
function wanted(store, pad) {
  const jobs = store.get('SELECT COUNT(*) n, MAX(first_seen) m FROM job WHERE fit_score>=60'), key = `${jobs.n}|${jobs.m}|${pad.length}`, was = kept.get(store); if (was?.key === key) return was.list;
  const count = new Map(), l = store.all('SELECT title, description_md FROM job WHERE fit_score>=60 ORDER BY fit_score DESC, id LIMIT 25'); for (const j of l) for (const t of new Set(T.claims(`${j.title}. ${j.description_md}`))) count.set(t, (count.get(t) || 0) + 1);
  const list = l.length < 4 ? [] : [...count].filter(([t, n]) => n >= Math.max(2, l.length * 0.2) && T.has(pad, t)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12).map(([t]) => t); kept.set(store, { key, list }); return list;
}
// The resume as the user brought it: the lines read from it, confirmed or not.
function ofImport(p, imported) {
  if (!imported || !p.experience.length) return null; const mine = p.facts.filter(f => f.source === 'resume' || f.source === 'user_edit'), done = mine.filter(f => f.kind === 'achievement');
  return score({ contact: p.contact, headline: p.contact.headline || p.experience[0].title, target: p.prefs.dream_role, summary: imported.summary ?? null, lines: done.map(f => ({ at: null, text: f.label, role: f.source_ref })), roles: p.experience.map(e => ({ ...e, lines: done.filter(f => f.source_ref === e.id).length })), skills: mine.filter(f => ['skill', 'tool'].includes(f.kind)).map(f => f.label), keywords: null, words: imported.words, layout: imported.layout });
}
// A resume written here. "jobWords" is what the user's best jobs ask for, for the main resume.
function ofResume(r, p, jobWords = []) {
  const c = r.content, by = new Map(p.experience.map(e => [e.id, e])), roles = c.roles.map((x, i) => ({ ...(by.get(x.ref) || {}), ref: x.ref, i, lines: x.bullets.length })).filter(e => e.id).sort((a, b) => p.experience.indexOf(by.get(a.id)) - p.experience.indexOf(by.get(b.id)));
  const lines = [...c.roles.flatMap((x, i) => x.bullets.map((b, j) => ({ at: `roles.${i}.${j}`, text: b.text, role: x.ref }))), ...(c.projects || []).map((x, i) => ({ at: `projects.${i}`, text: x.text }))], skills = c.skills.flatMap(s => s.items.map(i => i.label));
  const text = [c.headline, c.summary?.text, ...lines.map(l => l.text), ...skills].join(' '), doc = T.pad(text), have = r.keywords ? r.keywords.terms.filter(t => t.have) : null;
  return score({ contact: p.contact, headline: c.headline, target: r.kind === 'master' ? p.prefs.dream_role || '' : r.job?.title || '', summary: c.summary?.text || '', lines, roles, skills, keywords: have ? { of: have.map(t => t.term), shown: have.filter(t => t.used).map(t => t.term) } : { of: jobWords, shown: jobWords.filter(t => T.mentions(doc, t)) }, words: words(text).length + 40, layout: [], readBack: r.parse_score ?? 100 });
}
module.exports = { GROUPS, score, wanted, ofImport, ofResume, hasNumber, VERBS, norm };
