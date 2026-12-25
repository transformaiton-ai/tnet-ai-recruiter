// How good a job is (SPEC 6.6): knockouts, fit 0 to 100, scam and ghost signs. The AI only reads the
// posting; the points are counted here, so the same job always gets the same score.
const T = require('../resume/terms');
const K = require('../resume/keywords');
const P = require('../profile/profile');
const salary = require('./salary');
const D = require('./distance');
const { BREAKERS, wishes } = require('../profile/interview');
const { obj, str, list } = require('../profile/extract');
const { data, words, clean, now, parse, norm } = require('../text');

const COUNTRIES = { 'united kingdom': 'united kingdom|\\buk\\b|england|london|manchester|scotland', canada: 'canada|toronto|vancouver|montreal|ontario|quebec', germany: 'germany|berlin|munich|hamburg', india: 'india|bengaluru|bangalore|hyderabad|pune|mumbai|chennai|gurgaon|delhi|noida', ireland: 'ireland|dublin', france: 'france|paris', spain: 'spain|madrid|barcelona', netherlands: 'netherlands|amsterdam|utrecht', poland: 'poland|warsaw|krakow|wroclaw', australia: 'australia|sydney|melbourne', singapore: 'singapore', japan: 'japan|tokyo', brazil: 'brazil|brasil|são paulo|sao paulo', mexico: 'mexico', israel: 'israel|tel aviv', italy: 'italy|milan|rome', portugal: 'portugal|lisbon', sweden: 'sweden|stockholm', switzerland: 'switzerland|zurich|zürich', china: 'china|shanghai|beijing|shenzhen', korea: 'korea|seoul', philippines: 'philippines|manila', argentina: 'argentina|buenos aires', colombia: 'colombia|bogot', romania: 'romania|bucharest', greece: 'greece|athens', hungary: 'hungary|budapest', czechia: 'czech|prague', denmark: 'denmark|copenhagen', austria: 'austria|vienna', belgium: 'belgium|brussels', malaysia: 'malaysia|kuala lumpur', turkey: 'turkey|türkiye|istanbul', 'united arab emirates': 'dubai|emirates|abu dhabi', 'south africa': 'south africa|cape town', serbia: 'serbia|belgrade', ukraine: 'ukraine|kyiv', vietnam: 'vietnam|hanoi', taiwan: 'taiwan|taipei', 'hong kong': 'hong kong' };
const US = /\b(united states|u\.?s\.?a?\.?|usa|us only|us-based|(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)|new york|san francisco|seattle|austin|boston|chicago|los angeles|denver|atlanta)\b/;
const abroad = (location, home) => { const l = String(location || ''); if (!l || (US.test(l) || US.test(l.toLowerCase())) && /united states|us/i.test(home || 'us')) return null; if (/anywhere|worldwide|global/i.test(l)) return null; const hit = Object.entries(COUNTRIES).find(([, re]) => new RegExp(re, 'i').test(l)); return hit && !new RegExp(hit[1], 'i').test(home || '') && hit[0] !== String(home || '').toLowerCase() ? hit[0] : null; };

const placeOf = (location, text = '') => { const l = `${location}`; if (/hybrid/i.test(l)) return 'hybrid'; if (/remote|anywhere|worldwide/i.test(l)) return 'remote'; const t = String(text).slice(0, 6000); if (/\b(fully|100%) remote\b|\bremote[- ]first\b|this is a remote (role|position)/i.test(t)) return 'remote'; if (/\bhybrid\b/i.test(t)) return 'hybrid'; return l ? 'onsite' : ''; };
const typeOf = (title, text = '') => { const t = title + ' ' + String(text).slice(0, 3000); if (/\bintern(ship)?\b/i.test(title)) return 'internship'; if (/\b(contract|contractor|w2|1099|c2c|temporary|\d+[- ]months?\b)/i.test(title) || /\b(contract (role|position|to hire)|\d+[- ]month contract)\b/i.test(t)) return 'contract'; if (/\bpart[- ]time\b/i.test(title)) return 'part-time'; return 'full-time'; };

