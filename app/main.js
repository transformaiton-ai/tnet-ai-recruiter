// TNet AI Recruiter: a free tool from Transformaiton.net. Runs on the shared TNet runtime that the
// setup command installs (see install.ps1 / install.sh); the AI runs on the user's own plan.
const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage, shell, dialog, clipboard, globalShortcut } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const icon = f => path.join(__dirname, 'build', f), HIDDEN = !!process.env.TNET_RECRUITER_HIDDEN;
if (process.env.TNET_RECRUITER_USER_DIR) app.setPath('userData', process.env.TNET_RECRUITER_USER_DIR);
const tnet = require('./tnet').init({ id: 'tnet-ai-recruiter', name: 'TNet AI Recruiter', description: 'Your own AI recruiter, on your own AI plan', icon: { ico: icon('icon.ico'), png: icon('icon.png') } });

const { Store, dataDir } = require('./store/db');
const settings = require('./settings');
const usage = require('./usage');
const sources = require('./discovery/sources');
const linkedin = require('./boards/linkedin');
const { PracticeServer } = require('./practice/server');
const { Desk, practiceStore, resetPractice } = require('./desk');
const { Whisper } = require('./speech/whisper');
const { Voices, DEFAULT: VOICE } = require('./speech/voices');
const { Hands } = require('./browser/hands');
const { Bridge, ChromeHands } = require('./browser/chrome');
const plans = require('./plans');
const allowance = require('./apply/allowance');
const api = require('./api');
const connect = require('./mail/connect');
const inbox = require('./mail/inbox');
const mailQueue = require('./mail/queue');
const Cal = require('./calendar/interviews');
const qa = require('./qa/library');
const questions = require('./qa/questions');
const P = require('./profile/profile');
const scheduler = require('./scheduler');
const windows = require('./windows');
const alo = require('./alo');
const ai = require('./ai');
const VERSION = require('./package.json').version;

let win, popup, coachWin, tray, store, live, pretend, whisper, voices, bridge, quitting = false, busyCount = 0, asking = null;
const practice = new PracticeServer();
const working = new Set();
const cfg = () => settings.all(store);
const desk = () => (cfg().mode === 'practice' && pretend ? pretend : live);
const meter = r => { try { usage.record(store, r); } catch (e) { console.error('usage', e.message); } };

// One of each kind of job at a time, and the tray and updater know when something is running. What the
// user asked for waits for its turn; what runs by itself is skipped until the next round.
const turns = new Map();
async function job(name, fn, { wait = false } = {}) {
  while (working.has(name)) { if (!wait) throw new Error('That is already running. Give it a moment.'); await turns.get(name); }
  let over; turns.set(name, new Promise(r => { over = r; }));
  working.add(name); busyCount++; refreshTray(); push();
  try { return await fn(); } catch (e) { if (e.kind === 'limit') desk().store.saveSetting('limitUntil', new Date(Date.now() + 30 * 60000).toISOString()); throw e; } finally { working.delete(name); busyCount--; over(); refreshTray(); push(); }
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
  const d = desk(), one = (sql, ...a) => d.store.get(sql, ...a).n;
  return { version: VERSION, platform: process.platform, settings: cfg(), plans: planStatus(), planTiers: settings.PLAN_TIERS, designs: Object.entries(require('./resume/designs').DESIGNS).map(([k, t]) => [k, t.label]), efforts: ai.EFFORTS, installedWith: settings.internal(store, 'installedWith'),
    usage: usage.summary(store), probes: settings.internal(store, 'probes'), chat: settings.internal(store, 'chat'), speech: whisper.status(), natural: voices.status(), name: P.contact(d.store).first_name || '',
    badges: { monitor: one("SELECT COUNT(*) n FROM application WHERE state IN ('needs_you','ready')") + d.monitor.waiting(), inbox: inbox.todo(d.store), answers: questions.open(d.store).length, profile: P.counts(d.store).waiting },
    status: api.status(d), tier: tier(d), chrome: { can: chromeWorks(), on: inChrome(), test: settings.internal(store, 'probes').chrome || null, held: d.autopilot.holdUntil > Date.now() ? d.autopilot.held : '' }, importing: d.progress.import || null, limit: Date.parse(d.store.setting('limitUntil', '')) > Date.now(), practiceUrl: practice.url, dataDir: store.dir, autostartLabel: tnet.autostartLabel, working: [...working] };
}

// The user's version of the app, what is left of it now, and the next bigger one.
const tier = d => { const t = plans.current(store), v = allowance.view(d.ctx); return { ...t, used: v.used, left: v.left, opens: v.opens, opensText: v.opensText, next: plans.next(t), tiers: Object.values(plans.TIERS) }; };

