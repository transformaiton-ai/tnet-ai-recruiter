const test = require('node:test');
const assert = require('node:assert/strict');
const sources = require('../app/discovery/sources');
const hunt = require('../app/discovery/hunt');
const S = require('../app/discovery/score');
const D = require('../app/discovery/distance');
const A = require('../app/discovery/ats-public');
const { stillOpen } = require('../app/discovery/lookup');
const { PracticeServer } = require('../app/practice/server');
const P = require('../app/profile/profile');
const { tempStore } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');

const read = o => ({ jobs: [...o.prompt.matchAll(/^JOB (\d+)$/gm)].map(m => ({ n: Number(m[1]), must: ['Playwright', 'Rust on Mars'], met: ['Playwright'], nice: ['Kafka'], seniority: 'lead', years: 5, clearance: false, license: '', sponsorship: 'unknown', onsite: 'remote', reasons: ['You built 850 Playwright tests.'], risk: 'No Kafka.' })) });
const pay = { huntDays: 21, plan: 'claude' };

test('a practice hunt merges doubles, scores the rest and puts the scam aside', async t => {
  const store = tempStore(t), server = new PracticeServer(); await server.start(); t.after(() => server.stop()); sources.seedPractice(store); samProfile(store);
  const brain = fakeBrain({ job_score: read }), r = await hunt.hunt({ store, brain, settings: () => pay, practiceJobs: async () => server.list().map(A.normalize) });
  assert.equal(r.merged, 1); const b = hunt.board(store), titles = k => b.jobs[k].map(j => j.company);
  assert.ok(titles('suspicious').includes('Global Solutions Group')); assert.ok(titles('out').includes('Tidewater Defense')); assert.ok(titles('best').includes('Northstar Labs')); assert.equal([...titles('best'), ...titles('out')].filter(c => /Northstar/.test(c)).length, 1); assert.ok(!Object.values(b.jobs).flat().some(j => j.title === 'Product Designer'));
  const top = b.jobs.best[0]; assert.ok(top.fit > 60 && top.reasons.length); assert.equal(top.by, 'ai'); assert.ok(!hunt.one(store, top.id).keywords.terms.some(x => /Mars/.test(x.term)));
  const s = b.jobs.suspicious[0]; assert.ok(s.scam >= 90 && s.scamReasons.length >= 4); assert.throws(() => hunt.setStatus(store, s.id, 'queue'), /scam/);
  const again = await hunt.hunt({ store, brain, settings: () => pay, practiceJobs: async () => server.list().map(A.normalize) }); assert.equal(again.added, 0);
});

test('switched-off and locked sites are never contacted', async t => {
  const store = tempStore(t); sources.seed(store); samProfile(store); const asked = [];
  for (const s of sources.list(store)) if (s.enabled_search && s.id !== 'lever') sources.setEnabled(store, s.id, 'search', false);
  const request = async u => { asked.push(u); return { ok: true, json: async () => [{ text: 'QA Lead', hostedUrl: 'https://jobs.lever.co/x/1', categories: { location: 'Remote' }, descriptionPlain: 'Selenium', createdAt: Date.now() }] }; };
  const r = await hunt.hunt({ store, brain: fakeBrain({ job_score: read }), settings: () => pay, request, searchBoard: async s => { asked.push(s.id); return []; } });
  assert.ok(asked.length && asked.every(u => u.startsWith('https://api.lever.co/'))); assert.equal(r.found > 0, true);
});

test('when Chrome cannot be reached, it is said once and no job site gets the blame', async t => {
  const store = tempStore(t); sources.seed(store); samProfile(store); const asked = [], on = ['linkedin', 'indeed', 'dice', 'monster']; for (const s of sources.list(store)) if (s.enabled_search) sources.setEnabled(store, s.id, 'search', false);
  for (const id of on) { if (['linkedin', 'indeed'].includes(id)) sources.acceptGate(store, id); sources.setEnabled(store, id, 'search', true); }
  const go = searchBoard => hunt.hunt({ store, brain: fakeBrain({ job_score: read }), settings: () => pay, request: async () => { throw new Error('not here'); }, searchBoard }), warned = () => sources.list(store).filter(s => s.last_warning).map(s => s.id);
  const r = await go(async s => { asked.push(s.id); if (s.id === 'indeed') return []; throw Object.assign(new Error('I can’t reach your Chrome. Check that you are signed in.'), { kind: 'chrome' }); });
  assert.deepEqual(asked, ['linkedin', 'indeed'], 'Indeed has its own window; the others are not tried again and again'); assert.equal(r.failures.length, 1); assert.match(r.failures[0], /in your Chrome/); assert.deepEqual(warned(), []);
  await go(async s => { throw new Error(s.id === 'dice' ? 'Sign in first' : 'nothing found'); }); assert.deepEqual(warned(), ['dice'], 'what a site itself says still counts');
});

test('the same opening is recognised across sites, and different levels are not merged', t => {
  const store = tempStore(t); sources.seed(store); const add = (x, src) => hunt.upsert(store, A.normalize({ title: 'Senior QA Engineer', company: 'Acme, Inc.', location: 'Remote', url: 'https://a.example/1', description: 'x', ...x }), src);
  const a = add({}, 'dice'); assert.equal(a.added, true); const b = add({ company: 'Acme', location: 'United States · Remote', url: 'https://boards.greenhouse.io/acme/jobs/5' }, 'greenhouse'); assert.equal(b.id, a.id);
  assert.equal(hunt.getJob(store, a.id).apply_url, 'https://boards.greenhouse.io/acme/jobs/5', 'the employer page is used to apply'); assert.equal(hunt.one(store, a.id).seen.length, 2);
  assert.equal(add({ title: 'QA Engineer', url: 'https://a.example/2' }, 'dice').added, true); assert.equal(add({ title: 'Lead QA Engineer', url: 'https://a.example/3' }, 'dice').added, true); assert.equal(add({ location: 'Austin, TX', url: 'https://a.example/4' }, 'dice').added, true);
});

