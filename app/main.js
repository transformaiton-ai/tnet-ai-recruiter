// TNet AI Recruiter: a free tool from Transformaiton.net. Runs on the shared TNet runtime that the
// setup command installs (see install.ps1 / install.sh); the AI runs on the user's own plan.
const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const icon = f => path.join(__dirname, 'build', f);
if (process.env.TNET_RECRUITER_USER_DIR) app.setPath('userData', process.env.TNET_RECRUITER_USER_DIR);
const tnet = require('./tnet').init({ id: 'tnet-ai-recruiter', name: 'TNet AI Recruiter', description: 'Your own AI recruiter, on your own AI plan', icon: { ico: icon('icon.ico'), png: icon('icon.png') } });

const { Store, dataDir } = require('./store/db');
const settings = require('./settings');
const usage = require('./usage');
const sources = require('./discovery/sources');
const { PracticeServer } = require('./practice/server');
const probes = require('./probes');
const alo = require('./alo');
const ai = require('./ai');
const VERSION = require('./package.json').version;

let win, tray, store, quitting = false, busyCount = 0;
const practice = new PracticeServer();
const working = new Set();
const cfg = () => settings.all(store);
const meter = r => { try { usage.record(store, r); } catch (e) { console.error('usage', e.message); } };

// One of each kind of job at a time, and the tray and updater know when something is running.
async function job(name, fn) {
  if (working.has(name)) throw new Error('That is already running. Give it a moment.');
  working.add(name); busyCount++; refreshTray();
  try { return await fn(); } finally { working.delete(name); busyCount--; refreshTray(); }
}

// The setup command records which AI assistant installed the app (claude, codex or gemini), so the app
// uses that plan from the first start. The file lives outside the app folder, so updates keep it.
function setupChoice() {
  try {
    const raw = fs.readFileSync(path.join(os.homedir(), '.transformaiton', 'config', 'tnet-ai-recruiter.json'), 'utf8').replace(/^\uFEFF/, '');
    return { claude: 'claude', codex: 'chatgpt', chatgpt: 'chatgpt', gemini: 'gemini' }[String(JSON.parse(raw).ai || '').toLowerCase()] || null;
  } catch { return null; }
}

const planStatus = () => Object.fromEntries(Object.entries(ai.PLANS).map(([key, p]) => [key, { label: p.label, via: p.via, model: p.modelLabel, models: p.models, found: !!ai.findBin(key), install: process.platform === 'win32' ? p.install : p.installMac, signIn: p.signIn }]));

function state() {
  return { version: VERSION, platform: process.platform, settings: cfg(), plans: planStatus(), planTiers: settings.PLAN_TIERS, efforts: ai.EFFORTS, installedWith: settings.internal(store, 'installedWith'),
    usage: usage.summary(store), sources: sources.list(store), probes: settings.internal(store, 'probes'), chat: settings.internal(store, 'chat'),
    practiceUrl: practice.url, dataDir: store.dir, autostartLabel: tnet.autostartLabel, chrome: !!probes.chromePath(), recruiterProfile: probes.hasRecruiterProfile(), working: [...working] };
}

// ---------- windows ----------
function show() {
  if (!win || win.isDestroyed()) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 980, minHeight: 640, title: 'TNet AI Recruiter', icon: icon('icon.png'), backgroundColor: '#f3f6f7', show: !process.env.TNET_RECRUITER_HIDDEN,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  tnet.guardWindow(win);
  win.loadFile(path.join(__dirname, 'web', 'index.html'));
  // Closing the window keeps the recruiter working in the tray. Quit in the tray menu ends it.
  win.on('close', e => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (settings.internal(store, 'trayTipShown')) return;
    settings.setInternal(store, 'trayTipShown', true);
    if (Notification.isSupported()) new Notification({ title: 'AI Recruiter is still running', body: 'Find me next to the clock. Right-click the icon and choose Quit to close me.', icon: icon('icon.png') }).show();
  });
}

