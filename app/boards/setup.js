// Board setup (SPEC 6.4) in Alo's browser: sign-in check, sign-up page, profile text, and searching sites
// that have no public list. The user makes accounts, types passwords, accepts terms and saves profiles.
const fs = require('node:fs');
const path = require('node:path');
const { obj, str, list } = require('../profile/extract');
const { now, clean, long, parse, data, norm } = require('../text');
const P = require('../profile/profile');
const G = require('../resume/guard');
const sources = require('../discovery/sources');
const salary = require('../discovery/salary');
const A = require('../discovery/ats-public');

const q = encodeURIComponent;
const SITES = {
  linkedin: { home: 'https://www.linkedin.com/feed/', join: 'https://www.linkedin.com/signup', profile: 'https://www.linkedin.com/in/me/', search: (t, l) => `https://www.linkedin.com/jobs/search/?keywords=${q(t)}&location=${q(l || 'United States')}&f_TPR=r604800`, link: '/jobs/view/' },
  indeed: { home: 'https://www.indeed.com/', join: 'https://secure.indeed.com/auth', profile: 'https://profile.indeed.com/', search: (t, l) => `https://www.indeed.com/jobs?q=${q(t)}&l=${q(l || 'Remote')}&fromage=7`, link: '(/rc/clk|/viewjob|jk=)' },
  dice: { home: 'https://www.dice.com/', join: 'https://www.dice.com/register', profile: 'https://www.dice.com/dashboard/profiles', search: (t, l) => `https://www.dice.com/jobs?q=${q(t)}${l ? `&location=${q(l)}` : ''}&filters.postedDate=SEVEN`, link: '/job-detail/' },
  ziprecruiter: { home: 'https://www.ziprecruiter.com/', join: 'https://www.ziprecruiter.com/authn/create-account', profile: 'https://www.ziprecruiter.com/profile', search: (t, l) => `https://www.ziprecruiter.com/jobs-search?search=${q(t)}&location=${q(l || 'Remote')}&days=7`, link: '(/jobs/|/c/.+/job/|/job/)' },
  monster: { home: 'https://www.monster.com/', join: 'https://www.monster.com/profile/create-account', profile: 'https://www.monster.com/profile/detail', search: (t, l) => `https://www.monster.com/jobs/search?q=${q(t)}&where=${q(l || 'Remote')}`, link: '/job-openings/' },
  glassdoor: { home: 'https://www.glassdoor.com/', join: 'https://www.glassdoor.com/', profile: 'https://www.glassdoor.com/member/profile', search: t => `https://www.glassdoor.com/Job/jobs.htm?sc.keyword=${q(t)}`, link: '/job-listing/' },
  careerbuilder: { home: 'https://www.careerbuilder.com/', join: 'https://www.careerbuilder.com/', profile: 'https://www.careerbuilder.com/', search: (t, l) => `https://www.careerbuilder.com/jobs?keywords=${q(t)}&location=${q(l || '')}`, link: '/job/' },
  simplyhired: { home: 'https://www.simplyhired.com/', join: 'https://www.simplyhired.com/', profile: 'https://www.simplyhired.com/', search: (t, l) => `https://www.simplyhired.com/search?q=${q(t)}&l=${q(l || '')}`, link: '/job/' },
  builtin: { home: 'https://builtin.com/', join: 'https://builtin.com/', profile: 'https://builtin.com/', search: t => `https://builtin.com/jobs?search=${q(t)}`, link: '/job/' },
  usajobs: { home: 'https://www.usajobs.gov/', join: 'https://www.usajobs.gov/', profile: 'https://www.usajobs.gov/applicant/profile/dashboard/', search: (t, l) => `https://www.usajobs.gov/search/results/?k=${q(t)}${l ? `&l=${q(l)}` : ''}`, link: '/job/\\d+' },
  lensa: { home: 'https://lensa.com/', join: 'https://lensa.com/', profile: 'https://lensa.com/' },
  wellfound: { home: 'https://wellfound.com/', join: 'https://wellfound.com/join', profile: 'https://wellfound.com/profile/edit' },
};
const PER_SITE = 6; // postings opened on one site in one hunt
const unlocked = (store, id) => { const s = allowed(store, id); if (s.locked) throw new Error(`Read and accept the ${s.name} warning first.`); return s; };
const allowed = (store, id) => { const s = sources.list(store).find(x => x.id === id); if (!s || !SITES[id]) throw new Error('This site has no setup page.'); return s; };

