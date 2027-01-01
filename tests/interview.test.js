const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const prep = require('../app/interviews/prep');
const { Coach, transcript, forget, analyse } = require('../app/coach/coach');
const { findQuestion, prepared } = require('../app/coach/questions');
const { Whisper } = require('../app/speech/whisper');
const { zipRead } = require('../app/speech/unzip');
const { zip } = require('../app/resume/docx');
const Cal = require('../app/calendar/interviews');
const dash = require('../app/insights/dashboard');
const offers = require('../app/insights/offers');
const P = require('../app/profile/profile');
const hunt = require('../app/discovery/hunt');
const A = require('../app/discovery/ats-public');
const sources = require('../app/discovery/sources');
const { tempStore, tempDir, bought } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');

const SET = { plan: 'claude', coachModel: 'x', prepMinutes: 60, template: 'classic' };
async function setup(t, answers = {}) {
  const store = tempStore(t); sources.seedPractice(store); const p = samProfile(store), fact = p.facts.find(f => /850 tests/.test(f.label)), idOf = P.shortBrief(p).text.match(new RegExp(`\\[(F\\d+)\\][^\\n]*850`))?.[1] || 'F1';
  const pack = { company: { about: 'They test health software.', points: [] }, requirements: [{ need: 'Playwright', proof: 'Built 850 tests that run on every pull request.', refs: [idOf] }, { need: 'Rust', proof: 'Led 40 Rust engineers.', refs: [idOf] }], questions: [{ question: 'Tell me about yourself.', kind: 'intro', outline: ['QA automation lead', 'Built 850 tests'], refs: [idOf] }, { question: 'Tell me about a time you reduced flaky tests.', kind: 'behavioral', outline: ['Built 850 tests', 'Saved $9,000,000 a year'], refs: [idOf] }, { question: 'How would you design a test strategy?', kind: 'technical', outline: ['Risk first'], refs: [] }], ask_them: ['What does good look like after 90 days?'], red_flags: [] };
  const brain = fakeBrain({ prep_pack: pack, mock_feedback: { score: 3, worked: ['Clear'], missing: ['A number'], stronger: [{ text: 'I built 850 tests that run on every pull request.', refs: [idOf] }, { text: 'I also saved $5,000,000.', refs: [] }] }, mock_summary: { overall: 'Good start.', practice: ['Name a number.', 'Shorter.', 'End with the result.', 'Extra'] }, coach_cue: '- Story: 850 tests\n- Mention $7,000,000 saved\n- Close: release check in hours', interview_analysis: { overall: 'Solid.', answers: [{ question: 'Q', score: 4, good: 'g', better: 'b' }], practice: ['a', 'b', 'c'], unanswered: [], new_facts: [{ label: 'Trained 12 testers', detail: '', quote: 'I trained twelve testers at Brightpay' }, { label: 'Invented', detail: '', quote: 'I ran a moon base for years' }] }, offer_email: { body: 'Hi,\n\nThank you. I would like to ask for $175,000 a year.\n\nBest,\nSam Rivera' }, ...answers });
  const shown = [], ctx = { store, brain, settings: () => SET, dir: store.dir, show: (k, v) => shown.push([k, v]), warm: () => ({ open() {}, close() {}, ask: async () => '- Story: 850 tests\n- Mention $7,000,000 saved\n- Close: release check in hours' }) };
  const b = await Cal.book(ctx, { company: 'Northstar Labs', role: 'QA Automation Lead', start: new Date(Date.now() + 3 * 86400e3).toISOString() }); void fact; return { store, ctx, brain, shown, interview: b.id };
}

test('a prep pack keeps only what the facts support', async t => {
  const { ctx, interview } = await setup(t), p = await prep.pack(ctx, { interviewId: interview });
  assert.equal(p.requirements[0].has, true); assert.equal(p.requirements[1].has, false); assert.equal(p.requirements[1].proof, 'No confirmed proof yet.'); assert.deepEqual(p.questions[1].outline, ['Built 850 tests']); assert.equal(Cal.all(ctx.store)[0].prep_pack.questions.length, 3);
});