// Where Alo works: in the user's own Chrome through Claude Code, or in a window of this app. Chrome needs the
// Claude plan. The hidden test app stays in its own window.
const chromeWorks = () => cfg().plan === 'claude' && !!ai.findBin('claude'), inChrome = () => cfg().applyIn === 'chrome' && chromeWorks() && (!HIDDEN || process.env.TNET_RECRUITER_CHROME === '1');
function hands({ window: own, ...o }) { return !own && inChrome() ? new ChromeHands({ ...o, bridge }) : new Hands({ ...o, icon: icon('icon.png'), hidden: HIDDEN }); }

// ---------- windows ----------
function show() {
  if (!win || win.isDestroyed()) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
function open(screen, arg) { show(); send(win, 'go', screen, arg); }
const send = (w, ...a) => { if (w && !w.isDestroyed()) w.webContents.send(...a); };

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 980, minHeight: 640, title: 'TNet AI Recruiter', icon: icon('icon.png'), backgroundColor: '#f5f9fc', show: !HIDDEN,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false }, // Alo also speaks while the window is hidden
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
    note('AI Recruiter is still running', 'Find me next to the clock. Right-click the icon and choose Quit to close me.');
  });
}

function trayStatus() { if (cfg().paused) return 'Paused'; if (live?.coach.live || pretend?.coach.live) return 'Interview running'; return working.size ? 'Working' : cfg().autopilot ? 'Auto mode on' : 'Idle'; }
function refreshTray() {
  if (!tray || tray.isDestroyed()) return;
  const s = cfg(), status = trayStatus(), today = api.status(desk()), n = questions.open(desk().store).length;
  tray.setToolTip(`TNet AI Recruiter: ${status}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `Status: ${status}`, enabled: false },
    { label: `Applications: ${today.today} of ${today.quota} in these 24 hours`, enabled: false },
    ...(n ? [{ label: `${n} question${n === 1 ? '' : 's'} for you`, click: () => ask() }] : []),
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

let pushing;
function push() { if (pushing) return; pushing = setTimeout(() => { pushing = null; if (quitting || !store) return; try { send(win, 'state', state()); } catch (e) { console.error('state', e.message); } }, 120); }

// ---------- alerts ----------
const quiet = () => { const { quietFrom: a, quietTo: b } = cfg(), h = new Date().getHours(); return a === b ? false : a < b ? h >= a && h < b : h >= a || h < b; };
function note(title, body, click = show) { if (HIDDEN || !Notification.isSupported()) return; const n = new Notification({ title, body, icon: icon('icon.png') }); n.on('click', click); n.show(); }
function say(text, chime = true) { const s = cfg(); if (s.voice && !quiet()) send(win, 'say', { text, chime, voice: s.voiceName, volume: s.voiceVolume }); }
function notify(d, kind, x) {
  if (d !== desk() && kind !== 'reminder') return;
  const first = P.contact(d.store).first_name, hi = first ? first + ', ' : '', up = t => t.charAt(0).toUpperCase() + t.slice(1);
  // Do not disturb: while there is work, nothing rings. The summary at the end tells it all at once.
  if (cfg().dnd && d.autopilot.batch && ['question', 'needs_you', 'sign_in', 'ready', 'submitted'].includes(kind)) { refreshTray(); return push(); }
  if (kind === 'batch_done') {
    const n = (c, one, many = one + 's') => (c ? `${c} ${c === 1 ? one : many}` : ''), list = [n(x.sent, 'application') && n(x.sent, 'application') + ' sent', n(x.ready, 'form') && n(x.ready, 'form') + ' ready for you to submit', n(x.signIn, 'site') && n(x.signIn, 'site needs', 'sites need') + ' you to sign in', n(x.you, 'form') && n(x.you, 'form needs', 'forms need') + ' a step from you', n(x.failed, 'application') && n(x.failed, 'application') + ' did not work'].filter(Boolean).join(', ');
    say(up(`${hi}I’m through your list. ${list ? list + '.' : ''} ${x.questions ? 'Now I have the questions I saved up.' : ''}`)); note('Your list is done', (list || 'Nothing was sent.') + (x.questions ? ` ${n(questions.open(d.store).length, 'question')} for you.` : ''), () => open(x.ready || x.you || x.signIn ? 'monitor' : 'applications')); if (x.questions) ask(); afterList(d);
  }
  if (kind === 'sign_in') { say(up(`${hi}please sign in to a job site.`)); alarm(); note('Please sign in', x.text, () => open('monitor', x.id)); }
  if (kind === 'held') { say(up(`${hi}${x.chrome ? 'I can’t reach your Chrome.' : 'I can’t reach your AI plan.'}`)); note('Alo is waiting', x.text, () => open('applications')); }
  if (kind === 'question') { say(up(`${hi}I have ${x.n > 1 ? `${x.n} questions` : 'a question'} for you.`)); ask(); }
  if (kind === 'needs_you') { say(up(`${hi}an application needs you.`)); alarm(); note('An application needs you', x.text, () => open('monitor', x.id)); }
  if (kind === 'ready') { say(up(`${hi}an application waits for your Submit.`)); alarm(); note('Waiting for your Submit', `${x.text}${x.must ? `. ${x.must} step${x.must === 1 ? ' is' : 's are'} yours.` : ''}`, () => open('monitor', x.id)); }
  if (kind === 'waiting' && !quiet()) { say(up(`${hi}${x.n} application${x.n === 1 ? ' waits' : 's wait'} for you.`)); alarm(); note(`${x.n} application${x.n === 1 ? ' waits' : 's wait'} for you`, x.text, () => open('monitor')); }
  if (kind === 'submitted') note('Application sent', x.text, () => open('application', x.id));
  if (kind === 'linkedin') { say(up(`${hi}LinkedIn needs you.`)); note('LinkedIn needs you', x.text, () => open('linkedin')); }
  if (kind === 'limit') note('Plan limit reached', x.text);
  if (kind === 'allowance') { const up = plans.next(plans.current(store)); say(`${hi}today’s ${x.perDay} applications are used. The next ones open ${x.opensText}.`); note(`Today’s ${x.perDay} applications are used`, `The next ${x.perDay} open ${x.opensText}.${up ? ` Or get ${up.perDay === Infinity ? 'as many as you like' : `${up.perDay} a day`} with ${up.label}, ${up.price}.` : ''}`, () => open('hunt')); }
  if (kind === 'mail_problem') note('An email needs you', x.text, () => open('inbox', x.id));
  if (kind === 'scam') note('Careful', x.text, () => open('inbox', x.id));
  if (kind === 'interview') { say(up(`${hi}${x.change === 'cancelled' ? 'an interview was cancelled.' : x.change === 'moved' ? 'an interview was moved.' : 'you have an interview.'}`)); note({ booked: 'Interview booked', moved: 'Interview moved', cancelled: 'Interview cancelled' }[x.change] || 'Interview', x.text, () => open('calendar', x.id)); }
  if (kind === 'reminder') { say(up(hi + x.text)); note('Reminder', up(x.text), () => open(/prep|eve/.test(x.reminder) ? 'pack' : 'calendar', x.id)); if (x.reminder === 'interview_prep') alarm(); }
  if (kind === 'morning') { say(`Good morning${first ? ', ' + first : ''}. ${x.text}`); note('Your day', x.text, () => open(x.today.length ? 'calendar' : 'home', x.today[0])); }
  if (kind === 'hunt' && x.text) { const l = api.daily.build(d).jobs.length; if (l) say(up(`${hi}your list for today is ready.`)); note(l ? 'Your list for today is ready' : 'Job hunt finished', l ? `${l} job${l === 1 ? '' : 's'} that fit you best. Take out what you don’t like, then approve.` : `${x.text} new jobs.`, () => open('hunt')); }
  if (kind === 'report') { say(up(hi + 'your weekly report is ready.')); note('Weekly report', x.text, () => open('dashboard')); }
  refreshTray(); push();
}
// For the moments that hold everything up: the button in the taskbar blinks until the window is opened.
function alarm() { if (win && !win.isDestroyed() && !HIDDEN) { win.flashFrame(true); win.once('focus', () => { if (!win.isDestroyed()) win.flashFrame(false); }); } }
// After a list, look once for answers from employers.
function afterList(d) { if (d.practice || !d.connector().mail || !P.contactReady(d.store)) return; job('inbox', () => inbox.check(d.ctx)).catch(e => console.error('inbox', e.message)); }
// The question window: always on top, one question at a time.
function ask() {
  asking = questions.open(desk().store)[0] || null; if (!asking) { popup?.hide(); return; }
  if (!popup || popup.isDestroyed()) popup = windows.popup(icon('icon.png')); send(popup, 'question', asking); if (!HIDDEN && !popup.isVisible()) windows.raise(popup);
}

async function change(key, value) {
  settings.set(store, key, value);
  if (key === 'startAtLogin' && !process.env.TNET_RECRUITER_DATA) tnet.setAutostart(value);
  if (key === 'mode') await applyMode();
  if (['applyIn', 'chromeDevice'].includes(key)) { bridge.stop(); for (const d of [live, pretend]) d?.autopilot.tryAgain(); }
  if (key === 'paused' && value) { bridge.stop(); ai.stopAll(); for (const d of [live, pretend]) if (d) { d.applier.stop = true; d.stopHunt = true; } }
  if (key === 'mailServer') { settings.set(store, 'mailAddress', settings.internal(store, 'probes').mail?.found?.find(f => f.server === value)?.address || ''); settings.setInternal(store, 'lastRuns', { ...settings.internal(store, 'lastRuns'), who: '' }); kick(); }
  if (key === 'paused' && !value) for (const d of [live, pretend]) if (d) kickMail(d);
  if (key === 'autopilot' && value) { desk().autopilot.nextAt = 0; kick(); }
  if (key === 'sttModel') whisper.stop();
  refreshTray(); push();
}

async function startPractice() {
  const url = await practice.start(settings.internal(store, 'practicePort'));
  settings.setInternal(store, 'practicePort', Number(new URL(url).port));
  return url;
}
const host = () => ({ meter, changed: () => { push(); refreshTray(); }, notify, coach: (_d, kind, x) => { send(coachWin, 'coach', kind, x); push(); }, practice: () => practice, pdf: windows.pdf, hands, kickMail });
// Replies and deletions go out right away, next to whatever else is running. One job at a time.
function kickMail(d) { if (quitting || !d || working.has('send mail') || cfg().paused || !mailQueue.due(d.store).length) return; job('send mail', () => mailQueue.work(d.ctx)).catch(e => console.error('mail', e.message)); }
function makeDesk(o) { const d = new Desk({ live: store, host: host(), ...o }); d.kick = kick; d.applier.recover(); return d; }
async function applyMode() {
  if (cfg().mode === 'practice') { await startPractice(); if (!pretend) pretend = makeDesk({ store: practiceStore(store), practice: true }); }
  else { practice.stop(); pretend?.applier.closeAll(); }
  if (popup && !popup.isDestroyed()) popup.hide();
}

// ---------- by itself ----------
let ticking = false, again = false, kicked = null;
async function tick() {
  for (const d of [live, pretend]) if (d && store) kickMail(d);
  if (ticking) { again = true; return; } if (quitting || cfg().paused) return; ticking = true; again = false; let worked = false;
  try { worked = await scheduler.tick(desk(), { live, job, last: settings.internal(store, 'lastRuns'), findMail: () => (HIDDEN ? null : findMail()), save: (k, v = new Date().toISOString()) => settings.setInternal(store, 'lastRuns', { ...settings.internal(store, 'lastRuns'), [k]: v }) }); }
  catch (e) { if (e.kind !== 'limit') console.error('scheduler', e.message); } finally { ticking = false; push(); }
  // A list goes on right after each application, not only at the next round.
  if (again || (worked && desk().autopilot.batch)) kick(desk().autopilot.nextAt - Date.now());
}
function kick(wait = 0) { clearTimeout(kicked); kicked = setTimeout(tick, Math.min(120000, Math.max(300, wait || 0))); }

// ---------- links ----------
const SAFE_HOSTS = ['transformaiton.net', 'transformaiton.com', 'claude.ai', 'claude.com', 'chatgpt.com', 'openai.com', 'github.com', 'google.com', 'aka.ms'];
function openSafe(url) {
  const u = new URL(url);
  if (practice.running && u.origin === practice.url) return shell.openExternal(u.href);
  if (u.protocol !== 'https:' || !SAFE_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h))) throw new Error('That link is not on the allowed list.');
  return shell.openExternal(u.href);
}
function openWeb(url) { const u = new URL(url); if (u.protocol !== 'https:' && !(practice.running && u.origin === practice.url)) throw new Error('This link is not a secure web page.'); return HIDDEN ? true : shell.openExternal(u.href); }

// ---------- what the pages may ask for ----------
const FROM = { popup: ['popup:get', 'popup:answer', 'popup:later', 'popup:open'], coach: ['coach:view', 'coach:stop', 'coach:heard', 'coach:help', 'speech:text', 'coach:hide'] };
function allowed(e, name) {
  const w = [[win, 'main'], [popup, 'popup'], [coachWin, 'coach']].find(([x]) => x && !x.isDestroyed() && e.sender === x.webContents && e.senderFrame === x.webContents.mainFrame); if (!w) return false;
  return w[1] === 'main' ? !name.startsWith('popup:') : FROM[w[1]].includes(name);
}
const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => {
  if (!allowed(e, name)) return { ok: false, error: 'Not allowed.' };
  try { return { ok: true, value: await fn(...args) }; } catch (err) { return { ok: false, error: err && err.message ? err.message : String(err), kind: err?.kind || '' }; }
});

handle('state', () => state());
handle('screen', (name, arg) => { if (!Object.hasOwn(api.SCREENS, name)) throw new Error('Unknown screen.'); return api.SCREENS[name](desk(), arg); });
handle('do', async (name, ...args) => { if (!Object.hasOwn(api.quick, name)) throw new Error('Unknown action.'); const r = await api.quick[name](desk(), ...args); push(); refreshTray(); return r; });
handle('work', (name, ...args) => { if (!Object.hasOwn(api.work, name)) throw new Error('Unknown action.'); if (cfg().paused) throw new Error('All work is paused. Press Resume first.'); const [kind, fn] = api.work[name]; return job(kind, () => fn(desk(), ...args), { wait: !['hunt:run', 'inbox:check'].includes(name) }); });
handle('answer', async (id, value, remember) => { const r = await api.answerQuestion(desk(), id, value, remember); refreshTray(); if (popup && !popup.isDestroyed() && popup.isVisible()) ask(); return r; });
handle('settings:set', async (key, value) => { await change(key, value); return state(); });
handle('link:open', async url => { await openSafe(String(url)); return true; });
handle('link:job', async id => { const j = desk().store.get('SELECT apply_url u FROM job WHERE id=?', String(id)); if (!j?.u) throw new Error('This job has no link.'); await openWeb(j.u); return true; });
handle('link:linkedin', async () => { const u = linkedin.view(desk().store).address; if (!u) throw new Error('Type the address of your page first.'); await openWeb(u); return true; });
handle('link:interview', async id => { const i = Cal.get(desk().store, String(id)); await openWeb(String(i.location_or_link || '').match(/https:\/\/\S+/)?.[0] || ''); return true; });
handle('data:open', async () => { const e = await shell.openPath(store.dir); if (e) throw new Error(e); return true; });
handle('clip', text => { clipboard.writeText(String(text).slice(0, 50000)); return true; });
handle('practice:open', async () => { if (!practice.running) throw new Error('Switch to Practice first.'); await openSafe(practice.url + '/board'); return true; });
handle('practice:reset', () => { if (cfg().mode !== 'practice') throw new Error('Switch to Practice first.'); if (working.size) throw new Error('Wait until the current work is done.'); pretend.close(); pretend = null; resetPractice(store); return applyMode().then(() => { push(); return true; }); });
handle('refresh', () => { kick(); return true; });

// Files. The page never sends a path: it names a resume, and the user picks places in the system's own window.
handle('file:import', () => job('resume', async () => { const r = await dialog.showOpenDialog(win, { title: 'Choose your resume', properties: ['openFile'], filters: [{ name: 'Resume', extensions: ['pdf', 'docx', 'txt', 'md'] }] }); return r.canceled ? null : api.work['resume:import'][1](desk(), { file: r.filePaths[0] }); }));
handle('file:resume', async (id, kind, how) => {
  const d = desk(), r = d.store.get('SELECT docx_path docx, pdf_path pdf FROM resume WHERE id=?', String(id)), f = r && r[kind === 'pdf' ? 'pdf' : 'docx']; if (!f || !fs.existsSync(f)) throw new Error('Make the files first.');
  if (how === 'open') { const e = await shell.openPath(f); if (e) throw new Error(e); return true; } if (how === 'reveal') { shell.showItemInFolder(f); return true; }
  const to = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), path.basename(f)) }); if (to.canceled) return false; fs.copyFileSync(f, to.filePath); return true;
});
const saveText = async (name, text, filters) => { const to = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), name), filters }); if (to.canceled) return false; fs.writeFileSync(to.filePath, text); return true; };
handle('file:ics', () => saveText('interviews.ics', Cal.ics(Cal.all(desk().store).filter(i => ['booked', 'moved'].includes(i.status)), cfg().prepMinutes), [{ name: 'Calendar', extensions: ['ics'] }]));
handle('file:log', () => { const cell = v => { const t = String(v ?? ''); return `"${(/^[=+\-@]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; }, l = api.SCREENS.log(desk()).list; return saveText('my-applications.csv', '\uFEFF' + [['Date', 'Time', 'Job', 'Company', 'Place', 'Site', 'Stage', 'Confirmation', 'Who pressed Submit'], ...l.map(a => [a.day, new Date(a.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), a.title, a.company, a.location, a.source, a.label, a.confirmation, a.by === 'you' ? 'You' : 'Alo'])].map(r => r.map(cell).join(',')).join('\r\n'), [{ name: 'Table', extensions: ['csv'] }]); });
handle('file:answers', () => saveText('my-answers.json', qa.exportAll(desk().store), [{ name: 'Answers', extensions: ['json'] }]));
handle('file:answersIn', async () => { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Answers', extensions: ['json'] }] }); return r.canceled ? null : qa.importAll(desk().store, fs.readFileSync(r.filePaths[0], 'utf8')); });

// The user's photo, kept as one small picture in the data folder.
handle('file:photo', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose your photo', properties: ['openFile'], filters: [{ name: 'Picture', extensions: ['jpg', 'jpeg', 'png'] }] }); if (r.canceled) return null;
  api.photo.save(desk(), r.filePaths[0], nativeImage); push(); return true;
});
handle('file:photoShow', () => { const f = api.photo.file(desk()); if (!fs.existsSync(f)) throw new Error('Add a photo first.'); shell.showItemInFolder(f); return true; });
handle('file:photoResume', async id => {
  const d = desk(), made = await api.photo.resume(d, String(id)), to = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), made.name), filters: [{ name: 'PDF', extensions: ['pdf'] }] }); if (to.canceled) return false; fs.writeFileSync(to.filePath, made.pdf); return true;
});

