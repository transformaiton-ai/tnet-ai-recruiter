const test = require('node:test');
const assert = require('node:assert/strict');
const sources = require('../app/discovery/sources');
const hunt = require('../app/discovery/hunt');
const questions = require('../app/qa/questions');
const qa = require('../app/qa/library');
const daily = require('../app/apply/daily');
const { Applier, list } = require('../app/apply/engine');
const { Autopilot } = require('../app/apply/autopilot');
const { window24 } = require('../app/apply/allowance');
const { plan, DECLINE } = require('../app/apply/fields');
const { truthOnly, mayTick } = require('../app/apply/truth');
const { jobs } = require('../app/practice/server');
const { normalize } = require('../app/discovery/ats-public');
const { tempStore, bought } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');
const { FakeHands, fakeSite } = require('./fake-hands');

const BASE = { creativity: 'balanced', template: 'classic', secondCheck: false, coverLetters: 'asked', applyMode: 'review', whenSilent: 'later', answerMinutes: 1, quota: 10, minFit: 40, hoursFrom: 0, hoursTo: 24, workDays: [], autopilot: false, paused: false, plan: 'claude', dnd: false, tailor: true, standingAnswers: false };
function setup(t, { bought: mine = 'unlimited', ...over } = {}, hands = o => new FakeHands(o.site, o)) {
  if (mine) bought(t, mine); const store = tempStore(t); sources.seedPractice(store); const p = samProfile(store), site = fakeSite(), said = [], settings = { ...BASE, ...over };
  const raw = { headline: 'QA Automation Lead', summary: { text: 'QA automation lead with 9 years of experience.', refs: [p.experience[0].id] }, skills: [{ group: 'Skills', items: [{ label: 'SQL', ref: p.facts.find(f => f.label === 'SQL').id }] }], roles: p.experience.map(e => ({ ref: e.id, bullets: [] })), projects: [] }, bullet = p.facts.find(f => f.label.includes('850 tests')).id;
  const answers = { resume_tailored: raw, answer_match: { match: 0, sure: false }, job_read: { must: ['Playwright'], nice: [], duties: [], seniority: 'lead', years: null, clearance: false, license: '', sponsorship: 'unknown', onsite: 'remote' }, form_essay: { can_answer: true, sentences: [{ text: 'I built the Playwright regression suite at Brightpay, 850 tests that run on every pull request there.', refs: ['F2', bullet] }, { text: 'It cut the release check from 3 days to 4 hours.', refs: [bullet] }] } };
  const ctx = { store, brain: fakeBrain(o => answers[o.kind]), settings: () => settings, dir: store.dir, fast: true, stillOpen: async () => true, openHands: async o => hands({ ...o, site }), notify: (kind, x) => said.push([kind, x]) };
  for (const j of jobs) hunt.upsert(store, normalize({ title: j.title, company: j.company, location: j.location, url: 'http://127.0.0.1:1/jobs/' + j.id, description: j.description, salary: j.salary, date: new Date(Date.now() - j.posted * 86400e3).toISOString() }), 'practice');
  hunt.scoreByRules(store, store.all('SELECT id FROM job').map(x => x.id));
  const applier = new Applier(ctx), desk = { store, ctx, applier, autopilot: new Autopilot(ctx, applier) }, id = part => store.get('SELECT id FROM job WHERE apply_url LIKE ?', '%/' + part).id;
  const run = async () => { const out = []; for (let i = 0; i < 30; i++) { desk.autopilot.nextAt = 0; const r = await desk.autopilot.tick(); if (!r) break; out.push(r.state); } return out; };
  return { store, site, said, desk, settings, id, run, answers, applier };
}
const state = (store, jobId) => list(store).find(a => a.jobId === jobId)?.state;

test('the list holds the best jobs up to the daily number, and a removed one makes room for the next', t => {
  const { desk, store, id } = setup(t, { quota: 2 }), a = daily.build(desk); assert.equal(a.jobs.length, 2); assert.equal(a.want, 2); assert.ok(a.jobs[0].fit >= a.jobs[1].fit); assert.ok(a.more > 0);
  assert.deepEqual(daily.build(desk).jobs.map(j => j.id), a.jobs.map(j => j.id), 'the list stays the same until the user changes it');
  const b = daily.remove(desk, a.jobs[0].id); assert.equal(b.jobs.length, 2); assert.ok(!b.jobs.some(j => j.id === a.jobs[0].id)); assert.equal(hunt.getJob(store, a.jobs[0].id).status, 'skipped'); assert.equal(b.removed, 1);
  assert.ok(!a.jobs.concat(b.jobs).some(j => j.id === id('quickcash-remote')), 'a scam is never on the list');
});

