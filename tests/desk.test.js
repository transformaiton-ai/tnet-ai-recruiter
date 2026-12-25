const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Desk, practiceStore, resetPractice } = require('../app/desk');
const api = require('../app/api');
const sched = require('../app/scheduler');
const settings = require('../app/settings');
const sources = require('../app/discovery/sources');
const boards = require('../app/boards/setup');
const jobsFinder = require('../app/profile/jobsfinder');
const questions = require('../app/qa/questions');
const hunt = require('../app/discovery/hunt');
const P = require('../app/profile/profile');
const { think } = require('../scripts/fake-ai.cjs');
const { Brain } = require('../app/brain');
const { jobs } = require('../app/practice/server');
const { tempStore, tempDir } = require('./helpers');
const { FakeHands, fakeSite } = require('./fake-hands');

function desk(t, practice = true) {
  let d; if (practice) t.after(() => { try { d.close(); } catch {} }); // before the folder is removed
  const live = tempStore(t); sources.seed(live); const said = [], site = fakeSite(), opened = [];
  const store = practice ? practiceStore(live) : live, host = { meter() {}, changed() {}, notify: (_d, kind, x) => said.push([kind, x]), coach() {}, pdf: null,
    hands: o => { const j = jobs.find(x => o.title === `${x.title} at ${x.company}`), h = j ? new FakeHands(site, { job: { apply_url: '/' + j.id } }) : { alive: true, close() {}, onClosed() {}, async open() {} }; opened.push(h); return h; }, brain: new Brain({ settings: () => settings.all(live), think }),
    practice: () => ({ list: () => jobs.map(j => ({ title: j.title, company: j.company, location: j.location, url: 'http://127.0.0.1:1/jobs/' + j.id, description: j.description, salary: j.salary, date: new Date(Date.now() - j.posted * 86400e3).toISOString() })) }) };
  d = new Desk({ store, practice, live, host });
  return { d, live, store, said, site, opened };
}
const screens = async d => { const bad = []; for (const [name, f] of Object.entries(api.SCREENS)) { try { await f(d); } catch (e) { if (!/gone|not in your list|no longer|deleted/i.test(e.message)) bad.push(name + ': ' + e.message); } } return bad; };

test('every screen opens with nothing in it, and after a practice day', async t => {
  const a = desk(t, false); assert.deepEqual(await screens(a.d), []);
  const { d, store, said } = desk(t), run = name => (...x) => api.work[name][1](d, ...x);
  assert.ok(P.counts(store).verified > 10, 'practice starts with a confirmed profile');
  await run('hunt:run')(); const north = store.get("SELECT id FROM job WHERE company='Northstar Labs'").id;
  await run('resume:master')(); await run('inbox:check')(); assert.deepEqual(await screens(d), []);
  await d.autopilot.work(d.applier.add(north), {}); const q = questions.open(store).find(x => /Kafka/.test(x.question)); assert.ok(q, JSON.stringify([questions.open(store).map(x => x.question), store.get('SELECT state, waiting_for, notes FROM application')])); assert.ok(said.some(([k]) => k === 'question'));
  await api.answerQuestion(d, q.id, '2', true); const f = P.read(store).facts.find(x => x.label === 'Kafka'); assert.equal(f.years, 2); assert.ok(f.verified);
  assert.ok(d.autopilot.pick(), 'the application goes on after the answer, with Autopilot off');
});

test('an answer about years becomes a fact only when it names one known skill', t => {
  const store = tempStore(t), facts = () => P.read(store).facts.map(f => [f.label, f.years]);
  api.yearsFact(store, 'How many years of Playwright experience do you have?', '4'); assert.deepEqual(facts(), [['Playwright', 4]]);
  api.yearsFact(store, 'How many years of experience do you have?', '9'); api.yearsFact(store, 'Years of Selenium or Cypress?', '3'); api.yearsFact(store, 'How many years of Kafka?', 'a lot'); assert.equal(facts().length, 1);
});

test('unknown calls are not reachable by a borrowed name', () => {
  for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) { assert.ok(!Object.hasOwn(api.quick, name)); assert.ok(!Object.hasOwn(api.work, name)); assert.ok(!Object.hasOwn(api.SCREENS, name)); }
});

test('practice copies the profile, never the other way, and can start over', t => {
  const { live, store } = desk(t); assert.equal(P.counts(live).verified, 0); P.addFact(store, { kind: 'skill', label: 'Only in practice' }, { source: 'user', verified: 1 }); assert.equal(P.read(live).facts.length, 0);
  assert.equal(typeof resetPractice, 'function'); assert.notEqual(store.dir, live.dir); assert.ok(store.dir.startsWith(live.dir));
});

