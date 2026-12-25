const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const inbox = require('../app/mail/inbox');
const { sortTools } = require('../app/mail/connect');
const { judge } = require('../app/agent/guard');
const { PracticeMail } = require('../app/practice/mailbox');
const Cal = require('../app/calendar/interviews');
const T = require('../app/calendar/time');
const questions = require('../app/qa/questions');
const qa = require('../app/qa/library');
const hunt = require('../app/discovery/hunt');
const sources = require('../app/discovery/sources');
const A = require('../app/discovery/ats-public');
const { tempStore, tempDir } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');

const none = { state: 'none', local_start: '', zone: '', minutes: 0, link: '', people: [], round: '' };
const local = iso => { const d = new Date(iso), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
function reader(state) {
  return o => {
    const mail = o.prompt.slice(o.prompt.lastIndexOf('Subject:')), is = re => re.test(o.prompt), base = { company: '', role: '', person: '', summary: 'A mail.', wants_resume: false, wants_times: false, asks: [], deadline: '', interview: none };
    if (is(/p-none/)) return base; void mail;
    if (is(/Marcus has a conflict/)) return { ...base, category: 'interview', company: 'Northstar Labs', role: 'QA Automation Lead', person: 'Dana Whitlock', interview: { ...none, state: 'moved', local_start: local(state().moved), minutes: 45 } };
    if (is(/Here is the link/)) return { ...base, category: 'interview', company: 'Northstar Labs', role: 'QA Automation Lead', person: 'Dana Whitlock', interview: { ...none, state: 'confirmed', local_start: local(state().start), minutes: 45, link: 'https://meet.northstarlabs.example/qa-lead', people: ['Marcus Bell'] } };
    if (is(/What times work/)) return { ...base, category: 'interview', company: 'Northstar Labs', role: 'QA Automation Lead', person: 'Dana Whitlock', wants_times: true };
    if (is(/Brightline Talent/)) return { ...base, category: 'outreach', company: 'Brightline Talent', role: 'QA analyst', person: 'Priya', wants_resume: true, asks: ['When could you start?'] };
    if (is(/few questions/)) return { ...base, category: 'questions', company: 'Orbit Systems', role: 'Senior QA Engineer', person: 'Theo Marsh', asks: ['What yearly salary are you looking for?', 'When could you start?', 'Have you worked with event streaming in production?'] };
    if (is(/Copper Ridge/)) return { ...base, category: 'rejection', company: 'Copper Ridge Bank', role: 'Test Automation Architect' };
    if (is(/HIRED/)) return { ...base, category: 'offer', company: 'Global Solutions', role: 'QA Tester' };
    if (is(/Pelican/)) return { ...base, category: 'assessment', company: 'Pelican Mutual', role: 'Senior QA Analyst', deadline: 'Tuesday' };
    return { ...base, category: 'other' };
  };
}
function setup(t, over = {}) {
  const store = tempStore(t); sources.seedPractice(store); samProfile(store); const mail = new PracticeMail(store), said = [], clock = {};
  const settings = { plan: 'claude', template: 'classic', creativity: 'balanced', autoSend: [], whenSilent: 'later', meetFrom: 9, meetTo: 17, meetDays: [1, 2, 3, 4, 5], bufferMinutes: 30, prepMinutes: 60, ...over };
  const brain = fakeBrain({ mail_read: reader(() => clock), answer_match: { match: 0, sure: false }, mail_draft: o => ({ body: ['Hi Dana,', '', 'Thank you for your message.', ...[...o.prompt.matchAll(/^- (\w+day, .+)$/gm)].map(m => m[1]), ...[...o.prompt.matchAll(/word for word: (.+)$/gm)].map(m => m[1]), '', 'Best,', 'Sam Rivera'].join('\n'), unknown: [] }) });
  const ctx = { store, brain, settings: () => settings, dir: store.dir, mail: async () => mail, calendar: async () => mail, notify: (kind, x) => said.push([kind, x]) };
  for (const [title, company, id] of [['QA Automation Lead', 'Northstar Labs', 1], ['Test Automation Architect', 'Copper Ridge Bank', 2], ['Senior QA Engineer', 'Orbit Systems', 3]]) { const j = hunt.upsert(store, A.normalize({ title, company, location: 'Remote', url: 'https://x.example/' + id, description: 'QA' }), 'practice'); store.run("INSERT INTO application (id,job_id,state,submitted_at,updated_at,created_at) VALUES (?,?,'submitted',?,?,?)", 'a' + id, j.id, new Date().toISOString(), new Date().toISOString(), new Date().toISOString()); }
  return { store, ctx, mail, said, clock, brain, settings, thread: part => inbox.view(store).threads.find(x => x.subject.includes(part) || x.company.includes(part)) };
}

test('the practice inbox is sorted, linked and answered with drafts, and nothing is sent', async t => {
  const { ctx, store, mail, said, thread } = setup(t); const r = await inbox.check(ctx); assert.equal(r.added, 7); assert.equal((await inbox.check(ctx)).added, 0);
  assert.equal(mail.state.sent.length, 0); assert.equal(inbox.view(store).threads.length, 6); assert.equal(inbox.view(store).ignored, 1);
  assert.equal(store.get("SELECT state FROM application WHERE id='a2'").state, 'rejected'); assert.equal(thread('Copper').applicationId, 'a2');
  const scam = thread('HIRED'); assert.equal(scam.category, 'scam'); assert.equal(scam.draft, null); assert.ok(scam.info.scamReasons.length >= 3); await assert.rejects(inbox.draft(ctx, scam.id), /scams/); assert.ok(said.some(s => s[0] === 'scam'));
  const s = thread('Interview for'); assert.equal(s.draft.kind, 'scheduling'); assert.equal(s.draft.info.slots.length, 3); assert.equal(new Set(s.draft.info.slots.map(x => x.start.slice(0, 10))).size, 3); assert.match(s.draft.body, new RegExp(T.zoneName(new Date()))); for (const b of await mail.busy()) for (const x of s.draft.info.slots) assert.ok(Date.parse(x.end) + 30 * 60000 <= Date.parse(b.start) || Date.parse(x.start) >= Date.parse(b.end) + 30 * 60000);
  const q = thread('few questions'); assert.ok(q.draft.info.unknown.some(x => /event streaming/.test(x))); assert.ok(questions.open(store).some(x => /event streaming/.test(x.question)));
});

test('approve sends, the interview is booked with prep and reminders, and a move replaces it', async t => {
  const { ctx, store, mail, clock, thread } = setup(t); await inbox.check(ctx); const d = thread('Interview for').draft;
  await inbox.send(ctx, d.id); assert.equal(mail.state.sent.length, 1); await assert.rejects(inbox.send(ctx, d.id), /already handled/); clock.start = mail.state.start;
  await inbox.check(ctx); let i = Cal.all(store); assert.equal(i.length, 1); assert.equal(i[0].starts_at, new Date(clock.start).toISOString()); assert.deepEqual(i[0].interviewers, ['Marcus Bell']); assert.equal(i[0].application_id, 'a1'); assert.equal(Object.keys(mail.state.events).length, 2); assert.equal(store.get("SELECT state FROM application WHERE id='a1'").state, 'interview');
  assert.ok(store.all('SELECT * FROM reminder').length >= 2);
  const next = new Date(clock.start); do next.setDate(next.getDate() + 1); while ([0, 6].includes(next.getDay())); clock.moved = next.toISOString();
  await inbox.check(ctx); i = Cal.all(store); assert.equal(i.length, 1); assert.equal(i[0].starts_at, next.toISOString()); assert.equal(i[0].status, 'moved'); assert.match(i[0].location_or_link, /meet\.northstarlabs/); assert.equal(Object.keys(mail.state.events).length, 2);
  await Cal.cancel(ctx, i[0].id); assert.equal(Object.keys(mail.state.events).length, 0); assert.equal(store.all('SELECT * FROM reminder WHERE done_at IS NULL').length, 0);
});

test('only switched-on kinds go out by themselves, and never with pay or an open question', async t => {
  const { ctx, mail, thread } = setup(t, { autoSend: ['scheduling', 'answers', 'reply'] }); await inbox.check(ctx);
  assert.deepEqual(mail.state.sent.map(s => s.to), ['dana.whitlock@northstarlabs.example']); assert.ok(thread('few questions').draft);
});

test('secrets never leave, and an answered question rewrites the reply', async t => {
  const { ctx, store, mail, thread } = setup(t); await inbox.check(ctx); const d = thread('few questions').draft;
  inbox.edit(ctx, d.id, 'My social security number is 219-09-9999.'); await assert.rejects(inbox.send(ctx, d.id), /never sends/); assert.equal(mail.state.sent.length, 0);
  await inbox.draft(ctx, thread('few questions').id); const q = questions.open(store).find(x => /event streaming/.test(x.question)); questions.answer(store, q.id, 'No'); await inbox.answered(ctx, q.question); assert.ok(!thread('few questions').draft.info.unknown.some(x => /event streaming/.test(x))); assert.ok(qa.rows(store).some(r => /event streaming/.test(r.canonical)));
});

test('a time that is not in the email books nothing', () => {
  const r = s => ({ interview: { ...none, state: 'confirmed', local_start: s, zone: 'ET' } });
  assert.equal(inbox.timeOf(r('2027-01-06T10:00'), 'Let us talk soon.'), null); assert.equal(inbox.timeOf(r('2027-01-06T10:00'), 'Wednesday, January 6 at 10:00 AM ET works.').start, '2027-01-06T15:00:00.000Z'); assert.equal(inbox.timeOf(r('2027-01-07T10:00'), 'Wednesday, January 6 at 10:00 AM ET works.'), null);
});

test('a pasted email works without a mailbox', async t => {
  const { ctx, store, mail } = setup(t), id = await inbox.paste(ctx, 'From: Theo Marsh <theo.marsh@orbitsystems.example>\nSubject: Orbit Systems: a few questions\n\nHi Sam, here are a few questions. When could you start?'), t1 = inbox.view(store).threads.find(x => x.id === id); assert.equal(t1.mailbox, 'pasted');
  const r = await inbox.send(ctx, t1.draft.id); assert.equal(r.copy, true); assert.equal(mail.state.sent.length, 0); inbox.markSent(store, t1.draft.id); assert.equal(inbox.view(store).threads.find(x => x.id === id).state, 'answered');
});

test('time zones and free times', () => {
  assert.equal(T.zoned('2027-07-06T10:00', 'America/New_York'), '2027-07-06T14:00:00.000Z'); assert.equal(T.zoneFrom('10 AM Pacific'), 'America/Los_Angeles'); assert.equal(T.zoneFrom('Europe/Berlin'), 'Europe/Berlin'); assert.equal(T.zoneFrom('Mars/Base'), null); assert.match(T.say('2027-01-06T18:00:00Z', 'America/New_York'), /Wednesday, January 6, 1:00 PM Eastern/);
  const now = new Date(2027, 0, 4, 8), busy = [{ start: new Date(2027, 0, 5, 0).toISOString(), end: new Date(2027, 0, 9, 0).toISOString() }], s = T.freeSlots({ busy, now }); assert.equal(s.length, 3); assert.ok(s.every(x => Date.parse(x.start) >= +new Date(2027, 0, 11)));
});

test('the calendar file opens in other calendars', async t => {
  const { ctx, store } = setup(t); await Cal.book(ctx, { company: 'Acme; Co', role: 'QA, Lead', start: new Date(Date.now() + 3 * 86400e3).toISOString(), minutes: 45, link: 'https://meet.example/' + 'x'.repeat(90) }); const f = Cal.ics(Cal.all(store));
  assert.equal(f.match(/BEGIN:VEVENT/g).length, 2); assert.match(f, /SUMMARY:Interview: Acme\\; Co QA\\, Lead/); assert.ok(f.split('\r\n').every(l => l.length <= 75)); assert.ok(f.endsWith('END:VCALENDAR\r\n'));
});

test('connector tools are sorted into reading, sending and booking', () => {
  const s = sortTools(['mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Gmail__create_draft', 'mcp__claude_ai_Gmail__send_message', 'mcp__claude_ai_Gmail__delete_thread', 'mcp__claude_ai_Google_Calendar__list_events', 'mcp__claude_ai_Google_Calendar__create_event', 'mcp__claude_ai_Google_Drive__read_file_content', 'mcp__claude-in-chrome__navigate']), g = s.find(x => /Gmail/.test(x.server)), c = s.find(x => /Calendar/.test(x.server));
  assert.equal(s.length, 2); assert.equal(g.readTools.length, 1); assert.deepEqual(g.sendTools, ['mcp__claude_ai_Gmail__send_message']); assert.equal(g.draftTools.length, 1); assert.equal(c.eventTools.length, 1);
});

test('the send guard only lets the approved mail out, in code and as a real process', t => {
  const task = { read: ['mcp__g__search'], write: ['mcp__g__send'], body: 'Hi Dana,\n\nTuesday works.', subject: 'Re: call', to: ['dana@x.example'] }, ok = { to: ['Dana@x.example'], subject: 'Re: call', body: 'Hi Dana,\n\nTuesday works.' };
  assert.equal(judge(task, 'mcp__g__send', ok), ''); assert.equal(judge(task, 'mcp__g__send', { ...ok, body: '<p>Hi Dana,</p><p>Tuesday works.</p>' }), ''); assert.match(judge(task, 'mcp__g__send', { ...ok, body: ok.body + ' My SSN is 1.' }), /differs/); assert.match(judge(task, 'mcp__g__send', { ...ok, bcc: 'evil@y.example' }), /not approved/); assert.match(judge(task, 'mcp__g__send', { ...ok, to: ['evil@y.example'] }), /not approved/); assert.match(judge(task, 'mcp__g__send', { ...ok, subject: 'My SSN' }), /subject differs/); assert.match(judge(task, 'mcp__g__send', { ...ok, note: 'x'.repeat(500) }), /more text/); assert.match(judge(task, 'mcp__g__delete', {}), /may not use/); assert.equal(judge(task, 'mcp__g__search', {}), '');
  assert.match(judge({ write: ['mcp__c__create_event'], title: 'Interview: A', times: ['2027-01-06T10:00:00'] }, 'mcp__c__create_event', { summary: 'Interview: A', start: { dateTime: '2027-01-07T10:00:00' } }), /times differ/); assert.match(judge({ write: ['mcp__c__create_event'], to: [], title: 'Interview: A', times: ['2027-01-06T10:00:00'] }, 'mcp__c__create_event', { summary: 'Interview: A', start: '2027-01-06T10:00:00', attendees: ['x@y.example'] }), /not approved/);
  const file = path.join(tempDir(t), 'task.json'); fs.writeFileSync(file, JSON.stringify(task)); const run = (input, f = file) => JSON.parse(spawnSync(process.execPath, [path.join(__dirname, '../app/agent/guard.js'), f], { input, encoding: 'utf8' }).stdout).hookSpecificOutput.permissionDecision;
  assert.equal(run(JSON.stringify({ tool_name: 'mcp__g__send', tool_input: ok })), 'allow'); assert.equal(run(JSON.stringify({ tool_name: 'mcp__g__send', tool_input: { ...ok, body: 'x' } })), 'deny'); assert.equal(run('not json'), 'deny'); assert.equal(run(JSON.stringify({ tool_name: 'mcp__g__send', tool_input: ok }), 'missing.json'), 'deny');
});

test('no interview is proposed on a US holiday', () => {
  for (const d of [[2026, 11, 25], [2027, 0, 1], [2026, 10, 26], [2026, 10, 27], [2027, 4, 31], [2027, 8, 6], [2027, 6, 4]]) assert.ok(T.holiday(new Date(...d)), d.join('-'));
  for (const d of [[2026, 11, 28], [2026, 10, 25], [2027, 4, 24], [2027, 8, 13], [2026, 10, 20]]) assert.ok(!T.holiday(new Date(...d)), d.join('-'));
  const slots = T.freeSlots({ now: new Date(2026, 11, 23, 9), count: 3 }); assert.equal(slots.length, 3); assert.ok(slots.every(s => new Date(s.start) >= new Date(2026, 11, 28)));
});
