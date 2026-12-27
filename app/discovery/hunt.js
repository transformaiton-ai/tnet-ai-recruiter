// The job hunt (SPEC 6.6): searches every site that is switched on, merges duplicates, removes what can't
// work, scores the rest and lines up the best.
const A = require('./ats-public');
const S = require('./score');
const sources = require('./sources');
const salary = require('./salary');
const K = require('../resume/keywords');
const T = require('../resume/terms');
const G = require('../resume/guard');
const P = require('../profile/profile');
const { lookupPosting } = require('./lookup');
const { uid, now, clean, words, norm, similar, parse } = require('../text');

const AI_JOBS = 20, BATCH = 5, SUSPICIOUS = 60;

// ---------- what to search for ----------
// The titles the user typed on Job hunt win. Without any, the chosen career routes and the profile decide.
const lines = v => String(v || '').split('\n').map(x => clean(x, 80)).filter(Boolean);
function searches(store) {
  const own = lines(P.pref(store, 'search_titles')); if (own.length) return own;
  const picked = store.all('SELECT * FROM career_route WHERE chosen=1 ORDER BY pay_high DESC').flatMap(r => [r.title, ...parse(r.search_titles, [])]), pr = P.prefs(store), c = P.contact(store);
  const all = picked.length ? picked : [pr.dream_role, c.headline, ...P.read(store).experience.slice(0, 3).map(e => e.title)];
  return [...new Map(all.filter(Boolean).map(t => [norm(t), clean(t, 80)])).values()].slice(0, 12);
}
// Titles, or words that rule a job out: a short list the user keeps by hand.
function setList(store, key, values) {
  if (!['search_titles', 'leave_out'].includes(key)) throw new Error('Unknown list.'); const all = [...new Map([].concat(values || []).map(v => clean(v, 80)).filter(Boolean).map(v => [norm(v), v])).values()];
  if (all.length > 12) throw new Error('Twelve are enough. Take one out first.'); if (key === 'leave_out' && all.some(v => norm(v).replace(/ /g, '').length < 3)) throw new Error('Use words with at least 3 letters.'); P.setPref(store, key, all.join('\n')); return all;
}
const criteria = store => ({ titles: lines(P.pref(store, 'search_titles')), from: searches(store), leaveOut: lines(P.pref(store, 'leave_out')), never: store.all('SELECT company FROM do_not_apply ORDER BY company').map(r => r.company) });
// The user wants to see this company's jobs again.
function allow(store, company) { store.run('DELETE FROM do_not_apply WHERE company=?', companyKey(company)); store.run("UPDATE job SET status='new', do_not_apply_reason=NULL WHERE status='skipped' AND do_not_apply_reason IS NOT NULL AND canonical_key LIKE ?", companyKey(company).replace(/[%_]/g, '') + '|%'); }
const RANKS = new Set(words('senior junior lead staff principal head manager director associate mid 1 2 3 4 remote contract the of and in for a'));
const SAME = [['qa', 'quality', 'test', 'tester', 'testing', 'sdet', 'assurance'], ['engineer', 'engineering', 'developer', 'development', 'programmer'], ['automation', 'automated', 'sdet'], ['designer', 'design'], ['analyst', 'analytics', 'analysis'], ['recruiter', 'recruiting', 'recruitment', 'talent'], ['manager', 'management'], ['administrator', 'admin'], ['devops', 'sre', 'reliability', 'platform'], ['frontend', 'front'], ['backend', 'back'], ['nurse', 'nursing', 'rn'], ['accountant', 'accounting']];
// Words that only say "a person who does it". For a clear specialty (QA, design, nursing) they may differ.
const NOUNS = new Set(['#1', '#4', '#6', '#7', 'specialist', 'consultant', 'officer', 'coordinator', 'technician', 'expert', 'professional']), SPECIAL = new Set(['#0', '#3', '#5', '#8', '#11', '#12']);
const root = w => { const g = SAME.findIndex(l => l.includes(w)); return g >= 0 ? '#' + g : w.replace(/s$/, ''); };
function titleFits(title, wanted) {
  const flat = String(title).replace(/[/&,()-]/g, ' '), have = new Set(words(flat).flatMap(w => [root(w), ...SAME.map((l, i) => (l.includes(w) ? '#' + i : null)).filter(Boolean)]));
  return wanted.some(t => {
    const need = [...new Set(words(t.replace(/[/&,()-]/g, ' ')).filter(w => !RANKS.has(w)).map(root))]; if (!need.length) return norm(title).includes(norm(t));
    const core = need.filter(w => !NOUNS.has(w)); if (core.length && core.every(w => have.has(w)) && core.some(w => SPECIAL.has(w))) return true;
    const hit = need.filter(w => have.has(w)).length; return hit === need.length || (need.length >= 3 && hit >= need.length - 1 && have.has(need[0]));
  });
}

