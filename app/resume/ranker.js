// "Rank it higher": what would bring a resume closer to 100, done by Alo where he can and asked where only
// the user knows. Every change goes through the truth guard and may never lower the score. A higher score
// never comes from anything the user has not confirmed.
const P = require('../profile/profile');
const G = require('./guard');
const T = require('./terms');
const S = require('./score');
const studio = require('./studio');
const { obj, str, list } = require('../profile/extract');
const { now, clean, data, words, parse, norm } = require('../text');

const SCHEMA = obj({ changes: list(obj({ at: str, text: str, refs: list(str), why: str })), asks: list(obj({ at: str, question: str, example: str })) }), LINE = obj({ text: str });
const saved = r => parse(r.rank_json, {}), save = (store, id, x) => store.run('UPDATE resume SET rank_json=? WHERE id=?', JSON.stringify(x), id);
const measure = (store, r, p = P.verified(store)) => S.ofResume(r, p, r.kind === 'master' ? S.wanted(store, G.basis(p).pad) : []);
const own = f => ['skill', 'tool'].includes(f.kind);

// The same resume with other content, scored without saving it.
function trial(store, r, content, p, b) {
  const L = require('./layout'), K = require('./keywords'), blocks = L.layout(content, p), job = r.job_id ? store.get('SELECT * FROM job WHERE id=?', r.job_id) : null;
  return measure(store, { ...r, content, keywords: job ? K.coverage(parse(job.extract_json, null) || K.fromRules(job), L.plain(blocks), b.pad) : null }, p).score;
}
// Puts changes into a copy of the content: new wording first, then new lines, then lines that go.
function put(content, changes) {
  const c = structuredClone(content), gone = [];
  for (const x of changes) {
    const [top, i, j] = x.at.split('.');
    if (x.at === 'headline') c.headline = x.text; else if (x.at === 'summary') c.summary = { text: x.text, refs: x.refs };
    else if (x.at === 'skills') { const g = [...c.skills].sort((a, z) => z.items.length - a.items.length)[0] || (c.skills.push({ group: 'Skills', items: [] }), c.skills[0]); for (const s of x.items) if (!c.skills.some(q => q.items.some(y => T.key(y.label) === T.key(s.label)))) g.items.push(s); }
    else if (top === 'roles' && j === 'new') { const at = c.roles[i]; if (at && !at.bullets.some(y => norm(y.text) === norm(x.text))) at.bullets.push({ text: x.text, refs: x.refs }); }
    else if (!x.text) gone.push([top, Number(i), Number(j)]);
    else if (top === 'roles' && c.roles[i]?.bullets[j]) c.roles[i].bullets[j] = { text: x.text, refs: x.refs }; else if (top === 'projects' && c.projects[i]) c.projects[i] = { text: x.text, refs: x.refs };
  }
  for (const [top, i, j] of gone.sort((a, z) => z[1] - a[1] || z[2] - a[2])) if (top === 'roles') c.roles[i]?.bullets.splice(j, 1); else c.projects.splice(i, 1);
  return c;
}
const lineAt = (c, at) => { const [top, i, j] = at.split('.'); return at === 'headline' ? { text: c.headline, refs: [] } : at === 'summary' ? c.summary || { text: '', refs: [] } : top === 'roles' ? (j === 'new' ? (c.roles[i] ? { text: '', refs: [] } : null) : c.roles[i]?.bullets[j]) : top === 'projects' ? c.projects[i] : null; };

// Confirmed skills the resume does not list: what the job asks for first, then enough others for ten.
function skillsToAdd(store, r, p, score) {
  const listed = new Set(r.content.skills.flatMap(g => g.items.map(i => T.key(i.label)))), free = p.facts.filter(f => own(f) && !listed.has(T.key(f.label))), out = [], wants = score.parts.find(x => x.id === 'keywords').got < 9 ? (r.keywords?.suggest || S.wanted(store, G.basis(p).pad)) : [];
  for (const w of wants) { const f = free.find(x => T.has(T.pad(x.label), w)); if (f && !out.includes(f)) out.push(f); } for (const f of free) if (listed.size + out.length < 10 && !out.includes(f)) out.push(f);
  return out.slice(0, 12).map(f => ({ label: f.label, ref: f.id }));
}

