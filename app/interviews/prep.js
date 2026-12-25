// Prep packs and practice (SPEC 6.11). Every answer outline rests on confirmed facts, checked in code.
const { obj, str, list } = require('../profile/extract');
const { uid, now, clean, long, parse, data, norm } = require('../text');
const P = require('../profile/profile');
const G = require('../resume/guard');
const salary = require('../discovery/salary');
const { plain } = require('../discovery/ats-public');

const PACK = obj({ company: obj({ about: str, points: list(str) }), requirements: list(obj({ need: str, proof: str, refs: list(str) })), questions: list(obj({ question: str, kind: { type: 'string', enum: ['behavioral', 'technical', 'role', 'intro', 'motivation', 'salary'] }, outline: list(str), refs: list(str) })), ask_them: list(str), red_flags: list(str) });

// The company's own site, one page, only when the posting's link or name leads to it. Sourced in the pack.
async function site(job, request = fetch) {
  const host = (() => { try { const u = new URL(job.apply_url || ''); return /greenhouse|ashbyhq|lever|smartrecruiters|workable|recruitee|dice|indeed|linkedin|remoteok|weworkremotely|usajobs|127\.0\.0\.1|localhost|\.example$/.test(u.hostname) ? '' : u.hostname; } catch { return ''; } })();
  if (!host) return null;
  for (const url of [`https://${host}/about`, `https://${host}/`]) try { const r = await request(url, { signal: AbortSignal.timeout(10000), redirect: 'follow' }); if (r.ok) { const text = plain(await r.text()).slice(0, 5000); if (text.length > 300) return { url, text }; } } catch {}
  return null;
}
const jobOf = (store, i) => (i.application_id ? store.get('SELECT j.* FROM job j JOIN application a ON a.job_id=j.id WHERE a.id=?', i.application_id) : null) || { title: i.role, company: i.company, location: '', description_md: '', apply_url: '' };

async function pack(ctx, { interviewId, jobId }) {
  const { store } = ctx, i = interviewId ? store.get('SELECT * FROM interview WHERE id=?', interviewId) : null, job = jobId ? store.get('SELECT * FROM job WHERE id=?', jobId) : i && jobOf(store, i); if (!job) throw new Error('Pick a job or an interview first.');
  const p = P.verified(store); if (!p.facts.length && !p.experience.length) throw new Error('Confirm your career profile first. Alo prepares you from your own facts.');
  const short = P.shortBrief(p), page = await site(job, ctx.request), market = salary.market(store, job.title);
  const r = await ctx.brain.careful('prep_pack', `Prepare this person for a job interview.
- company.about: 2 to 4 sentences from the posting and the company page only. company.points: up to 5 things worth knowing. Say nothing you did not read there.
- requirements: the 8 most important needs of the role. proof: one line on the person's best real evidence, with its ids in refs. If there is none, write "No proof yet" and how to talk about it honestly, with refs empty.
- questions: 15 likely ones: "Tell me about yourself", why this job, why leave, salary, about 5 behavioral, 5 technical for this stack, and the rest about the role. outline: 3 to 5 short talking points in STAR order for behavioral ones, only from the facts, with their ids in refs. Notes to speak from, never a script. No new numbers.
- ask_them: 5 smart questions to ask. red_flags: things in the posting to be careful about, or empty.
${market ? `Pay in similar postings here: $${market.low} to $${market.high} a ${market.basis}.` : 'You have no pay data. Do not name a number.'}

${data('CONFIRMED FACTS', short.text)}
${data('POSTING', `${job.title} at ${job.company}, ${job.location || ''}\n\n${job.description_md || 'No posting text.'}`, 14000)}
${page ? data('COMPANY PAGE', page.text, 5000) : ''}${i?.interviewers ? `\n${data('INTERVIEWERS', parse(i.interviewers, []).join(', '))}` : ''}`, PACK);
  const b = G.basis(p), allow = `${job.title} ${job.company} ${job.description_md || ''} ${page?.text || ''} ${market ? `${market.low} ${market.high}` : ''}`, ids = refs => refs.map(x => short.id(x)).filter(Boolean), ok = (t, refs) => !G.check(t, ids(refs), b, { loose: true, allow }).length;
  const out = { made: now(), company: { about: long(r.company.about, 1200), points: r.company.points.slice(0, 6).map(x => clean(x, 300)), source: page?.url || (job.apply_url || null) }, requirements: r.requirements.slice(0, 8).map(x => (x.refs.length && ok(x.proof, x.refs) ? { need: clean(x.need, 200), proof: clean(x.proof, 400), has: true } : { need: clean(x.need, 200), proof: x.refs.length ? 'No confirmed proof yet.' : clean(x.proof, 400), has: false })),
    questions: r.questions.slice(0, 18).map(q => ({ question: clean(q.question, 300), kind: q.kind, outline: q.outline.slice(0, 5).map(o => clean(o, 300)).filter(o => ok(o, q.refs)) })), askThem: r.ask_them.slice(0, 6).map(x => clean(x, 300)), redFlags: r.red_flags.slice(0, 6).map(x => clean(x, 300)), market: market && { low: market.low, high: market.high, basis: market.basis, n: market.n } };
  if (i) store.run('UPDATE interview SET prep_pack_md=? WHERE id=?', JSON.stringify(out), i.id); ctx.changed?.(); return out;
}

