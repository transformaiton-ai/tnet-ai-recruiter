// Applies on the practice site through the real Chrome of whoever runs this: the app is real, Claude and
// the Claude extension are real, the other AI answers are scripted. It uses a little of the Claude plan.
//   <runtime>/electron.exe scripts/chrome-check.cjs <empty folder> [--jobs=pelican-qa-analyst,daylight-sdet | --jobs=all, about 15 minutes] [--linkedin: only the pretend LinkedIn page] [--chrome="Browser 1" when two Chromes are connected]
const path = require('node:path');
const fs = require('node:fs');
const out = path.resolve(process.argv[2]), only = (process.argv.find(a => a.startsWith('--jobs=')) || '--jobs=pelican-qa-analyst,daylight-sdet').slice(7).split(',');
process.env.TNET_RECRUITER_DATA = path.join(out, 'data'); process.env.TNET_RECRUITER_USER_DIR = path.join(out, 'window'); process.env.TNET_RECRUITER_HIDDEN = '1'; process.env.TNET_RECRUITER_CHROME = '1';
const { app, BrowserWindow } = require('electron');
require('../app/ai').think = require('./fake-ai.cjs').think;
const wait = ms => new Promise(r => setTimeout(r, ms)), T0 = Date.now(), say = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(0).padStart(4) + 's', ...a);
setTimeout(() => { say('FAIL timed out'); app.exit(1); }, (only[0] === 'all' ? 28 : 9) * 60000).unref();
const { PracticeServer } = require('../app/practice/server'); let site; { const reset = PracticeServer.prototype.reset; PracticeServer.prototype.reset = function () { site = this; return reset.call(this); }; }
require('../app/main.js');
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 80 && !(w = BrowserWindow.getAllWindows().find(x => /index\.html/.test(x.webContents.getURL()))); i++) await wait(100);
  if (w.webContents.isLoading()) await new Promise(r => w.webContents.once('did-finish-load', r)); await wait(500);
  const js = code => w.webContents.executeJavaScript(`(async()=>{${code}})()`), call = (...a) => js(`return await recruiter.call(${a.map(x => JSON.stringify(x)).join(',')})`), data = (n, a) => call('screen', n, a ?? null);
  await js("document.querySelector('[data-mode=practice]').click()"); while (!((await call('state')).settings.mode === 'practice' && (await data('home')).profile.verified > 10)) await wait(150);
  for (const [k, v] of [['minFit', 40], ['dnd', true], ['standingAnswers', true], ['truthBoxes', true]]) await call('settings:set', k, v);
  // Two Chromes on one account: this check may only use the one on this computer, because the practice site runs here.
  const seen = async () => { await call('chrome:test').catch(e => say('Test my Chrome said:', e.message)); return (await call('state')).chrome.test; }; let first = await seen(); say('connected:', JSON.stringify(first.list.map(x => [x.name, x.here])));
  if (!first.ok) { const named = (process.argv.find(a => a.startsWith('--chrome=')) || '').slice(9), mine = first.list.find(x => (named ? x.name === named : x.here)); if (!mine) throw new Error('Say with --chrome= which one is on this computer.'); say('choosing', mine.name); await call('settings:set', 'chromeDevice', mine.id); first = await seen(); if (!first.ok) throw new Error(first.error); }
  const t = first; say('Test my Chrome:', t.ok ? 'works' : 'does not work');
  if (process.argv.includes('--linkedin')) {
    const li = () => data('linkedin'), log = async () => { const x = (await li()).doing; if (x.now && x.now !== last2) { last2 = x.now; say(x.now); } }; let last2 = ''; const timer = setInterval(() => log().catch(() => {}), 700);
    say('letters read:', await call('work', 'linkedin:scan')); const p = (await li()).page; say('jobs', p.view.jobs.length, 'skills', p.view.skills.length, 'picture', p.picture, 'score', (await li()).score.score);
    await call('work', 'linkedin:suggest', {}); let head = false; for (const t of (await li()).tips.filter(x => x.part !== 'other')) { if (t.part === 'headline' && head) continue; head ||= t.part === 'headline'; await call('do', 'linkedin:approve', t.id, t.better); }
    say('saving:', JSON.stringify(await call('work', 'linkedin:save'))); clearInterval(timer); const end = await li(); for (const t of end.tips.filter(x => x.part !== 'other')) say(t.label, t.state, t.problem || ''); say('score', end.score.score, 'on the page', JSON.stringify({ ...site.member, jobs: site.member.jobs.map(j => j.text) }));
    const ok = end.tips.filter(t => t.state === 'saved').length === 4 && !site.member.told; await wait(4000); say('tabs still open:', (await data('monitor')).tabs); say(ok ? 'done' : 'FAIL not everything was saved'); return app.exit(ok ? 0 : 1);
  }
  await call('work', 'hunt:run'); const list = (await data('hunt')).daily.jobs, mine = list.filter(j => only[0] === 'all' || only.some(id => j.url?.includes(id) || j.apply_url?.includes(id))); say('list', list.length, 'chosen', mine.map(j => j.company).join(', '));
  for (const j of list.filter(x => !mine.includes(x))) await call('do', 'daily:remove', j.id);
  await call('do', 'daily:approve', { send: true }); let last = '';
  let asked = false;
  for (;;) { const s = await call('state'), b = s.status.batch, d = await data('applications'), line = d.list.map(a => `${a.company}: ${a.state}${a.progress ? ` (${a.progress})` : ''}${a.waiting ? ` [${a.waiting}]` : ''}`).join(' | ') + (s.chrome.held ? ` HELD ${s.chrome.held}` : ''); if (line !== last) { last = line; say(line); }
    if (!b && !asked) { asked = true; say('the list is through:', JSON.stringify(s.status.last)); for (const q of (await data('answers')).questions) { const v = q.options ? q.options[0] : q.field_type === 'number' ? '2' : 'Yes'; say('answering', q.question || q.label || JSON.stringify(q).slice(0, 200), '=>', v); await call('answer', q.id, v, 'all').catch(e => say(e.message)); } await wait(2500); }
    else if (!b && !d.list.some(a => ['queued', 'tailoring', 'filling', 'submitting'].includes(a.state))) break; await wait(700); }
  const d = await data('applications'); for (const a of d.list) say(a.company, a.state, a.confirmation || a.waiting || '');
  fs.writeFileSync(path.join(out, 'after.png'), (await w.webContents.capturePage()).toPNG());
  say('waiting for the app to close its tab'); await wait(70000);
  say('done'); app.exit(0);
}).catch(e => { say('FAIL', e.stack || e.message); app.exit(1); });
