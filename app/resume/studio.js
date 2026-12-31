// Resume Studio (SPEC 6.3, 6.5): writes the master and tailored resumes, keeps the versions, and exports
// only what passes the truth guard. The AI chooses and words confirmed facts; layout.js adds the names,
// titles, employers and dates.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const P = require('../profile/profile');
const G = require('./guard');
const T = require('./terms');
const L = require('./layout');
const D = require('./designs');
const K = require('./keywords');
const { docx } = require('./docx');
const { parseCheck } = require('./parse-check');
const { uid, now, clean, long, data, words, parse, norm } = require('../text');
const { obj, str, list } = require('../profile/extract');

const LEVELS = {
  conservative: ['Conservative', 'Reorder skills and bullets to match the job. Keep bullet wording close to the facts. Keep every job.'],
  balanced: ['Balanced', 'Rewrite bullets around what this job needs, choose which results to show, keep every job.'],
  bold: ['Bold', 'Rewrite every bullet, leave out unrelated jobs and skills completely, and put a Projects section near the top if there are projects or strong stories.'],
};
const refs = { type: 'array', minItems: 1, items: str }, line = obj({ text: str, refs });
const CONTENT = obj({ headline: str, summary: line, skills: list(obj({ group: str, items: list(obj({ label: str, ref: str })) })), roles: { type: 'array', minItems: 1, items: obj({ ref: str, bullets: list(line) }) }, projects: list(line) });
const LETTER = obj({ paragraphs: { type: 'array', minItems: 2, maxItems: 5, items: line } });
const CHECK = obj({ problems: list(obj({ n: { type: 'integer' }, why: str })) });

const RULES = `Rules that always apply:
- Use only the confirmed facts. Every sentence lists in "refs" the ids of the facts it uses, and says nothing those facts do not say.
- Never add or change a number. Never work out a new one (no percentages from "3 days to 4 hours"). Never say someone led, managed or owned something unless the fact says so.
- Never name a skill, tool, employer, degree or certification that is not in the facts, even if the job asks for it.
- A result belongs to the job it happened in. Never move it.
- Write like a person: plain, direct, active verbs. No "results-driven", "spearheaded", "leveraged", "proven track record", "passionate". No "I" in resume bullets.`;

function profileOrStop(store) {
  const p = P.verified(store);
  if (!P.contactReady(store)) throw new Error('Confirm your name and email under Career profile first.');
  if (!p.experience.length) throw new Error('Confirm at least one job under Career profile first.');
  if (p.facts.filter(f => f.kind !== 'preference').length < 3) throw new Error('Confirm a few more facts under Career profile first. Resumes are written only from confirmed facts.');
  return p;
}