// ---------- practice ----------
const MODES = { behavioral: 'Behavioral', technical: 'Technical', mixed: 'Mixed', tough: 'Tough interviewer' };
const BASICS = [['intro', 'Tell me about yourself.'], ['behavioral', 'Tell me about a problem you found that nobody else had noticed. What did you do?'], ['behavioral', 'Describe a time you disagreed with a teammate. How did it end?'], ['behavioral', 'What is the result you are most proud of, and how did you measure it?'], ['motivation', 'Why are you looking for a new job now?'], ['behavioral', 'Tell me about a deadline you were about to miss.'], ['role', 'What would you do in your first 30 days here?'], ['technical', 'Walk me through how you would approach a new project from the first day.'], ['salary', 'What are your salary expectations?']];
const session = (store, id) => { const s = store.get('SELECT * FROM mock_session WHERE id=?', id); if (!s) throw new Error('That practice session is gone.'); return s; };
const rowsOf = (store, id) => store.all('SELECT * FROM mock_answer WHERE session_id=? ORDER BY n', id).map(a => ({ ...a, feedback: parse(a.feedback_json, null), feedback_json: undefined }));

function start(store, { interviewId = null, jobId = null, mode = 'mixed', count = 5 }) {
  if (!MODES[mode]) throw new Error('Unknown mode.'); const i = interviewId ? store.get('SELECT * FROM interview WHERE id=?', interviewId) : null, pack = parse(i?.prep_pack_md, null), n = Math.min(12, Math.max(1, Number(count) || 5));
  const pool = pack ? pack.questions.map(q => [q.kind, q.question, q.outline.join('\n')]) : BASICS, want = k => mode === 'mixed' || mode === 'tough' || (mode === 'technical' ? ['technical', 'role'].includes(k) : !['technical', 'role'].includes(k));
  const fit = pool.filter(([k]) => want(k)), seen = new Set(store.all('SELECT question FROM mock_answer WHERE answer IS NOT NULL').map(x => norm(x.question))), sorted = [...fit.filter(q => !seen.has(norm(q[1]))), ...fit.filter(q => seen.has(norm(q[1])))]; let picked = sorted;
  if (mode === 'mixed' || mode === 'tough') { const kinds = [...new Set(sorted.map(q => q[0]))].map(k => sorted.filter(q => q[0] === k)); picked = []; while (kinds.some(k => k.length)) for (const k of kinds) if (k.length) picked.push(k.shift()); }
  const id = uid('mock'); store.tx(() => { store.run('INSERT INTO mock_session (id,job_id,interview_id,mode,started_at) VALUES (?,?,?,?,?)', id, jobId, interviewId, mode, now()); picked.slice(0, n).forEach(([kind, question, hint], x) => store.run('INSERT INTO mock_answer (session_id,n,kind,question,hint) VALUES (?,?,?,?,?)', id, x + 1, kind, question, hint || '')); });
  return view(store, id);
}
function view(store, id) { const s = session(store, id), all = rowsOf(store, id), i = s.interview_id ? store.get('SELECT company, role FROM interview WHERE id=?', s.interview_id) : null; return { id, mode: s.mode, modeLabel: MODES[s.mode], company: i?.company || '', role: i?.role || '', questions: all, current: all.find(a => a.answer == null) || null, summary: parse(s.summary_json, null), done: !!s.ended_at }; }

