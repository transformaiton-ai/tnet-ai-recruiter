// What waits for the user is never lost: Alo sees when they press Submit themselves, goes on after a break,
// closes what is done, and the Monitor and the log tell all of it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const sources = require('../app/discovery/sources');
const hunt = require('../app/discovery/hunt');
const { Applier, list } = require('../app/apply/engine');
const { Autopilot } = require('../app/apply/autopilot');
const { Monitor, log, unfinished, localDate } = require('../app/monitor');
const { nag } = require('../app/scheduler');
const { bring } = require('../app/browser/front');
const { jobs } = require('../app/practice/server');
const { normalize } = require('../app/discovery/ats-public');
const { tempStore, bought } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');
const { FakeHands, fakeSite } = require('./fake-hands');

const BASE = { creativity: 'balanced', template: 'classic', secondCheck: false, coverLetters: 'asked', applyMode: 'review', whenSilent: 'later', answerMinutes: 1, quota: 10, minFit: 40, hoursFrom: 0, hoursTo: 24, workDays: [0, 1, 2, 3, 4, 5, 6], autopilot: false, paused: false, plan: 'claude', dnd: false, tailor: true, standingAnswers: false };
class Watched extends FakeHands { peek() { return this.read(); } async thanks() { this.thanked = true; } async flag(w) { this.flagged = w; } }
function setup(t, make = o => new Watched(o.site, o), over = {}) {
  bought(t, 'unlimited'); const store = tempStore(t); sources.seedPractice(store); const p = samProfile(store), site = fakeSite(), said = [], settings = { ...BASE, ...over };
  const raw = { headline: 'QA Automation Lead', summary: { text: 'QA automation lead with 9 years of experience.', refs: [p.experience[0].id] }, skills: [{ group: 'Skills', items: [{ label: 'SQL', ref: p.facts.find(f => f.label === 'SQL').id }] }], roles: p.experience.map(e => ({ ref: e.id, bullets: [] })), projects: [] };
  const answers = { resume_tailored: raw, answer_match: { match: 0, sure: false }, job_read: { must: ['Playwright'], nice: [], duties: [], seniority: 'lead', years: null, clearance: false, license: '', sponsorship: 'unknown', onsite: 'remote' } };
  const monitor = new Monitor({ store }), hands = [], ctx = { store, brain: fakeBrain(o => answers[o.kind]), settings: () => settings, dir: store.dir, fast: true, stillOpen: async () => true, notify: (k, x) => said.push([k, x]), openHands: async ({ id, job }) => { const h = await make({ job, site, n: hands.length }); hands.push(h); return monitor.track(h, { kind: 'apply', appId: id, title: `${job.title} at ${job.company}` }); } };
  for (const j of jobs) hunt.upsert(store, normalize({ title: j.title, company: j.company, location: j.location, url: 'http://127.0.0.1:1/jobs/' + j.id, description: j.description, salary: j.salary, date: new Date(Date.now() - j.posted * 86400e3).toISOString() }), 'practice');
  hunt.scoreByRules(store, store.all('SELECT id FROM job').map(x => x.id));
  const applier = new Applier(ctx), desk = { store, ctx, applier, monitor, autopilot: new Autopilot(ctx, applier), windows: new Map() }, id = part => store.get('SELECT id FROM job WHERE apply_url LIKE ?', '%/' + part).id;
  return { store, site, said, desk, applier, hands, monitor, id, row: x => list(store).find(a => a.id === x) };
}
const until = async (f, ms = 4000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await new Promise(r => setTimeout(r, 25)); } return false; };

test('the user presses Submit on the page: Alo sees it, keeps the last page and closes it', async t => {
  const { applier, desk, id, hands, row, said, store } = setup(t), a = applier.add(id('pelican-qa-analyst')); assert.equal(await applier.prepare(a), 'ready');
  assert.equal(hands[0].flagged, 'Press Submit'); const v = desk.monitor.view(desk); assert.equal(v.waits[0].head, 'WAITING FOR YOUR SUBMIT'); assert.equal(v.waits[0].why, 'submit'); assert.equal(v.waits[0].open, true); assert.equal(v.tabs, 1); assert.equal(said.at(-1)[0], 'ready');
  assert.equal((await applier.show(a)).front, true); await hands[0].press({ text: 'Apply now' }); await hands[0].press({ text: 'Submit application' });
  assert.ok(await until(() => row(a).state === 'submitted'), row(a).state); assert.equal(row(a).confirmation, 'APP-12AB34'); assert.ok(hands[0].thanked, 'the thank-you is in view for the picture');
  assert.ok(await until(() => !hands[0].alive), 'the page is closed'); const after = desk.monitor.view(desk); assert.equal(after.tabs, 0); assert.equal(after.waits.length, 0); assert.equal(after.past[0].sent, true);
  const l = log(store, f => !!f && fs.existsSync(f)); assert.equal(l.length, 1); assert.equal(l[0].by, 'you'); assert.equal(l[0].picture, true); assert.equal(l[0].proof, true); assert.equal(l[0].day, localDate(new Date().toISOString()));
});

test('words of thanks in a job ad are no proof that anything was sent', async t => {
  const { applier, id, hands, row, site } = setup(t, o => { const h = new Watched(o.site, o), read = h.read.bind(h); h.read = async () => { const p = await read(); return { ...p, text: 'Thank you for applying to us, we read every application. ' + p.text }; }; return h; });
  const a = applier.add(id('pelican-qa-analyst')); assert.equal(await applier.prepare(a), 'ready'); await new Promise(r => setTimeout(r, 1500)); assert.equal(row(a).state, 'ready'); assert.equal(site.submits, 0);
  assert.equal(await applier.submit(a), 'submitted'); assert.equal(site.sent.length, 1); assert.ok(hands[0].pressedSubmit === 1);
});