test('practice asks, scores and sums up, with a stronger answer from real facts only', async t => {
  const { ctx, store, interview } = await setup(t); await prep.pack(ctx, { interviewId: interview }); let s = prep.start(store, { interviewId: interview, mode: 'mixed', count: 3 }); assert.equal(s.questions.length, 3); assert.equal(s.company, 'Northstar Labs');
  s = await prep.answer(ctx, s.id, 'Um, I, you know, built tests.'); const f = s.questions[0].feedback; assert.equal(f.fillers, 2); assert.equal(f.stronger, 'I built 850 tests that run on every pull request.'); assert.equal(s.current.n, 2);
  await prep.answer(ctx, s.id, 'Another answer.'); s = await prep.finish(ctx, s.id); assert.equal(s.summary.practice.length, 3); assert.equal(s.summary.score, 3); assert.equal(prep.past(store).length, 1); assert.equal(await prep.finish(ctx, prep.start(store, {}).id), null);
});

test('without both confirmations the coach only takes notes, and never hears the interviewer', async t => {
  const { ctx, store, interview, shown } = await setup(t), c = new Coach(ctx); assert.throws(() => c.start({ interviewId: interview, mode: 'coach', told: true, allowed: true }), e => e.kind === 'coach' && /paid plan/.test(e.message)); bought(t, 'pro');
  assert.throws(() => c.start({ interviewId: interview, mode: 'coach', told: true }), /both confirmations/); assert.throws(() => c.start({ interviewId: interview, mode: 'coach', told: 'yes', allowed: true }), /both/);
  c.start({ interviewId: interview, mode: 'notes' }); assert.equal(c.heard('them', 'Tell me about yourself.'), null); assert.throws(() => c.help(), /Notes mode/); c.heard('you', 'I trained twelve testers at Brightpay.'); assert.ok(!shown.some(s => s[0] === 'cue')); const { id } = c.stop(), tr = transcript(store, id); assert.deepEqual(tr.lines.map(l => l.who), ['you']); assert.equal(store.get('SELECT consent_confirmed_at c FROM interview WHERE id=?', id).c, null);
});

test('with consent a question brings the prepared cue at once, then a checked one', async t => {
  bought(t, 'pro');
  const { ctx, store, interview, shown } = await setup(t); await prep.pack(ctx, { interviewId: interview }); const c = new Coach(ctx); c.start({ interviewId: interview, mode: 'coach', told: true, allowed: true }); assert.ok(store.get('SELECT consent_confirmed_at c FROM interview WHERE id=?', interview).c);
  const p = c.heard('them', 'Great. So, tell me about yourself.'), first = shown.find(s => s[0] === 'cue')[1].cue; assert.ok(first.lines.length); const cue = await p; assert.equal(cue.from, 'Alo'); assert.deepEqual(cue.lines, ['Story: 850 tests', 'Close: release check in hours']); assert.equal(c.heard('them', 'Okay, thanks.'), null); await c.help();
  c.heard('you', 'I trained twelve testers at Brightpay.'); c.stop(); const a = await analyse(ctx, interview); assert.equal(a.facts, 1); const f = P.read(store).facts.find(x => /Trained 12/.test(x.label)); assert.equal(f.verified, 0); assert.ok(a.talk > 0 && a.talk < 100);
  const file = store.get('SELECT transcript_path p FROM interview WHERE id=?', interview).p; forget(store, interview); assert.equal(fs.existsSync(file), false); assert.equal(transcript(store, interview), null);
});

test('at least 9 of 10 spoken questions are found, and small talk is not', () => {
  const ask = ['So tell me about a time you handled a conflict.', 'How would you test a login page', 'Walk me through your resume', 'What is your biggest weakness?', 'Why do you want to leave your job', 'Have you ever led a team', 'What are your salary expectations', 'Okay great, can you explain how your framework is built', 'Describe a bug you are proud of finding', 'Where do you see yourself in five years'];
  assert.ok(ask.filter(findQuestion).length >= 9); for (const x of ['How are you today?', 'Can you hear me okay?', 'Thanks for joining the call.', 'We are a team of twelve people in Austin.', 'Do you have any questions for us?', 'Right.']) assert.equal(findQuestion(x), null, x);
  const pack = { questions: [{ question: 'Tell me about a time you reduced flaky tests.', outline: ['a'] }, { question: 'How do you plan a release?', outline: ['b'] }] }; assert.equal(prepared('How did you deal with flaky tests?', pack).lines[0], 'a'); assert.equal(prepared('What is your favourite colour?', pack), null);
});