const FEEDBACK = obj({ score: { type: 'integer' }, worked: list(str), missing: list(str), stronger: list(obj({ text: str, refs: list(str) })) });
async function answer(ctx, id, text) {
  const { store } = ctx, s = session(store, id), q = rowsOf(store, id).find(a => a.answer == null); if (!q) throw new Error('This session is finished.'); const said = long(text, 8000); if (said.length < 2) throw new Error('Say or type an answer first.');
  const p = P.verified(store), short = P.shortBrief(p, { max: 12000 });
  const r = await ctx.brain.quick('mock_feedback', `You are an interview coach${s.mode === 'tough' ? ', strict and direct but fair' : ', kind and precise'}. Judge one practice answer.
- score 1 to 5: 5 = specific, structured, with a result; 3 = right topic but vague; 1 = does not answer.
- worked: up to 3 short points. missing: up to 3 short points (parts of STAR, a number, a link to the question, length).
- stronger: 3 to 5 sentences the person could say, first person and spoken style, only from the facts or from what they just said, with fact ids in refs (empty if from their own answer). No new numbers, tools or results.

${data('QUESTION', q.question)}
${data('THEIR ANSWER', said)}
${data('CONFIRMED FACTS', short.text)}`, FEEDBACK);
  const b = G.basis(p), stronger = r.stronger.map(x => ({ text: clean(x.text, 500), refs: x.refs.map(k => short.id(k)).filter(Boolean) })).filter(x => !G.check(x.text, x.refs, b, { loose: true, allow: said + ' ' + q.question }).length).map(x => x.text);
  const feedback = { worked: r.worked.slice(0, 3).map(x => clean(x, 300)), missing: r.missing.slice(0, 3).map(x => clean(x, 300)), stronger: stronger.join(' '), ...measure(said) };
  store.run('UPDATE mock_answer SET answer=?, feedback_json=?, score=?, answered_at=? WHERE id=?', said, JSON.stringify(feedback), Math.min(5, Math.max(1, r.score)), now(), q.id); return view(store, id);
}
const FILLERS = /\b(um+|uh+|erm*|you know|sort of|kind of|basically|actually|literally|i mean)\b/gi;
const measure = t => ({ words: t.split(/\s+/).filter(Boolean).length, fillers: (t.match(FILLERS) || []).length });
async function finish(ctx, id) {
  const { store } = ctx, s = session(store, id), all = rowsOf(store, id).filter(a => a.answer); if (!all.length) { store.run('DELETE FROM mock_answer WHERE session_id=?', id); store.run('DELETE FROM mock_session WHERE id=?', id); return null; }
  const r = await ctx.brain.quick('mock_summary', `Sum up a practice interview for the person. overall: 2 sentences. practice: exactly 3 things to work on, each one short sentence that names what to do.\n\n${data('ANSWERS AND FEEDBACK', all.map(a => `Q: ${a.question}\nScore ${a.score}\nA: ${long(a.answer, 900)}\nMissing: ${a.feedback.missing.join('; ')}`).join('\n\n'), 14000)}`, obj({ overall: str, practice: list(str) }));
  const summary = { overall: long(r.overall, 700), practice: r.practice.slice(0, 3).map(x => clean(x, 300)), score: Math.round(all.reduce((n, a) => n + a.score, 0) / all.length * 10) / 10, answered: all.length };
  store.run('UPDATE mock_session SET ended_at=?, summary_json=? WHERE id=?', now(), JSON.stringify(summary), s.id); return view(store, id);
}
const past = store => store.all('SELECT id FROM mock_session WHERE ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 20').map(x => view(store, x.id)).map(v => ({ id: v.id, mode: v.modeLabel, company: v.company, at: v.questions[0]?.answered_at, score: v.summary?.score, answered: v.summary?.answered }));
module.exports = { MODES, pack, site, start, view, answer, finish, past, measure };
