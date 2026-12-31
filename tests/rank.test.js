// The resume score and "Rank it higher": counted by code, reachable, and never higher through a claim the
// user has not confirmed.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../app/resume/score');
const R = require('../app/resume/ranker');
const L = require('../app/resume/layout');
const P = require('../app/profile/profile');
const studio = require('../app/resume/studio');
const { tempStore } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');

const contact = { first_name: 'S', last_name: 'R', email: 'a@b.example', phone: '1', city: 'Irvine', linkedin_url: 'l' };
const strong = ['Built a Playwright suite of 850 tests that runs on every pull request', 'Cut the release check from 3 days to 4 hours with parallel runs', 'Led a team of 4 automation engineers across 2 time zones', 'Designed the SQL checks that guard 1,200 merchants every night', 'Trained 6 manual testers to write automated tests in TypeScript', 'Moved the nightly jobs to GitHub Actions and Docker'];
const doc = over => ({ contact, headline: 'QA Automation Lead', target: 'QA Lead', summary: 'QA automation lead with 9 years of experience in payments and healthcare software. Builds test suites that teams trust and release from every day.', lines: strong.map((text, i) => ({ at: `roles.${i < 4 ? 0 : 1}.${i % 4}`, text })), roles: [{ employer: 'Brightpay', title: 'Lead', start: 'Mar 2021', end: 'Present', lines: 4 }, { employer: 'Carewell', title: 'Engineer', start: '05/2016', end: 'Feb 2021', lines: 2 }], skills: ['Playwright', 'SQL', 'TypeScript', 'Docker', 'GitHub Actions', 'Selenium', 'Postman', 'Python', 'Jenkins', 'Git'], keywords: { of: ['Playwright', 'SQL'], shown: ['Playwright', 'SQL'] }, words: 400, layout: [], readBack: 100, ...over });

test('a strong resume gets 100, a weak one little, and every lost point says why', () => {
  const good = S.score(doc()); assert.deepEqual(good.fixes.map(f => [f.id, f.got, f.of]), []); assert.equal(good.score, 100); assert.equal(good.label, 'Excellent'); assert.equal(good.parts.length, 18); assert.equal(good.parts.reduce((n, p) => n + p.of, 0), 100); assert.equal(good.groups.reduce((n, g) => n + g.got, 0), 100); assert.equal(good.groups.length, 5);
  const weak = S.score(doc({ contact: { first_name: 'S', last_name: 'R' }, headline: '', summary: '', lines: [{ at: 'roles.0.0', text: 'Responsible for testing, I am a team player' }], roles: [{ employer: 'A', start: '2019', end: '', lines: 1 }], skills: ['SQL', 'Git'], keywords: null, words: 90, layout: ['tables', 'columns'], readBack: null }));
  assert.ok(weak.score < 30, String(weak.score)); assert.equal(weak.label, 'Weak'); assert.match(weak.parts.find(p => p.id === 'readable').fix, /tables/); assert.deepEqual(weak.parts.find(p => p.id === 'weak').lines, ['roles.0.0']); assert.ok(weak.fixes.every(f => f.fix && f.got < f.of)); assert.ok(weak.fixes[0].of - weak.fixes[0].got >= weak.fixes.at(-1).of - weak.fixes.at(-1).got);
  const one = S.score(doc({ lines: doc().lines.map((l, i) => (i ? l : { ...l, text: 'Helped the team with the Playwright suite of 850 tests' })) })); assert.ok(one.score < 100); assert.deepEqual(one.parts.find(p => p.id === 'weak').lines, ['roles.0.0']); assert.deepEqual(S.score(doc()), S.score(doc()), 'the same resume, the same number');
});

function setup(t) {
  const store = tempStore(t), p = samProfile(store), f = x => (p.facts.find(y => y.label === x) || p.facts.find(y => y.label.includes(x))).id, [bright] = p.experience.map(e => e.id);
  const raw = { headline: 'QA Automation Lead', summary: null, skills: [{ group: 'Test automation', items: [{ label: 'Playwright', ref: f('Playwright') }] }], roles: [{ ref: bright, bullets: [{ text: 'Helped with a team of automation engineers', refs: [f('Led a team')] }, { text: 'Playwright suite of tests', refs: [f('850 tests')] }] }], projects: [] };
  const answers = { resume_master: { ...raw, summary: { text: '', refs: ['none'] } }, resume_rank: { changes: [], asks: [] }, resume_answer: { text: '' } }, seen = [], brain = fakeBrain(o => { seen.push(o); return answers[o.kind]; });
  return { store, p, f, answers, seen, ctx: { store, brain, settings: () => ({ creativity: 'balanced', template: 'classic', secondCheck: false }), dir: store.dir } };
}