// Opening a site for the user to look at or sign in is theirs to do. Reading and searching needs the switch.
async function open(ctx, id, page = 'home') { allowed(ctx.store, id); const h = await ctx.siteWindow(id); await h.open(SITES[id][page] || SITES[id].home); h.show(); return true; }
async function check(ctx, id) {
  const s = unlocked(ctx.store, id), h = await ctx.siteWindow(id); await h.open(SITES[id].home); const page = await h.read(), state = page.flags.captcha || page.flags.warning ? 'unknown' : await h.call('signedOut') ? 'signed_out' : 'signed_in';
  ctx.store.run('UPDATE source SET account_status=?, last_ok=? WHERE id=?', state, now(), id); ctx.changed?.(); return { state, name: s.name, robot: page.flags.captcha };
}

// ---------- the site profile ----------
const TEXT = obj({ headline: str, about: list(obj({ text: str, refs: list(str) })) });
async function write(ctx, id) {
  const { store } = ctx, s = allowed(store, id), p = P.verified(store); if (!P.contactReady(store) || !p.experience.length) throw new Error('Confirm your name, email and at least one job under Career profile first.'); const short = P.shortBrief(p), b = G.basis(p);
  const r = await ctx.brain.careful('board_profile', `Write the public profile text for ${s.name}, first person, plain and specific. headline: up to 120 characters, the role and two real strengths. about: 5 to 8 sentences under 1300 characters in total, each with the ids of the facts behind it. No pay, no reason for leaving, no phone or email.\n\n${data('CONFIRMED FACTS', short.text)}\n${data('GOAL', JSON.stringify({ role: p.prefs.dream_role, setup: p.prefs.work_style }))}`, TEXT);
  const about = r.about.map(x => ({ text: clean(x.text, 400), refs: x.refs.map(k => short.id(k)).filter(Boolean) })).filter(x => !G.check(x.text, x.refs, b, { loose: true }).length).map(x => x.text).join(' '), headline = clean(r.headline, 160), good = !G.check(headline, [], b, { loose: true }).length;
  if (!about) throw new Error('No sentence passed the truth check. Add more facts to your profile and try again.');
  const c = { headline: good ? headline : p.contact.headline || p.experience[0].title, about, skills: p.facts.filter(f => ['skill', 'tool'].includes(f.kind)).map(f => f.label).slice(0, 40).join(', '), first: p.contact.first_name, last: p.contact.last_name, city: p.contact.city || '', website: p.contact.portfolio_url || '' };
  store.run('INSERT INTO board_profile (source_id,content_json) VALUES (?,?) ON CONFLICT(source_id) DO UPDATE SET content_json=excluded.content_json, approved_at=NULL, filled_at=NULL', id, JSON.stringify(c)); ctx.changed?.(); return c;
}
function save(store, id, c) { allowed(store, id); const was = parse(store.get('SELECT content_json j FROM board_profile WHERE source_id=?', id)?.j, null); if (!was) throw new Error('Write the profile text first.'); const next = { ...was, headline: clean(c.headline, 220), about: long(c.about, 2600), skills: clean(c.skills, 1500) }, bad = [next.headline, next.about].flatMap(t => G.check(t, [], G.basis(P.verified(store)), { loose: true })); if (bad.length) throw new Error(`${bad[0].why} Change it, or add it to your profile first.`); store.run('UPDATE board_profile SET content_json=?, approved_at=? WHERE source_id=?', JSON.stringify(next), now(), id); return next; }
const FIELDS = [['headline', /headline|professional title|desired (job )?title|current title/i], ['about', /\babout\b|summary|bio|overview|introduction/i], ['skills', /^skills?\b/i], ['first', /first name|given name/i], ['last', /last name|surname|family name/i], ['city', /^city\b|current city/i], ['website', /website|portfolio|personal site/i]];
// Fills the empty boxes of the page the user has open. It never presses Save: that is public, in the user's name.
async function fill(ctx, id) {
  const { store } = ctx, row = store.get('SELECT * FROM board_profile WHERE source_id=?', id); unlocked(store, id); if (!row?.approved_at) throw new Error('Read the text and press Approve first.'); const h = await ctx.siteWindow(id, false); if (!h?.alive) throw new Error('Open your profile page first, then press Fill again.');
  const page = await h.read(), c = parse(row.content_json, {}), done = []; if (page.flags.password || page.flags.captcha) throw new Error('This page wants you to sign in or do a check first.');
  for (const f of page.fields) { const m = !f.value && ['text', 'textarea', 'url'].includes(f.type) && FIELDS.find(([k, re]) => c[k] && re.test(f.label)); if (m && !done.includes(m[0]) && await h.fill(f, c[m[0]])) done.push(m[0]); }
  const dir = path.join(ctx.dir, 'boards'), file = path.join(dir, id + '.jpg'); fs.mkdirSync(dir, { recursive: true }); try { fs.writeFileSync(file, await h.shot()); } catch {}
  if (done.length) store.run('UPDATE board_profile SET filled_at=?, evidence_path=? WHERE source_id=?', now(), file, id); h.show(); ctx.changed?.(); return { filled: done.length };
}

