const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../app/profile/profile');
const interview = require('../app/profile/interview');
const review = require('../app/profile/review');
const rank = require('../app/resume/score');
const routes = require('../app/profile/routes');
const { importResume } = require('../app/profile/extract');
const qa = require('../app/qa/library');
const salary = require('../app/discovery/salary');
const { RESUME } = require('../app/practice/sample');
const { tempStore } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');

const contact = { first_name: 'Sam', last_name: 'Rivera', email: 'sam.rivera@example.com', phone: '(949) 555-0142', city: 'Irvine', region: 'CA', country: '', linkedin_url: 'linkedin.com/in/sam-rivera-example', portfolio_url: '', headline: 'QA Automation Lead' };
const imported = { contact, experience: [{ employer: 'Brightpay', title: 'QA Automation Lead', start: 'Mar 2021', end: 'Present', location: 'Irvine, CA', remote: false, bullets: ['Led a team of 4 automation engineers testing a payments API used by 1,200 merchants', 'Increased revenue by 300 percent'] }, { employer: 'Google', title: 'VP of Quality', start: '2010', end: '2014', location: '', remote: false, bullets: [] }], facts: [{ kind: 'skill', label: 'Playwright', detail: '' }, { kind: 'skill', label: 'Kafka', detail: '' }, { kind: 'degree', label: 'BS Computer Science', detail: 'Cal State Fullerton, 2014' }] };

test('an imported resume arrives unconfirmed, and anything not in the text is dropped', async t => {
  const s = tempStore(t), r = await importResume(s, fakeBrain({ resume_import: imported }), RESUME), p = P.read(s);
  assert.equal(p.experience.length, 1); assert.deepEqual(p.facts.map(f => f.label).sort(), ['BS Computer Science', 'Led a team of 4 automation engineers testing a payments API used by 1,200 merchants', 'Playwright']);
  assert.ok(['Kafka', 'VP of Quality at Google'].every(x => r.dropped.includes(x))); assert.ok(r.dropped.some(x => /300 percent/.test(x)));
  assert.equal(P.verified(s).facts.length, 0); assert.equal(P.contact(s).email, 'sam.rivera@example.com'); assert.equal(P.contactReady(s), false);
  await importResume(s, fakeBrain({ resume_import: imported }), RESUME); assert.equal(P.read(s).facts.length, 3);
  P.confirmResume(s); assert.equal(P.verified(s).facts.length, 3); assert.equal(P.verified(s).experience.length, 1);
});

test('only the user can confirm, and new details never overwrite a confirmed fact', t => {
  const s = tempStore(t), a = P.addFact(s, { kind: 'skill', label: 'SQL', years: 5 }, { source: 'interview' });
  assert.equal(P.verified(s).facts.length, 0); P.confirm(s, 'fact', a.id);
  P.addFact(s, { kind: 'tool', label: 'sql', years: 20 }, { source: 'interview' }); assert.equal(P.verified(s).facts[0].years, 5);
  P.editFact(s, a.id, { label: 'SQL', years: 6 }); assert.equal(P.verified(s).facts[0].years, 6);
  P.remove(s, 'fact', a.id); assert.equal(P.read(s).facts.length, 0); assert.throws(() => P.confirm(s, 'setting', 'x'), /Unknown list/);
});

