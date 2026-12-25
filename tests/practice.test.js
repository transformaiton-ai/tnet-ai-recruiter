const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { PracticeServer, jobs } = require('../app/practice/server');
const connect = require('../app/mail/connect');
const { tempDir } = require('./helpers');

async function open(t) { const p = new PracticeServer(); await p.start(); t.after(() => p.stop()); return p; }
const post = (url, body, origin) => fetch(url, { method: 'POST', body, headers: { origin, 'content-type': 'application/x-www-form-urlencoded' } });

test('the board lists the pretend jobs and search narrows them', async t => {
  const p = await open(t), html = await (await fetch(p.url + '/board')).text();
  for (const j of jobs) assert.ok(html.includes(j.id));
  assert.match(await (await fetch(p.url + '/board?q=playwright')).text(), /\d jobs/);
  assert.ok(!(await (await fetch(p.url + '/board?q=%22%3E%3Cscript%3Ebad')).text()).includes('<script>bad'));
});

test('the four-page form checks each page and keeps what was sent', async t => {
  const p = await open(t); let cookie = ''; const go = async (path, body) => { const r = await fetch(p.url + path, { method: body ? 'POST' : 'GET', body, redirect: 'manual', headers: { cookie, ...(body ? { origin: p.url } : {}) } }); cookie = (r.headers.get('set-cookie') || cookie).split(';')[0]; return { status: r.status, to: r.headers.get('location'), html: await r.text() }; };
  const form = o => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f; }, base = '/jobs/northstar-qa-lead/apply';
  assert.match((await go(base)).html, /Step 1 of 4/); assert.equal((await go(base + '/1', form({ first: 'Sam' }))).status, 422);
  const one = { first: 'Sam', last: 'Rivera', email: 'sam@example.com', phone: '555', resume: new File(['x'], 'Sam.docx') }; assert.equal((await go(base + '/1', form(one))).to, base + '/2');
  assert.equal((await go(base + '/2', form({ years_auto: '4', years_api: '6 to 9', kafka: '0', proud: 'x' }))).to, base + '/3'); assert.equal((await go(base + '/3', form({ salary: '1', relocate: 'No', heard: 'Job board', auth: 'Yes', visa: 'No' }))).to, base + '/4');
  assert.match((await go(base + '/4')).html, /Job board/); assert.equal((await go(base + '/4', form({}))).status, 422); const done = await go(base + '/4', form({ certify: 'yes' }));
  assert.equal(p.applications.length, 1); assert.equal(p.applications[0].fields.resume, 'Sam.docx'); assert.ok(done.html.includes(p.applications[0].number));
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

test('mail and calendar tools are found by name, and only reading tools are ever allowed', () => {
  const found = connect.sortTools(['mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Gmail__get_thread', 'mcp__claude_ai_Gmail__create_draft', 'mcp__claude_ai_Gmail__label_message', 'mcp__claude_ai_Google_Calendar__list_events', 'mcp__claude_ai_Google_Calendar__delete_event', 'mcp__claude_ai_Google_Drive__search_files', 'mcp__claude-in-chrome__navigate', 'Bash']);
  assert.deepEqual(found.map(f => f.label), ['Gmail', 'Google Calendar']);
  assert.deepEqual(found.flatMap(f => f.readTools), ['mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Gmail__get_thread', 'mcp__claude_ai_Google_Calendar__list_events']);
  assert.ok(found[0].mail && !found[0].calendar && found[1].calendar);
});