test('LinkedIn and Indeed stay shut until the warning is accepted, also for the setup page and pasted links', async t => {
  const { d, live, opened } = desk(t, false);
  for (const id of ['linkedin', 'indeed']) { await assert.rejects(boards.check(d.ctx, id), /warning first/); await assert.rejects(boards.fill(d.ctx, id), /warning first/); assert.throws(() => api.quick['boards:set'](d, id, 'search', true), /warning first/); }
  assert.equal(opened.length, 0, 'no page was opened');
  const { seedProfile } = require('../app/practice/sample'); seedProfile(live);
  const j = await hunt.addManual({ store: live }, { title: 'QA Lead', company: 'Acme', url: 'https://www.linkedin.com/jobs/view/123', description: 'Playwright and API testing for a web shop. '.repeat(12) }), id = d.applier.add(j);
  const r = await d.autopilot.work(id, {}).catch(e => ({ error: e.message })); assert.equal(opened.length, 0, JSON.stringify(r)); assert.ok(!['ready', 'submitted'].includes(live.get('SELECT state s FROM application WHERE id=?', id).s));
});

test('what happens by itself: reminders once, old ones dropped, pause stops everything', async t => {
  const { d, store, said } = desk(t), ran = [], ago = h => new Date(Date.now() - h * 3600e3).toISOString(), last = { daily: 'x' };
  store.run("INSERT INTO reminder (id,kind,ref,text,due_at) VALUES ('r1','interview','i1','Interview in 10 minutes',?)", ago(0.01)); store.run("INSERT INTO reminder (id,kind,ref,text,due_at) VALUES ('r2','interview','i2','Too old',?)", ago(20));
  sched.reminders(d); sched.reminders(d); assert.deepEqual(said.filter(([k]) => k === 'reminder').map(([, x]) => x.text), ['Interview in 10 minutes']);
  d.applier.add((await (async () => { await api.work['hunt:run'][1](d); return store.get("SELECT id FROM job WHERE company='Pelican Mutual'"); })()).id);
  const opts = { live: d, last, save: (k, v = new Date().toISOString()) => { last[k] = v; }, job: async (kind, f) => { ran.push(kind); void f; } };
  settings.set(d.live, 'paused', true); await sched.tick(d, opts); assert.deepEqual(ran, []);
  settings.set(d.live, 'morning', false); settings.set(d.live, 'paused', false); d.autopilot.ask(store.get('SELECT id FROM application').id); await sched.tick(d, opts); assert.deepEqual(ran, ['apply']);
});

test('when things are due', () => {
  const at = Date.parse('2026-12-23T12:00:00Z'); assert.ok(sched.due(null, 30, at)); assert.ok(!sched.due('2026-12-23T11:45:00Z', 30, at)); assert.ok(sched.due('2026-12-23T11:30:00Z', 30, at));
  const sunday = new Date(2026, 11, 20, 19), before = new Date(2026, 11, 20, 17); assert.ok(sched.reportDue(new Date(2026, 11, 20, 17, 30).toISOString(), sunday)); assert.ok(!sched.reportDue(new Date(2026, 11, 20, 18, 30).toISOString(), sunday)); assert.ok(!sched.reportDue(new Date(2026, 11, 13, 18, 30).toISOString(), before));
});

test('a site profile is written from facts, approved, then only empty boxes are filled', async t => {
  const { d, opened } = desk(t); const text = await boards.write(d.ctx, 'dice'); assert.match(text.about, /850/);
  await assert.rejects(boards.fill(d.ctx, 'dice'), /Approve/); assert.equal(opened.length, 0);
  assert.throws(() => boards.save(d.store, 'made-up', {}), /no setup page/);
});

test('TNet Jobs Finder data comes over once and is only read', t => {
  const store = tempStore(t), file = path.join(tempDir(t), 'workspace.sqlite'), db = new DatabaseSync(file); sources.seed(store); db.exec('CREATE TABLE spaces (name TEXT PRIMARY KEY, body TEXT)');
  db.prepare('INSERT INTO spaces VALUES (?,?)').run('live', JSON.stringify({ profile: { name: 'Sam Rivera', role: 'QA Lead', skills: 'Playwright, SQL', location: 'Irvine, CA' }, jobs: [{ id: 'a', title: 'QA Lead', company: 'Acme', url: 'https://jobs.lever.co/acme/1', description: 'Testing', stage: 'Applied', notes: 'Call Ann', savedAt: '2026-10-02T10:00:00Z' }, { id: 'b', title: 'Tester', company: 'Bolt', url: 'https://bolt.example/2', stage: 'Saved' }, { title: '' }], docs: [{ id: 'd', jobId: 'a', title: 'Letter', body: 'Dear Acme' }], customBoards: [{ name: 'Acme', provider: 'lever', slug: 'acme-test-co' }] })); db.close();
  const r = jobsFinder.run(store, file); assert.deepEqual([r.jobs, r.documents, r.boards, r.profile], [2, 1, 1, true]);
  assert.equal(store.get('SELECT state s FROM application').s, 'submitted'); assert.ok(P.read(store).facts.every(f => !f.verified), 'skills wait for a yes'); assert.equal(P.contact(store).first_name, 'Sam');
  jobsFinder.run(store, file); assert.equal(store.get('SELECT COUNT(*) n FROM job').n, 2); assert.throws(() => jobsFinder.run(store, file + 'x'), /no data/);
});
