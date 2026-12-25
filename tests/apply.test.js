const test = require('node:test');
const assert = require('node:assert/strict');
const sources = require('../app/discovery/sources');
const hunt = require('../app/discovery/hunt');
const questions = require('../app/qa/questions');
const { Applier, list, stage } = require('../app/apply/engine');
const { Autopilot, today, inHours, siteOk, siteStop } = require('../app/apply/autopilot');
const { choose, HEARD, heard } = require('../app/apply/fields');
const { jobs } = require('../app/practice/server');
const P = require('../app/profile/profile');
const { tempStore } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');
const { FakeHands, fakeSite } = require('./fake-hands');

const BASE = { creativity: 'balanced', template: 'classic', secondCheck: false, coverLetters: 'asked', applyMode: 'review', whenSilent: 'later', answerMinutes: 1, quota: 10, minFit: 40, hoursFrom: 0, hoursTo: 24, workDays: [0, 1, 2, 3, 4, 5, 6], autopilot: true, paused: false, huntDays: 21, plan: 'claude' };
async function setup(t, over = {}) {
  const store = tempStore(t); sources.seedPractice(store); const p = samProfile(store), site = fakeSite(), said = [], stops = [], id = x => p.facts.find(f => f.label.includes(x)).id;
  const settings = { ...BASE, ...over }, raw = { headline: 'QA Automation Lead', summary: { text: 'QA automation lead with 9 years of experience.', refs: [p.experience[0].id] }, skills: [{ group: 'Skills', items: [{ label: 'SQL', ref: p.facts.find(f => f.label === 'SQL').id }] }], roles: p.experience.map(e => ({ ref: e.id, bullets: [] })), projects: [] };
  const answers = { job_read: { must: ['Playwright'], nice: [], duties: [], seniority: 'lead', years: null, clearance: false, license: '', sponsorship: 'unknown', onsite: 'remote' }, resume_tailored: raw, answer_match: { match: 0, sure: false }, form_essay: { can_answer: true, sentences: [{ text: 'I built the Playwright regression suite at Brightpay, 850 tests that run on every pull request there.', refs: ['F2', id('850 tests')] }, { text: 'It cut the release check from 3 days to 4 hours.', refs: [id('850 tests')] }] } };
  const brain = fakeBrain(o => answers[o.kind]), ctx = { store, brain, settings: () => settings, dir: store.dir, fast: true, stillOpen: async () => true, openHands: async o => new FakeHands(site, o), notify: (kind, x) => said.push([kind, x]), siteStop: (s, why) => { stops.push([s, why]); siteStop(ctx, s, why); } };
  for (const j of jobs) hunt.upsert(store, require('../app/discovery/ats-public').normalize({ title: j.title, company: j.company, location: j.location, url: 'http://127.0.0.1:1/jobs/' + j.id, description: j.description, salary: j.salary, date: new Date(Date.now() - j.posted * 86400e3).toISOString() }), 'practice');
  hunt.scoreByRules(store, store.all('SELECT id FROM job').map(x => x.id));
  const applier = new Applier(ctx), job = part => store.get('SELECT * FROM job WHERE apply_url LIKE ?', '%/' + part).id;
  return { store, site, said, stops, ctx, applier, settings, answers, brain, job, auto: new Autopilot(ctx, applier) };
}