test('approve all: Alo sends what he can, collects the questions, and asks them at the end', async t => {
  const { desk, store, site, said, run, id } = setup(t, { dnd: true, standingAnswers: true }), n = daily.approve(desk, { send: true }); assert.ok(n >= 4);
  const states = await run(); assert.ok(states.includes('submitted'), states.join()); assert.ok(states.includes('needs_answer'));
  const done = said.filter(([k]) => k === 'batch_done'); assert.equal(done.length, 1); assert.equal(said.at(-1)[0], 'batch_done', 'the summary comes last'); assert.equal(done[0][1].total, n); assert.ok(done[0][1].questions > 0); assert.ok(done[0][1].signIn >= 1);
  const before = site.sent.length, waiting = [...questions.open(store)]; assert.ok(waiting.length > 1);
  for (let i = 0; i < 4 && questions.open(store).length; i++) { while (questions.open(store).length) { const q = questions.open(store)[0], r = questions.answer(store, q.id, q.options ? q.options[0] : q.field_type === 'number' ? '0' : 'Yes'); [r.applicationId, ...r.also].forEach(x => desk.autopilot.answered(x)); } await run(); }
  assert.ok(site.sent.length > before, 'the answered ones went on by themselves'); assert.equal(state(store, id('orbit-senior-qa')), 'submitted');
  const orbit = site.sent.find(s => s.job === 'orbit-senior-qa').values; assert.equal(orbit.auth, 'Yes'); assert.equal(orbit.visa, 'No'); assert.match(orbit.gender, /wish to answer/);
});

test('without the saved-answers switch, a required legal question holds the application', async t => {
  const { desk, store, site, id, run } = setup(t); qa.save(store, { canonical: 'Years of hands-on Kafka experience', answer: '0', answer_type: 'number' }); qa.save(store, { canonical: 'Have you led a team of engineers?', answer: 'Yes', answer_type: 'yesno' });
  daily.approve(desk, { send: true, only: [id('orbit-senior-qa')] }); await run(); assert.equal(state(store, id('orbit-senior-qa')), 'ready'); assert.equal(site.sent.length, 0);
});

test('"I press Submit" fills everything in and sends nothing', async t => {
  const { desk, store, site, run, id } = setup(t, { applyMode: 'auto' }); daily.approve(desk, { send: false, only: [id('pelican-qa-analyst')] }); await run(); assert.equal(state(store, id('pelican-qa-analyst')), 'ready'); assert.equal(site.submits, 0);
});

test('a box that signs something is never ticked, saved answers or not', async t => {
  const { desk, store, site, run, id } = setup(t, { standingAnswers: true }); qa.save(store, { canonical: 'How many years of experience do you have with Kafka?', answer: '0', answer_type: 'number' }); qa.save(store, { canonical: 'How did you hear about us?', answer: 'Job board', answer_type: 'choice' });
  daily.approve(desk, { send: true, only: [id('northstar-qa-lead')] }); await run(); const a = list(store)[0]; assert.equal(a.state, 'ready'); assert.deepEqual(a.left.filter(l => l.required).map(l => l.signs), [true]); assert.equal(site.submits, 0); assert.ok(!site.typed.some(([l]) => /certify/i.test(l)));
});

test('Chrome out of reach: the job stays in line and the user is told once', async t => {
  let there = false; const { desk, store, said, run, id, site } = setup(t, {}, o => { if (!there) throw Object.assign(new Error('I can’t reach your Chrome.'), { kind: 'chrome' }); return new FakeHands(o.site, o); });
  daily.approve(desk, { send: true, only: [id('pelican-qa-analyst')] }); await run(); assert.equal(state(store, id('pelican-qa-analyst')), 'queued'); assert.equal(said.filter(([k]) => k === 'held').length, 1); assert.equal(desk.autopilot.status, 'Waiting for your Chrome');
  there = true; desk.autopilot.tryAgain(); await run(); assert.equal(state(store, id('pelican-qa-analyst')), 'submitted'); assert.equal(site.sent.length, 1);
});