// Where the user wants to work, whatever version of the app wrote it down.
const styleOf = v => (/^remote( only)?$/i.test(v || '') ? 'remote' : /^on.?site( only)?$/i.test(v || '') ? 'onsite' : /^(both|remote or hybrid|any, near me)$/i.test(v || '') ? 'both' : 'any');
const reach = pr => Number(String(pr.miles || '').match(/\d+/)?.[0]) || 0; // 0: any distance, or not said
const near = (location, c) => { const l = words(location).join(' '); return !!((c.city && l.includes(words(c.city).join(' '))) || (c.region && new RegExp(`\\b${c.region.toLowerCase()}\\b`).test(l))); };
function knockouts(job, ex, p) {
  const out = [], pr = p.prefs, style = styleOf(pr.work_style), place = ex.onsite && ex.onsite !== 'unknown' ? ex.onsite : job.remote, far = abroad(job.location, p.contact.country || 'United States');
  const away = far || place === 'remote' ? null : D.miles(pr.zip, job.location), most = reach(pr), home = !far && (away != null && most ? away <= most : near(job.location, p.contact)), stays = style !== 'any' && pr.relocate !== 'Yes' && !/^any/i.test(pr.miles || '');
  if (far) out.push(`It is for people in ${far.replace(/\b\w/g, c => c.toUpperCase())}.`);
  else if (style === 'remote' && place && place !== 'remote') out.push(`It is ${place === 'hybrid' ? 'hybrid' : 'on site'} and you want remote only.`);
  else if (style === 'onsite' && place === 'remote') out.push('It is remote and you want to work on site.');
  else if (stays && place !== 'remote' && away != null && most && away > most) out.push(`It is about ${away} miles from you, and you chose ${most}.`);
  else if (stays && place !== 'remote' && job.location && !home && away == null) out.push(`It is in ${job.location}, and you do not want to move.`);
  const top = job.salary_max, hourly = job.salary_basis === 'hour', floor = Number(hourly ? pr.hourly_floor : pr.salary_floor) || 0;
  if (top && floor && top < floor) out.push(`It pays up to $${top.toLocaleString('en-US')}${hourly ? ' an hour' : ''}, below your floor.`);
  if (job.employment_type === 'contract' && pr.contract === 'No') out.push('It is contract work.');
  if (job.employment_type === 'internship') out.push('It is an internship.');
  if (ex.clearance && !p.facts.some(f => /clearance/i.test(f.label))) out.push('It needs a security clearance.');
  if (clean(ex.license) && !p.facts.some(f => words(ex.license).every(w => words(f.label).includes(w)))) out.push(`It needs a licence: ${clean(ex.license, 60)}.`);
  if (ex.sponsorship === 'not_offered' && pr.sponsorship === 'Yes') out.push('It does not offer visa sponsorship.');
  // What the user ruled out. "No on-call" in a posting is good news, not a hit.
  const text = `${job.title}\n${job.company}\n${job.description_md || ''}`, flat = ` ${norm(text)} `;
  for (const w of String(pr.leave_out || '').split('\n').filter(Boolean)) if (flat.includes(` ${norm(w)} `)) out.push(`It mentions “${clean(w, 40)}”, and you leave those out.`);
  for (const b of String(pr.deal_breakers || '').split('; ')) { const m = BREAKERS[b]?.exec(text); if (m && !/\b(no|never|without|not|zero)\b[^.\n]{0,20}$/i.test(text.slice(Math.max(0, m.index - 30), m.index))) out.push(`It mentions “${clean(m[0], 40)}”, and you ruled that out.`); }
  return out;
}

const closeBy = (job, p) => { const d = D.miles(p.prefs.zip, job.location); return d == null ? near(job.location, p.contact) : d <= (reach(p.prefs) || 30); };
const RANK = { junior: 1, mid: 2, senior: 3, lead: 4, manager: 5 };
function fit(job, ex, p, pad) {
  const met = t => T.has(pad, t.term || t) || (ex.met || []).some(m => T.key(m) === T.key(t.term || t)) || (T.words(t.term || t).length > 1 && T.words(t.term || t).every(w => pad.includes(' ' + w + ' ')));
  const share = l => (l.length ? l.filter(met).length / l.length : null), part = {};
  const must = share(ex.must), nice = share(ex.nice);
  part.must = Math.round(40 * (must ?? 0.5)); part.nice = Math.round(15 * (nice ?? must ?? 0.5));
  const mine = Math.max(2, ...p.experience.slice(0, 3).map(e => RANK[salary.levelOf(e.title)] || 2)), theirs = RANK[ex.seniority] || RANK[salary.levelOf(job.title)] || 2, gap = theirs - mine;
  part.level = gap === 0 ? 15 : gap === -1 ? 12 : gap === 1 ? 9 : gap < -1 ? 6 : 3;
  const years = Number(p.contact.years_experience) || 0; if (ex.years && years && ex.years > years) part.level = Math.max(0, part.level - 3 * (ex.years - years));
  const hourly = job.salary_basis === 'hour', target = Number(hourly ? p.prefs.hourly_floor * 1.15 : p.prefs.salary_target) || 0, floor = Number(hourly ? p.prefs.hourly_floor : p.prefs.salary_floor) || 0;
  part.pay = !job.salary_max || !target ? 8 : job.salary_max >= target ? 15 : job.salary_max >= floor ? 10 : 0;
  const place = ex.onsite && ex.onsite !== 'unknown' ? ex.onsite : job.remote; part.place = place === 'remote' ? 10 : closeBy(job, p) ? 8 : place === '' ? 5 : 3;
  const days = job.posted_at ? (Date.now() - Date.parse(job.posted_at)) / 86400e3 : null; part.fresh = days == null ? 2 : days <= 3 ? 5 : days <= 10 ? 4 : days <= 30 ? 2 : 0;
  return { score: Math.max(0, Math.min(100, Object.values(part).reduce((a, b) => a + b, 0))), part, missing: ex.must.filter(t => !met(t)), have: ex.must.filter(met) };
}
function plainReasons(job, ex, f) {
  const out = [];
  if (f.have.length) out.push(`You have ${f.have.length} of ${ex.must.length} must-haves: ${f.have.slice(0, 4).join(', ')}.`);
  if (f.part.pay === 15) out.push('The pay reaches your target.');
  if (f.part.place === 10) out.push('It is remote.'); else if (f.part.place === 8) out.push('It is near you.');
  if (f.part.level === 15) out.push('The level matches your last jobs.');
  if (f.part.fresh === 5) out.push('It was posted in the last few days.');
  return { reasons: out.slice(0, 3), risk: f.missing.length ? `It asks for ${f.missing.slice(0, 3).join(', ')}, which is not in your profile.` : '' };
}