test('a four-page form: questions first, then ready, with the user-only fields untouched', async t => {
  const { applier, store, site, said, job } = await setup(t), id = applier.add(job('northstar-qa-lead'));
  assert.equal(await applier.prepare(id), 'needs_answer'); const q = questions.open(store); assert.deepEqual(q.map(x => x.question), ['How many years of experience do you have with Kafka?']); assert.equal(said[0][0], 'question');
  assert.throws(() => questions.answer(store, q[0].id, 'a few'), /number/); questions.answer(store, q[0].id, '0');
  assert.equal(await applier.prepare(id, { resumePage: true }), 'needs_you', 'work authorization is required on page 3, and only the user may answer it');
  const a = list(store).find(x => x.id === id); assert.deepEqual(a.left.filter(l => l.required).map(l => l.label), ['Are you legally authorized to work in the United States?', 'Will you now or in the future require visa sponsorship?']); assert.equal(a.left[0].hint, 'Yes');
  assert.ok(!site.typed.some(([l]) => /authorized|sponsorship|gender|veteran|disability|certify/i.test(l))); assert.equal(a.answers.find(x => /hear about/.test(x.label)).value, 'Company website', 'Alo knows where he found the job');
  applier.confirm(id, { 'Are you legally authorized to work in the United States?': 'Yes', 'Will you now or in the future require visa sponsorship?': 'No' });
  assert.equal(await applier.prepare(id, { resumePage: true }), 'ready'); assert.deepEqual(site.typed.filter(([l]) => /authorized|sponsorship/i.test(l)).map(x => x[1]), ['Yes', 'No']);
  const r = list(store).find(x => x.id === id); assert.ok(r.left.some(l => l.signs && /certify/.test(l.label))); assert.ok(r.left.some(l => l.label === 'Gender')); assert.ok(r.picture); assert.equal(site.submits, 0); assert.match(r.answers.find(x => /proud/.test(x.label)).value, /850 tests/);
  await assert.rejects(applier.submit(id), /One step is yours first: “I certify/, 'the certify box is still empty'); assert.equal(site.submits, 0); assert.equal(list(store).find(x => x.id === id).state, 'ready');
  site.opened[0].values.certify = 'yes'; assert.equal(await applier.submit(id), 'submitted');
  const done = list(store).find(x => x.id === id); assert.equal(done.confirmation, 'APP-12AB34'); assert.equal(site.sent.length, 1); assert.equal(site.uploads.length, 1); assert.throws(() => applier.add(job('northstar-qa-lead')), /already applied/);
});

test('the same question in other words is not asked again', async t => {
  const { applier, store, answers, job } = await setup(t); answers.answer_match = { match: 1, sure: true };
  require('../app/qa/library').save(store, { canonical: 'How many years of experience do you have with Kafka?', answer: '2', answer_type: 'number' }); require('../app/qa/library').save(store, { canonical: 'Have you led a team of engineers?', answer: 'Yes', answer_type: 'yesno' });
  const id = applier.add(job('orbit-senior-qa')), s = await applier.prepare(id); assert.equal(questions.open(store).length, 0); assert.equal(s, 'ready'); assert.equal(list(store)[0].answers.find(a => /Kafka/.test(a.label)).value, '2');
});

test('sign-in walls, robot checks and closed jobs stop the work', async t => {
  const { applier, store, site, stops, job } = await setup(t);
  const a = applier.add(job('daylight-sdet')); assert.equal(await applier.prepare(a), 'needs_you'); assert.match(list(store)[0].waiting, /never type passwords/); assert.equal(site.typed.length, 0);
  site.signedIn = true; assert.equal(await applier.prepare(a, { resumePage: true }), 'needs_answer');
  const c = applier.add(job('copper-test-architect')); assert.equal(await applier.prepare(c), 'needs_you'); assert.match(stops[0][1], /robot check/);
  const l = applier.add(job('lumen-qa-lead')); assert.equal(await applier.prepare(l), 'skipped'); assert.equal(hunt.getJob(store, job('lumen-qa-lead')).status, 'closed');
  assert.throws(() => applier.add(job('quickcash-remote')), /scam/);
});

test('without auto mode nothing goes out alone, also when it was on before', async t => {
  const { applier, site, job } = await setup(t, { applyMode: 'auto', autopilot: false }); assert.equal(await applier.prepare(applier.add(job('pelican-qa-analyst'))), 'ready'); assert.equal(site.sent.length, 0);
});

test('full auto submits only when no step belongs to the user', async t => {
  const { applier, store, site, settings, job } = await setup(t, { applyMode: 'auto', autopilot: true }), id = applier.add(job('pelican-qa-analyst'));
  assert.equal(await applier.prepare(id), 'submitted'); assert.equal(site.sent[0].values.start, 'Two weeks'); assert.equal(list(store)[0].mode, 'auto');
  settings.applyMode = 'after5'; const h = applier.add(job('fieldwork-designer')); assert.equal(await applier.prepare(h), 'ready');
  settings.applyMode = 'auto'; require('../app/qa/library').save(store, { canonical: 'Years of hands-on Kafka experience', answer: '0', answer_type: 'number' }); require('../app/qa/library').save(store, { canonical: 'Have you led a team of engineers?', answer: 'Yes', answer_type: 'yesno' });
  const o = applier.add(job('orbit-senior-qa')); assert.equal(await applier.prepare(o), 'ready'); assert.equal(site.sent.length, 1);
});

