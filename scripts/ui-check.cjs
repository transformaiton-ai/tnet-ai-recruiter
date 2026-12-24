// Opens the real app with a throwaway data folder, walks through every screen and saves pictures.
//   <runtime>/electron.exe scripts/ui-check.cjs <empty folder for data and pictures> [--ai]
// --ai also presses Test my plan and asks Alo one question, which uses a little of the plan.
const path = require('node:path');
const fs = require('node:fs');
const out = path.resolve(process.argv[2]);
process.env.TNET_RECRUITER_DATA = path.join(out, 'data');
process.env.TNET_RECRUITER_USER_DIR = path.join(out, 'window');
process.env.TNET_RECRUITER_HIDDEN = '1';
const { app, BrowserWindow, Tray, dialog } = require('electron');
const wait = ms => new Promise(r => setTimeout(r, ms));
const problems = [];
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ' | ' + extra : ''}`); if (!ok) problems.push(name); };
setTimeout(() => { console.log('FAIL timed out'); app.exit(1); }, process.argv.includes('--ai') ? 85000 : 50000).unref();
app.on('web-contents-created', (_e, c) => c.on('console-message', e => { if (e.level === 'error' || e.level === 'warning') { console.log('console', e.level, e.message); if (e.level === 'error') problems.push('console error'); } }));
// Keep hold of the real tray icon, its menu and the last message box, so they can be checked and pressed.
let tray, menu, message;
const setMenu = Tray.prototype.setContextMenu;
Tray.prototype.setContextMenu = function (m) { tray = this; menu = m; return setMenu.call(this, m); };
dialog.showMessageBox = async (_w, o) => { message = o; return { response: 0 }; };
const press = label => menu.items.find(i => i.label === label).click();
require('../app/main.js');
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 50 && !(w = BrowserWindow.getAllWindows()[0]); i++) await wait(100);
  if (w.webContents.isLoading()) await new Promise(r => w.webContents.once('did-finish-load', r));
  w.showInactive(); w.setContentSize(1360, 850);
  await wait(900);
  const js = code => w.webContents.executeJavaScript(`(async()=>{${code}})()`);
  const click = sel => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const text = sel => js(`return document.querySelector(${JSON.stringify(sel)}).innerText`);
  const shot = async name => { await wait(250); fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const overflow = () => js("const m=document.querySelector('main');return m.scrollWidth>m.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1");
  await shot('01-home');
  check('version in footer', (await text('#version')) === 'v' + require('../app/package.json').version, await text('#version'));
  check('update button', (await text('#tnet-update')) === 'UPDATE TO LATEST');
  for (const id of ['profile', 'resume', 'boards', 'hunt', 'applications', 'answers', 'inbox', 'calendar', 'prep', 'dashboard', 'settings']) {
    await click(`[data-go=${id}]`);
    check('screen ' + id, (await text('main h1')).length > 2 && !(await overflow()), await text('main h1'));
    if (['boards', 'hunt', 'settings'].includes(id)) await shot('02-' + id);
  }
  await js("document.querySelector('#connections').scrollIntoView()"); await shot('03-connections');
  await click('[data-go=boards]');
  const locked = await js("return [...document.querySelectorAll('tr')].filter(r=>r.innerText.includes('Off until you accept')).map(r=>r.querySelector('b').innerText).join()");
  check('LinkedIn and Indeed locked', locked === 'LinkedIn,Indeed', locked);
  await click('[data-mode=practice]'); await wait(500);
  const url = await js("return (await recruiter.call('state')).practiceUrl");
  check('practice board answers', (await fetch(url + '/board')).status === 200, url);
  await click('[data-act=chat]'); await shot('04-practice-chat');
  const denied = async (name, ...args) => js(`try{await recruiter.call(${[name, ...args].map(a => JSON.stringify(a)).join(',')});return ''}catch(e){return e.message}`);
  check('unknown setting refused', /Unknown setting/.test(await denied('settings:set', 'installedWith', 'x')));
  check('bad value refused', /not allowed/.test(await denied('settings:set', 'effort', 'ultra')));
  check('unsafe link refused', /not on the allowed list/.test(await denied('link:open', 'https://example.com')));
  await click('#tnet-update'); for (let i = 0; i < 100 && !message; i++) await wait(100);
  check('update button says up to date', !!message && /up to date/.test(message.message), message && message.message + ' | ' + message.detail);
  const box = tray.getBounds();
  check('tray icon is placed by the system', box.width > 0 && box.height > 0, JSON.stringify(box));
  check('tray menu', menu.items.filter(i => i.label).map(i => i.label).join() === 'Status: Idle,Open AI Recruiter,Pause all,Quit', menu.items.map(i => i.label).join());
  press('Pause all'); await wait(200);
  check('Pause all works', (await js("return (await recruiter.call('state')).settings.paused")) === true && menu.items[0].label === 'Status: Paused');
  press('Resume'); await wait(200);
  if (process.argv.includes('--ai')) {
    const t = await js("return await recruiter.call('ai:test')"); check('Test my plan', t.ok, `${t.label}, ${t.model}, ${t.seconds}s ${t.note}`);
    const a = await js("return await recruiter.call('alo:chat','Can you apply to jobs on LinkedIn for me today?')"); check('Alo answers', a.text.length > 10, a.text);
    await click('[data-go=home]'); await wait(300); await shot('05-after-ai');
  }
  await click('[data-mode=live]'); await wait(400);
  check('practice board stops in Live', await fetch(url + '/board').then(() => false, () => true));
  await w.setContentSize(980, 640); await click('[data-go=settings]'); await wait(200);
  check('fits a small window', !(await overflow())); await shot('06-small');
  w.close(); await wait(300);
  check('closing hides to the tray', !w.isDestroyed() && !w.isVisible());
  press('Open AI Recruiter'); await wait(300);
  check('tray menu opens the window again', w.isVisible());
  console.log(problems.length ? `PROBLEMS: ${problems.join(', ')}` : 'ALL GOOD');
  app.once('will-quit', () => { console.log('ok   Quit in the tray menu closes the app'); process.exitCode = problems.length ? 1 : 0; });
  press('Quit');
}).catch(e => { console.log('FAIL', e.stack); app.exit(1); });
