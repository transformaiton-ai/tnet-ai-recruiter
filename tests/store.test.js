const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Store } = require('../app/store/db');
const settings = require('../app/settings');
const usage = require('../app/usage');
const { tempDir, tempStore } = require('./helpers');

test('a new data folder gets the full schema and survives reopening', t => {
  const s = tempStore(t);
  assert.equal(s.version, 1);
  const tables = s.all("SELECT name FROM sqlite_master WHERE type='table'").map(r => r.name);
  for (const name of ['profile', 'fact', 'experience', 'story', 'preference', 'career_route', 'resume', 'source', 'job', 'job_listing', 'application', 'application_event', 'qa', 'pending_question', 'thread', 'message', 'draft', 'contact', 'interview', 'ai_run', 'setting']) assert.ok(tables.includes(name), name);
  s.saveSetting('x', { a: 1 }); s.close();
  const again = new Store(s.dir);
  try { assert.deepEqual(again.setting('x'), { a: 1 }); assert.equal(again.version, 1); } finally { again.close(); }
});

test('data from a newer version is refused and left alone', t => {
  const dir = tempDir(t);
  new Store(dir).close();
  const db = new DatabaseSync(path.join(dir, 'recruiter.sqlite')); db.exec('PRAGMA user_version=99'); db.close();
  assert.throws(() => new Store(dir), /newer version/);
  const check = new DatabaseSync(path.join(dir, 'recruiter.sqlite')); assert.equal(check.prepare('PRAGMA user_version').get().user_version, 99); check.close();
});

test('a failed change is undone completely', t => {
  const s = tempStore(t);
  assert.throws(() => s.tx(() => { s.run('INSERT INTO preference VALUES(?,?)', 'a', '1'); throw new Error('stop'); }), /stop/);
  assert.equal(s.get('SELECT COUNT(*) n FROM preference').n, 0);
});

test('facts are unverified unless marked, and only 0 or 1 is accepted', t => {
  const s = tempStore(t);
  s.run("INSERT INTO fact (id,kind,label,source) VALUES ('f1','skill','SQL','resume')");
  assert.equal(s.get("SELECT verified FROM fact WHERE id='f1'").verified, 0);
  assert.throws(() => s.run("INSERT INTO fact (id,kind,label,source,verified) VALUES ('f2','skill','SQL','resume',2)"), /CHECK/);
  assert.throws(() => s.run("INSERT INTO qa (id,canonical,sensitivity) VALUES ('q','x','anything')"), /CHECK/);
});

test('daily backups open as real databases, run once a day and keep 14 days', t => {
  const s = tempStore(t);
  s.run('INSERT INTO preference VALUES(?,?)', 'city', 'Irvine');
  for (let d = 1; d <= 20; d++) s.dailyBackup(new Date(2026, 0, d, 12));
  s.backup('before-v2');
  const files = fs.readdirSync(path.join(s.dir, 'backups')).sort();
  assert.equal(files.length, 15);
  assert.ok(files.includes('recruiter-before-v2.sqlite'));
  assert.ok(!files.includes('recruiter-2026-01-06.sqlite') && files.includes('recruiter-2026-01-07.sqlite') && files.includes('recruiter-2026-01-20.sqlite'));
  const copy = new DatabaseSync(path.join(s.dir, 'backups', 'recruiter-2026-01-20.sqlite'));
  assert.equal(copy.prepare('SELECT value FROM preference').get().value, 'Irvine'); copy.close();
});

test('settings have safe defaults and refuse unknown keys and values', t => {
  const s = tempStore(t), d = settings.all(s);
  assert.equal(d.effort, 'max'); assert.equal(d.plan, 'claude'); assert.equal(d.mode, 'live'); assert.equal(d.startAtLogin, false);
  assert.equal(settings.set(s, 'effort', 'high').effort, 'high');
  assert.throws(() => settings.set(s, 'effort', 'ultra'), /not allowed/);
  assert.throws(() => settings.set(s, 'model', '--dangerous flag'), /not allowed/);
  assert.throws(() => settings.set(s, 'probes', {}), /Unknown setting/);
  assert.throws(() => settings.set(s, '__proto__', {}), /Unknown setting/);
  s.saveSetting('plan', 'something-old');
  assert.equal(settings.all(s).plan, 'claude');
});

test('the plan meter averages good runs and counts every run in the time windows', t => {
  const s = tempStore(t), now = Date.parse('2026-12-23T12:00:00Z'), ago = h => new Date(now - h * 3600e3).toISOString();
  usage.record(s, { kind: 'chat', startedAt: ago(1), inputTokens: 100, outputTokens: 20, cost: 0.02, ok: true });
  usage.record(s, { kind: 'chat', startedAt: ago(8), inputTokens: 300, outputTokens: 40, cost: 0.04, ok: true });
  usage.record(s, { kind: 'chat', startedAt: ago(2), inputTokens: 999, outputTokens: 0, ok: false, errorKind: 'limit' });
  usage.record(s, { kind: 'plan_test', startedAt: ago(200), ok: true });
  const u = usage.summary(s, { now }), chat = u.kinds.find(k => k.kind === 'chat');
  assert.equal(chat.runs, 3); assert.equal(chat.avgIn, 200); assert.equal(chat.avgOut, 30); assert.ok(Math.abs(chat.avgCost - 0.03) < 1e-9);
  assert.equal(u.kinds.find(k => k.kind === 'plan_test').avgIn, null);
  assert.equal(u.window5h.runs, 2); assert.equal(u.week.runs, 3);
});