// ---------- merging ----------
const COMPANY = /\b(inc|llc|ltd|gmbh|corp(oration)?|company|co|plc|technologies|technology|labs?|group|holdings|the)\b/g;
const companyKey = c => norm(c).replace(COMPANY, ' ').replace(/\s+/g, ' ').trim() || norm(c);
const placeKey = l => (/remote/i.test(l || '') ? 'remote' : words(l).slice(0, 2).join(' '));
const canonical = j => [companyKey(j.company), norm(String(j.title).replace(/\(.*?\)/g, ' ')), placeKey(j.location)].join('|');
function sameJob(store, j) {
  const byId = store.get('SELECT * FROM job WHERE id=?', j.id); if (byId) return byId;
  if (j.url) { const u = store.get('SELECT job.* FROM job JOIN job_listing l ON l.job_id=job.id WHERE l.url=?', j.url); if (u) return u; }
  const key = canonical(j), hit = store.get('SELECT * FROM job WHERE canonical_key=?', key); if (hit) return hit;
  const [co, , place] = key.split('|');
  return store.all('SELECT * FROM job WHERE canonical_key LIKE ?', co.replace(/[%_]/g, '') + '|%').find(o => o.canonical_key.split('|')[2] === place && similar(o.title, j.title) > 0.9 && G.level(o.title) === G.level(j.title));
}
const OWN = new Set(['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee', 'practice']); // the employer's own page wins