test('no confirmation means it is never called submitted, and it is never sent twice', async t => {
  const { applier, store, site, job } = await setup(t), id = applier.add(job('pelican-qa-analyst')); await applier.prepare(id); site.confirmLost = true;
  assert.equal(await applier.submit(id), 'needs_you'); assert.equal(list(store)[0].submittedAt, null); await assert.rejects(applier.submit(id), /not ready/); assert.equal(site.submits, 1);
  store.run("UPDATE application SET state='submitting' WHERE id=?", id); applier.recover(); assert.equal(list(store)[0].state, 'needs_you');
  store.run("UPDATE application SET state='filling' WHERE id=?", id); applier.recover(); assert.equal(list(store)[0].state, 'queued');
});

test('a ready form whose window was closed is filled again before it is sent', async t => {
  const { applier, site, job } = await setup(t), id = applier.add(job('pelican-qa-analyst')); await applier.prepare(id); applier.closePage(id); assert.equal(await applier.submit(id), 'submitted'); assert.equal(site.opened.length, 2); assert.equal(site.sent.length, 1);
});

test('autopilot stops at the number, saves silent ones for later, and picks them up when answered', async t => {
  const { auto, store, settings, applier } = await setup(t, { quota: 2, minFit: 50 }); const qa = require('../app/qa/library'); qa.save(store, { canonical: 'Years of hands-on Kafka experience', answer: '0', answer_type: 'number' }); qa.save(store, { canonical: 'Have you led a team of engineers?', answer: 'Yes', answer_type: 'yesno' }); const run = async () => { auto.nextAt = 0; return auto.tick(); };
  const states = []; for (let i = 0; i < 9; i++) { const r = await run(); if (!r) break; states.push(r.state); }
  assert.equal(today(store), 2); assert.match(auto.status, /Done for today/); assert.ok(states.filter(s => s === 'ready').length === 2, states.join());
  const waiting = list(store).filter(a => a.state === 'needs_answer'); assert.ok(waiting.length);
  assert.equal(auto.timeouts(Date.now() + 2 * 60000), waiting.length); assert.equal(list(store).find(a => a.id === waiting[0].id).state, 'later');
  for (const q of questions.open(store).filter(x => x.application_id === waiting[0].id)) questions.answer(store, q.id, '1'); assert.equal(auto.answered(waiting[0].id), true); assert.equal(applier.row(waiting[0].id).state, 'queued');
  settings.quota = 5; const again = await run(); assert.equal(again.id, waiting[0].id);
});

test('a plan limit pauses the line and it goes on later', async t => {
  const { auto, store, answers, job, applier } = await setup(t); answers.resume_tailored = Object.assign(new Error('Your Claude plan hit its usage limit for now.'), { kind: 'limit' });
  applier.add(job('pelican-qa-analyst')); const r = await auto.tick(); assert.equal(r.limit, true); assert.equal(list(store)[0].state, 'queued'); auto.nextAt = 0; assert.equal(await auto.tick(), null); assert.match(auto.status, /plan’s limit/);
  store.saveSetting('limitUntil', new Date(Date.now() - 1000).toISOString()); delete answers.resume_tailored.kind; assert.equal(auto.gate(), '');
});

test('hours, caps and switched-off sites hold the line', async t => {
  const { ctx, store, auto, settings } = await setup(t); const d = new Date('2026-12-23T10:00:00');
  assert.equal(inHours({ ...settings, hoursFrom: 8, hoursTo: 20 }, d), true); assert.equal(inHours({ ...settings, hoursFrom: 12, hoursTo: 20 }, d), false); assert.equal(inHours({ ...settings, hoursFrom: 22, hoursTo: 11 }, d), true); assert.equal(inHours({ ...settings, workDays: [1] }, d), false);
  sources.setEnabled(store, 'practice', 'apply', false); assert.equal(siteOk(ctx, 'practice').ok, false); assert.equal(await auto.tick(), null); assert.match(auto.status, /Nothing left/); assert.equal(siteOk(ctx, 'linkedin').ok, false);
  sources.setEnabled(store, 'greenhouse', 'apply', true); assert.equal(siteOk(ctx, 'greenhouse').ok, true); siteStop(ctx, 'greenhouse', 'Robot check.'); assert.match(siteOk(ctx, 'greenhouse').reason, /resting today/);
});