// ---------- searching ----------
const PLACE = /\b(remote|hybrid|on-?site|united states|[A-Z][\w.'-]+(?: [A-Z][\w.'-]+){0,3}, [A-Z]{2}\b)/, NOISE = /^(new|easy apply|apply( now)?|promoted|save(d)?|quick apply|sponsored|actively|posted|today|yesterday|just|\d+\+? ?(d|day|h|hour|min|w|week)|be an early|view|see |full.?time|part.?time|contract|\$|responded|via |logo|rating|\d(\.\d)?$)/i;
function readCard(l) {
  const title = clean(l.title, 200), lines = [...new Set(l.lines.map(x => clean(x, 160)))].filter(x => x && norm(x) !== norm(title) && !norm(title).includes(norm(x))), location = lines.find(x => PLACE.test(x) && x.length < 90) || '', company = lines.find(x => x !== location && !NOISE.test(x) && x.length < 80) || '';
  return title && company ? { title, company, location: location || 'Not listed', url: l.url, salary: lines.find(x => /\$\s?\d/.test(x)) || '' } : null;
}
async function search(ctx, src, titles) {
  const site = SITES[src.id]; if (!site?.search) return []; const use = sources.canUse(ctx.store, src.id, 'search'); if (!use.ok) throw new Error(use.reason);
  const h = await ctx.siteWindow(src.id), prefs = P.prefs(ctx.store), place = ['remote', 'both', 'any'].includes(require('../discovery/score').styleOf(prefs.work_style)) ? 'Remote' : P.contact(ctx.store).city || prefs.zip || '', out = [], seen = new Set(), rest = (a, b) => ctx.fast ? null : new Promise(r => setTimeout(r, a + Math.random() * (b - a)));
  const stop = page => { if (page.flags.captcha || page.flags.warning) { ctx.siteStop?.(src.id, 'The site asked for a robot check.'); sources.warn(ctx.store, src.id, 'The site asked for a robot check. I stopped searching it.'); throw new Error('it asked for a robot check, so I stopped'); } return page; };
  for (const t of titles) {
    await h.open(site.search(t, place)); stop(await h.read()); await rest(1500, 3500);
    const cards = (await h.call('links', site.link)).map(readCard).filter(Boolean); for (const c of cards) { const k = c.url.split(/[?#]/)[0] + (/jk=(\w+)/.exec(c.url)?.[1] || ''); if (!seen.has(k)) { seen.add(k); out.push(c); } }
    await rest(3000, 7000);
  }
  if (!out.length) throw new Error('I found no jobs I could read on its page');
  const { titleFits } = require('../discovery/hunt'), fit = out.filter(c => titleFits(c.title, titles) && !ctx.store.get('SELECT 1 x FROM job_listing WHERE url=?', A.cleanUrl(c.url))).slice(0, PER_SITE), jobs = [];
  for (const c of fit) { if (ctx.stopped?.()) break; await h.open(c.url); const page = stop(await h.read()); if (!page.flags.closed) jobs.push(A.normalize({ ...c, salary: c.salary || salary.parsePay(page.text)?.text || '', description: page.text, date: now(), source: src.name })); await rest(3000, 8000); }
  ctx.store.run('UPDATE source SET last_ok=?, last_warning=NULL WHERE id=?', now(), src.id); return jobs.filter(Boolean);
}

function view(store) {
  const profile = Object.fromEntries(store.all('SELECT * FROM board_profile').map(r => [r.source_id, { ...parse(r.content_json, {}), approved: !!r.approved_at, filled: r.filled_at }])), custom = store.setting('customBoards', []), off = new Set(store.setting('boardsOff', []));
  return { sources: sources.list(store).map(s => ({ ...s, setup: !!SITES[s.id], canSearch: s.kind !== 'board_browser' || !!SITES[s.id]?.search, profile: profile[s.id] || null })), companies: [...A.boards.map(b => ({ ...b, key: A.boardKey(b) })), ...custom.map(b => ({ ...b, key: A.boardKey(b), custom: true }))].map(b => ({ name: b.name, provider: b.provider, key: b.key, custom: !!b.custom, off: off.has(b.key) })) };
}
module.exports = { SITES, open, check, write, save, fill, search, readCard, view };