test('rank it higher: true changes are offered, applied and scored again; false ones never', async t => {
  const { ctx, store, f, answers } = setup(t), r = await studio.makeMaster(ctx), before = R.measure(store, r);
  answers.resume_rank = { changes: [
    { at: 'roles.0.0', text: 'Led a team of 4 automation engineers testing a payments API', refs: [f('Led a team')], why: 'It starts strong and has a number.' },
    { at: 'roles.0.1', text: 'Built a Playwright suite of 9,000 tests', refs: [f('850 tests')], why: 'Bigger number.' },
    { at: 'headline', text: 'Chief Technology Officer', refs: [], why: 'Higher rank.' },
    { at: 'summary', text: 'QA automation lead who built a Playwright suite of 850 tests. Works on payments software and keeps releases quick for the whole team.', refs: [f('850 tests')], why: 'There was none.' },
    { at: 'roles.7.0', text: 'Built something', refs: [], why: 'No such line.' }], asks: [{ at: 'roles.0.1', question: 'How many people used it?', example: '12 engineers' }] };
  const v = await R.advise(ctx, r.id), ats = v.changes.map(c => c.at); assert.ok(ats.includes('roles.0.0')); assert.ok(ats.includes('summary')); assert.ok(!ats.includes('headline')); assert.ok(!v.changes.some(c => /9,000/.test(c.text))); assert.match(v.left.map(x => x.why).join(), /9,000/);
  assert.ok(ats.includes('skills'), 'confirmed skills that were left out are added'); assert.ok(v.after > before.score); assert.equal(v.changes.find(c => c.at === 'roles.0.0').was, studio.get(store, r.id).content.roles[0].bullets[0].text); assert.equal(v.asks[0].question, 'How many people used it?');
  const done = await R.apply(ctx, r.id); assert.equal(done.before, before.score); assert.equal(done.after, v.after, 'the promised number is the real one'); const now = studio.get(store, r.id); assert.equal(now.issues.length, 0); assert.equal(now.content.roles[0].bullets[0].text, 'Led a team of 4 automation engineers testing a payments API');
  const h = R.view(store, now); assert.deepEqual(h.history.map(x => x.score), [before.score, done.after]); assert.equal(h.changes.length, 0); assert.equal(h.asks.length, v.asks.length); await assert.rejects(R.apply(ctx, r.id), /Nothing is chosen/);
});

test('only the ticked changes are made, and none is made to a resume that changed meanwhile', async t => {
  const { ctx, store, f, answers } = setup(t), r = await studio.makeMaster(ctx); answers.resume_rank = { changes: [{ at: 'roles.0.0', text: 'Led a team of 4 automation engineers testing a payments API', refs: [f('Led a team')], why: 'Strong.' }], asks: [] };
  const v = await R.advise(ctx, r.id), n = v.changes.findIndex(c => c.at === 'roles.0.0'); await R.apply(ctx, r.id, [n]); assert.ok(!studio.get(store, r.id).content.skills[0].items.some(i => i.label === 'SQL'));
  await R.advise(ctx, r.id); studio.edit(store, r.id, 'headline', 'QA Lead'); const w = R.view(store, studio.get(store, r.id)); assert.equal(w.stale, true); assert.equal(w.changes.length, 0);
});

test('the user’s own answer becomes a confirmed fact and a line; what the AI adds to it does not', async t => {
  const { ctx, store, answers } = setup(t), r = await studio.makeMaster(ctx); answers.resume_rank = { changes: [], asks: [{ at: 'roles.0.new', question: 'What else did you do?', example: '' }, { at: 'roles.0.1', question: 'How many tests?', example: '' }] };
  let v = await R.advise(ctx, r.id); answers.resume_answer = { text: 'Trained 12 support people on release checks' }; const a = await R.answer(ctx, r.id, v.asks[0].n, 'I trained 12 support people on release checks'); assert.ok(a.after >= a.before); let c = studio.get(store, r.id); assert.ok(c.content.roles[0].bullets.some(b => /12 support people/.test(b.text))); assert.equal(c.issues.length, 0); assert.ok(P.verified(store).facts.some(x => /12 support people/.test(x.label)));
  v = R.view(store, c); assert.ok(!v.asks.some(x => x.question === 'What else did you do?')); answers.resume_answer = { text: 'Built 400 tests with Kubernetes and Rust' }; const q = v.asks.find(x => x.question === 'How many tests?'), b = await R.answer(ctx, r.id, q.n, 'about 400'); assert.ok(!/Rust|Kubernetes/.test(b.line), b.line); assert.match(b.line, /about 400/); assert.equal(studio.get(store, r.id).issues.length, 0);
  answers.resume_answer = { text: '' }; answers.resume_rank.asks = [{ at: 'roles.0.new', question: 'Anything else?', example: '' }]; v = await R.advise(ctx, r.id); await assert.rejects(R.answer(ctx, r.id, v.asks[0].n, 'dunno'), /does not answer/); R.skip(store, r.id, v.asks[0].n); assert.equal(R.view(store, studio.get(store, r.id)).asks.length, v.asks.length - 1);
});

test('for one job: a skill it asks for is offered as a question, never written in unasked', async t => {
  const { ctx, store, answers } = setup(t); store.run("INSERT INTO job (id,title,company,location,description_md,status) VALUES ('j1','QA Automation Lead','Fern','Remote','We need Playwright, SQL and Kafka.','new')"); answers.job_read = { must: ['Playwright', 'SQL', 'Kafka'], nice: [], duties: [], seniority: 'lead', years: null, clearance: false, license: '', sponsorship: 'unknown', onsite: 'remote' }; answers.resume_tailored = answers.resume_master;
  const r = await studio.tailor(ctx, 'j1'); assert.match(L.plain(r.blocks), /SQL/, 'a confirmed skill the job asks for is always in'); assert.deepEqual(r.keywords.suggest, []); assert.ok(!/Kafka/.test(L.plain(r.blocks)));
  const v = await R.advise(ctx, r.id), ask = v.asks.find(a => a.kind === 'skill'); assert.equal(ask.term, 'Kafka'); await R.answer(ctx, r.id, ask.n, 'yes'); const c = studio.get(store, r.id); assert.ok(c.content.skills[0].items.some(i => i.label === 'Kafka')); assert.equal(c.issues.length, 0);
});