// Saves one found job. Returns its id and whether it is new.
function upsert(store, j, sourceId, { status = 'new' } = {}) {
  return store.tx(() => {
    const was = sameJob(store, j), pay = salary.parsePay(j.salary) || salary.parsePay(j.description), at = Date.parse(j.date) ? new Date(j.date).toISOString() : null;
    const listing = id => store.run('INSERT INTO job_listing VALUES (?,?,?,?) ON CONFLICT(job_id,source_id) DO UPDATE SET url=excluded.url, seen_at=excluded.seen_at', id, sourceId, j.url || null, now());
    if (was) {
      listing(was.id);
      const better = OWN.has(sourceId) && was.apply_kind === 'board';
      store.run('UPDATE job SET last_seen=?, apply_url=CASE WHEN ? THEN ? ELSE apply_url END, apply_kind=CASE WHEN ? THEN ? ELSE apply_kind END, description_md=CASE WHEN length(description_md)<length(?) THEN ? ELSE description_md END, status=CASE WHEN status=\'closed\' THEN \'new\' ELSE status END WHERE id=?', now(), better ? 1 : 0, j.url, better ? 1 : 0, 'ats_' + sourceId, j.description || '', j.description || '', was.id);
      return { id: was.id, added: false };
    }
    const remote = S.placeOf(j.location, j.description);
    store.run('INSERT INTO job (id,canonical_key,title,company,location,remote,employment_type,salary_min,salary_max,salary_basis,salary_text,posted_at,first_seen,last_seen,description_md,apply_url,apply_kind,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      j.id, canonical(j), j.title, j.company, j.location, remote, S.typeOf(j.title, j.description), pay?.low ?? null, pay?.high ?? null, pay?.basis ?? null, j.salary || pay?.text || null, at, now(), now(), j.description || '', j.url || null, OWN.has(sourceId) ? 'ats_' + sourceId : sourceId === 'manual' ? 'manual' : 'board', status);
    listing(j.id);
    salary.remember(store, { id: j.id, title: j.title, location: j.location, remote, salary_min: pay?.low, salary_max: pay?.high, salary_basis: pay?.basis });
    return { id: j.id, added: true };
  });
}

const getJob = (store, id) => { const j = store.get('SELECT * FROM job WHERE id=?', id); if (!j) throw new Error('That job is not in your list any more.'); return j; };
const copies = (store, j) => store.get('SELECT COUNT(*) n FROM job WHERE canonical_key LIKE ?', canonical(j).split('|').slice(0, 2).join('|').replace(/[%_]/g, '') + '|%').n;
function scoreByRules(store, ids) { const p = P.verified(store), pad = G.basis(p).pad; return ids.map(id => { const j = getJob(store, id); return { id, ...S.apply(store, p, pad, j, parse(j.extract_json, null) || K.fromRules(j), j.scored_by === 'ai' ? 'ai' : 'rules', copies(store, j)) }; }); }
async function scoreByAi(ctx, ids) {
  const { store, brain } = ctx, p = P.verified(store), pad = G.basis(p).pad;
  if (!p.experience.length || !p.facts.length) throw new Error('Confirm your jobs and skills under Career profile first, so Alo knows what fits you.');
  let done = 0;
  for (let i = 0; i < ids.length; i += BATCH) {
    const jobs = ids.slice(i, i + BATCH).map(id => getJob(store, id)), read = await S.readBatch(brain, p, jobs);
    for (const j of jobs) if (read.has(j.id)) { S.apply(store, p, pad, j, read.get(j.id), 'ai', copies(store, j)); done++; }
    ctx.progress?.(`Reading job ${Math.min(i + BATCH, ids.length)} of ${ids.length}`);
  }
  return done;
}

const custom = store => store.setting('customBoards', []);
function addBoard(store, url) { const b = A.boardFromUrl(url), all = custom(store); if ([...A.boards, ...all].some(x => A.boardKey(x).toLowerCase() === A.boardKey(b).toLowerCase())) throw new Error('That company is already on your list.'); store.saveSetting('customBoards', [...all, b]); return b; }
const removeBoard = (store, key) => store.saveSetting('customBoards', custom(store).filter(b => A.boardKey(b) !== key));
const boardsOff = store => new Set(store.setting('boardsOff', []));

// ---------- one hunt ----------
async function hunt(ctx, { query = '', useAi = true } = {}) {
  const { store, request = fetch } = ctx, s = ctx.settings(), started = Date.now(), wanted = query ? [clean(query, 80)] : searches(store);
  if (!wanted.length) throw new Error('Tell Alo what to look for first: pick a career route, or type a job title.');
  const say = t => ctx.progress?.(t), found = [], failures = [], per = {}, note = (id, n) => { per[id] = (per[id] || 0) + n; };
  const on = sources.list(store).filter(x => sources.canUse(store, x.id, 'search').ok), ids = new Set(on.map(x => x.id)), off = boardsOff(store);
  if (!on.length) throw new Error('No site is switched on for searching. Turn some on under Boards.');
  const recent = j => !Date.parse(j.date) || Date.now() - Date.parse(j.date) < s.huntDays * 86400e3 || !!query, take = (id, jobs) => { const l = jobs.filter(j => titleFits(j.title, wanted) && recent(j)); note(id, l.length); found.push(...l.map(j => [j, id])); };

  if (ids.has('practice')) { say('Looking at the practice board'); take('practice', await ctx.practiceJobs()); }
  const targets = [...A.boards, ...custom(store)].filter(b => ids.has(A.providerId(b.provider)) && !off.has(A.boardKey(b)));
  let n = 0; await A.pool(targets, 8, async b => {
    if (ctx.stopped?.()) return;
    try { take(A.providerId(b.provider), await A.scanBoard(b, request, b.provider === 'SmartRecruiters' ? words(wanted[0]).filter(w => !RANKS.has(w)).slice(0, 2).join(' ') : '')); } catch (e) { failures.push(`${b.name} (${e.cause?.code || e.message})`); }
    say(`Searched ${++n} of ${targets.length} company boards`);
  });
  for (const id of Object.keys(A.FEEDS)) if (ids.has(id) && !ctx.stopped?.()) try { say(`Searching ${on.find(x => x.id === id).name}`); take(id, await A.FEEDS[id](request)); } catch (e) { failures.push(`${id} (${e.cause?.code || e.message})`); }
  // Boards that need a browser: one agent job each, only if switched on (and, for LinkedIn and Indeed, accepted).
  let noChrome = false; // said once, and never held against a site. Indeed has its own window (desk.js), so it is still searched
  for (const src of on.filter(x => x.kind === 'board_browser' && !/company boards$/.test(x.name))) {
    if (!ctx.searchBoard || ctx.stopped?.()) break; if (noChrome && src.id !== 'indeed') continue;
    try { say(`Searching ${src.name} in the Recruiter Chrome`); take(src.id, await ctx.searchBoard(src, wanted.slice(0, 2))); } catch (e) {
      if (e.kind === 'chrome' && !e.again) { noChrome = true; failures.push(`The sites Alo opens in your Chrome: ${e.message}`); continue; }
      failures.push(`${src.name} (${e.message})`); if (e.kind !== 'chrome' && /limit|sign/i.test(e.message)) sources.warn?.(store, src.id, e.message);
    }
  }

  const fresh = [];
  await A.pool(found, 5, async ([j, id]) => { try { const full = j.description ? j : await A.fill(j, request), r = upsert(store, full, id); if (r.added) fresh.push(r.id); } catch (e) { failures.push(`${j.company}: ${e.message}`); } });
  let scored = scoreByRules(store, fresh), read = 0;
  const worth = scored.filter(x => !x.knockouts.length && x.scam < SUSPICIOUS).sort((a, b) => b.score - a.score).slice(0, AI_JOBS).map(x => x.id);
  let aiNote = '';
  if (useAi && worth.length && !ctx.stopped?.()) try { read = await scoreByAi(ctx, worth); } catch (e) { aiNote = e.message; }
  const out = { at: now(), seconds: Math.round((Date.now() - started) / 1000), found: found.length, added: fresh.length, merged: found.length - fresh.length, read, aiNote, failures, per, wanted, digest: digest(store).map(j => j.id) };
  store.saveSetting('lastHunt', out);
  store.run('INSERT INTO run_log (at,kind,text) VALUES (?,?,?)', now(), 'hunt', `Found ${out.found} jobs, ${out.added} new. Alo read ${read}.`);
  return out;
}

const blocked = store => new Set(store.all('SELECT company FROM do_not_apply').map(r => r.company));
const good = (store, j) => !parse(j.knockouts, []).length && (j.scam_score || 0) < SUSPICIOUS && !blocked(store).has(companyKey(j.company));
const byBest = (a, b) => (b.fit_score || 0) - (b.ghost_score || 0) / 5 - ((a.fit_score || 0) - (a.ghost_score || 0) / 5) || (Date.parse(b.posted_at) || 0) - (Date.parse(a.posted_at) || 0) || (b.salary_max || 0) - (a.salary_max || 0);
const digest = store => store.all("SELECT * FROM job WHERE status IN ('new','saved','queue') AND fit_score IS NOT NULL").filter(j => good(store, j)).sort(byBest).slice(0, 10);

const TABS = { best: 'Best matches', queue: 'In line to apply', saved: 'Favorites', out: 'Not a match', suspicious: 'Suspicious', skipped: 'Skipped' };
const tabOf = (store, j) => (j.status === 'skipped' || j.status === 'closed' ? 'skipped' : (j.scam_score || 0) >= SUSPICIOUS ? 'suspicious' : j.status === 'applied' ? null : j.status === 'queue' ? 'queue' : j.status === 'saved' ? 'saved' : good(store, j) ? 'best' : 'out');
const view = j => ({ id: j.id, title: j.title, company: j.company, location: j.location, remote: j.remote, type: j.employment_type, pay: j.salary_max ? { low: j.salary_min, high: j.salary_max, basis: j.salary_basis } : null, posted: j.posted_at, fit: j.fit_score, reasons: parse(j.fit_reasons, []), risk: j.risk, knockouts: parse(j.knockouts, []), scam: j.scam_score || 0, scamReasons: parse(j.scam_reasons, []), ghost: j.ghost_score || 0, status: j.status, by: j.scored_by, url: j.apply_url });
function board(store) {
  const jobs = store.all('SELECT * FROM job').sort(byBest), out = Object.fromEntries(Object.keys(TABS).map(k => [k, []]));
  for (const j of jobs) { const t = tabOf(store, j); if (t) out[t].push(view(j)); }
  const counts = Object.fromEntries(Object.entries(out).map(([k, l]) => [k, l.length]));
  for (const k of Object.keys(out)) out[k] = out[k].slice(0, 80);
  return { tabs: TABS, jobs: out, counts, last: store.setting('lastHunt', null), wanted: searches(store) };
}
function one(store, id) {
  const j = getJob(store, id), ex = parse(j.extract_json, null) || K.fromRules(j), m = salary.market(store, j.title, { basis: j.salary_basis || 'year' });
  return { ...view(j), description: j.description_md, keywords: K.coverage(ex, '', G.basis(P.verified(store)).pad), market: m, seen: store.all('SELECT l.source_id, l.url, s.name FROM job_listing l LEFT JOIN source s ON s.id=l.source_id WHERE job_id=?', id).map(x => ({ name: x.name || 'Added by you', url: x.url })), application: store.get('SELECT id,state FROM application WHERE job_id=?', id) || null, tab: tabOf(store, j) };
}
function setStatus(store, id, status) {
  if (!['new', 'queue', 'saved', 'skipped'].includes(status)) throw new Error('Unknown choice.');
  const j = getJob(store, id); if (status === 'queue' && (j.scam_score || 0) >= SUSPICIOUS) throw new Error('This job looks like a scam, so it can’t be lined up. The reasons are on its card.');
  store.run('UPDATE job SET status=? WHERE id=?', status, id);
}
function doNotApply(store, company, reason = '') { store.run('INSERT INTO do_not_apply VALUES (?,?,?) ON CONFLICT(company) DO NOTHING', companyKey(company), clean(reason, 200), now()); store.run("UPDATE job SET status='skipped', do_not_apply_reason=? WHERE status IN ('new','saved','queue') AND canonical_key LIKE ?", 'You asked to skip this company.', companyKey(company).replace(/[%_]/g, '') + '|%'); }

// A job the user brings: a link, or the pasted text.
async function addLink(ctx, url) { const j = await lookupPosting(url, custom(ctx.store), ctx.request); return addManual(ctx, j, A.providerId(j.source) || 'manual'); }
async function addManual(ctx, input, sourceId = 'manual') {
  const j = input.id ? input : A.normalize({ ...input, source: 'Manual' }), r = upsert(ctx.store, j, sourceId, { status: 'saved' });
  if (r.added) ctx.store.run('UPDATE job SET brought=1 WHERE id=?', r.id);
  scoreByRules(ctx.store, [r.id]); if (!r.added) ctx.store.run("UPDATE job SET status='saved' WHERE id=? AND status IN ('new','skipped')", r.id);
  return r.id;
}

module.exports = { hunt, searches, setList, criteria, allow, titleFits, canonical, companyKey, upsert, scoreByRules, scoreByAi, board, one, view, setStatus, doNotApply, addLink, addManual, digest, addBoard, removeBoard, custom, boardsOff, getJob, good, byBest, TABS, SUSPICIOUS };