// The user's own Chrome: is Claude's extension there and signed in?
handle('chrome:test', () => job('chrome test', async () => {
  const save = x => { settings.setInternal(store, 'probes', { ...settings.internal(store, 'probes'), chrome: { at: new Date().toISOString(), ...x } }); push(); return x; };
  if (!chromeWorks()) throw new Error('Working in your own Chrome needs the Claude plan. With another plan, Alo uses his own window.');
  try { const list = await bridge.browsers(); for (const d of [live, pretend]) d?.autopilot.tryAgain(); kick(); return save({ ok: true, list }); } catch (e) { save({ ok: false, error: e.message, list: e.list || [] }); throw e; } finally { bridge.end().catch(() => {}); }
}));
handle('chrome:again', () => { for (const d of [live, pretend]) d?.autopilot.tryAgain(); push(); kick(); return true; });
// A new plan starts with its full number. The next month's code of the same plan keeps the user's own number.
handle('plan:use', code => {
  const was = plans.current(store), p = plans.use(store, String(code || '')); if ((was.was || was.label) !== p.label) settings.set(store, 'quota', p.perDay === Infinity ? 50 : p.perDay);
  for (const d of [live, pretend]) d?.autopilot.tryAgain(); push(); refreshTray(); kick(); return p;
});
handle('plan:shop', async () => { const n = plans.next(plans.current(store)), url = plans.SHOP + (n ? `?plan=${n.id}` : ''); if (!HIDDEN) await openSafe(url); return url; });