function trayStatus() {
  if (cfg().paused) return 'Paused';
  if ([...working].some(w => w.startsWith('check'))) return 'Checking connections';
  return working.size ? 'Working' : 'Idle';
}
function refreshTray() {
  if (!tray || tray.isDestroyed()) return;
  const s = cfg(), status = trayStatus();
  tray.setToolTip(`TNet AI Recruiter: ${status}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `Status: ${status}`, enabled: false },
    { type: 'separator' },
    { label: 'Open AI Recruiter', click: show },
    { label: s.paused ? 'Resume' : 'Pause all', click: () => change('paused', !s.paused) },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
}
function createTray() {
  const img = nativeImage.createFromPath(icon(process.platform === 'win32' ? 'tray.ico' : 'tray.png'));
  tray = new Tray(process.platform === 'darwin' ? img.resize({ width: 18, height: 18 }) : img);
  tray.on('click', show);
  refreshTray();
}

const push = () => { if (win && !win.isDestroyed()) win.webContents.send('state', state()); };

async function change(key, value) {
  settings.set(store, key, value);
  if (key === 'startAtLogin' && !process.env.TNET_RECRUITER_DATA) tnet.setAutostart(value);
  if (key === 'mode') await applyMode();
  if (key === 'paused' && value) ai.stopAll();
  refreshTray(); push();
}

async function startPractice() {
  const url = await practice.start(settings.internal(store, 'practicePort'));
  settings.setInternal(store, 'practicePort', Number(new URL(url).port));
  return url;
}
async function applyMode() { if (cfg().mode === 'practice') await startPractice(); else practice.stop(); }

// ---------- links ----------
const SAFE_HOSTS = ['transformaiton.net', 'transformaiton.com', 'claude.ai', 'claude.com', 'chatgpt.com', 'openai.com', 'github.com', 'google.com'];
function openSafe(url) {
  const u = new URL(url);
  if (practice.running && u.origin === practice.url) return shell.openExternal(u.href);
  if (u.protocol !== 'https:' || !SAFE_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h))) throw new Error('That link is not on the allowed list.');
  return shell.openExternal(u.href);
}

// ---------- what the page may ask for ----------
const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => {
  if (!win || win.isDestroyed() || e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame) return { ok: false, error: 'Not allowed.' };
  try { return { ok: true, value: await fn(...args) }; } catch (err) { return { ok: false, error: err && err.message ? err.message : String(err) }; }
});

handle('state', () => state());
handle('settings:set', async (key, value) => { await change(key, value); return state(); });
handle('link:open', async url => { await openSafe(String(url)); return true; });
handle('data:open', async () => { const e = await shell.openPath(store.dir); if (e) throw new Error(e); return true; });
handle('practice:open', async () => { if (!practice.running) throw new Error('Switch to Practice first.'); await openSafe(practice.url + '/board'); return true; });

handle('ai:test', () => job('plan test', async () => {
  const s = cfg();
  const r = await ai.test(s.plan, { model: s.model, meter });
  push();
  return r;
}));

handle('alo:chat', text => job('chat', async () => {
  const msg = String(text || '').trim().slice(0, 4000);
  if (!msg) throw new Error('Type a question for Alo.');
  const s = cfg(), history = settings.internal(store, 'chat');
  const r = ai.findBin(s.plan) ? await alo.chat({ history, text: msg, state: state(), meter }) : { text: alo.localReply(msg, state()), note: '' };
  settings.setInternal(store, 'chat', [...history, { role: 'user', text: msg }, { role: 'alo', text: r.text }].slice(-40));
  push();
  return r;
}));
handle('alo:clear', () => { settings.setInternal(store, 'chat', []); push(); return true; });

// Connection checks. Results are saved with their date; mail subjects are shown once and never saved.
const saveProbe = (key, value) => { const all = settings.internal(store, 'probes'); settings.setInternal(store, 'probes', { ...all, [key]: { ...value, at: new Date().toISOString() } }); push(); };
const cwd = () => probes.workDir(store.dir);

handle('chrome:open', () => { probes.openRecruiterChrome(); return true; });
handle('chrome:list', () => job('check chrome', () => probes.listBrowsers({ cwd: cwd(), meter })));
handle('chrome:pick', async (id, name) => { if (!probes.hasRecruiterProfile()) throw new Error(probes.NO_PROFILE); await change('recruiterBrowserId', String(id)); await change('recruiterBrowserName', String(name)); return true; });
handle('chrome:test', () => job('check chrome', async () => {
  const s = cfg(), wasRunning = practice.running;
  await startPractice();
  try {
    const r = await probes.chrome({ practice, browser: { id: s.recruiterBrowserId, name: s.recruiterBrowserName }, cwd: cwd(), meter });
    saveProbe('chrome', r);
    return r;
  } catch (e) { saveProbe('chrome', { ok: false, problem: e.message }); throw e; }
  finally { if (!wasRunning && cfg().mode !== 'practice') practice.stop(); }
}));
handle('mail:find', () => job('check mail', async () => { const { found, ...r } = await probes.connectors({ cwd: cwd() }); saveProbe('mail', r); return r; }));
handle('mail:read', () => job('check mail', async () => {
  const { found } = await probes.connectors({ cwd: cwd() });
  const r = await probes.readMail({ cwd: cwd(), meter, found });
  const last = settings.internal(store, 'probes').mail || {};
  saveProbe('mail', { ...last, read: { subjects: r.subjects.length, events: r.events.length, problem: r.problem } });
  return r;
}));
handle('codex:check', () => job('check codex', async () => { const r = await probes.codex({ meter }); saveProbe('codex', r); return r; }));

// Installed-app self-check: --smoke-test writes a JSON report and exits.
async function smokeTest() {
  const r = { version: VERSION, electron: process.versions.electron, node: process.versions.node };
  try {
    r.schema = store.version;
    r.tables = store.get("SELECT COUNT(*) n FROM sqlite_master WHERE type='table'").n;
    r.sources = sources.list(store).length;
    r.lockedSites = sources.list(store).filter(s => s.locked).map(s => s.id);
    r.backup = path.basename(store.dailyBackup());
    r.plans = Object.fromEntries(Object.entries(planStatus()).map(([k, v]) => [k, v.found]));
    r.setupAi = setupChoice();
    r.practice = (await fetch((await practice.start()) + '/board')).status; practice.stop();
    r.trayIcon = !nativeImage.createFromPath(icon('tray.png')).isEmpty();
    r.ok = r.schema >= 1 && r.practice === 200 && r.trayIcon && r.lockedSites.join() === 'linkedin,indeed';
  } catch (e) { r.ok = false; r.error = e.message; }
  fs.writeFileSync(path.join(store.dir, 'smoke-test.json'), JSON.stringify(r, null, 2));
  process.stdout.write('RECRUITER_SMOKE ' + JSON.stringify(r) + '\n');
  store.close(); app.exit(r.ok ? 0 : 1);
}

// ---------- start and stop ----------
const smoke = process.argv.includes('--smoke-test');
if (!tnet.uninstalling && !smoke && !app.requestSingleInstanceLock()) { quitting = true; app.quit(); }
else if (!tnet.uninstalling) {
  app.on('second-instance', show);
  app.on('activate', show);
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { practice.stop(); ai.stopAll(); try { store.close(); } catch {} });
  app.on('window-all-closed', () => { if (quitting) app.quit(); });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    try { store = new Store(dataDir()); sources.seed(store); }
    catch (e) { require('electron').dialog.showErrorBox('TNet AI Recruiter could not open your data', `${e.message}\n\nYour files are in ${dataDir()}. Nothing was changed.`); return app.exit(1); }
    if (smoke) return smokeTest();
    const chosen = setupChoice();
    if (chosen && settings.internal(store, 'installedWith') !== chosen) { settings.setInternal(store, 'installedWith', chosen); settings.set(store, 'plan', chosen); settings.set(store, 'model', 'best'); }
    if (!process.env.TNET_RECRUITER_DATA) tnet.ensureShortcut(); // a test copy must not take over the real shortcut
    require('./updater.cjs').install(() => win, () => busyCount > 0);
    const backup = () => { try { store.dailyBackup(); } catch (e) { console.error('backup', e.message); } };
    backup(); setInterval(backup, 6 * 3600e3);
    await applyMode().catch(e => console.error('practice', e.message));
    createTray();
    createWindow();
  });
}