test('one sign-in lets every application for that site go on', async t => {
  const { desk, store, site, said, run, id } = setup(t); daily.approve(desk, { send: true, only: [id('daylight-sdet')] }); await run(); const a = list(store)[0]; assert.equal(a.needs, 'sign_in'); assert.ok(said.some(([k]) => k === 'sign_in'));
  site.signedIn = true; assert.equal(desk.autopilot.signedIn(a.id), 1); await run(); assert.notEqual(list(store)[0].needs, 'sign_in');
});

// Writes an application that got ready at this time, or was sent by the user alone.
const past = (store, id, at, { by = 'review', kind = 'ready', detail = '' } = {}) => { store.run("INSERT INTO application (id,job_id,state,mode,created_at,updated_at) VALUES (?,?,'submitted',?,?,?)", id, 'j' + id, by, at, at); store.run('INSERT INTO application_event (application_id,at,kind,detail) VALUES (?,?,?,?)', id, at, kind, detail); };
const back = h => new Date(Date.now() - h * 3600e3).toISOString();

test('5 a day are free, however the job came in, and the refusal says when the next ones open', async t => {
  const { desk, store, applier, settings, said } = setup(t, { bought: null, minFit: 40 }), pelican = store.get("SELECT id FROM job WHERE apply_url LIKE '%pelican%'").id; for (let i = 0; i < 4; i++) past(store, 'x' + i, back(3));
  assert.equal(applier.left(), 1); assert.equal(daily.build(desk).jobs.length, 1); past(store, 'x4', back(2));
  assert.equal(applier.left(), 0); assert.equal(daily.build(desk).jobs.length, 0); assert.throws(() => applier.add(pelican), e => e.kind === 'allowance' && /today’s 5 applications\. The next 5 open (today|tomorrow) at \d+:00 [AP]M/.test(e.message));
  settings.autopilot = true; settings.workDays = [0, 1, 2, 3, 4, 5, 6]; assert.equal(desk.autopilot.pick(), null); assert.match(desk.autopilot.status, /The next 5 open/); desk.autopilot.pick(); assert.equal(said.filter(([k]) => k === 'allowance').length, 1, 'said once');
  bought(t, 'pro'); assert.equal(applier.left(), 5, 'a bigger plan opens more at once'); assert.ok(desk.autopilot.pick());
});
test('the number opens again 24 hours after the first one, on the full hour, and never drifts', t => {
  const { store } = setup(t), at = h => new Date(2027, 0, 10, 9, 20).getTime() + h * 3600e3, w = (h, x = {}) => past(store, 'y' + h + (x.id || ''), new Date(at(h)).toISOString(), x);
  w(0); w(2); w(5); assert.deepEqual([window24(store, at(6)).used, new Date(window24(store, at(6)).opens).getHours(), new Date(window24(store, at(6)).opens).getMinutes()], [3, 9, 0]);
  assert.equal(window24(store, at(23.6)).used, 3); assert.equal(window24(store, at(23.7)).used, 0); assert.equal(window24(store, at(23.7)).opens, null);
  w(24); assert.equal(window24(store, at(25)).used, 1); assert.equal(new Date(window24(store, at(25)).opens).getHours(), 9);
  w(26, { by: 'you', kind: 'submitted' }); w(27, { kind: 'submitted', detail: 'Changed by you', by: null }); assert.equal(window24(store, at(28)).used, 1, 'what the user sends alone is free');
});
test('what the user saved for later is never sent by auto mode, only from the list they approve', t => {
  const { desk, store, settings } = setup(t, { autopilot: true, workDays: [0, 1, 2, 3, 4, 5, 6] }); settings.minFit = 0; store.run("UPDATE job SET status='saved'"); assert.equal(desk.autopilot.pick(), null); assert.ok(daily.build(desk).jobs.length > 0);
});

test('with one resume for all jobs, no new one is written', async t => {
  const { desk, store, run, id } = setup(t, { tailor: false }); daily.approve(desk, { send: true, only: [id('pelican-qa-analyst')] }); await run(); assert.match(list(store)[0].notes, /main resume/); assert.equal(store.get('SELECT COUNT(*) n FROM resume').n, 0);
});