test('knockouts follow what the user said', t => {
  const store = tempStore(t), p = samProfile(store), ex = { must: [], nice: [], onsite: 'unknown', sponsorship: 'unknown' }, job = x => ({ title: 'QA Lead', location: 'Remote', remote: 'remote', employment_type: 'full-time', ...x }), out = (x, e = {}) => S.knockouts(job(x), { ...ex, ...e }, p).join(' ');
  assert.equal(out({}), ''); assert.match(out({ location: 'Berlin, Germany · Remote' }), /Germany/); assert.match(out({ location: 'Austin, TX', remote: 'onsite' }), /about 1,?\d+ miles from you, and you chose 50/); assert.match(out({ location: 'Springfield', remote: 'onsite' }), /do not want to move/); assert.equal(out({ location: 'Irvine, CA, hybrid', remote: 'hybrid' }), '');
  assert.match(out({ salary_max: 100000, salary_basis: 'year' }), /below your floor/); assert.equal(out({ salary_max: 72, salary_basis: 'hour', employment_type: 'contract' }), ''); assert.match(out({}, { clearance: true }), /clearance/); assert.match(out({}, { license: 'RN license' }), /licence/);
  p.prefs.miles = 'Any distance'; assert.equal(out({ location: 'Austin, TX', remote: 'onsite' }), ''); p.prefs.miles = '10 miles'; assert.match(out({ location: 'Los Angeles, CA', remote: 'hybrid' }), /you chose 10/); p.prefs.work_style = 'Remote'; assert.match(out({ location: 'Irvine, CA', remote: 'hybrid' }), /want remote only/); p.prefs.work_style = 'On site'; assert.match(out({}), /want to work on site/); p.prefs.work_style = 'Both'; assert.equal(out({}), '');
  p.prefs.deal_breakers = 'On-call duty; Weekend work'; assert.match(out({ description_md: 'You take part in the on-call rotation.' }), /“on-call”, and you ruled that out/); assert.equal(out({ description_md: 'There is no on-call duty here.' }), '');
  assert.equal(S.abroad('London, Ontario, Canada', 'United States'), 'united kingdom'); assert.equal(S.abroad('Remote, US or Canada', 'United States'), null); assert.equal(S.abroad('San Francisco, CA', 'United States'), null);
});

test('distances come from the table in the app', () => {
  assert.ok(D.miles('92618', 'Los Angeles, California, United States') < 60); assert.ok(D.miles('10001', 'New York City') < 8); assert.equal(D.miles('92618', 'Remote, United States'), null); assert.equal(D.miles('92618', 'Berlin, Germany'), null); assert.equal(D.miles('', 'Austin, TX'), null); assert.ok(D.miles('10001', 'Austin, TX; Hoboken, NJ') < 10, 'the nearest place counts');
});

test('scam signs are found, and honest postings stay clean', () => {
  const bad = S.scam({ title: 'Data entry', company: 'HR Department', text: 'Contact us on Telegram. We will send you a check. Send your bank account details.', url: 'https://amazon-jobs.example.com' }); assert.ok(bad.score >= 90);
  assert.ok(S.scam({ title: 'QA', company: 'Micros0ft', text: 'x'.repeat(400), url: 'https://micros0ft.com/jobs' }).score >= 45);
  const good = S.scam({ title: 'QA Lead', company: 'Acme', text: 'We test a signal processing app that sends messages. A background check after the offer. You will own test plans and work with engineers on quality. '.repeat(4) + 'Pay: $150,000 to $180,000', url: 'https://boards.greenhouse.io/acme/jobs/1' }); assert.equal(good.score, 0, good.reasons.join());
  assert.ok(S.ghost({ title: 'QA (talent pool)', description_md: '', posted_at: '2026-01-01' }).score >= 90); assert.equal(S.ghost({ title: 'QA', description_md: '', posted_at: new Date().toISOString() }).score, 0);
});

test('company pages from six systems can be added, and closed jobs are noticed', async t => {
  const store = tempStore(t); assert.equal(hunt.addBoard(store, 'https://jobs.smartrecruiters.com/SomeCompany/7439').provider, 'SmartRecruiters'); assert.throws(() => hunt.addBoard(store, 'https://jobs.smartrecruiters.com/SomeCompany'), /already/); assert.throws(() => hunt.addBoard(store, 'https://example.com/jobs'), /Paste a careers page/); assert.equal(A.boardFromUrl('https://acme.recruitee.com/o/qa').slug, 'acme');
  assert.equal(await stillOpen({ apply_url: 'https://job-boards.greenhouse.io/acme/jobs/123' }, async () => ({ ok: false, status: 404 })), false); assert.equal(await stillOpen({ apply_url: 'https://acme.example/jobs/1' }, async () => ({ ok: true, status: 200, text: async () => '<p>This position has been filled</p>' })), false);
  assert.equal(await stillOpen({ apply_url: 'https://acme.example/jobs/1' }, async () => ({ ok: true, status: 200, text: async () => '<p>Apply now</p>' })), true); assert.equal(await stillOpen({ apply_url: 'https://acme.example/jobs/1' }, async () => { throw new Error('offline'); }), null);
});