const contactOk = s => P.saveContact(s, { first_name: 'Sam', last_name: 'Rivera', email: 'sam@example.com', headline: 'QA Lead' }, { confirmed: true });
test('the interview asks plain questions without the AI, then digs into two jobs and a hidden strength', async t => {
  const s = tempStore(t); let n = 0; contactOk(s);
  P.saveExperience(s, { employer: 'Brightpay', title: 'QA Automation Lead', start: 'Mar 2021', end: 'Present' }); P.saveExperience(s, { employer: 'Carewell', title: 'Senior QA', start: '2017', end: '2021' });
  P.addFact(s, { kind: 'skill', label: 'Playwright' }, { source: 'resume' }); P.addFact(s, { kind: 'skill', label: 'Kafka' }, { source: 'resume' });
  await assert.rejects(interview.next(s, fakeBrain({})), /First check and confirm: your skills/); review.confirm(s, 'skills');
  const brain = fakeBrain({ interview: o => ({ facts: /850 tests/.test(o.prompt.split('LAST ANSWER')[1] || '') ? [{ kind: 'achievement', label: 'Built 850 tests', detail: '', years: null, has_it: true }] : [], story: null, question: `AI question ${++n}`, why: 'To know more.' }) });
  let q = await interview.next(s, brain); const seen = []; assert.equal(brain.calls.length, 0); assert.equal(q.phase, 'targets');
  while (q) {
    seen.push(q.phase); assert.ok(seen.length < 60);
    q = await interview.answer(s, brain, q.id, q.phase === 'roles' ? 'I built 850 tests' : q.ref === 'work_style' ? 'Both' : q.expects === 'zip' ? '92618' : q.ref === 'salary_floor' ? '140000' : q.expects === 'multi' ? [q.choices[1][0], q.choices[2][0]] : q.choices ? q.choices[0][0] : /Kafka/.test(q.question) ? 'no' : '4, built with it');
  }
  assert.ok(!seen.some(p => p === 'text')); assert.equal(P.pref(s, 'deal_breakers'), 'Night shifts; Weekend work'); assert.equal(P.pref(s, 'zip'), '92618'); assert.equal(P.pref(s, 'dream_role'), 'QA Lead');
  assert.equal(seen.filter(p => p === 'roles').length, 6); assert.equal(seen.filter(p => p === 'hidden').length, 2);
  assert.equal(P.pref(s, 'salary_floor'), '140000'); assert.equal(qa.rows(s).find(r => /desired annual/.test(r.canonical)).answer, '140000', 'the goal menu starts at the floor');
  const facts = P.read(s).facts; assert.equal(facts.find(f => f.label === 'Playwright').years, 4); assert.equal(facts.find(f => f.label === 'Kafka').level, 'no');
  assert.ok(!P.verified(s).facts.some(f => f.label === 'Kafka')); assert.equal(facts.filter(f => f.label === 'Built 850 tests')[0].verified, 0);
});

test('if the AI fails, the answer is kept and can be sent again', async t => {
  const s = tempStore(t); contactOk(s); P.setPref(s, 'interview_skip_targets', 'yes'); P.setPref(s, 'interview_skip_logistics', 'yes'); P.saveExperience(s, { employer: 'A', title: 'B' });
  const good = { facts: [], story: null, question: 'What did you build?', why: 'x' }, q = await interview.next(s, fakeBrain({ interview: good }));
  await assert.rejects(interview.answer(s, fakeBrain({ interview: new Error('limit') }), q.id, 'My long answer'), /limit/);
  assert.equal(interview.open(s).id, q.id); assert.equal(interview.open(s).answer, 'My long answer');
  assert.notEqual((await interview.answer(s, fakeBrain({ interview: good }), q.id, 'My long answer')).id, q.id);
});

test('every question about what you want has answers to choose from, and nothing else is taken', async t => {
  const s = tempStore(t); contactOk(s); P.saveExperience(s, { employer: 'A', title: 'QA Analyst' }); const no = fakeBrain({});
  for (const d of interview.DEFS) assert.ok(d.kind === 'zip' || interview.sheet(s).find(x => x.key === d.key).choices.length >= 2, d.key);
  P.setPref(s, 'work_style', 'los angeles'); P.setPref(s, 'dream_role', 'Ai builder'); let q = await interview.next(s, no); assert.equal(q.ref, 'work_style', 'free text from an older version counts as not answered'); assert.deepEqual(q.choices.map(c => c[0]), ['Remote', 'On site', 'Both']);
  await assert.rejects(interview.answer(s, no, q.id, 'los angeles'), /Choose one/); q = await interview.answer(s, no, q.id, 'Remote'); assert.equal(q.ref, 'relocate', 'no zip code or distance for remote work'); q = await interview.answer(s, no, q.id, 'No');
  assert.match(q.question, /allowed to work in the United States/); q = await interview.answer(s, no, q.id, 'No'); assert.match(q.question, /Do you need a company to sponsor a visa/);
  interview.set(s, 'work_style', 'Both'); assert.ok(interview.sheet(s).some(x => x.key === 'miles')); assert.throws(() => interview.set(s, 'zip', '00000'), /don’t know that zip/); assert.throws(() => interview.set(s, 'zip', 'home'), /5-digit/); interview.set(s, 'zip', '92618'); assert.match(interview.sheet(s).find(x => x.key === 'zip').note, /Irvine, CA/);
  P.setPref(s, 'work_style', 'Remote or hybrid'); assert.equal(interview.sheet(s).find(x => x.key === 'work_style').value, 'Both'); assert.throws(() => interview.set(s, 'company_size', 'huge'), /Choose one/); assert.throws(() => interview.set(s, 'color', 'red'), /Unknown/);
  assert.ok(!interview.wishes(P.prefs(s)).includes('92618'), 'the zip code never goes to the AI');
});
test('after a resume is read, each part is confirmed on its own, and only then the interview and routes open', async t => {
  const s = tempStore(t), id = P.saveExperience(s, { employer: 'A', title: 'QA' }, { verified: 0 }); P.addFact(s, { kind: 'achievement', label: 'Built 850 tests' }, { source: 'resume', ref: id }); P.addFact(s, { kind: 'skill', label: 'SQL' }, { source: 'resume' }); P.addFact(s, { kind: 'degree', label: 'BS' }, { source: 'resume' });
  let v = review.view(s); assert.equal(v.ready, false); assert.deepEqual(v.sections.map(x => [x.id, x.left]), [['contact', 1], ['jobs', 2], ['skills', 1], ['education', 1]]); assert.match(v.why, /contact details, your jobs, your skills, education/); assert.throws(() => review.confirm(s, 'contact'), /first name/);
  review.confirm(s, 'jobs'); assert.equal(P.read(s).facts.find(f => f.label === 'SQL').verified, 0, 'one part at a time'); review.confirm(s, 'skills'); review.confirm(s, 'education'); contactOk(s); v = review.view(s); assert.equal(v.ready, true); assert.equal(v.why, '');
  P.addFact(s, { kind: 'achievement', label: 'Something new' }, { source: 'interview', ref: id }); assert.equal(review.view(s).ready, true, 'what the interview adds does not close it again');
});
test('the resume score is counted the same way every time and says what to fix', () => {
  const good = rank.score({ contact: { first_name: 'S', last_name: 'R', email: 'a', phone: '1', city: 'c', linkedin_url: 'l' }, bullets: ['Built 850 tests', 'Cut checks to 4 hours', 'Led 4 engineers', 'Set up the pipeline'], recent: 4, skills: 12, words: 420, layout: [], headline: 'QA Lead', target: 'QA Lead' });
  const weak = rank.score({ contact: { first_name: 'S', last_name: 'R' }, bullets: ['Responsible for testing'], recent: 1, skills: 2, words: 120, layout: ['tables', 'columns'], headline: '', target: 'QA Lead' });
  assert.ok(good.score >= 90, String(good.score)); assert.equal(good.fixes.length, 0); assert.ok(weak.score < 35, String(weak.score)); assert.equal(weak.fixes.length, 4); assert.match(weak.parts.find(p => p.id === 'readable').fix, /tables/); assert.equal(good.parts.reduce((n, p) => n + p.of, 0), 100);
});