handle('ai:test', () => job('plan test', async () => { const s = cfg(), r = await ai.test(s.plan, { model: s.model, meter }); store.saveSetting('limitUntil', ''); return r; }));
handle('alo:chat', text => job('chat', async () => {
  const msg = String(text || '').trim().slice(0, 4000);
  if (!msg) throw new Error('Type a question for Alo.');
  const s = cfg(), history = settings.internal(store, 'chat'), view = { ...state(), home: api.SCREENS.home(desk()) };
  const r = ai.findBin(s.plan) ? await alo.chat({ history, text: msg, state: view, meter }) : { text: alo.localReply(msg, view), note: '' };
  settings.setInternal(store, 'chat', [...history, { role: 'user', text: msg }, { role: 'alo', text: r.text }].slice(-40));
  return r;
}));
handle('alo:clear', () => { settings.setInternal(store, 'chat', []); push(); return true; });

// Mail and calendar: which tools are there. The user picks one mailbox and one calendar.
async function findMail() {
  const { found, needsSignIn } = await connect.find({ cwd: connect.workDir(store.dir) }), s = cfg(), known = settings.internal(store, 'probes').mail?.found || []; for (const f of found) { const k = known.find(x => x.server === f.server); f.address = k?.address || ''; f.asked = !!k?.asked; } const mail = found.filter(f => f.mail), cal = found.filter(f => f.calendar);
  settings.setInternal(store, 'probes', { ...settings.internal(store, 'probes'), mail: { at: new Date().toISOString(), found, needsSignIn } });
  if (s.mailServer && !mail.some(f => f.server === s.mailServer)) settings.set(store, 'mailServer', ''); if (s.calServer && !cal.some(f => f.server === s.calServer)) settings.set(store, 'calServer', '');
  return { mail, cal };
}
// Reading somebody's mailbox starts only with their yes: the button here, or "Use it" on the Home screen.
function useMail() {
  const found = settings.internal(store, 'probes').mail?.found || [], mail = found.filter(f => f.mail), cal = found.filter(f => f.calendar), s = cfg(); if (!mail.length && !cal.length) throw new Error('No mailbox is connected yet.');
  if (!s.mailServer && mail.length === 1) { settings.set(store, 'mailServer', mail[0].server); if (!s.inboxEvery) settings.set(store, 'inboxEvery', 60); } if (!s.calServer && cal.length === 1) settings.set(store, 'calServer', cal[0].server); push(); return cfg();
}
handle('mail:find', () => job('check mail', async () => {
  const { mail, cal } = await findMail(); if (mail.length || cal.length) useMail(); const found = settings.internal(store, 'probes').mail.found, save = () => { const p = settings.internal(store, 'probes'); settings.setInternal(store, 'probes', { ...p, mail: { ...p.mail, found } }); push(); };
  await connect.addresses(found, { dir: store.dir, meter, tell: save }).catch(e => console.error('addresses', e.message)); save(); const mine = found.find(f => f.server === cfg().mailServer)?.address; if (mine && !cfg().mailAddress) settings.set(store, 'mailAddress', mine); push();
  return { mail: mail.length, calendar: cal.length };
}));
// Emptying the trash for good is the mailbox's own button: no connection may do that.
handle('mail:bin', async () => { const a = cfg().mailAddress, s = cfg().mailServer; await openWeb(/gmail|google/i.test(s) ? `https://mail.google.com/mail/${a ? `?authuser=${encodeURIComponent(a)}` : 'u/0/'}#trash` : /@(outlook|hotmail|live|msn)\./i.test(a) ? 'https://outlook.live.com/mail/0/deleteditems' : 'https://outlook.office.com/mail/deleteditems'); return true; });
handle('mail:use', yes => { if (!yes) settings.setInternal(store, 'probes', { ...settings.internal(store, 'probes'), mailNo: true }); else useMail(); push(); return true; });