// Replaces what the guard refuses with the confirmed fact itself, so a resume is always true.
function repair(raw, p, b, { short = { id: x => x }, creativity = 'balanced', target = '' } = {}) {
  const real = l => [...new Set((l || []).map(r => short.id(r) || r).filter(r => b.byId.has(r)))], notes = [], fact = new Map(p.facts.map(f => [f.id, f]));
  const line = (x, role, where) => {
    const r = real(x.refs), text = clean(x.text, 600), wrong = G.check(text, r, b, { role });
    if (text && !wrong.length) return { text, refs: r };
    const plain = r.map(id => fact.get(id)).find(f => f?.kind === 'achievement' && (!role || f.source_ref === role));
    notes.push(`${where}: ${wrong[0]?.why || 'empty'}${plain ? ' Your own wording was used.' : ' Left out.'}`);
    return plain ? { text: plain.label.replace(/\.$/, ''), refs: [plain.id] } : null;
  };
  const unique = l => [...new Map(l.filter(Boolean).map(x => [norm(x.text), x])).values()];
  const out = { creativity, headline: '', summary: null, skills: [], roles: [], projects: [] };
  out.headline = [raw.headline, target, p.contact.headline, p.experience[0].title].map(x => clean(x, 100)).find(t => G.titleIsTrue(t, b)) || p.experience[0].title;
  if (raw.summary?.text) {
    const all = clean(raw.summary.text, 1200), r = real(raw.summary.refs), okay = !G.check(all, r, b).length;
    const kept = okay ? all : (all.match(/[^.!?]+[.!?]+(?=\s|$)/g) || [all]).filter(s => !G.check(s.trim(), r, b).length).join(' ').replace(/\s+/g, ' ').trim();
    if (!okay) notes.push('Summary: a sentence was left out because your facts do not say it.');
    if (kept) out.summary = { text: kept, refs: r };
  }
  const seen = new Set();
  for (const g of raw.skills || []) {
    const items = (g.items || []).map(s => ({ label: clean(s.label, 80), ref: short.id(s.ref) || s.ref })).filter(s => {
      const f = fact.get(s.ref), k = T.key(s.label);
      if (!f || !['skill', 'tool', 'language'].includes(f.kind) || seen.has(k)) return false;
      if (!T.has(b.pad, s.label) && !words(s.label).every(w => b.bag.has(w))) { notes.push(`Skills: ${s.label} was left out.`); return false; }
      seen.add(k); return true;
    });
    if (items.length) out.skills.push({ group: clean(g.group, 40), items });
  }
  const got = new Map((raw.roles || []).map(r => [short.id(r.ref) || r.ref, r]));
  for (const e of p.experience) {
    const r = got.get(e.id);
    if (!r && creativity === 'bold' && got.size) continue;
    let bullets = r ? unique(r.bullets.map(x => line(x, e.id, e.employer))) : [];
    if (!r) bullets = p.facts.filter(f => f.kind === 'achievement' && f.source_ref === e.id).slice(0, 3).map(f => ({ text: f.label, refs: [f.id] }));
    out.roles.push({ ref: e.id, bullets: bullets.slice(0, 8) });
  }
  out.projects = unique((raw.projects || []).map(x => line(x, null, 'Projects'))).slice(0, 6);
  return { content: out, notes };
}

// ---------- the second look: a fresh AI pass that only hunts for claims beyond the facts ----------
const sentences = c => [c.summary && ['summary', c.summary], ...(c.roles || []).flatMap((r, i) => r.bullets.map((x, j) => [`roles.${i}.${j}`, x])), ...(c.projects || []).map((x, i) => [`projects.${i}`, x])].filter(Boolean);
const print = c => createHash('sha256').update(JSON.stringify([c.headline, sentences(c), c.skills, c.paragraphs])).digest('hex').slice(0, 16);
async function secondLook(brain, lines, b, context = '') {
  if (!lines.length) return [];
  const r = await brain.quick('truth_check', `You check documents for claims that go beyond the evidence. For each numbered sentence, compare it with its evidence. Report a sentence only if it says something the evidence does not support: a bigger role, a tool or skill not mentioned, a result or number that differs, or team work told as personal work. Different wording, a shorter version, or leaving things out is fine.${context} Return an empty list when everything is supported.

${lines.map(([, x], i) => `${i + 1}. ${data('SENTENCE', x.text, 1500)}\n${data('EVIDENCE', x.refs.map(id => b.byId.get(id)?.text).filter(Boolean).join('\n') || '(none)', 3000)}`).join('\n')}`, CHECK);
  return r.problems.filter(x => lines[x.n - 1]).map(x => ({ at: lines[x.n - 1][0], kind: 'ai', why: clean(x.why, 300) }));
}
async function doubleCheck(ctx, content, p, b) {
  if (!ctx.settings().secondCheck) return { content, notes: [], check: { by: 'code', at: now(), print: print(content), issues: [] } };
  const found = await secondLook(ctx.brain, sentences(content), b), notes = [], fact = new Map(p.facts.map(f => [f.id, f]));
  const bad = new Map(found.map(x => [x.at, x.why])), fix = (at, x, where) => {
    if (!bad.has(at)) return x;
    const plain = x.refs.map(id => fact.get(id)).find(f => f?.kind === 'achievement'); notes.push(`${where}: ${bad.get(at)}${plain ? ' Your own wording was used.' : ' Left out.'}`);
    return plain ? { text: plain.label.replace(/\.$/, ''), refs: [plain.id] } : null;
  };
  const c = { ...content, summary: bad.has('summary') ? (notes.push(`Summary: ${bad.get('summary')} Left out.`), null) : content.summary, roles: content.roles.map((r, i) => ({ ...r, bullets: r.bullets.map((x, j) => fix(`roles.${i}.${j}`, x, 'Experience')).filter(Boolean) })), projects: content.projects.map((x, i) => fix(`projects.${i}`, x, 'Projects')).filter(Boolean) };
  return { content: c, notes, check: { by: 'code and a second AI look', at: now(), print: print(c), issues: [] } };
}