test('stopping the list keeps what was sent and holds the rest', async t => { const { desk, store } = setup(t), n = daily.approve(desk); assert.equal(daily.stop(desk), n); assert.ok(list(store).every(a => a.state === 'later' && !a.approved)); });

test('ways to say "I don’t wish to answer"', () => { for (const s of ['I don’t wish to answer', 'I do not want to answer', 'Decline to self-identify', 'Prefer not to say', 'Choose not to disclose', 'I don\'t wish to answer']) assert.match(s, DECLINE); for (const s of ['No', 'I am not a protected veteran', 'Male', 'No, I do not have a disability']) assert.doesNotMatch(s, DECLINE); assert.equal(typeof plan, 'function'); });

test('when the connection breaks right after Submit, the application is never sent a second time', async t => {
  for (const kind of ['chrome', 'limit', undefined]) {
    let broken = true; const hands = o => { const h = new FakeHands(o.site, o), press = h.press.bind(h); h.press = async (b, x) => { await press(b, x); if (x?.send && broken) throw Object.assign(new Error('Chrome is gone'), { kind, again: kind === 'chrome' }); }; return h; };
    const { desk, store, site, run, id } = setup(t, { standingAnswers: true }, hands), job = id('pelican-qa-analyst'); daily.approve(desk, { send: true, only: [job] }); await run();
    assert.equal(site.submits, 1); assert.equal(state(store, job), 'needs_you', `after ${kind}`); assert.match(list(store).find(a => a.jobId === job).waiting, /if it went through/); broken = false; desk.autopilot.tryAgain(); await run(); assert.equal(site.submits, 1, 'only the user decides what comes next');
  }
});

test('a page that stays silent gets one more try with a fresh form, not more', async t => {
  let silent = 1; const hands = o => { const h = new FakeHands(o.site, o), fill = h.fillMany.bind(h); h.fillMany = async x => { if (silent-- > 0) throw Object.assign(new Error('The page did not answer'), { silent: true }); return fill(x); }; return h; };
  const a = setup(t, { standingAnswers: true }, hands), job = a.id('pelican-qa-analyst'); daily.approve(a.desk, { send: true, only: [job] }); await a.run(); assert.equal(state(a.store, job), 'submitted'); assert.equal(a.site.submits, 1);
  silent = 99; const b = setup(t, { standingAnswers: true }, hands), j2 = b.id('pelican-qa-analyst'); daily.approve(b.desk, { send: true, only: [j2] }); await b.run(); assert.equal(state(b.store, j2), 'failed'); assert.equal(silent, 97, 'two tries'); assert.equal(b.site.submits, 0);
});

test('a box is only "my information is true" when every word of it is about that', () => {
  const yes = ['I certify that everything in this application is true and complete', 'I certify that the information provided is true and correct to the best of my knowledge.', 'I hereby certify that all information given by me in this application is true, complete and accurate.', 'I confirm that my answers are accurate',
    'The above information is true and correct', 'I declare that the details in my resume and cover letter are truthful'];
  for (const q of yes) assert.equal(truthOnly(q), true, q);
  const no = ['I certify that the information is true and I agree to the terms', 'I certify that the above is true', 'The statements above are true and my application is complete', 'I certify that I wrote this application myself and that it is true', 'I certify that I did not use AI and that my answers are true',
    'I certify that my information is true. I understand that my employment may be terminated at any time.', 'I certify that my information is true and that I can be hired', 'I certify that I am at least 18 years old and this information is true', 'I certify that I am authorized to work and that this information is true', 'I certify this information is true and authorize a background check',
    'I certify under penalty of perjury that this information is true', 'I certify that the information is true and consent to arbitration', 'By signing I certify that the information is true', 'I have read the privacy policy', 'I agree', 'I certify', 'I certify that this information is not true', 'Certifico que la información es verdadera', '', 'I certify that the information is true. '.repeat(16)];
  for (const q of no) assert.equal(truthOnly(q), false, q);
  const label = 'I certify that this information is true'; assert.equal(mayTick({ type: 'checkbox', label }), 'yes'); assert.equal(mayTick({ type: 'checkbox', label, beside: 'terms arbitration' }), null, 'terms next to the box'); assert.equal(mayTick({ type: 'text', label }), null, 'never a line to sign');
  assert.equal(mayTick({ type: 'select', label, options: ['Yes', 'No'] }), 'Yes'); assert.equal(mayTick({ type: 'select', label, options: ['Yes, and I agree to the terms', 'No'] }), null); assert.equal(mayTick({ type: 'select', label, options: ['Accept', 'Decline'] }), null);
});