test('the speech engine is only fetched on request and only if it is the right file', async t => {
  const dir = tempDir(t), asked = [], w = new Whisper({ dir, own: null, request: async u => { asked.push(u); return { ok: true, status: 200, body: (async function* () { yield Buffer.from('not the engine'); })() }; } });
  assert.equal(w.status().ready, false); assert.equal(asked.length, 0); await assert.rejects(w.start(), /not set up/); if (w.status().supported) { await assert.rejects(w.download(), /not the one I expected/); assert.equal(asked.length, 1); assert.equal(w.status().ready, false); assert.ok(!fs.readdirSync(dir, { recursive: true }).some(f => /\.zip/.test(f))); }
  await assert.rejects(w.transcribe(Buffer.from('x')), /not a sound recording/); const z = zipRead(zip([['a/b.txt', Buffer.from('hello')]])); assert.equal(z[0].bytes.toString(), 'hello');
});

test('the dashboard counts match the database, and follow-ups come on day 7 and 14', async t => {
  const { store, ctx } = await setup(t), day = n => new Date(Date.now() - n * 86400e3).toISOString(); const add = (i, state, d, creativity) => { const j = hunt.upsert(store, A.normalize({ title: 'QA Lead', company: 'Co' + i + 'x', location: 'Remote', url: 'https://x.example/' + i, description: 'QA' }), 'practice'); store.run('INSERT INTO application (id,job_id,state,source_id,submitted_at,updated_at,creativity) VALUES (?,?,?,?,?,?,?)', 'a' + i, j.id, state, 'practice', day(d), day(d), creativity); };
  for (let i = 0; i < 10; i++) add(i, i < 6 ? 'responded' : 'submitted', 2, 'balanced'); for (let i = 10; i < 20; i++) add(i, i < 12 ? 'rejected' : 'submitted', i === 19 ? 15 : 8, 'conservative'); store.run("INSERT INTO application_event (application_id,at,kind) VALUES ('a10',?,'interview')", day(3));
  const v = dash.view(store); assert.deepEqual([v.funnel.applied, v.funnel.replied, v.funnel.interview, v.funnel.offer], [20, 8, 1, 0]); assert.match(v.tips[0], /Balanced gets 3 times/); assert.equal(v.weeks.reduce((n, w) => n + w.applied, 0), 20); assert.equal(v.followUps.length, 8); assert.equal(v.followUps[0].step, 2);
  store.run("INSERT INTO contact (id,name,email,company) VALUES ('c','Ana Ruiz','ana@co19x.example','Co19x')"); assert.equal(await dash.draftFollowUps(ctx), 1); assert.equal(await dash.draftFollowUps(ctx), 0); assert.match(store.get("SELECT body_md b FROM draft WHERE category='follow_up'").b, /Hi Ana/); assert.equal(store.get("SELECT state s FROM draft").s, 'pending');
  const r = dash.weekly(store); assert.ok(r.lines.length >= 3); assert.equal(dash.age(store, Date.now() + 60 * 86400e3), store.get("SELECT COUNT(*) n FROM application WHERE state='ghosted'").n);
});

test('offers are compared by the year, and the letter asks without accepting', async t => {
  const { store, ctx } = await setup(t); offers.save(store, { company: 'A', title: 'QA Lead', base: '165,000', bonus: 10000 }); const b = offers.save(store, { company: 'B', title: 'QA Lead', basis: 'hour', base: 95 }); const l = offers.all(store); assert.deepEqual(l.map(o => [o.company, o.yearly]), [['B', 178600], ['A', 175000]]); assert.throws(() => offers.save(store, { company: 'C', base: 'lots' }), /number/);
  const e = await offers.negotiate(ctx, b, '175000'); assert.match(e.body, /175,000/); assert.deepEqual(e.problems, []);
});

test('the test interview works for everybody, shows real cues and leaves nothing behind', async t => {
  const { ctx, store, shown } = await setup(t), c = new Coach(ctx), rows = () => store.get('SELECT COUNT(*) n FROM interview').n, before = rows();
  const v = c.test(); assert.equal(v.mode, 'test'); assert.equal(v.id, null); assert.equal(v.test.example, false); assert.equal(v.test.questions.length, 3); assert.match(v.test.questions[1], /Brightpay/); assert.throws(() => c.test(), /already running/);
  assert.equal(c.heard('them', 'Tell me about yourself.'), null, 'the computer’s sound is never used'); const p = c.ask(1), first = shown.find(s => s[0] === 'cue')[1].cue; assert.match(first.lines[0], /Brightpay/); const cue = await p; assert.deepEqual(cue.lines, ['Story: 850 tests', 'Close: release check in hours'], 'an invented number is left out here too');
  for (const n of [1, 2, 3]) assert.ok((await c.ask(n)).lines.length); await c.help(); assert.throws(() => c.ask(4), /No test/); c.heard('you', 'I built 850 tests.'); assert.equal(c.view().lines.at(-1).who, 'you'); assert.deepEqual(c.stop(), { id: null }); assert.equal(rows(), before); assert.equal(c.view().running, false); assert.throws(() => c.ask(1), /No test/);
});