// ---------- writing ----------
function facts(p) { const s = P.shortBrief(p); return { ...s, block: data('CONFIRMED FACTS', s.text) }; }
const size = p => { const y = Number(p.contact.years_experience) || P.yearsWorked(p.experience); return y < 8 ? 'One page: about 380 words in total.' : 'Two pages at most: about 700 words in total.'; };

async function makeMaster(ctx, { template } = {}) {
  const { store, brain } = ctx, p = profileOrStop(store), b = G.basis(p), f = facts(p);
  const route = store.get('SELECT title FROM career_route WHERE chosen=1 ORDER BY pay_high DESC')?.title || p.prefs.dream_role || '';
  const raw = await brain.careful('resume_master', `Write a strong master resume from confirmed facts.

${RULES}
- headline: the target title "${clean(route, 80) || 'their current title'}" if this person truthfully does that work now, otherwise their closest true title.
- summary: 2 or 3 sentences: what they do, their strongest proof with a number, and the kind of work they do best. No first person.
- skills: 3 to 6 groups with short names (for example "Test automation", "Languages"), best first. Each skill has the id of its fact.
- roles: every job, newest first, by id. 3 to 6 bullets for recent jobs, fewer for old ones, best result first. Each bullet: action verb, what, scale, result.
- projects: only if there are real projects, otherwise an empty list.
- Length: ${size(p)}

${f.block}`, CONTENT);
  return finish(ctx, raw, p, b, f, { kind: 'master', name: 'Master resume', template, target: route, creativity: 'balanced' });
}

async function tailor(ctx, jobId, { creativity, template } = {}) {
  const { store, brain } = ctx, s = ctx.settings(), level = creativity || s.creativity, job = getJob(store, jobId), p = profileOrStop(store), b = G.basis(p), f = facts(p);
  const ex = await K.extract(store, brain, job), cover = K.coverage(ex, '', b.pad), master = latestMaster(store);
  const raw = await brain.careful('resume_tailored', `Tailor a resume to one job, from confirmed facts only.

How much you may change (${LEVELS[level][0]}): ${LEVELS[level][1]}

${RULES}
- headline: the posting's job title if this person truthfully does that work at that rank, otherwise their closest true title.
- Use the posting's exact words for skills the person has. They have these, so make sure they show: ${cover.terms.filter(t => t.have).map(t => t.term).join(', ') || 'none found'}.
- They do NOT have these. Never mention them: ${cover.gaps.join(', ') || 'none'}.
- summary: 2 or 3 sentences aimed at this job, with one number. Do not name the company.
- skills: groups with short names, what the job needs first. Each skill has the id of its fact.
- roles: by id, newest first. 3 to 6 bullets for recent jobs, the ones that match this job first.
- Length: ${size(p)}

${f.block}
${master ? data('MASTER RESUME, for style', L.plain(L.layout(master.content, p)), 7000) : ''}
${data('JOB POSTING', `${job.title} at ${job.company}\n${job.description_md}`, 14000)}`, CONTENT, { ref: jobId, ...(s.effort === 'max' || s.effort === 'xhigh' ? { effort: 'high' } : {}) }); // one for every job, so it is capped: 40 a day at Max would eat a plan
  return finish(ctx, raw, p, b, f, { kind: 'tailored', name: `${job.title}, ${job.company}`, template, target: job.title, creativity: level, jobId, parent: master?.id, ex });
}

