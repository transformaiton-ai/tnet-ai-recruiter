// The updater and the things that must agree with each other before a version goes out.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const up = require('../app/updater.cjs');
const alo = require('../app/alo');
const ai = require('../app/ai');
const { tempDir } = require('./helpers');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const local = { id: 'tnet-ai-recruiter', version: '1.0.0', electron: '45.6.0' };
const hash = b => createHash('sha1').update('blob ' + b.length + '\0').update(b).digest('hex');

function github(version) {
  const manifest = { id: local.id, repo: 'transformaiton-ai/' + local.id, app: 'app', version, electron: '45.6.0' };
  const files = { 'tnet.json': JSON.stringify(manifest), 'install.ps1': 'x', 'install.sh': 'x', 'app/package.json': JSON.stringify({ name: local.id, version, main: 'main.js' }), 'app/main.js': 'ok', 'app/updater.cjs': 'ok' };
  const commit = 'a'.repeat(40), tree = 'b'.repeat(40);
  const get = async url => {
    if (url.endsWith('/commits/main')) return Buffer.from(JSON.stringify({ sha: commit, commit: { tree: { sha: tree } } }));
    if (url.includes('/git/trees/')) return Buffer.from(JSON.stringify({ sha: tree, truncated: false, tree: get.tree }));
    const m = url.match(/\/(?:main|a{40})\/(.+)$/); return Buffer.from(files[m[1]]);
  };
  get.tree = Object.entries(files).map(([p, d]) => ({ path: p, type: 'blob', mode: '100644', size: Buffer.byteLength(d), sha: hash(Buffer.from(d)) }));
  return { files, get };
}

test('before the first release exists, the app counts as up to date', async () => {
  assert.equal(await up.discover(local, async () => { throw Object.assign(new Error('GitHub returned HTTP 404'), { status: 404 }); }), null);
  await assert.rejects(up.discover(local, async () => { throw Object.assign(new Error('GitHub returned HTTP 500'), { status: 500 }); }), /500/);
  await assert.rejects(up.discover(local, async () => { throw new Error('offline'); }), /offline/);
});

test('only a higher version is offered, compared as numbers', async () => {
  assert.equal(await up.discover(local, github('1.0.0').get), null); assert.equal(await up.discover(local, github('0.9.0').get), null);
  assert.equal((await up.discover({ ...local, version: '1.2.0' }, github('1.10.0').get)).version, '1.10.0');
});

test('an update is staged from one commit, and a changed file stops it', async t => {
  const good = github('1.1.0'), dir = tempDir(t);
  await up.stage(local, await up.discover(local, good.get), dir, good.get);
  assert.equal(fs.readFileSync(path.join(dir, 'main.js'), 'utf8'), 'ok');
  const bad = github('1.1.0'), offer = await up.discover(local, bad.get); bad.files['app/main.js'] = 'no';
  await assert.rejects(up.stage(local, offer, tempDir(t), bad.get), /Integrity check failed/);
});

test('every version number and identity agrees', () => {
  const t = JSON.parse(read('tnet.json')), a = JSON.parse(read('app/package.json')), p = JSON.parse(read('package.json'));
  assert.equal(t.version, a.version); assert.equal(p.version, a.version); assert.equal(t.id, a.name); assert.equal(t.repo, 'transformaiton-ai/' + t.id);
  for (const f of [t.iconWin, t.iconPng]) assert.ok(fs.existsSync(path.join(root, 'app', f)), f);
  assert.match(read('install.ps1'), /tnet-ai-recruiter/); assert.match(read('install.sh'), /tnet-ai-recruiter/);
});

test('the page loads only its own files and no inline script', () => {
  const html = read('app/web/index.html');
  assert.match(html, /default-src 'none'/); assert.ok(!/<script>|\son\w+=/.test(html));
  const text = html + read('app/web/styles.css') + fs.readdirSync(path.join(root, 'app/web')).filter(f => f.endsWith('.js')).map(f => read('app/web/' + f)).join('\n');
  for (const [, f] of text.matchAll(/(assets\/[\w.-]+\.(?:png|webp|woff2))/g)) assert.ok(fs.existsSync(path.join(root, 'app/web', f)), f);
  assert.ok(!/https?:\/\/(?!www\.transformaiton\.net|claude\.ai|jobs\.lever\.co\/company)/.test(text));
});

test('Alo is told the truth about this version, and answers without a plan too', () => {
  const plans = Object.fromEntries(Object.entries(ai.PLANS).map(([k, p]) => [k, { ...p, found: false }]));
  const state = { plans, settings: { plan: 'claude', effort: 'max', mode: 'live', mailServer: '' } };
  const p = alo.prompt({ history: [], text: 'Apply for me', state });
  assert.match(p, /You cannot click, search, apply or send/); assert.match(p, /stops before Submit/); assert.match(p, /Mailbox: not picked/);
  assert.match(alo.localReply('What about LinkedIn?', state), /stay off/); assert.match(alo.localReply('hello', state), /Test my plan/);
});

test('every screen has instructions, and no section is explained under a name that no longer exists', () => {
  const vm = require('node:vm'), files = fs.readdirSync(path.join(root, 'app/web')).filter(f => /\.js$/.test(f) && f !== 'help.js').map(f => read('app/web/' + f)).join('\n'), box = { localStorage: { getItem: () => null }, document: { addEventListener() {} } };
  const { HOW, TIPS, how } = vm.runInNewContext(read('app/web/help.js') + ';({ HOW, TIPS, how })', box), screens = [...files.matchAll(/^SCREENS\.(\w+) =/gm)].map(m => m[1]); assert.ok(screens.length >= 20);
  for (const s of screens.filter(x => !['home', 'tryout'].includes(x))) assert.ok(HOW[s]?.length >= 3 && HOW[s].slice(1).every(x => x.length > 20), 'instructions for ' + s); for (const k of Object.keys(HOW)) assert.ok(screens.includes(k), k);
  for (const t of Object.keys(TIPS)) assert.ok(files.includes(`'${t.replace(/'/g, "\\'")}'`) || files.includes('`' + t), 'section ' + t); assert.match(how('hunt'), /<details class="how"[^>]* open>.*<li>/); assert.equal(how('nothing'), '');
});