test('without a profile, or without the AI, the test still shows lines', async t => {
  const store = tempStore(t), shown = [], c = new Coach({ store, brain: { quick: async () => { throw new Error('limit'); } }, settings: () => ({ plan: 'chatgpt' }), dir: store.dir, show: (k, v) => shown.push(v) }); assert.equal(c.test().test.example, true);
  for (const n of [1, 2, 3]) { const x = await c.ask(n); assert.ok(x.lines.length >= 3 && x.lines.every(l => l.split(' ').length <= 10), x.lines.join('|')); assert.equal(x.problem, 'limit'); } c.stop();
});

test('Alo’s human voices are fetched only on request, checked, and say numbers and names as words', async t => {
  const { Voices, VOICES } = require('../app/speech/voices'), { words, sounds, dictionary } = require('../app/speech/aloud'), { untar } = require('../app/speech/unzip'), FILES = require('../app/speech/voice-files.json');
  const dir = tempDir(t), asked = [], v = new Voices({ dir, own: null, request: async u => { asked.push(u); return { ok: true, status: 200, body: (async function* () { yield Buffer.from('something else'); })() }; } });
  assert.equal(v.status().ready, false); assert.ok(v.status().list.length >= 12 && v.status().list.every(x => x.name && x.from)); assert.equal(asked.length, 0); await assert.rejects(v.say('Hello'), e => e.kind === 'setup'); if (v.status().supported) { await assert.rejects(v.download(), /not the one I expected/); assert.equal(asked.length, 1); assert.equal(v.status().ready, false); assert.equal(v.status().progress, null); assert.ok(!fs.readdirSync(dir, { recursive: true }).some(f => /tgz|part/.test(f))); }
  for (const f of [...FILES.model, ...Object.values(FILES.engines)]) assert.match(f.url, /^https:\/\/(registry\.npmjs\.org|huggingface\.co)\//); assert.ok(FILES.model.every(f => /^[0-9a-f]{64}$/.test(f.sha256) && f.size > 0 && /\/resolve\/[0-9a-f]{40}\//.test(f.url))); assert.equal(new Set(Object.values(VOICES).map(x => x.n)).size, Object.keys(VOICES).length);
  for (const [a, b] of [['It pays $140,000 a year, 15% more.', 'It pays one hundred forty thousand dollars a year, fifteen percent more.'], ['$120k-$150k', 'one hundred twenty thousand to one hundred fifty thousand dollars'], ['2:30 pm on Jan 5, 2026', 'two thirty P M on January fifth, twenty twenty six'], ['Mon, 10:00 or 9am', "Monday, ten o'clock or nine A M"], ['the 3rd of 21 jobs at AT&T', 'the third of twenty one jobs at AT and T'], ['Call 3-5 people', 'Call three to five people'], ['$1 and $45.50', 'one dollar and forty five dollars and fifty cents']]) assert.equal(words(a), b);
  const lex = dictionary("bright bɹˈIt\npay pˈA\nhello həlˈO\na ˈA\nq kjˈu\ncat kˈæt"); assert.deepEqual(sounds('Hello Brightpay. QA!', lex), ['həlˈO bɹˈItpˌA.', 'kjˈu ˈA!']); assert.deepEqual(sounds('Cats', lex), ['kˈæts.']); assert.match(sounds('Zorblax', lex)[0], /^z.*l.*ks\.$/); assert.deepEqual(sounds('', lex), []);
  const { gzipSync } = require('node:zlib'), h = Buffer.alloc(512); h.write('package/a.dll', 0); h.write('00000000005', 124); h.write('0', 156); const body = Buffer.alloc(512); body.write('hello'); assert.deepEqual(untar(gzipSync(Buffer.concat([h, body, Buffer.alloc(1024)]))).map(f => [f.name, f.bytes.toString()]), [['package/a.dll', 'hello']]);
});