// Speech
handle('speech:download', () => job('download', async () => { let at = 0; await whisper.download(() => { if (Date.now() - at > 400) { at = Date.now(); push(); } }); push(); return whisper.status(); }));
handle('speech:compare', async wav => whisper.compare(Buffer.from(wav)));
handle('speech:text', async wav => whisper.transcribe(Buffer.from(wav)));
handle('speech:warm', () => { if (whisper.status().ready) whisper.start().catch(e => console.error('speech', e.message)); return true; });

// Alo's own voice. The page plays the sound; the voice itself is made by speech/voices.js.
handle('voice:download', () => job('voice download', async () => { let at = 0; await voices.download(() => { if (Date.now() - at > 400) { at = Date.now(); push(); } }); if (!/^alo:/.test(cfg().voiceName)) settings.set(store, 'voiceName', `alo:${VOICE}`); push(); return voices.status(); }));
handle('voice:say', (text, id) => voices.say(text, id || undefined));
handle('voice:warm', () => { if (voices.status().ready) voices.say('Ready.').catch(e => console.error('voice', e.message)); return true; });

// Live coach
const KEYS = { 'CommandOrControl+Shift+H': () => coachWin?.isVisible() ? coachWin.hide() : coachWin?.showInactive(), 'CommandOrControl+Shift+F': () => send(coachWin, 'coach', 'freeze'), 'CommandOrControl+Shift+Space': () => { try { desk().coach.help(); } catch (e) { send(coachWin, 'coach', 'problem', e.message); } } };
handle('coach:start', async o => {
  desk().coach.check(o);
  if (!whisper.status().ready) throw new Error('Set up speech first: Settings, Talking to Alo, Download.'); await whisper.start();
  const v = desk().coach.start(o); openCoach(); return v;
});
// The test: the same window and the same cues, with Alo as the interviewer. The page speaks the questions.
handle('coach:test', () => { const v = desk().coach.test(); if (whisper.status().ready) whisper.start().catch(e => console.error('speech', e.message)); openCoach(); return v; });
handle('coach:ask', n => { desk().coach.ask(Number(n)).catch(e => console.error('test', e.message)); return true; });
handle('coach:talking', on => { send(coachWin, 'coach', 'talking', !!on); return true; });
function openCoach() {
  if (coachWin && !coachWin.isDestroyed()) coachWin.destroy(); coachWin = windows.coach(icon('icon.png')); coachWin.once('ready-to-show', () => { if (!HIDDEN) coachWin.show(); }); coachWin.on('closed', () => { if (desk().coach.live) stopCoach(); });
  for (const [k, fn] of Object.entries(KEYS)) globalShortcut.register(k, fn); refreshTray(); push();
}
function stopCoach() { for (const k of Object.keys(KEYS)) globalShortcut.unregister(k); const r = desk().coach.stop(); const w = coachWin; coachWin = null; if (w && !w.isDestroyed()) w.destroy(); refreshTray(); push(); if (r?.id) open('prep', r.id); return r; }
handle('coach:stop', () => stopCoach());
handle('coach:view', () => ({ ...desk().coach.view(), mic: desk().coach.live?.mode !== 'test' || whisper.status().ready, keys: { hide: 'Ctrl+Shift+H', freeze: 'Ctrl+Shift+F', help: 'Ctrl+Shift+Space' } }));
handle('coach:heard', (who, text) => { const p = desk().coach.heard(who === 'them' ? 'them' : 'you', String(text)); p?.catch?.(() => {}); return true; });
handle('coach:help', () => { desk().coach.help().catch(() => {}); return true; });
handle('coach:hide', () => { coachWin?.hide(); return true; });