async function advise(ctx, id) {
  const { store, brain } = ctx, r = studio.get(store, id), p = P.verified(store), b = G.basis(p), f = P.shortBrief(p), score = measure(store, r, p), was = saved(r), c = r.content, changes = [], left = []; let asks = [];
  const skills = skillsToAdd(store, r, p, score); if (skills.length) changes.push({ at: 'skills', text: skills.map(s => s.label).join(', '), items: skills, refs: skills.map(s => s.ref), why: 'You have these, and they are not in the resume.' });
  const tag = new Map([...f.text.matchAll(/\[([FRS]\d+)\]/g)].map(m => [f.id(m[1]), m[1]])), refs = l => l.map(x => tag.get(x)).filter(Boolean).join(', '), by = new Map(p.experience.map(e => [e.id, e])), todo = score.fixes.filter(x => !['contact', 'dates', 'readable'].includes(x.id));
  if (todo.length) {
    const shown = [`headline | ${c.headline}`, `summary | facts ${refs(c.summary?.refs || []) || 'none'} | ${c.summary?.text || '(none yet)'}`, ...c.roles.flatMap((x, i) => [`roles.${i} is ${by.get(x.ref)?.title} at ${by.get(x.ref)?.employer}. A new line there is roles.${i}.new`, ...x.bullets.map((y, j) => `roles.${i}.${j} | facts ${refs(y.refs) || 'none'} | ${y.text}`)]), ...c.projects.map((y, i) => `projects.${i} | facts ${refs(y.refs) || 'none'} | ${y.text}`)].join('\n');
    const raw = await brain.careful('resume_rank', `Raise the score of a resume. Suggest changes line by line, and ask for what only the person can know.

What costs points now:
${todo.map(x => `- ${x.label} (${x.got} of ${x.of}): ${x.fix}${x.lines.length ? ` Lines: ${x.lines.slice(0, 14).join(', ')}` : ''}`).join('\n')}
${r.keywords?.suggest.length ? `The posting asks for these and the person has them. Work them in where a fact shows them: ${r.keywords.suggest.join(', ')}.\n` : ''}
${studio.RULES}
- changes: "at" is the place, as written below. "text" is the whole new line, or "" to take the line out. Use "roles.N.new" for a line made from a confirmed fact that the resume does not use yet. "refs" are the ids of the facts behind it. "why" is one short sentence for the person, in plain words.
- Prefer facts that have a number. Change only what earns points. Leave good lines alone.
- Every line: 5 to 34 words, first word a strong verb in the past tense, or the present tense for the current job. No verb starts more than two lines.
- asks: up to 5 questions for missing numbers or results. "at" is the line the answer belongs to, or "roles.N.new". Ask about one thing the person can answer from memory: how many, how often, how much time, how big. "example" shows what an answer looks like.

${data('CONFIRMED FACTS', f.text)}
${data('THE RESUME', shown, 14000)}`, SCHEMA, { ref: r.job_id || id });
    for (const x of raw.changes.slice(0, 40)) {
      const at = String(x.at).trim(), here = lineAt(c, at), text = clean(x.text, 700), i = at.split('.')[1]; if (!here || changes.some(y => y.at === at && !at.endsWith('.new')) || norm(text) === norm(here.text)) continue; if (!text && !/^(roles\.\d+\.\d+|projects\.\d+)$/.test(at)) continue;
      const real = [...new Set(x.refs.map(q => f.id(q) || q).filter(q => b.byId.has(q)))], role = at.startsWith('roles.') ? c.roles[i].ref : null;
      const wrong = !text ? [] : at === 'headline' ? (G.titleIsTrue(text, b) ? [] : [{ why: 'You have not held this kind of title.' }]) : G.check(text, real.length ? real : here.refs, b, { role }); if (wrong.length) { left.push({ at, why: wrong[0].why }); continue; }
      changes.push({ at, text, refs: at === 'headline' ? [] : real.length ? real : here.refs, why: clean(x.why, 200) });
    }
    // Only what helps, or at least does no harm, is offered. Each one is tried on top of the ones before it.
    let best = score.score, kept = []; for (const x of changes) { const n = trial(store, r, put(c, [...kept, x]), p, b); if (n >= best) { x.gain = n - best; best = n; kept.push(x); } } changes.splice(0, changes.length, ...kept);
    asks = raw.asks.filter(x => lineAt(c, String(x.at)) && !['headline', 'summary'].includes(x.at) && clean(x.question)).slice(0, 5).map(x => ({ kind: 'line', at: x.at, question: clean(x.question, 240), example: clean(x.example, 120) }));
  }
  const need = q => score.fixes.some(x => x.id === q), about = i => `${by.get(c.roles[i].ref)?.employer}`;
  if (!asks.length && (need('numbers') || need('recent')) && c.roles.length) asks.push({ kind: 'line', at: 'roles.0.new', question: `What else did you get done at ${about(0)}, and how many or how much was it?`, example: 'Trained 12 new people on the release process' });
  for (const term of (r.keywords?.gaps || []).slice(0, 4)) asks.push({ kind: 'skill', term, question: `This job asks for ${term}. Do you have it?` });
  const marked = changes.map(x => ({ ...x, was: x.at === 'skills' ? '' : lineAt(c, x.at).text })), history = was.history?.length ? was.history : [{ at: now(), score: score.score }];
  save(store, id, { at: now(), print: norm(JSON.stringify(c)), changes: marked, asks: asks.map((x, n) => ({ ...x, n })), after: marked.length ? trial(store, r, put(c, marked), p, b) : score.score, left, history }); return view(store, studio.get(store, id));
}
const view = (store, r) => { const x = saved(r), fresh = x.print === norm(JSON.stringify(r.content)); return { at: x.at || null, changes: fresh ? x.changes || [] : [], asks: x.asks || [], after: x.after ?? null, left: fresh ? x.left || [] : [], history: x.history || [], stale: !!x.at && !fresh }; };