test('routes cite confirmed facts only, and pay always has a source', async t => {
  const s = tempStore(t), p = samProfile(s), one = x => ({ title: 'QA Automation Lead', why: 'You led 4 engineers.', fact_ids: [p.facts[0].id, 'fact_made_up'], soc: '15-1253', est_low: 1, est_high: 2, gaps: [], search_titles: ['QA Lead', 'Test Lead'], ...x });
  const brain = fakeBrain({ routes: { routes: [one(), one({ title: 'Test Architect' }), one({ title: 'Invented', fact_ids: ['nope'] })] } });
  const bls = async (_u, o) => ({ json: async () => ({ Results: { series: JSON.parse(o.body).seriesid.map(id => ({ seriesID: id, data: [{ year: '2025', value: { 12: '80310', 13: '104300', 14: '133180' }[id.slice(-2)] }] })) } }) });
  const r = await routes.build(s, brain, { request: bls });
  assert.deepEqual(r.map(x => x.title).sort(), ['QA Automation Lead', 'Test Architect']); assert.equal(r[0].pay_low, 80310); assert.match(r[0].pay_sources[0], /Bureau of Labor Statistics 2025/); assert.equal(r[0].facts.length, 1);
  for (let i = 0; i < 6; i++) salary.remember(s, { id: 'j' + i, title: 'QA Lead', location: 'Remote', salary_min: 150000 + i * 1000, salary_max: 170000, salary_basis: 'year' });
  const again = await routes.build(s, brain, { request: async () => { throw new Error('offline'); } });
  assert.equal(again.find(x => x.title === 'QA Automation Lead').pay_note, 'from postings'); assert.match(again[0].pay_sources[0], /6 postings/);
});

test('pay ranges are read from the ways postings write them', () => {
  const read = t => { const p = salary.parsePay(t); return p && [p.low, p.high, p.basis].join(); };
  assert.equal(read('$150,000 to $180,000 a year'), '150000,180000,year'); assert.equal(read('$62 to $70 an hour'), '62,70,hour'); assert.equal(read('$120K - $150K plus equity'), '120000,150000,year'); assert.equal(read('150-180K'), '150000,180000,year');
  assert.equal(read('$140,000.00 - $172,000.00 USD'), '140000,172000,year'); assert.equal(read('USD 90,000 – 110,000'), '90000,110000,year'); assert.equal(read('raised $50 to $60 million'), null); assert.equal(read('teams of 10 to 20 people'), null);
});