// The question popup
handle('popup:get', () => asking && { ...asking, left: questions.open(desk().store).length });
handle('popup:answer', async (id, value, remember) => { const r = await api.answerQuestion(desk(), id, value, remember); refreshTray(); ask(); return r; });
handle('popup:later', () => { popup.hide(); if (asking?.application_id && desk().applier.row(asking.application_id).state === 'needs_answer') { desk().applier.set(asking.application_id, 'later'); kick(); } return true; });
handle('popup:open', () => { popup.hide(); open('answers'); return true; });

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
    r.screens = Object.keys(api.SCREENS).filter(k => !['job', 'application', 'mock', 'transcript'].includes(k)).filter(k => { try { api.SCREENS[k](live); return false; } catch { return true; } });
    r.pdf = (await windows.pdf('<h1>Test</h1>')).subarray(0, 4).toString() === '%PDF';
    r.ok = r.schema >= 4 && r.practice === 200 && r.trayIcon && r.pdf && !r.screens.length && r.lockedSites.join() === 'linkedin,indeed';
  } catch (e) { r.ok = false; r.error = e.message; }
  fs.writeFileSync(path.join(store.dir, 'smoke-test.json'), JSON.stringify(r, null, 2));
  process.stdout.write('RECRUITER_SMOKE ' + JSON.stringify(r) + '\n');
  live.close(); app.exit(r.ok ? 0 : 1);
}