async function finish(ctx, raw, p, b, f, { kind, name, template, target, creativity, jobId = null, parent = null, ex = null }) {
  const { store } = ctx, first = repair(raw, p, b, { short: f, creativity, target }), second = await doubleCheck(ctx, first.content, p, b);
  // What the posting asks for and the user has, but the AI forgot, still goes into the skills.
  if (ex) { const c = second.content, fits = K.coverage(ex, L.plain(L.layout(c, p)), b.pad).suggest.map(w => p.facts.find(x => ['skill', 'tool'].includes(x.kind) && T.has(T.pad(x.label), w))).filter(Boolean), big = [...c.skills].sort((x, y) => y.items.length - x.items.length)[0]; for (const x of new Set(fits)) if (big && !c.skills.some(g => g.items.some(i => T.key(i.label) === T.key(x.label)))) big.items.push({ label: x.label, ref: x.id }); second.check.print = print(c); }
  const id = uid('resume'), blocks = L.layout(second.content, p);
  store.run('INSERT INTO resume (id,kind,parent_id,job_id,template,creativity,content_json,keyword_score,truth_check,created_at,name,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', id, kind, parent, jobId, template || ctx.settings().template, creativity, JSON.stringify(second.content), ex ? K.coverage(ex, L.plain(blocks), b.pad).score : null, JSON.stringify({ ...second.check, notes: [...first.notes, ...second.notes] }), now(), clean(name, 160), now());
  return get(store, id);
}

// ---------- versions ----------
const getJob = (store, id) => { const j = store.get('SELECT * FROM job WHERE id=?', id); if (!j) throw new Error('That job is not in your list any more.'); return j; };
const row = (store, id) => { const r = store.get('SELECT * FROM resume WHERE id=?', id); if (!r) throw new Error('That resume is gone.'); return r; };
const latestMaster = store => { const r = store.get("SELECT * FROM resume WHERE kind='master' ORDER BY created_at DESC, rowid DESC"); return r && { ...r, content: parse(r.content_json, {}) }; };
const all = store => store.all('SELECT id,kind,parent_id,job_id,template,creativity,docx_path,pdf_path,parse_score,keyword_score,created_at,updated_at,name FROM resume ORDER BY updated_at DESC, rowid DESC');

function get(store, id) {
  const r = row(store, id), content = parse(r.content_json, {}), p = P.verified(store), b = G.basis(p), blocks = L.layout(content, p), check = parse(r.truth_check, {}), job = r.job_id ? store.get('SELECT * FROM job WHERE id=?', r.job_id) : null;
  const issues = G.resumeIssues(content, b).concat(check.print === print(content) ? check.issues || [] : []);
  return { ...r, content_json: undefined, content, blocks, issues, style: G.resumeStyle(content), checked: check.print === print(content) ? check : { ...check, stale: true }, notes: check.notes || [], html: L.html(blocks, r.template), sheet: D.arrange(blocks, r.template), beside: D.menu()[r.template]?.beside || false, initials: L.initials(blocks.find(x => x.t === 'name')?.text),
    keywords: job ? K.coverage(parse(job.extract_json, null) || K.fromRules(job), L.plain(blocks), b.pad) : null, job: job && { id: job.id, title: job.title, company: job.company }, files: { docx: r.docx_path && fs.existsSync(r.docx_path) ? r.docx_path : null, pdf: r.pdf_path && fs.existsSync(r.pdf_path) ? r.pdf_path : null }, export: check.export || null };
}

// The user's own edits. Only wording can change here: jobs, dates and refs stay what they are.
function edit(store, id, at, text) {
  const r = row(store, id), c = parse(r.content_json, {}), value = clean(text, 1200), [top, i, j] = String(at).split('.');
  if (at === 'headline') c.headline = clean(text, 100);
  else if (at === 'summary') c.summary = value ? { text: value, refs: c.summary?.refs || [] } : null;
  else if (top === 'roles' && c.roles[i]?.bullets[j]) { if (value) c.roles[i].bullets[j].text = value; else c.roles[i].bullets.splice(j, 1); }
  else if (top === 'projects' && c.projects[i]) { if (value) c.projects[i].text = value; else c.projects.splice(i, 1); }
  else if (top === 'skills' && c.skills[i]?.items[j] && !value) { c.skills[i].items.splice(j, 1); if (!c.skills[i].items.length) c.skills.splice(i, 1); }
  else throw new Error('That part cannot be edited here.');
  save(store, id, c); return get(store, id);
}
function save(store, id, content) { store.run('UPDATE resume SET content_json=?, docx_path=NULL, pdf_path=NULL, parse_score=NULL, updated_at=? WHERE id=?', JSON.stringify(content), now(), id); }
// The same resume in every design, for the page where you choose one.
function gallery(store, id) { const r = get(store, id); return Object.fromEntries(Object.keys(D.DESIGNS).map(k => [k, D.arrange(r.blocks, k)])); }
function setTemplate(store, id, template) { if (!L.TEMPLATES[template]) throw new Error('Unknown design.'); row(store, id); store.run('UPDATE resume SET template=?, docx_path=NULL, pdf_path=NULL, parse_score=NULL WHERE id=?', template, id); return get(store, id); }

