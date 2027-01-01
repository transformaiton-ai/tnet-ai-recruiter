const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const inbox = require('../app/mail/inbox');
const rules = require('../app/mail/rules');
const queue = require('../app/mail/queue');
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

// Press SEND, and let the background do its work.
const press = async (ctx, id, body) => { queue.send(ctx, id, { body }); await queue.work(ctx); };
const look = async ctx => { const r = await inbox.check(ctx); await queue.work(ctx); return r; };
const none = { state: 'none', local_start: '', zone: '', minutes: 0, link: '', people: [], round: '' };
const local = iso => { const d = new Date(iso), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
function reader(state) {
  return o => {
    const mail = o.prompt.slice(o.prompt.lastIndexOf('Subject:')), is = re => re.test(o.prompt), base = { company: '', role: '', person: '', summary: 'A mail.', wants_resume: false, wants_times: false, asks: [], deadline: '', proposed: [], interview: none };
    if (is(/p-none/)) return base; void mail;
    if (is(/work for a 30 minute/)) { const m = o.prompt.match(/Would \w+day, (\w+ \d+) at (\d+:\d+ [AP]M) (.+?) work for/), y = new Date().getFullYear(); let d = new Date(`${m[1]}, ${y} ${m[2]}`); if (d < new Date()) d = new Date(`${m[1]}, ${y + 1} ${m[2]}`); return { ...base, category: 'interview', company: 'Harbor Health', role: 'Lead SDET', person: 'Renee Ortiz', proposed: [local(d)], interview: { ...none, zone: m[3], minutes: 30, link: 'https://meet.harborhealth.example/lead-sdet', people: ['Renee Ortiz'] } }; }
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
  const settings = { plan: 'claude', template: 'classic', creativity: 'balanced', whenSilent: 'later', meetFrom: 9, meetTo: 17, meetDays: [1, 2, 3, 4, 5], bufferMinutes: 30, prepMinutes: 60, ...over };
  const brain = fakeBrain({ mail_read: reader(() => clock), answer_match: { match: 0, sure: false }, mail_draft: o => ({ body: ['Hi Dana,', '', 'Thank you for your message.', ...[...o.prompt.matchAll(/^- (\w+day, .+)$/gm)].map(m => m[1]), ...[...o.prompt.matchAll(/word for word: (.+)$/gm)].map(m => m[1]), '', 'Best,', 'Sam Rivera'].join('\n'), unknown: [] }) });
  const ctx = { store, brain, settings: () => settings, dir: store.dir, mail: async () => mail, calendar: async () => mail, notify: (kind, x) => said.push([kind, x]) };
  for (const [title, company, id] of [['QA Automation Lead', 'Northstar Labs', 1], ['Test Automation Architect', 'Copper Ridge Bank', 2], ['Senior QA Engineer', 'Orbit Systems', 3]]) { const j = hunt.upsert(store, A.normalize({ title, company, location: 'Remote', url: 'https://x.example/' + id, description: 'QA' }), 'practice'); store.run("INSERT INTO application (id,job_id,state,submitted_at,updated_at,created_at) VALUES (?,?,'submitted',?,?,?)", 'a' + id, j.id, new Date().toISOString(), new Date().toISOString(), new Date().toISOString()); }
  return { store, ctx, mail, said, clock, brain, settings, thread: part => inbox.view(store).threads.find(x => x.subject.includes(part) || x.company.includes(part)) };
}

test('the practice inbox is sorted, linked and answered with drafts, and nothing is sent', async t => {
  const { ctx, store, mail, said, thread } = setup(t); const r = await look(ctx); assert.equal(r.added, 8); assert.equal((await look(ctx)).added, 0);
  assert.equal(mail.state.sent.length, 0); assert.equal(inbox.view(store).threads.length, 7); assert.deepEqual(inbox.view(store).left.map(x => x.address), ['news@deckweekly.example']); assert.equal(inbox.todo(store), 6);
  assert.equal(store.get("SELECT state FROM application WHERE id='a2'").state, 'rejected'); assert.equal(thread('Copper').applicationId, 'a2');
  const scam = thread('HIRED'); assert.equal(scam.category, 'scam'); assert.equal(scam.draft, null); assert.ok(scam.info.scamReasons.length >= 3); await assert.rejects(inbox.draft(ctx, scam.id), /scams/); assert.ok(said.some(s => s[0] === 'scam'));
  const s = thread('Interview for'); assert.equal(s.draft.kind, 'scheduling'); assert.equal(s.draft.info.slots.length, 3); assert.equal(new Set(s.draft.info.slots.map(x => x.start.slice(0, 10))).size, 3); assert.match(s.draft.body, new RegExp(T.zoneName(new Date()))); for (const b of await mail.busy()) for (const x of s.draft.info.slots) assert.ok(Date.parse(x.end) + 30 * 60000 <= Date.parse(b.start) || Date.parse(x.start) >= Date.parse(b.end) + 30 * 60000);
  const q = thread('few questions'); assert.ok(q.draft.info.unknown.some(x => /event streaming/.test(x))); assert.ok(questions.open(store).some(x => /event streaming/.test(x.question)));
});

test('approve sends, the interview is booked with prep and reminders, and a move replaces it', async t => {
  const { ctx, store, mail, clock, thread } = setup(t); await inbox.check(ctx); const d = thread('Interview for').draft;
  await press(ctx, d.id); assert.equal(mail.state.sent.length, 1); assert.throws(() => queue.send(ctx, d.id), /already handled/); clock.start = mail.state.start;
  await inbox.check(ctx); let i = Cal.all(store); assert.equal(i.length, 1); assert.equal(i[0].starts_at, new Date(clock.start).toISOString()); assert.deepEqual(i[0].interviewers, ['Marcus Bell']); assert.equal(i[0].application_id, 'a1'); assert.equal(Object.keys(mail.state.events).length, 2); assert.equal(store.get("SELECT state FROM application WHERE id='a1'").state, 'interview');
  assert.ok(store.all('SELECT * FROM reminder').length >= 2);
  const next = new Date(clock.start); do next.setDate(next.getDate() + 1); while ([0, 6].includes(next.getDay())); clock.moved = next.toISOString();
  await inbox.check(ctx); i = Cal.all(store); assert.equal(i.length, 1); assert.equal(i[0].starts_at, next.toISOString()); assert.equal(i[0].status, 'moved'); assert.match(i[0].location_or_link, /meet\.northstarlabs/); assert.equal(Object.keys(mail.state.events).length, 2);
  await Cal.cancel(ctx, i[0].id); assert.equal(Object.keys(mail.state.events).length, 0); assert.equal(store.all('SELECT * FROM reminder WHERE done_at IS NULL').length, 0);
});

const yes = (ctx, ...kinds) => { for (const k of kinds) { rules.save(ctx, k, { ok: true }); rules.save(ctx, k, { how: 'send' }); } };
test('a reply goes out by itself only with a text the user confirmed, and exactly that text', async t => {
  const { ctx, mail, thread, brain } = setup(t); assert.throws(() => rules.save(ctx, 'scheduling', { how: 'send' }), /confirm it first/); assert.throws(() => rules.save(ctx, 'answers', { how: 'send' }), /always wait/); assert.throws(() => rules.save(ctx, 'offer', { how: 'send' }), /always wait/);
  rules.save(ctx, 'scheduling', { text: 'Dear {name},\n\nI can talk at one of these times:\n{times}\n\nThank you,\n{me}' }); yes(ctx, 'scheduling'); await look(ctx);
  assert.deepEqual(mail.state.sent.map(s => s.to), ['dana.whitlock@northstarlabs.example']); const slots = mail.state.sent[0].body.match(/^- .+$/gm); assert.equal(slots.length, 3); assert.equal(mail.state.sent[0].body, `Dear Dana,\n\nI can talk at one of these times:\n${slots.join('\n')}\n\nThank you,\nSam Rivera`);
  assert.ok(thread('few questions').draft, 'questions wait for the user'); assert.equal(thread('Contract QA').draft, null); assert.match(thread('Contract QA').info.draftProblem, /there is none yet/, 'no resume, no reply that promises one'); assert.ok(!brain.calls.some(c => c.kind === 'mail_draft' && /Northstar/.test(c.prompt)), 'no AI wrote the confirmed text');
  rules.save(ctx, 'scheduling', { text: 'Hello {name}, how about:\n{times}\n{me}' }); assert.deepEqual([rules.of(ctx, 'scheduling').how, rules.of(ctx, 'scheduling').ok], ['draft', false], 'a changed text has to be confirmed again');
});

test('the text of a rule keeps its blanks, and nothing private or about pay goes out by itself', t => {
  const { ctx } = setup(t); assert.throws(() => rules.save(ctx, 'scheduling', { text: 'Hi {name}, any time is fine with me.' }), /Keep \{times\}/); assert.throws(() => rules.save(ctx, 'confirm', { text: 'Hi {name}, {time} works. {salary} please.' }), /don’t know \{salary\}/); assert.throws(() => rules.save(ctx, 'send_resume', { text: 'Hi {name}, here it is. {times}' }), /does not work/); assert.throws(() => rules.save(ctx, 'thank_you', { text: 'Thank you {name}, my SSN is 219-09-9999.' }), /never sends/);
  rules.save(ctx, 'thank_you', { text: 'Thank you {name}. I am looking for $150,000 a year.' }); rules.save(ctx, 'thank_you', { ok: true }); assert.throws(() => rules.save(ctx, 'thank_you', { how: 'send' }), /about pay/); assert.throws(() => rules.save(ctx, 'nonsense', { how: 'off' }), /Unknown/);
});

test('a suggested time is checked in the calendar, agreed to and booked once the reply is out', async t => {
  const { ctx, store, mail, said, thread } = setup(t); await inbox.check(ctx); const d = thread('Lead SDET').draft; assert.equal(d.kind, 'confirm'); assert.ok(d.info.accept); assert.match(d.body, /works for me/); assert.equal(Cal.all(store).length, 0, 'nothing is booked before the reply is out');
  await press(ctx, d.id); const i = Cal.all(store); assert.equal(i.length, 1); assert.equal(i[0].starts_at, d.info.accept); assert.equal(i[0].company, 'Harbor Health'); assert.match(i[0].location_or_link, /harborhealth/); assert.equal(Object.keys(mail.state.events).length, 2); assert.ok(said.some(s => s[0] === 'interview'));
  const again = { id: 'p-ok', thread: 'p-propose', from: 'Renee Ortiz <renee.ortiz@harborhealth.example>', subject: 'Re: A call', at: new Date().toISOString(), body: `Great, see you ${T.say(d.info.accept)}. Here is the link.` }; ctx.brain = fakeBrain({ mail_read: { category: 'interview', company: 'Harbor Health', role: 'Lead SDET', person: 'Renee Ortiz', summary: 'Confirmed.', wants_resume: false, wants_times: false, asks: [], deadline: '', proposed: [], interview: { ...none, state: 'confirmed', local_start: local(d.info.accept), minutes: 30 } } });
  await inbox.ingest(ctx, [again]); assert.equal(Cal.all(store).length, 1); assert.equal(thread('Lead SDET'), undefined, 'no second yes to the same time: nothing is left to do'); assert.deepEqual({ ...store.get("SELECT state, removed_at FROM thread WHERE provider_thread_id='p-propose'") }, { state: 'answered', removed_at: null }, 'and the email with the link stays in the mailbox');
});

test('a suggested time that is taken gets other times, and agreeing by himself needs a calendar', async t => {
  const a = setup(t); yes(a.ctx, 'confirm'); a.ctx.calendar = async () => null; await look(a.ctx); assert.equal(a.mail.state.sent.length, 0); assert.equal(a.thread('Lead SDET').draft.info.noCalendar, true);
  const b = setup(t); yes(b.ctx, 'confirm'); await look(b.ctx); assert.deepEqual(b.mail.state.sent.map(s => s.to), ['renee.ortiz@harborhealth.example']); assert.equal(Cal.all(b.store).length, 1);
  const c = setup(t); c.ctx.calendar = async () => ({ busy: async () => { const at = new Date(Date.now() + 86400e3); return [{ start: at.toISOString(), end: new Date(+at + 9 * 86400e3).toISOString() }]; }, event: async () => 'x' }); await inbox.check(c.ctx); const d = c.thread('Lead SDET').draft; assert.equal(d.kind, 'scheduling'); assert.equal(d.info.accept, null); assert.equal(d.info.slots.length, 3);
  const e = setup(t); rules.save(e.ctx, 'confirm', { how: 'off' }); rules.save(e.ctx, 'scheduling', { how: 'off' }); await inbox.check(e.ctx); assert.equal(e.thread('Lead SDET').draft, null); await inbox.draft(e.ctx, e.thread('Lead SDET').id); assert.ok(e.thread('Lead SDET').draft, 'the button still writes one');
});

test('the morning update names today’s interviews and what waits, once a day', async t => {
  const { ctx, store } = setup(t); await inbox.check(ctx); const at = new Date(2027, 0, 12, 8, 5), start = new Date(2027, 0, 12, 14, 0); await Cal.book(ctx, { company: 'Acme', role: 'QA Lead', start: start.toISOString(), minutes: 45 }); ctx.calendar = async () => ({ busy: async () => [{ start: start.toISOString(), end: new Date(2027, 0, 12, 14, 45).toISOString() }, { start: new Date(2027, 0, 12, 10, 0).toISOString(), end: new Date(2027, 0, 12, 11, 0).toISOString() }] });
  const { morningDue } = require('../app/scheduler'), dash = require('../app/insights/dashboard'); assert.equal(morningDue(store, { quietTo: 8 }, at), true); const m = await dash.morning(ctx, at); assert.match(m.lines[0], /1 interview today: Acme at 2:00 PM/); assert.match(m.lines[1], /1 other thing today, the first at 10:00 AM/); assert.ok(m.lines.some(l => /replies wait for your OK/.test(l)));
  assert.equal(morningDue(store, { quietTo: 8 }, at), false); assert.equal(morningDue(store, { quietTo: 8 }, new Date(2027, 0, 13, 7, 59)), false); assert.equal(morningDue(store, { quietTo: 8 }, new Date(2027, 0, 13, 9)), true);
});

test('the day after an interview a thank-you note is written, once', async t => {
  const { ctx, store, thread } = setup(t); await inbox.check(ctx); const start = new Date(Date.now() - 24 * 3600e3), dash = require('../app/insights/dashboard'); store.run("UPDATE draft SET state='discarded'"); store.run("INSERT INTO interview (id,application_id,starts_at,ends_at,tz,interviewers,company,role,status) VALUES ('i1','a1',?,?,?,'[]','Northstar Labs','QA Automation Lead','booked')", start.toISOString(), new Date(+start + 45 * 60000).toISOString(), T.here());
  assert.equal(await dash.draftThanks(ctx), 1); assert.match(thread('Interview for').draft.body, /good conversation about the QA Automation Lead role at Northstar Labs/); assert.equal(await dash.draftThanks(ctx), 0);
});

test('secrets never leave, and an answered question rewrites the reply', async t => {
  const { ctx, store, mail, thread } = setup(t); await inbox.check(ctx); const d = thread('few questions').draft;
  assert.throws(() => queue.send(ctx, d.id, { body: 'My social security number is 219-09-9999.' }), /never sends/); await queue.work(ctx); await assert.rejects(inbox.deliver(ctx, d.id), /never sends/); assert.equal(mail.state.sent.length, 0);
  await inbox.draft(ctx, thread('few questions').id); const q = questions.open(store).find(x => /event streaming/.test(x.question)); questions.answer(store, q.id, 'No'); await inbox.answered(ctx, q.question); assert.ok(!thread('few questions').draft.info.unknown.some(x => /event streaming/.test(x))); assert.ok(qa.rows(store).some(r => /event streaming/.test(r.canonical)));
});

test('a time that is not in the email books nothing', () => {
  const r = s => ({ interview: { ...none, state: 'confirmed', local_start: s, zone: 'ET' } });
  assert.equal(inbox.timeOf(r('2027-01-06T10:00'), 'Let us talk soon.'), null); assert.equal(inbox.timeOf(r('2027-01-06T10:00'), 'Wednesday, January 6 at 10:00 AM ET works.').start, '2027-01-06T15:00:00.000Z'); assert.equal(inbox.timeOf(r('2027-01-07T10:00'), 'Wednesday, January 6 at 10:00 AM ET works.'), null);
});

test('a pasted email works without a mailbox', async t => {
  const { ctx, store, mail } = setup(t), id = await inbox.paste(ctx, 'From: Theo Marsh <theo.marsh@orbitsystems.example>\nSubject: Orbit Systems: a few questions\n\nHi Sam, here are a few questions. When could you start?'), t1 = inbox.view(store).threads.find(x => x.id === id); assert.equal(t1.mailbox, 'pasted');
  const r = await inbox.deliver(ctx, t1.draft.id); assert.equal(r.copy, true); assert.equal(mail.state.sent.length, 0); await inbox.markSent(ctx, t1.draft.id); assert.equal(store.get('SELECT state FROM thread WHERE id=?', id).state, 'answered');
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
  const s = sortTools(['mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Gmail__create_draft', 'mcp__claude_ai_Gmail__send_message', 'mcp__claude_ai_Gmail__delete_thread', 'mcp__claude_ai_Gmail__untrash_message', 'mcp__claude_ai_Gmail__delete_draft', 'mcp__claude_ai_Gmail__delete_label', 'mcp__claude_ai_Google_Calendar__list_events', 'mcp__claude_ai_Google_Calendar__create_event', 'mcp__claude_ai_Google_Drive__read_file_content', 'mcp__claude-in-chrome__navigate']), g = s.find(x => /Gmail/.test(x.server)), c = s.find(x => /Calendar/.test(x.server));
  assert.equal(s.length, 2); assert.equal(g.readTools.length, 1); assert.deepEqual(g.sendTools, ['mcp__claude_ai_Gmail__send_message']); assert.equal(g.draftTools.length, 1); assert.deepEqual([g.trashTools, g.backTools], [['mcp__claude_ai_Gmail__delete_thread'], ['mcp__claude_ai_Gmail__untrash_message']]); assert.equal(c.eventTools.length, 1);
});

test('mailboxes are shown by their address, and each one is asked only once', async () => {
  const { addresses } = require('../app/mail/connect'), found = sortTools(['mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Gmail_9dcddfa6__search_threads', 'mcp__claude_ai_Gmail_9dcddfa6__send_message', 'mcp__claude_ai_Microsoft_365__outlook_email_search', 'mcp__claude_ai_Google_Calendar__list_events', 'mcp__9dcddfa6-3636-4dbe-9c0f-86f1937840d2__gmail_search']);
  assert.deepEqual(found.map(f => f.label), ['Gmail 1', 'Gmail 2', 'Microsoft 365', 'Google Calendar']); const asked = [], agent = async (prompt, tools, o) => { asked.push([tools, o.write]); if (/365/.test(tools[0])) throw new Error('signed out'); return { json: { address: /9dcddfa6/.test(tools[0]) ? 'Two@Example.com' : 'one@example.com' } }; };
  await addresses(found, { dir: null, agent }); assert.deepEqual(found.map(f => f.address), ['one@example.com', 'two@example.com', undefined, 'one@example.com']); assert.equal(asked.length, 4); assert.ok(asked.every(([tools, write]) => !write && tools.every(x => !/send|create/.test(x))), 'only reading tools');
  await addresses(found, { dir: null, agent }); assert.equal(asked.length, 5, 'a known address is not asked again');
});

test('the send guard only lets the approved mail out, in code and as a real process', t => {
  const task = { read: ['mcp__g__search'], write: ['mcp__g__send'], body: 'Hi Dana,\n\nTuesday works.', subject: 'Re: call', to: ['dana@x.example'] }, ok = { to: ['Dana@x.example'], subject: 'Re: call', body: 'Hi Dana,\n\nTuesday works.' };
  assert.equal(judge(task, 'mcp__g__send', ok), ''); assert.equal(judge(task, 'mcp__g__send', { ...ok, body: '<p>Hi Dana,</p><p>Tuesday works.</p>' }), ''); assert.match(judge(task, 'mcp__g__send', { ...ok, body: ok.body + ' My SSN is 1.' }), /differs/); assert.match(judge(task, 'mcp__g__send', { ...ok, bcc: 'evil@y.example' }), /not approved/); assert.match(judge(task, 'mcp__g__send', { ...ok, to: ['evil@y.example'] }), /not approved/); assert.match(judge(task, 'mcp__g__send', { ...ok, subject: 'My SSN' }), /subject differs/); assert.match(judge(task, 'mcp__g__send', { ...ok, note: 'x'.repeat(500) }), /more text/); assert.match(judge(task, 'mcp__g__delete', {}), /may not use/); assert.equal(judge(task, 'mcp__g__search', {}), '');
  assert.match(judge({ write: ['mcp__c__create_event'], title: 'Interview: A', times: ['2027-01-06T10:00:00'] }, 'mcp__c__create_event', { summary: 'Interview: A', start: { dateTime: '2027-01-07T10:00:00' } }), /times differ/); assert.match(judge({ write: ['mcp__c__create_event'], to: [], title: 'Interview: A', times: ['2027-01-06T10:00:00'] }, 'mcp__c__create_event', { summary: 'Interview: A', start: '2027-01-06T10:00:00', attendees: ['x@y.example'] }), /not approved/);
  const file = path.join(tempDir(t), 'task.json'); fs.writeFileSync(file, JSON.stringify(task)); const run = (input, f = file) => JSON.parse(spawnSync(process.execPath, [path.join(__dirname, '../app/agent/guard.js'), f], { input, encoding: 'utf8' }).stdout).hookSpecificOutput.permissionDecision;
  assert.equal(run(JSON.stringify({ tool_name: 'mcp__g__send', tool_input: ok })), 'allow'); assert.equal(run(JSON.stringify({ tool_name: 'mcp__g__send', tool_input: { ...ok, body: 'x' } })), 'deny'); assert.equal(run('not json'), 'deny'); assert.equal(run(JSON.stringify({ tool_name: 'mcp__g__send', tool_input: ok }), 'missing.json'), 'deny');
});

test('SEND answers and deletes, SKIP only deletes, and both are off the list at once', async t => {
  const { ctx, store, mail, thread } = setup(t); await look(ctx); const a = thread('Interview for'), b = thread('Contract QA'), n = inbox.todo(store);
  queue.send(ctx, a.draft.id, { body: a.draft.body + '\nThanks again.' }); queue.skip(ctx, b.id); assert.equal(inbox.todo(store), n - 2); assert.equal(mail.state.sent.length, 0, 'the mailbox follows later'); assert.equal(inbox.view(store).gone.find(x => x.id === a.id).where, 'sending');
  await queue.work(ctx); assert.match(mail.state.sent[0].body, /Thanks again/); assert.deepEqual([...mail.state.trash].sort(), ['p-resume', 'p-schedule']); const v = inbox.view(store); assert.equal(v.sent.length, 1); assert.ok(v.gone.every(x => x.where === 'trash')); assert.deepEqual(v.queue, { sending: 0, deleting: 0, restoring: 0, waiting: null });
  queue.restore(ctx, b.id); await queue.work(ctx); assert.deepEqual(mail.state.trash, ['p-schedule']); assert.equal(inbox.todo(store), n - 1);
  queue.empty(ctx); assert.equal(inbox.view(store).gone.length, 0); assert.equal(inbox.view(store).sent.length, 1, 'what was answered stays under Sent'); await look(ctx); assert.equal(inbox.view(store).gone.length, 0, 'and it does not come back');
});

test('a reply that failed comes back with the reason, waits when the plan is used up, and is never sent twice', async t => {
  const { ctx, store, mail, said, thread } = setup(t); await look(ctx); const real = mail.send.bind(mail), d = thread('Interview for').draft; let tries = 0;
  mail.send = async () => { tries++; throw Object.assign(new Error('The plan limit is reached.'), { kind: 'limit' }); }; await press(ctx, d.id); await queue.work(ctx); assert.equal(tries, 1); assert.match(inbox.view(store).queue.waiting.why, /limit/); assert.equal(inbox.view(store).gone.length, 1);
  store.run('UPDATE mail_job SET next_at=NULL'); mail.send = async () => { tries++; throw Object.assign(new Error('Stopped.'), { kind: 'timeout', out: true }); }; await queue.work(ctx); await queue.work(ctx); assert.equal(tries, 2, 'it may be out: no second try by itself'); const back = thread('Interview for'); assert.match(back.info.sendProblem, /Sent folder/); assert.ok(back.draft); assert.ok(said.some(s => s[0] === 'mail_problem'));
  mail.send = async () => { throw new Error('The address does not exist.'); }; await press(ctx, back.draft.id); assert.match(thread('Interview for').info.sendProblem, /Not sent\. The address does not exist/); assert.deepEqual(mail.state.trash || [], [], 'an email without an answer is not deleted');
  mail.send = real; queue.send(ctx, thread('Interview for').draft.id); store.run("UPDATE mail_job SET state='running' WHERE state='waiting'"); queue.recover(ctx); assert.match(thread('Interview for').info.sendProblem, /app was closed/); await queue.work(ctx); assert.equal(mail.state.sent.length, 0);
});

test('the resume goes along as text, and no reply says that something is attached', async t => {
  const { ctx, store, mail, thread } = setup(t); store.run("INSERT INTO resume (id,kind,template,creativity,content_json,created_at) VALUES ('r1','master','classic','balanced',?,?)", JSON.stringify({ headline: 'QA Automation Lead', summary: null, skills: [], roles: [] }), new Date().toISOString()); await look(ctx); const d = thread('Contract QA').draft; assert.deepEqual(d.attachments, ['r1']);
  assert.throws(() => queue.send(ctx, d.id, { body: 'Hi Priya, my resume is attached. Best, Sam' }), /can’t attach/); await press(ctx, d.id, 'Hi Priya, my resume is below. Best, Sam'); const s = mail.state.sent[0]; assert.match(s.body, /^Hi Priya, my resume is below[^]*Sam Rivera[^]*QA Automation Lead/); assert.deepEqual(s.attachments, []);
  store.run("INSERT INTO draft (id,thread_id,category,body_md,state) VALUES ('old','x','send_resume','My resume is attached. I would be glad to tell you more.','pending')"); inbox.repair(store); assert.match(store.get("SELECT body_md b FROM draft WHERE id='old'").b, /^My resume is below\./); assert.throws(() => rules.save(ctx, 'send_resume', { text: 'Hi {name}, my resume is attached for the {role} role.' }), /attach/); assert.ok(!rules.claimsFile(rules.KINDS.send_resume.text));
});

test('auto mode answers what it may, clears what only tells something, and leaves the rest', async t => {
  const { ctx, store, mail, settings, thread } = setup(t); settings.mailAuto = true; await look(ctx); const to = mail.state.sent.map(s => s.to); assert.ok(to.includes('dana.whitlock@northstarlabs.example')); assert.ok(to.includes('renee.ortiz@harborhealth.example')); assert.ok(!to.some(a => /gs\.hr|orbit|pelican/.test(a)), 'no scam, no open question, no skills test');
  assert.ok(mail.state.trash.includes('p-reject')); assert.ok(!mail.state.trash.includes('p-scam')); assert.match(queue.waits({ info_json: JSON.stringify(thread('few questions').draft.info), body_md: 'x' }, { from_addr: 'a@b.example', scam_score: 0 }), /does not know/); assert.ok(inbox.view(store).sent.every(s => s.auto));
  const w = (t2, d = {}) => queue.waits({ info_json: JSON.stringify(d), body_md: d.body || 'Hi' }, { from_addr: 'a@b.example', scam_score: 0, ...t2 }); assert.equal(w({}), ''); assert.match(w({ category: 'offer' }), /offer/); assert.match(w({}, { body: 'I ask for $150,000.' }), /pay/); assert.match(w({ scam_score: 30 }), /odd/); assert.match(w({}, { accept: 'x', guessedZone: true }), /time zone/); assert.match(w({}, { slots: [1], noCalendar: true }), /calendar/);
});

test('what the user taught is used in the next replies', async t => {
  const { ctx, store, brain, thread } = setup(t); await look(ctx); await press(ctx, thread('Interview for').draft.id); const [s] = inbox.view(store).sent; assert.throws(() => queue.teach(ctx, s.id, { text: '', better: s.body }), /should do better/); assert.throws(() => queue.teach(ctx, s.id, { text: 'My card is 4111 1111 1111 1111' }), /card numbers/);
  queue.teach(ctx, s.id, { text: 'Never write “glad”.', better: 'Hi Dana, short and sweet. Sam' }); assert.equal(inbox.view(store).sent[0].lesson.text, 'Never write “glad”.'); const before = brain.calls.length; await inbox.draft(ctx, thread('few questions').id, { hint: 'again' }); const p = brain.calls.slice(before).find(c => c.kind === 'mail_draft').prompt; assert.match(p, /taught you[^]*Never write “glad”/); assert.match(p, /REPLIES THEY LIKED[^]*short and sweet/);
  queue.forget(store, queue.lessons(store)[0].id); assert.equal(inbox.view(store).sent[0].lesson, null);
});

test('the user corrects what is job mail, and the sender is remembered', async t => {
  const { ctx, store, mail, thread } = setup(t); await look(ctx); const a = thread('Contract QA'); inbox.notJob(ctx, a.id); assert.ok(!thread('Contract QA')); assert.ok(inbox.view(store).left.some(x => x.id === a.id)); assert.deepEqual(mail.state.trash || [], []);
  await inbox.isJob(ctx, inbox.view(store).left.find(x => /deckweekly/.test(x.address)).id); assert.equal(thread('chairs').category, 'outreach'); await inbox.ingest(ctx, [{ id: 'n2', thread: 'n2', from: 'Priya <priya@brightlinetalent.example>', subject: 'Another Contract QA role', at: new Date().toISOString(), body: 'I am a recruiter at Brightline Talent.' }]); assert.ok(!thread('Another Contract'), 'the next one from there is left alone');
});

test('the guard moves only the chosen emails, and lets a reply out once', t => {
  const task = { write: ['mcp__m__outlook_batch_delete_messages'], ids: ['AAMk-one-long-id-000001', 'AAMk-two-long-id-000002'] }, name = task.write[0];
  assert.equal(judge(task, name, { messageIds: task.ids }), ''); assert.match(judge(task, name, { messageIds: [...task.ids, 'AAMk-other-long-id-0003'] }), /chose/); assert.match(judge(task, name, { messageIds: [] }), /chose/); assert.match(judge(task, name, {}), /chose/); assert.match(judge(task, 'mcp__m__outlook_delete_event', { eventId: task.ids[0] }), /may not use/);
  const file = path.join(tempDir(t), 'task.json'); fs.writeFileSync(file, JSON.stringify({ write: ['mcp__g__send'], body: 'Hi.', to: ['a@b.example'], once: true })); const run = () => JSON.parse(spawnSync(process.execPath, [path.join(__dirname, '../app/agent/guard.js'), file], { input: JSON.stringify({ tool_name: 'mcp__g__send', tool_input: { to: 'a@b.example', body: 'Hi.' } }), encoding: 'utf8' }).stdout).hookSpecificOutput; assert.equal(run().permissionDecision, 'allow'); const again = run(); assert.equal(again.permissionDecision, 'deny'); assert.match(again.permissionDecisionReason, /once already/);
});

test('no interview is proposed on a US holiday', () => {
  for (const d of [[2026, 11, 25], [2027, 0, 1], [2026, 10, 26], [2026, 10, 27], [2027, 4, 31], [2027, 8, 6], [2027, 6, 4]]) assert.ok(T.holiday(new Date(...d)), d.join('-'));
  for (const d of [[2026, 11, 28], [2026, 10, 25], [2027, 4, 24], [2027, 8, 13], [2026, 10, 20]]) assert.ok(!T.holiday(new Date(...d)), d.join('-'));
  const slots = T.freeSlots({ now: new Date(2026, 11, 23, 9), count: 3 }); assert.equal(slots.length, 3); assert.ok(slots.every(s => new Date(s.start) >= new Date(2026, 11, 28)));
});

test('a mailbox with more than 12 new job emails is read to the end, newest first', async t => {
  const { ctx } = setup(t), all = Array.from({ length: 29 }, (_, i) => ({ id: 'm' + i, thread: 't' + i, from: `Ann <ann@firm${i}.example>`, subject: 'Your application', at: new Date(Date.UTC(2026, 11, 30, 12) - i * 3600e3).toISOString(), body: 'We got your application. Thank you.' })), asked = [];
  ctx.mail = async () => ({ address: 'sam@example.com', skipped: [], fetch: async (_since, o) => { asked.push(o.before || ''); return all.filter(m => !o.before || m.at < o.before).slice(0, 12); } });
  assert.equal((await inbox.check(ctx)).added, 29); assert.deepEqual(asked, ['', all[11].at, all[23].at]); assert.equal(ctx.store.get("SELECT COUNT(*) n FROM message WHERE provider_id LIKE 'm%'").n, 29);
});