// ---------- scam and ghost signs ----------
const FREE_MAIL = /[\w.+-]+@(gmail|yahoo|hotmail|outlook|aol|proton(mail)?|icloud|mail|gmx)\.\w+/i;
const BRANDS = ['google', 'amazon', 'microsoft', 'apple', 'netflix', 'facebook', 'linkedin', 'indeed', 'paypal', 'walmart', 'tesla', 'nvidia', 'oracle', 'salesforce', 'deloitte', 'accenture'];
const distance = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
function scam({ title = '', company = '', text = '', url = '', pay = null, market = null, email = false, mail: isMail = false }) {
  const t = `${title}\n${company}\n${text}`, out = []; let score = 0; const hit = (n, why) => { score += n; out.push(why); };
  if (/\b(telegram|whats ?app|signal app|google hangouts|text (me|us|our hr))\b/i.test(t) && /(contact|interview|message|text|reach|chat|add|download)/i.test(t)) hit(45, 'They want to talk only in a chat app.');
  if (/\b(we|company|i) will (send|mail|provide) (you )?(a |the )?(cashier'?s? )?che(ck|que)|deposit (the|a|this) che(ck|que)|wire (the )?(funds|money)|gift cards?|buy (your|the) (own )?equipment|purchase (your|the) (office |home )?equipment|(training|registration|processing|onboarding|starter kit) fee|pay (a|the) (small )?(fee|deposit)|crypto(currency)? (wallet|payment)|western union|zelle/i.test(t)) hit(55, 'They mention checks, fees or buying equipment.');
  if (/\b(social security|ssn|bank (account|details|login)|routing number|passport (copy|photo|number)|driver'?s licen[sc]e (copy|photo|front)|credit card)\b/i.test(t) && !/(never|not) (ask|request|require)|background check (after|once|upon)/i.test(t)) hit(40, 'They ask for bank or ID details early.');
  const mail = t.match(FREE_MAIL); if (mail && !email) hit(25, `The contact address is a personal one (${mail[0].split('@')[1]}).`); if (mail && email) hit(15, 'It came from a personal mail address.');
  if (/\b(no experience (needed|required)|no interview|start (today|immediately)|hired? (on the spot|immediately|today)|easy money|work \d+ hours? a (day|week) and earn|guaranteed (income|hire)|unlimited earning|be your own boss)\b/i.test(t)) hit(20, 'It promises a job or money too easily.');
  const pays = pay || salary.parsePay(t), weekly = t.match(/\$\s?([\d,]{4,})\s*(?:\/|per|a|every)\s*(week|day)\b/i);
  const yearly = weekly ? Number(weekly[1].replace(/,/g, '')) * (weekly[2].toLowerCase() === 'day' ? 250 : 52) : pays ? pays.high * (pays.basis === 'hour' ? 2080 : 1) : 0;
  const usual = market?.high || { qa: 190000, support: 130000, data: 260000 }[salary.familyOf(title)] || 320000;
  if (yearly > usual * 1.8 && yearly > 150000) hit(35, 'The pay is far above what this work pays.');
  if (text && text.replace(/\s+/g, ' ').length < 280 && !isMail) hit(12, 'It says almost nothing about the work.');
  if (/^(confidential|global (solutions|services)( group)?|hr department|hiring (manager|team)|n\/?a|undisclosed)\b/i.test(company)) hit(12, 'The company name is vague.');
  let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch {} const names = [host.split('.').slice(-2)[0], ...(mail ? [] : [...t.matchAll(/@([\w-]+)\./g)].map(m => m[1].toLowerCase()))].filter(Boolean);
  for (const n of new Set(names)) { const b = BRANDS.find(x => n !== x && (distance(n, x) === 1 || new RegExp(`^${x}-?(careers?|jobs?|hr|hiring|recruit\\w*)`).test(n))); if (b && n.length > 3) hit(45, `The address “${n}” imitates ${b}.`); }
  return { score: Math.min(100, score), reasons: out };
}
function ghost(job, same = 1) {
  let n = 0; const why = [], days = job.posted_at ? (Date.now() - Date.parse(job.posted_at)) / 86400e3 : null;
  if (days > 60) { n += 45; why.push('It has been up for over 60 days.'); } else if (days == null) { n += 10; }
  if (/\b(evergreen|always (looking|hiring|accepting)|talent (pool|community|network)|future (openings?|opportunit)|general (application|interest)|pipeline (role|requisition))/i.test(job.title + ' ' + job.description_md)) { n += 45; why.push('It sounds like a standing ad, not one open job.'); }
  if (same >= 5) { n += 20; why.push('The company lists many copies of it.'); }
  return { score: Math.min(100, n), reasons: why };
}

// ---------- reading a batch of postings with the AI ----------
const READ = obj({ jobs: list(obj({ n: { type: 'integer' }, must: { type: 'array', maxItems: 14, items: str }, met: list(str), nice: { type: 'array', maxItems: 12, items: str }, seniority: { type: 'string', enum: ['junior', 'mid', 'senior', 'lead', 'manager', 'unknown'] }, years: { type: ['integer', 'null'] }, clearance: { type: 'boolean' }, license: str, sponsorship: { type: 'string', enum: ['offered', 'not_offered', 'unknown'] }, onsite: { type: 'string', enum: ['remote', 'hybrid', 'onsite', 'unknown'] }, reasons: { type: 'array', maxItems: 3, items: str }, risk: str })) });
async function readBatch(brain, p, jobs) {
  const r = await brain.quick('job_score', `You help a job seeker decide which jobs are worth an application. For each posting return:
- must: required skills, tools, certifications and degrees in the posting's own words, 1 to 4 words each, no soft skills. nice: the same for preferred ones.
- met: the items of must and nice that the confirmed profile clearly shows. Leave out anything that is not there.
- seniority, years (lowest required, or null), clearance, license (needed by law, or ""), sponsorship, onsite.
- reasons: up to 3 short sentences to the person ("you") on why it fits them, each naming something real from the profile and the posting. risk: the one thing most likely to go against them, one sentence, or "".

${data('CONFIRMED PROFILE', P.brief(p, { max: 9000 }).replace(/\[(fact|exp|story)_\w+\] ?/g, ''))}
${data('WHAT THEY WANT', wishes(p.prefs), 2000)}
${jobs.map((j, i) => `JOB ${i + 1}\n${data('POSTING', `${j.title} at ${j.company}, ${j.location}. ${j.salary_text || ''}\n${j.description_md}`, 6000)}`).join('\n')}`, READ);
  return new Map(r.jobs.filter(x => jobs[x.n - 1]).map(({ n, ...x }) => { const j = jobs[n - 1], pad = T.pad(j.title + ' ' + j.description_md), real = l => [...new Set(l.map(t => clean(t, 60)))].filter(t => t && (T.mentions(pad, t) || words(t.replace(/[/&-]/g, ' ')).every(w => pad.includes(' ' + w + ' ')))); return [j.id, { ...x, must: real(x.must), nice: real(x.nice), duties: [] }]; }));
}

// Works out everything about one job and saves it.
function apply(store, p, pad, job, ex, by, same) {
  const f = fit(job, ex, p, pad), own = plainReasons(job, ex, f), out = knockouts(job, ex, p), m = salary.market(store, job.title), s = scam({ title: job.title, company: job.company, text: job.description_md, url: job.apply_url, pay: job.salary_max ? { high: job.salary_max, basis: job.salary_basis } : null, market: m && m.basis === 'year' ? m : null }), g = ghost(job, same);
  const reasons = (ex.reasons || []).map(x => clean(x, 220)).filter(Boolean);
  store.run('UPDATE job SET extract_json=?, fit_score=?, fit_reasons=?, risk=?, knockouts=?, scam_score=?, scam_reasons=?, ghost_score=?, scored_by=? WHERE id=?', JSON.stringify(ex), f.score, JSON.stringify(reasons.length ? reasons : own.reasons), clean(ex.risk, 220) || own.risk || (g.reasons[0] || ''), JSON.stringify(out), s.score, JSON.stringify(s.reasons), g.score, by, job.id);
  return { score: f.score, knockouts: out, scam: s.score };
}

module.exports = { styleOf, reach, abroad, placeOf, typeOf, knockouts, fit, scam, ghost, readBatch, apply, plainReasons, near, rules: K.fromRules, now, parse };