test('a truth box may add that false information can cost the job, and nothing more', () => {
  const T = 'I certify that the information in this application is true and complete';
  const yes = [T + '. I understand that false or misleading information may result in rejection or termination.', T + ' and I understand that any false statement may result in termination of employment.', T + ', and understand that any misrepresentation or omission of facts may be grounds for rejection of my application or, if hired, dismissal.',
 T + ' and that any false statement may lead to dismissal.', T + '. If any information is found to be false, my application may be rejected and my employment may be terminated.', T + '. I understand that any false information or any omission may disqualify me from further consideration for employment and may result in my dismissal if discovered at a later date.',
 T + '. False statements may result in immediate termination.', T + '. I acknowledge that falsified information shall be considered sufficient cause for dismissal.'];
  const no = ['I understand that false information may result in termination.', T + '. I understand that my employment may be terminated.', T + '. I understand that false information may result in rejection and that my employment may be terminated.', T + '. I understand that false information may result in rejection and my employment may be terminated for cause.', T + '. I understand that false information may result in rejection, my employment can be terminated.',
 T + '. I understand that false information may result in rejection and employment is at will.', T + '. I understand that false statements may lead to dismissal at any time without notice.', T + '. I understand that false information may result in termination and prosecution.', T + '. I understand that false statements are punishable by a fine.', T + '. I understand that false information may result in termination and I agree to the terms.', T + '. I understand that false information may result in termination and I consent to a background check.',
 T + ' under penalty of perjury. False information may result in termination.', T + '. I understand that I will be terminated.', T + '. I understand that an offer may be withdrawn.', T + '. My employment may be terminated, and false information may result in rejection.', T + '. I understand that false information may result in termination and forfeiture of pay.', T + '. I understand that false information is considered.', 'I certify that this information is false', T + '. I will be hired if any information is false.', T + '. I understand.', 'My application is true and I can be terminated if hired'];
  for (const q of yes) assert.equal(truthOnly(q), true, q); for (const q of no) assert.equal(truthOnly(q), false, q);
});

test('the switch for "I certify this is true": off, the form waits; on, Alo ticks it and sends', async t => {
  const know = store => { qa.save(store, { canonical: 'How many years of experience do you have with Kafka?', answer: '0', answer_type: 'number' }); }, job = x => x.id('northstar-qa-lead');
  const off = setup(t, { standingAnswers: true }); know(off.store); daily.approve(off.desk, { send: true, only: [job(off)] }); await off.run(); const a = list(off.store)[0]; assert.equal(a.state, 'ready'); assert.equal(off.site.sent.length, 0); assert.deepEqual(a.left.filter(l => l.required).map(l => [l.signs, l.truth]), [[true, true]]);
  off.settings.truthBoxes = true; assert.equal(await off.applier.submit(a.id), 'submitted', 'switched on later: the form that waited goes out when the user presses Submit'); assert.equal(off.site.sent[0].values.certify, 'yes');
  const on = setup(t, { standingAnswers: true, truthBoxes: true }); know(on.store); daily.approve(on.desk, { send: true, only: [job(on)] }); await on.run(); assert.equal(state(on.store, job(on)), 'submitted'); assert.equal(on.site.sent[0].values.certify, 'yes'); assert.match(list(on.store)[0].answers.find(x => /certify/.test(x.label)).from, /your permission/);
  const gov = setup(t, { standingAnswers: true, truthBoxes: true }); know(gov.store); gov.store.run('UPDATE source SET user_submits=1'); const id = gov.applier.add(job(gov)); await gov.applier.prepare(id); assert.ok(!gov.site.typed.some(([l]) => /certify/i.test(l)), 'never on a site where the user submits');
  const text = setup(t, { standingAnswers: true, truthBoxes: 'true' }); know(text.store); daily.approve(text.desk, { send: true, only: [job(text)] }); await text.run(); assert.equal(text.site.sent.length, 0, 'only a real yes counts');
});