// Changes the content, scores it again and remembers the new number.
function keep(ctx, id, content, change = {}) {
  const { store } = ctx, row = store.get('SELECT rank_json FROM resume WHERE id=?', id), x = saved(row); studio.save(store, id, content); const r = studio.get(store, id), s = measure(store, r).score, history = [...(x.history || []), { at: now(), score: s }].slice(-12);
  save(store, id, { ...x, ...change, print: norm(JSON.stringify(r.content)), history }); return s;
}
async function apply(ctx, id, picked = null) {
  const { store } = ctx, r = studio.get(store, id), v = view(store, r), before = measure(store, r).score, p = P.verified(store), b = G.basis(p); let use = v.changes.filter((_, n) => !picked || picked.includes(n)); if (!use.length) throw new Error('Nothing is chosen.');
  if (ctx.settings().secondCheck) { const l = use.filter(x => x.text && !['headline', 'skills'].includes(x.at)), bad = new Set((await studio.secondLook(ctx.brain, l.map((x, n) => [n, x]), b)).map(x => l[x.at])); use = use.filter(x => !bad.has(x)); }
  const content = put(r.content, use), ok = !G.resumeIssues(content, b).some(i => use.some(x => i.at === x.at)); if (!ok) throw new Error('One of these no longer matches your profile. Press Rank it higher again.');
  const moved = use.some(x => !x.text && x.at !== 'skills'); return { before, after: keep(ctx, id, content, { changes: [], asks: moved ? v.asks.filter(a => a.kind === 'skill' || a.at.endsWith('.new')) : v.asks }) };
}

// The user's own answer becomes a confirmed fact and a line in the resume.
async function answer(ctx, id, n, text) {
  const { store, brain } = ctx, r = studio.get(store, id), v = view(store, r), ask = v.asks.find(a => a.n === Number(n)), said = clean(text, 500), before = measure(store, r).score; if (!ask) throw new Error('That question is gone.'); const asks = v.asks.filter(a => a !== ask), done = c => ({ before, after: keep(ctx, id, c, { asks, ...(v.stale ? {} : { changes: [] }) }) });
  if (ask.kind === 'skill') {
    if (!/^yes$/i.test(said)) { save(store, id, { ...saved(r), asks }); return { before, after: before }; }
    const f = P.addFact(store, { kind: 'skill', label: ask.term }, { source: 'user_edit', verified: 1 }); store.run('UPDATE fact SET verified=1 WHERE id=?', f.id); return done(put(r.content, [{ at: 'skills', text: ask.term, items: [{ label: ask.term, ref: f.id }], refs: [f.id] }]));
  }
  if (!said) throw new Error('Type your answer first.'); const c = r.content, here = lineAt(c, ask.at), i = ask.at.split('.')[1], role = ask.at.startsWith('roles.') ? c.roles[i].ref : null; if (!here) throw new Error('That line is gone. Press Rank it higher again.');
  const allow = `${said} ${here.text}`, b = G.basis(P.verified(store)), base = here.refs.length ? here.refs : role ? [role] : [], fine = t => t && words(t).length <= 40 && !G.check(t, base, b, { role, allow }).some(x => !(x.kind === 'rank' && /\b(led|lead|manag|direct|head|supervis)/i.test(allow)) && x.kind !== 'no_source');
  const raw = await brain.quick('resume_answer', `Write one resume line from what the person just told you${here.text ? ', put into the line they already have' : ''}. Use only their words and numbers, add nothing, no "I", 5 to 34 words, first word a strong verb. If the answer is no answer at all, return "".\n\n${here.text ? data('THE LINE NOW', here.text, 700) : ''}\nQuestion: ${ask.question}\n${data('THEIR ANSWER', said, 700)}`, LINE);
  const line = [clean(raw.text, 500).replace(/\.$/, ''), here.text ? `${here.text.replace(/\.$/, '')}, ${said}` : said].find(fine); if (!clean(raw.text) && !here.text) throw new Error('That does not answer the question yet. Try a number or a short sentence.'); if (!line) throw new Error('I can’t use that in a resume. Try other words.');
  const f = P.addFact(store, { kind: role ? 'achievement' : 'project', label: line }, { source: 'user_edit', ref: role, verified: 1 }); store.run('UPDATE fact SET verified=1 WHERE id=?', f.id);
  return { ...done(put(c, [{ at: ask.at, text: line, refs: [f.id] }])), line };
}
function skip(store, id, n) { const r = studio.get(store, id), x = saved(r); save(store, id, { ...x, asks: (x.asks || []).filter(a => a.n !== Number(n)) }); }
module.exports = { measure, advise, view, apply, answer, skip, put };