test('Claude stops before the button was pressed: the form is filled again and sent once', async t => {
  let broke = false; const { applier, id, row, site, hands, store } = setup(t, o => { const h = new Watched(o.site, o); if (!o.n) { const read = h.read.bind(h); h.read = () => (broke ? Promise.reject(Object.assign(new Error('Claude stopped.'), { kind: 'chrome', again: true })) : read()); } return h; });
  const a = applier.add(id('pelican-qa-analyst')); assert.equal(await applier.prepare(a), 'ready'); broke = true; assert.equal(await applier.submit(a), 'submitted'); assert.equal(hands.length, 2); assert.equal(site.sent.length, 1); assert.equal(row(a).state, 'submitted');
  assert.ok(store.get("SELECT 1 x FROM application_event WHERE application_id=? AND kind='again'", a));
});

test('work that was cut short stays first in line, also without auto mode', async t => {
  let there = false; const { applier, desk, id, row } = setup(t, o => { if (!there) throw Object.assign(new Error('I can’t reach your Chrome.'), { kind: 'chrome' }); return new Watched(o.site, o); });
  const a = applier.add(id('pelican-qa-analyst')); desk.autopilot.ask(a); await desk.autopilot.tick(); assert.equal(row(a).state, 'queued'); const v = desk.monitor.view(desk); assert.equal(v.line.length, 1); assert.match(v.line[0].why, /reach your Chrome|Chrome/);
  there = true; desk.autopilot.tryAgain(); desk.autopilot.asked = []; /* the app was started again */ desk.autopilot.nextAt = 0; await desk.autopilot.tick(); assert.equal(row(a).state, 'ready', 'it is picked up again');
});

test('a mail that says "we got it" closes an application that still waited here', async t => {
  const { applier, id, row, hands, desk } = setup(t), a = applier.add(id('pelican-qa-analyst')); await applier.prepare(a); assert.equal(applier.arrived(a), true); assert.equal(row(a).state, 'submitted'); assert.equal(row(a).confirmation, 'Confirmed by their email'); assert.equal(hands[0].alive, false); assert.equal(applier.arrived(a), false); assert.equal(desk.monitor.view(desk).waits.length, 0);
});

test('the Monitor says what only the user can do, and what was never finished is in the log', async t => {
  const { applier, desk, id, store, site } = setup(t); const a = applier.add(id('daylight-sdet')); assert.equal(await applier.prepare(a), 'needs_you'); let v = desk.monitor.view(desk); assert.equal(v.waits[0].why, 'sign_in'); assert.equal(v.waits[0].head, 'WAITING FOR YOUR SIGN-IN'); assert.equal(unfinished(store)[0].id, a); assert.equal(log(store).length, 0);
  store.run("UPDATE application SET state='ready', needs=NULL, left_json=? WHERE id=?", JSON.stringify([{ label: 'AI Policy', required: true }, { label: 'Gender', required: false }]), a); v = desk.monitor.view(desk); assert.equal(v.waits[0].why, 'steps'); assert.deepEqual(v.waits[0].must, ['AI Policy']); assert.match(v.waits[0].text, /Only you can do this/); void site;
});

test('what waits is brought up again, three times at most', t => {
  const { desk, applier, id, store, said } = setup(t), a = applier.add(id('pelican-qa-analyst')), min = 60000; store.run("UPDATE application SET state='ready', updated_at=? WHERE id=?", new Date().toISOString(), a); const t0 = Date.now(), at = m => nag(desk, t0 + m * min);
  assert.equal(at(5), false); assert.equal(at(21), true); assert.equal(at(40), false); assert.equal(at(90), true); assert.equal(at(160), true); assert.equal(at(500), false); assert.equal(said.filter(([k]) => k === 'waiting').length, 3); assert.match(said.at(-1)[1].text, /Pelican/i);
});

test('"Take me there" finds the tab by the words Alo put in its title, and nothing else', async () => {
  const calls = []; const exec = async (...a) => { calls.push(a); return 'found'; }; assert.equal(await bring('Press Submit 3:', { platform: 'win32', exec }), true); assert.equal(calls[0][1].at(-1), 'Press Submit 3:'); assert.equal(await bring('a" & calc', { platform: 'darwin', exec }), true); assert.ok(!calls[1][1].at(-1).includes('"'));
  assert.equal(await bring('', { platform: 'win32', exec }), false); assert.equal(await bring('Press Submit 3:', { platform: 'linux', exec }), false); assert.equal(await bring('Press Submit 3:', { platform: 'win32', exec: async () => 'none' }), false);
});

test('an application that went out counts as sent at once, also when its picture takes long or fails', async t => {
  const { applier, id, hands, row, store } = setup(t), a = applier.add(id('pelican-qa-analyst')); assert.equal(await applier.prepare(a), 'ready');
  let fail; hands[0].shot = () => new Promise((_, no) => { fail = no; }); const going = applier.submit(a); assert.ok(await until(() => fail), 'the picture is being taken');
  assert.equal(row(a).state, 'submitted'); assert.equal(row(a).confirmation, 'APP-12AB34'); fail(new Error('No picture.')); assert.equal(await going, 'submitted');
  assert.equal(log(store, f => !!f && fs.existsSync(f))[0].proof, false); assert.ok(await until(() => !hands[0].alive), 'the page is closed all the same');
});
