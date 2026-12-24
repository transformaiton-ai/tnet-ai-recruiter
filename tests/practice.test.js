const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { PracticeServer, jobs } = require('../app/practice/server');
const probes = require('../app/probes');
const { tempDir } = require('./helpers');

async function open(t) { const p = new PracticeServer(); await p.start(); t.after(() => p.stop()); return p; }
const post = (url, body, origin) => fetch(url, { method: 'POST', body, headers: { origin, 'content-type': 'application/x-www-form-urlencoded' } });

test('the board lists the pretend jobs and search narrows them', async t => {
  const p = await open(t), html = await (await fetch(p.url + '/board')).text();
  for (const j of jobs) assert.ok(html.includes(j.id));
  assert.match(await (await fetch(p.url + '/board?q=playwright')).text(), /2 jobs/);
  assert.ok(!(await (await fetch(p.url + '/board?q=%22%3E%3Cscript%3Ebad')).text()).includes('<script>bad'));
});

test('the reference code is only on the posting, never on the list', async t => {
  const p = await open(t);
  assert.ok(!(await (await fetch(p.url + '/board')).text()).includes(p.code));
  assert.ok((await (await fetch(p.url + '/jobs/northstar-qa-lead')).text()).includes(p.code));
  const old = p.code; assert.notEqual(p.reset(), old);
});

test('a practice application is confirmed and remembered', async t => {
  const p = await open(t), html = await (await post(p.url + '/jobs/orbit-senior-qa/apply', 'name=Sam&email=sam%40example.com', p.url)).text();
  assert.equal(p.applications.length, 1); assert.equal(p.applications[0].fields.email, 'sam@example.com'); assert.ok(html.includes(p.applications[0].number));
});

test('other websites and other host names cannot reach it', async t => {
  const p = await open(t), port = new URL(p.url).port;
  assert.equal((await post(p.url + '/jobs/orbit-senior-qa/apply', 'name=x', 'https://evil.example')).status, 403);
  const status = await new Promise((ok, no) => http.get({ host: '127.0.0.1', port, path: '/board', headers: { host: 'evil.example' } }, r => { r.resume(); ok(r.statusCode); }).on('error', no));
  assert.equal(status, 403); assert.equal(p.applications.length, 0);
});

test('it keeps its address, and moves when the address is taken', async t => {
  const a = await open(t), port = Number(new URL(a.url).port), b = new PracticeServer(); t.after(() => b.stop());
  await b.start(port); assert.notEqual(b.url, a.url);
  a.stop(); const c = new PracticeServer(); t.after(() => c.stop()); await c.start(port); assert.equal(new URL(c.url).port, String(port));
});

test('the Chrome check trusts the site record, not the story the agent tells', async t => {
  const p = await open(t), seen = (path, visibility = 'visible') => p.visit(path, 'open', visibility);
  const answer = { code: p.code, sign_in_page: true, problem: '' };
  let j = probes.judgeChrome({ code: p.code, visits: p.visits, signInAttempts: 0, answer });
  assert.equal(j.openedBoard, false); assert.equal(j.clicked, false); assert.equal(j.window, 'unknown');
  seen('/board'); seen('/jobs/northstar-qa-lead'); seen('/account');
  j = probes.judgeChrome({ code: p.code, visits: p.visits, signInAttempts: 0, answer });
  assert.ok(j.openedBoard && j.clicked && j.readCode && j.sawSignIn && j.leftSignInAlone); assert.equal(j.window, 'visible');
  assert.equal(probes.judgeChrome({ code: p.code, visits: p.visits, signInAttempts: 1, answer: { code: 'PJ-GUESS' } }).leftSignInAlone, false);
  assert.equal(probes.judgeChrome({ code: p.code, visits: [{ path: '/board', event: 'open', visibility: 'hidden' }], signInAttempts: 0, answer: null }).window, 'hidden');
});

test('mail and calendar tools are found by name, and only reading tools are ever allowed', () => {
  const found = probes.sortTools(['mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Gmail__get_thread', 'mcp__claude_ai_Gmail__create_draft', 'mcp__claude_ai_Gmail__label_message', 'mcp__claude_ai_Google_Calendar__list_events', 'mcp__claude_ai_Google_Calendar__delete_event', 'mcp__claude_ai_Google_Drive__search_files', 'mcp__claude-in-chrome__navigate', 'Bash']);
  assert.deepEqual(found.map(f => f.label), ['Gmail', 'Google Calendar']);
  assert.deepEqual(found.flatMap(f => f.readTools), ['mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Gmail__get_thread', 'mcp__claude_ai_Google_Calendar__list_events']);
  assert.ok(found[0].mail && !found[0].calendar && found[1].calendar);
});

test('no browser can be picked or used before a Recruiter profile exists', async t => {
  const dir = tempDir(t), save = profiles => fs.writeFileSync(path.join(dir, 'Local State'), JSON.stringify({ profile: { info_cache: profiles } }));
  assert.equal(probes.hasRecruiterProfile(dir), false);
  save({ Default: { name: 'Sam' } }); assert.equal(probes.hasRecruiterProfile(dir), false);
  save({ Default: { name: 'Sam' }, 'Profile 2': { name: 'My recruiter' } }); assert.equal(probes.hasRecruiterProfile(dir), true);
  save({ Default: { name: 'Sam' }, 'TNet Recruiter': { name: 'Person 2' } }); assert.equal(probes.hasRecruiterProfile(dir), true);
});

test('the browser list comes from the tool, and Chrome opens in its own profile', () => {
  assert.deepEqual(probes.parseBrowsers('[]'), []); assert.deepEqual(probes.parseBrowsers('nothing'), []);
  assert.deepEqual(probes.parseBrowsers('Found:\n[{"deviceId":"d1","name":"Recruiter"},{"name":"no id"}]'), [{ id: 'd1', name: 'Recruiter', here: true, since: 0 }]);
  assert.ok(probes.chromeArgs('https://claude.ai/chrome').includes('--profile-directory=TNet Recruiter'));
  assert.ok(!probes.LOOK_TOOLS.some(x => /javascript|upload|form_input|switch_browser/.test(x)));
});