// ---------- start and stop ----------
const smoke = process.argv.includes('--smoke-test');
if (!tnet.uninstalling && !smoke && !app.requestSingleInstanceLock()) { quitting = true; app.quit(); }
else if (!tnet.uninstalling) {
  app.on('second-instance', show);
  app.on('activate', show);
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); practice.stop(); bridge?.stop(); ai.stopAll(); whisper?.stop(); voices?.stop(); for (const d of [pretend, live]) try { d?.close(); } catch {} });
  app.on('window-all-closed', () => { if (quitting) app.quit(); });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    try { store = new Store(dataDir()); sources.seed(store); }
    catch (e) { dialog.showErrorBox('TNet AI Recruiter could not open your data', `${e.message}\n\nYour files are in ${dataDir()}. Nothing was changed.`); return app.exit(1); }
    whisper = new Whisper({ dir: path.join(os.homedir(), '.transformaiton', 'speech'), model: () => cfg().sttModel }); voices = new Voices({ dir: path.join(os.homedir(), '.transformaiton', 'speech') });
    bridge = new Bridge({ dir: store.dir, meter, deviceId: () => cfg().chromeDevice });
    live = makeDesk({ store });
    if (smoke) return smokeTest();
    windows.sound({ mainSession: require('electron').session.defaultSession, consented: () => desk().coach.live?.mode === 'coach' });
    const chosen = setupChoice();
    if (chosen && settings.internal(store, 'installedWith') !== chosen) { settings.setInternal(store, 'installedWith', chosen); settings.set(store, 'plan', chosen); settings.set(store, 'model', 'best'); }
    if (!process.env.TNET_RECRUITER_DATA) tnet.ensureShortcut(); // a test copy must not take over the real shortcut
    require('./updater.cjs').install(() => win, () => busyCount > 0 || !!live.coach.live || !!pretend?.coach.live);
    const backup = () => { try { store.dailyBackup(); } catch (e) { console.error('backup', e.message); } };
    backup(); setInterval(backup, 6 * 3600e3);
    await applyMode().catch(e => console.error('practice', e.message));
    createTray();
    createWindow();
    setInterval(tick, 5000); setTimeout(tick, 4000);
  });
}