test('after sending, the stage is the user’s to change', async t => { const { applier, store, job } = await setup(t), id = applier.add(job('pelican-qa-analyst')); stage(store, id, 'interview'); assert.equal(list(store)[0].label, 'Interview'); assert.ok(list(store)[0].submittedAt); assert.throws(() => stage(store, id, 'queued'), /Unknown stage/); });

test('choices are matched by meaning, never by luck', () => {
  assert.equal(choose(['0 to 2', '3 to 5', '6 to 9', '10 or more'], '8'), '6 to 9'); assert.equal(choose(['0-2', '3-5', '5+'], '12'), '5+'); assert.equal(choose(['Yes', 'No'], 'Yes, W2 only'), 'Yes'); assert.equal(choose(['Less than $100,000', '$100,000 - $150,000', '$150,000+'], '165000'), '$150,000+');
  assert.equal(choose(['I am authorized to work', 'I am not authorized'], 'Yes'), 'I am authorized to work'); assert.equal(choose(['I am authorized to work', 'I am not authorized'], 'No'), 'I am not authorized'); assert.equal(choose(['80k-100k', '100k-140k'], '120000'), '100k-140k'); assert.equal(choose(['Red', 'Blue'], 'Green'), null);
});

test('a finished form can be sent while Alo works on another one', async t => {
  const { applier, site, job } = await setup(t), a = applier.add(job('pelican-qa-analyst')); await applier.prepare(a);
  const b = applier.add(job('fieldwork-designer')), other = applier.prepare(b); assert.equal(applier.running, b);
  const [x, y, z] = await Promise.all([applier.submit(a), applier.submit(a).catch(e => e.message), other]);
  assert.equal(x, 'submitted'); assert.match(y, /being sent already/); assert.notEqual(z, 'failed'); assert.equal(site.sent.length, 1); assert.equal(applier.sending.size, 0);
});

test('"How did you hear about us?" is answered with where Alo really found the job', async t => {
  const { store, job } = await setup(t), j = hunt.getJob(store, job('northstar-qa-lead')), set = id => { sources.seed(store); store.run('DELETE FROM job_listing WHERE job_id=?', j.id); store.run('INSERT INTO job_listing VALUES (?,?,?,?)', j.id, id, null, '2026-01-01'); };
  for (const q of ['How did you hear about us?', 'Where did you first hear about this position?', 'How did you find out about Northstar Labs?', 'How did you learn about this opportunity?']) assert.ok(HEARD.test(q), q);
  for (const q of ['Where did you learn SQL?', 'How did you see the project through?', 'Who referred you?']) assert.ok(!HEARD.test(q), q);
  const all = ['Employee referral', 'LinkedIn', 'Company Careers Page', 'Job board (Indeed, Dice)', 'Recruiter', 'Other'];
  set('lever'); assert.equal(heard(store, j, all), 'Company Careers Page'); assert.equal(heard(store, j, ['A friend', 'LinkedIn', 'Other']), null, 'nothing true to choose: the user is asked'); assert.equal(heard(store, j), `${j.company} careers page`);
  set('linkedin'); assert.equal(heard(store, j, all), 'LinkedIn'); set('dice'); assert.equal(heard(store, j, all), 'Job board (Indeed, Dice)'); set('remoteok'); assert.equal(heard(store, j, ['Friend', 'Online search', 'Radio']), 'Online search'); assert.equal(heard(store, j), 'Remote OK');
  const mine = await hunt.addManual({ store }, { title: 'Tester', company: 'Acme', description: 'Test things.', url: 'https://jobs.lever.co/acme/1' }, 'lever'); assert.equal(heard(store, hunt.getJob(store, mine), all), null, 'a job the user brought: only they know');
});