// "This is true": the user's own statement becomes a confirmed fact, and the sentence points to it.
function confirmText(store, id, at) {
  const r = row(store, id), c = parse(r.content_json, {}), [top, i, j] = String(at).split('.');
  const x = at === 'summary' ? c.summary : top === 'roles' ? c.roles[i]?.bullets[j] : top === 'projects' ? c.projects[i] : null;
  if (at === 'headline') P.addFact(store, { kind: 'role', label: c.headline }, { source: 'user_edit', verified: 1 });
  if (at === 'headline') { P.saveContact(store, { headline: c.headline }); return get(store, id); }
  if (!x) throw new Error('Open the resume again and pick the sentence.');
  if (G.check(x.text, x.refs, G.basis(P.verified(store))).some(p => ['trick', 'secret'].includes(p.kind))) throw new Error('This sentence can never be sent. Change it first.');
  const kind = top === 'roles' ? 'achievement' : top === 'projects' ? 'project' : 'preference';
  const before = G.basis(P.verified(store)).pad, fresh = T.claims(x.text).filter(t => !T.has(before, t));
  const f = P.addFact(store, { kind: kind === 'preference' ? 'project' : kind, label: x.text }, { source: 'user_edit', ref: top === 'roles' ? c.roles[i].ref : null, verified: 1 });
  store.run('UPDATE fact SET verified=1 WHERE id=?', f.id);
  for (const t of fresh) P.addFact(store, { kind: 'skill', label: x.text.match(new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'))?.[0] || t }, { source: 'user_edit', verified: 1 });
  x.refs = [f.id]; const check = parse(r.truth_check, {}); save(store, id, c);
  store.run('UPDATE resume SET truth_check=? WHERE id=?', JSON.stringify({ ...check, print: print(c), issues: (check.issues || []).filter(q => q.at !== at) }), id);
  return get(store, id);
}
async function recheck(ctx, id) {
  const { store } = ctx, r = row(store, id), c = parse(r.content_json, {}), p = P.verified(store), b = G.basis(p), was = parse(r.truth_check, {});
  const issues = await secondLook(ctx.brain, sentences(c), b);
  store.run('UPDATE resume SET truth_check=? WHERE id=?', JSON.stringify({ by: 'code and a second AI look', at: now(), print: print(c), issues, notes: was.notes }), id);
  return get(store, id);
}
function remove(store, id) {
  if (store.get('SELECT 1 x FROM application WHERE resume_id=?', id)) throw new Error('An application uses this resume, so it stays as the record of what was sent.');
  const r = row(store, id); for (const f of [r.docx_path, r.pdf_path]) if (f) fs.rmSync(f, { force: true });
  store.run('DELETE FROM resume WHERE id=?', id);
}

// ---------- files ----------
const fileName = (p, title) => [p.contact.first_name, p.contact.last_name, title].filter(Boolean).join(' ').normalize('NFKD').replace(/[^\w ]+/g, ' ').trim().replace(/\s+/g, '-').slice(0, 80) || 'Resume';
async function exportFiles(ctx, id) {
  const { store } = ctx, r = get(store, id), p = P.verified(store);
  if (r.issues.length) throw new Error(`Fix ${r.issues.length === 1 ? 'the marked sentence' : `the ${r.issues.length} marked parts`} first. A resume leaves only when every line is backed by your confirmed profile.`);
  if (r.checked.stale && ctx.settings().secondCheck) { const again = await recheck(ctx, id); if (again.issues.length) throw new Error('The second look found a sentence that says more than your facts. It is marked now.'); }
  const dir = path.join(ctx.dir, 'resumes', id), base = fileName(p, r.content.headline); fs.mkdirSync(dir, { recursive: true });
  const word = path.join(dir, base + '.docx'), pdf = path.join(dir, base + '.pdf'), out = {};
  fs.writeFileSync(word, docx(r.blocks, r.template, { title: r.content.headline, author: `${p.contact.first_name} ${p.contact.last_name}` }));
  out.docx = await parseCheck(fs.readFileSync(word), word, D.inOrder(r.blocks, r.template));
  if (ctx.pdf) { fs.writeFileSync(pdf, await ctx.pdf(L.html(r.blocks, r.template, { title: r.content.headline }))); out.pdf = await parseCheck(fs.readFileSync(pdf), pdf, D.inOrder(r.blocks, r.template)); }
  // Forms get the Word file, which always has one column. A PDF in two columns is for people, so it does not count here.
  const score = Math.min(...Object.entries(out).filter(([k]) => k === 'docx' || !L.TEMPLATES[r.template]?.side).map(([, x]) => x.score)), check = parse(row(store, id).truth_check, {});
  store.run('UPDATE resume SET docx_path=?, pdf_path=?, parse_score=?, truth_check=? WHERE id=?', word, ctx.pdf ? pdf : null, score, JSON.stringify({ ...check, export: out }), id);
  return get(store, id);
}

// ---------- cover letters ----------
async function letter(ctx, jobId) {
  const { store, brain } = ctx, job = getJob(store, jobId), p = profileOrStop(store), b = G.basis(p), f = facts(p), allow = `${job.title} ${job.company} ${job.location} ${job.description_md}`;
  const raw = await brain.careful('cover_letter', `Write a short cover letter: 3 paragraphs, under 220 words, first person, plain and specific.
1. The role and the one thing about their work that fits it best. 2. Two confirmed results that match what the job needs. 3. A short, friendly close.

${RULES}
- You may name the company and what the posting says it needs, but never say the person has done something the facts do not show.
- No greeting and no signature; those are added later. Every paragraph lists its refs.

${f.block}
${data('JOB POSTING', `${job.title} at ${job.company}\n${job.description_md}`, 12000)}`, LETTER, { ref: jobId });
  const paras = [];
  for (const x of raw.paragraphs) {
    const r = x.refs.map(i => f.id(i) || i).filter(i => b.byId.has(i)), parts = (clean(x.text, 1500).match(/[^.!?]+[.!?]+(?=\s|$)/g) || [clean(x.text, 1500)]).map(s => s.trim());
    // Sentences about the company need no proof; sentences about the person do.
    const kept = parts.filter(s => !G.check(s, r.length ? r : ['none'], b, { allow }).filter(q => !(q.kind === 'no_source' && !/\b(I|my|I've|I'm|me)\b/.test(s))).some(q => q.kind !== 'rank' || r.length));
    if (kept.length) paras.push({ text: kept.join(' '), refs: r });
  }
  if (ctx.settings().secondCheck) { const bad = new Set((await secondLook(brain, paras.map((x, i) => [i, x]), b, ' Statements about the company, the job, or what the person hopes to do are fine.')).map(x => x.at)); for (const i of [...bad].sort((a, c) => c - a)) paras.splice(i, 1); }
  if (!paras.length) throw new Error('No sentence of the letter passed the truth check. Add more facts to your profile and try again.');
  return `Dear ${job.company} hiring team,\n\n${paras.map(x => x.text).join('\n\n')}\n\nSincerely,\n${p.contact.first_name} ${p.contact.last_name}`;
}
// A letter the user edited: numbers, skills and names still have to be true.
const letterIssues = (store, text, job) => G.check(long(text, 6000), [], G.basis(P.verified(store)), { loose: true, allow: job ? `${job.title} ${job.company} ${job.location} ${job.description_md}` : '' });

module.exports = { RULES, save, LEVELS, TEMPLATES: L.TEMPLATES, makeMaster, tailor, repair, secondLook, get, all, edit, gallery, setTemplate, confirmText, recheck, remove, exportFiles, letter, letterIssues, latestMaster, profileOrStop, fileName, getJob };
