// Opens the real app with a throwaway data folder and walks the whole journey in practice mode: real
// windows, the real practice site, the real form filling. Saves a picture of every screen.
//   <runtime>/electron.exe scripts/ui-check.cjs <empty folder for data and pictures> [--part=a|b|c|d|e|f] [--ai]
// Parts are independent and can run at the same time, each with its own folder: a screens and refusals,
// b profile to a sent application, c mail to dashboard, d Autopilot and tray, e a new user from resume to
// interview, f the list of the day and the LinkedIn helper. No part means all of them.
// Without --ai the AI is scripted (scripts/fake-ai.cjs) and only public pay statistics and the update check use the internet.
const path = require('node:path');
const fs = require('node:fs');
const out = path.resolve(process.argv[2]), REAL = process.argv.includes('--ai');
process.env.TNET_RECRUITER_DATA = path.join(out, 'data');
process.env.TNET_RECRUITER_USER_DIR = path.join(out, 'window');
process.env.TNET_RECRUITER_HIDDEN = '1';
const { app, BrowserWindow, Tray, dialog } = require('electron');
if (!REAL) { const ai = require('../app/ai'), fake = require('./fake-ai.cjs'); ai.think = fake.think; ai.findBin = () => 'scripted'; }
const wait = ms => new Promise(r => setTimeout(r, ms)), T0 = Date.now();
const problems = [], PART = (process.argv.find(a => a.startsWith('--part=')) || '').slice(7), part = p => !PART || PART.includes(p);
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${((Date.now() - T0) / 1000).toFixed(0).padStart(3)}s ${name}${extra ? ' | ' + String(extra).slice(0, 300) : ''}`); if (!ok) problems.push(name); };
setTimeout(() => { console.log('FAIL timed out'); app.exit(1); }, REAL ? 25 * 60000 : 80000).unref();
app.on('web-contents-created', (_e, c) => c.on('console-message', e => { if ((e.level === 'error' || e.level === 'warning') && !/127\.0\.0\.1/.test(e.sourceId || '')) { console.log('console', e.level, e.message, e.sourceId, e.lineNumber); if (e.level === 'error') problems.push('console error: ' + e.message); } }));
let menu, message; const setMenu = Tray.prototype.setContextMenu;
Tray.prototype.setContextMenu = function (m) { menu = m; return setMenu.call(this, m); };
dialog.showMessageBox = async (_w, o) => { message = o; return { response: 0 }; };
const press = label => menu.items.find(i => i.label === label).click();
require('../app/main.js');

app.whenReady().then(async () => {
  let w; for (let i = 0; i < 80 && !(w = BrowserWindow.getAllWindows().find(x => /index\.html/.test(x.webContents.getURL()))); i++) await wait(100);
  if (w.webContents.isLoading()) await new Promise(r => w.webContents.once('did-finish-load', r));
  w.showInactive(); w.setContentSize(1440, 900); await wait(700);
  const js = code => w.webContents.executeJavaScript(`(async()=>{${code}})()`), text = (sel = 'main') => js(`return document.querySelector(${JSON.stringify(sel)})?.innerText||''`), state = () => js("return await recruiter.call('state')"), data = (name, arg) => js(`return await recruiter.call('screen',${JSON.stringify(name)},${JSON.stringify(arg ?? null)})`);
  const shot = async name => { await wait(300); fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const until = async (name, fn, ms = REAL ? 600000 : 12000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) break; await wait(120); } check(name, !!v, v ? '' : (await text('#toast')) || (await text()).slice(0, 200)); return v; };
  const has = (re, sel) => async () => re.test(await text(sel));
  // Presses a button by its words, like a person: inside a dialog if one is open.
  const click = async (label, near = '') => { const ok = await js(`const root=document.querySelector('dialog[open]')||document.body,l=${JSON.stringify(label)},near=${JSON.stringify(near)};let b=[...root.querySelectorAll('button')].filter(x=>x.innerText.trim()===l&&!x.disabled&&x.offsetParent);if(near)b=b.filter(x=>{let p=x.parentElement;for(let i=0;i<6&&p;i++,p=p.parentElement)if(p.innerText.includes(near))return p.innerText.length<2500;return false});if(!b.length)return false;b[0].click();return true`); if (!ok) check(`button “${label}”${near ? ` near “${near}”` : ''}`, false, (await text('dialog[open]')) || (await text()).slice(0, 400)); await wait(150); return ok; };
  const type = (sel, value) => js(`const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));return true`);
  const go = async id => { await js(`document.querySelector('#nav [data-go=${id}]').click()`); await wait(250); };
  const layout = () => js("const m=document.querySelector('main');const wide=[...m.querySelectorAll('*')].filter(e=>e.offsetParent&&e.getBoundingClientRect().right>m.getBoundingClientRect().right+1&&!e.closest('details:not([open])')).slice(0,3).map(e=>e.tagName+'.'+e.className);return (m.scrollWidth>m.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1)?wide.join()||'wide':''");
  const screens = async tag => { for (const id of ['home', 'profile', 'resume', 'linkedin', 'boards', 'hunt', 'applications', 'answers', 'inbox', 'calendar', 'prep', 'dashboard', 'settings']) { await go(id); const t = await text(), wide = await layout(); check(`${tag} ${id}`, t.length > 60 && !/could not be drawn|undefined|NaN|\[object/.test(t) && !wide, wide || (t.match(/.{0,60}(could not be drawn|undefined|NaN|\[object).{0,40}/) || [''])[0]); await shot(`${tag}-${id}`); } };
  const denied = (name, ...a) => js(`try{await recruiter.call(${[name, ...a].map(x => JSON.stringify(x)).join(',')});return ''}catch(e){return e.message}`);

  const answerAll = async () => { for (const q of (await data('answers')).questions) await js(`try{await recruiter.call('answer',${JSON.stringify(q.id)},${JSON.stringify(q.options ? q.options[0] : q.field_type === 'number' ? '3' : 'Yes, for two years at Brightpay')},'all')}catch{}`); };

  // ---------- live, first start ----------
  if (part('a')) {
  await screens('1-empty');
  check('version in the footer', (await text('#version')) === 'v' + require('../app/package.json').version);
  const src = (await data('boards')).sources; check('LinkedIn and Indeed locked', src.filter(s => s.locked).map(s => s.name).join() === 'LinkedIn,Indeed');
  await go('boards'); await click('Read the warning', 'LinkedIn'); check('the warning is shown before anything unlocks', /restricted or banned/.test(await text('dialog'))); await click('Cancel'); check('cancel keeps it locked', (await data('boards')).sources.find(s => s.id === 'linkedin').locked);
  check('a locked site refuses the switch', /warning first/.test(await denied('do', 'boards:set', 'linkedin', 'search', true)));
  check('unknown setting refused', /Unknown setting/.test(await denied('settings:set', 'installedWith', 'x'))); check('unknown action refused', /Unknown action/.test(await denied('do', 'constructor'))); check('unsafe link refused', /not on the allowed list/.test(await denied('link:open', 'https://example.com')));
  check('popup calls are refused from the main page', /Not allowed/.test(await denied('popup:get')));

  }
  // ---------- a new user ----------
  if (part('e')) {
  await go('profile'); check('the interview waits, and says why', /opens after you confirm everything/.test(await text('#interview')) && await js("return [...document.querySelectorAll('#interview button')].find(b=>b.innerText==='Start the interview').disabled")); check('routes wait too', /opens after you confirm everything/.test(await text('#routes'))); check('the interview is refused underneath too', /resume|confirm/i.test(await denied('work', 'career:next')));
  await js("document.querySelector('#import details').open=true"); await type('#import textarea', require('../app/practice/sample').RESUME); await click('Read it'); await until('the page waits while the resume is read', has(/Reading your resume…[^]*Please wait/)); check('nothing can be typed meanwhile', await js("return !document.querySelector('main input,main textarea')")); await wait(700); const bar = await js("return parseFloat(document.querySelector('#readBar').style.width)"); check('the bar moves', bar > 5 && bar < 100, bar); await shot('10-reading');
  await until('the review opens', has(/Check what Alo read/)); await wait(300); await shot('10-review'); let rv = (await data('profile')).review; check('every part waits for a yes', !rv.ready && rv.sections.filter(s => s.left).length >= 3, JSON.stringify(rv.sections.map(s => [s.id, s.left])));
  await click('Yes, my details are right'); await until('contact confirmed', async () => !(await data('profile')).review.sections.find(s => s.id === 'contact').left); await click('Yes, my jobs are right'); await until('jobs confirmed', async () => !(await data('profile')).review.sections.find(s => s.id === 'jobs').left); check('the skills still wait', (await data('profile')).review.sections.find(s => s.id === 'skills').left > 0); await click('Yes, my skills are right'); await until('all confirmed', async () => (await data('profile')).review.ready);
  await wait(300); await click('Start the interview'); await until('the first question', has(/Skip this question/)); const seen = []; for (let i = 0; i < 24; i++) { const q = (await data('profile')).interview.open; if (!q || q.phase === 'roles') break; seen.push(q.ref); if (i === 2 || q.expects === 'multi' && !seen.multi) { if (q.expects === 'multi') seen.multi = 1; await shot('10-ask-' + q.expects); }
    if (q.ref === 'work_style') await click('Both'); else if (q.expects === 'zip') { await type('.ask input', '92618'); await click('Continue'); } else if (q.expects === 'multi') { await js("document.querySelectorAll('.ask .picks button')[1].click()"); await wait(150); await click('Continue'); } else if (await js("return !!document.querySelector('.ask select')")) { await js("const s=document.querySelector('.ask select');s.value=s.options[2].value;s.dispatchEvent(new Event('input',{bubbles:true}))"); await click('Continue'); } else await js("document.querySelector('.ask .picks button').click()"); await until('answered ' + q.ref, async () => (await data('profile')).interview.open?.id !== q.id); }
  check('it asked for zip code and distance', seen.includes('zip') && seen.includes('miles'), seen.join()); check('no free text for what you want', !/career\.\d+"][^>]*rows/.test(seen.join())); await go('profile'); await js("document.querySelector('#wants').scrollIntoView()"); await wait(200); await shot('10-wants'); check('the menus are filled in', await js("return [...document.querySelectorAll('#wants select')].filter(s=>s.value).length") > 5);
  await js("document.querySelector('#score').scrollIntoView()"); await wait(200); await shot('10-score');
  await go('settings'); await shot('10-settings'); await type('[data-keep="tier.code"]', 'TNET-NO'); await click('Use this code'); await until('a wrong code is refused', has(/not a|right|valid|code/i, '#toast')); check('still on Free', (await state()).tier.id === 'free');
  }
  // ---------- practice ----------
  if (PART === 'e') { console.log(problems.length ? `\n${problems.length} PROBLEMS:\n${problems.join('\n')}` : '\nALL GOOD'); return app.exit(problems.length ? 1 : 0); }
  await js("document.querySelector('[data-mode=practice]').click()"); await until('practice is on', async () => (await state()).settings.mode === 'practice' && (await data('home')).profile.verified > 10);
  if (part('a')) await screens('2-practice');
  if (part('b')) {
  await go('profile'); await click('Start the interview'); await until('the career interview asks', has(/Skip this question/)); await shot('3-interview');
  const before = (await data('profile')).interview.progress.reduce((n, p) => n + p.left, 0); const iq = (await data('profile')).interview.open;
  if (iq.expects === 'multi') { await js("document.querySelector('.ask .picks button').click()"); await wait(200); await click('Continue'); } else if (iq.choices) await js("document.querySelector('.ask .picks button').click()"); else if (iq.expects === 'years') { await js("const s=document.querySelector('.ask select');s.value='4';s.dispatchEvent(new Event('input',{bubbles:true}))"); await click('Continue'); } else { await type('.ask textarea', iq.expects === 'number' ? '5' : 'I led the test strategy and built the suite with my team.'); await click('Answer'); }
  await until('an answer moves it on', async () => { const i = (await data('profile')).interview; return i.open && i.open.id !== iq.id; }); void before;
  await click('Suggest routes'); await until('career routes', async () => (await data('profile')).routes.length >= 3); await click('Choose this'); await until('a route is chosen', async () => (await data('profile')).routes.some(r => r.chosen)); await js("document.querySelector('#routes').scrollIntoView()"); await shot('3-routes');

  await go('resume'); await click('Write my main resume'); await until('the main resume is written', async () => (await data('resume')).current); await wait(400);
  if (!REAL) check('the lie was caught', !/90 engineers/.test(await text('.paper')) && /850 tests/.test(await text('.paper'))); await shot('4-resume'); await click('Make the files'); await until('Word and PDF files', async () => { const r = (await data('resume')).current; return r.files.docx && r.files.pdf; });
  const files = (await data('resume')).current.files; check('real files', fs.readFileSync(files.pdf).subarray(0, 4).toString() === '%PDF' && fs.statSync(files.docx).size > 3000, path.basename(files.pdf)); fs.copyFileSync(files.pdf, path.join(out, 'resume.pdf')); fs.copyFileSync(files.docx, path.join(out, 'resume.docx'));

  const pic = path.join(out, 'face.png'); fs.copyFileSync(path.join(__dirname, '../app/web/assets/mascot-01-hello.png'), pic); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [pic] }); dialog.showSaveDialog = async () => ({ canceled: false, filePath: path.join(out, 'with-photo.pdf') });
  await go('profile'); await click('Add a photo'); await until('the photo is kept', async () => (await data('profile')).photo); await js("document.querySelector('.photo').scrollIntoView({block:'center'})"); await shot('4-photo'); await go('resume'); await click('Save a PDF with photo'); await until('a PDF with the photo', async () => fs.existsSync(path.join(out, 'with-photo.pdf')) && fs.statSync(path.join(out, 'with-photo.pdf')).size > fs.statSync(files.pdf).size); check('the files for forms have no photo', fs.statSync((await data('resume')).current.files.pdf).size === fs.statSync(files.pdf).size); await shot('4-score');
  await go('hunt'); await click('Find jobs now'); await until('the hunt finds jobs', async () => (await data('hunt')).counts.best > 3); await wait(400); await shot('5-hunt'); const h = await data('hunt'); check('the scam is set aside', h.counts.suspicious >= 1, JSON.stringify(h.counts));
  const north = Object.values(h.jobs).flat().find(j => j.company === 'Northstar Labs'); await js(`document.querySelector('.job-main button[data-a*="${north.id}"]').click()`); await until('the job page', has(/Why this score/)); await wait(300); await shot('5-job'); check('job page fits', !(await layout()), await layout());
  await click('Prepare application'); const app1 = () => data('applications').then(d => d.list.find(a => a.company === 'Northstar Labs'));
  await until('Alo asks about Kafka', async () => (await app1())?.state === 'needs_answer'); await wait(500); await shot('6-question');
  const popup = () => BrowserWindow.getAllWindows().find(x => /popup\.html/.test(x.webContents.getURL())); await until('the question popup is there', async () => popup()); const pop = popup();
  if (pop) { require('../app/windows').raise(pop); await wait(400); check('it stays on top of other windows', pop.isVisible() && pop.isAlwaysOnTop()); const pj = c => pop.webContents.executeJavaScript(`(async()=>{${c}})()`); check('it shows the question', /Kafka/.test(await pj('return document.body.innerText'))); fs.writeFileSync(path.join(out, '6-popup.png'), (await pop.webContents.capturePage()).toPNG()); check('the popup can’t reach other calls', /Not allowed/.test(await pj("try{await recruiter.call('state');return ''}catch(e){return e.message}"))); await pj("const v=document.querySelector('#value');v.value='2';document.querySelector('#form').requestSubmit()"); }
  await until('it goes on and gets ready', async () => { await answerAll(); return ['ready', 'needs_you'].includes((await app1())?.state); }, REAL ? 600000 : 25000); let a1 = await app1(); check('ready to submit', a1.state === 'ready' || !!a1.waiting, `${a1.state} ${a1.waiting || ''}`); await go('applications'); await wait(300); await shot('6-applications');
  await js(`document.querySelector('button[data-a*="${a1.id}"]').click()`); await until('the review page', has(/What is on the form/)); await wait(400); await shot('6-review');
  if (a1.state === 'needs_you' || a1.left.length) { await click('Confirm and fill these in'); await wait(800); await until('confirmed answers are filled in', async () => { const a = await app1(); return !['filling', 'tailoring', 'queued'].includes(a.state); }, 15000); a1 = await app1(); console.log('     after confirming:', a1.state, a1.waiting || '', '| still yours:', a1.left.map(l => l.label).join('; ')); }
  const forms = () => BrowserWindow.getAllWindows().filter(x => /127\.0\.0\.1/.test(x.webContents.getURL()));
  // The user ticks the statement on the form, as a person would, then goes on.
  for (let n = 0; n < 5 && (await app1()).state !== 'ready'; n++) { const f = forms()[0]; if (f) await f.webContents.executeJavaScript("[...document.querySelectorAll('label')].filter(l=>/I certify/.test(l.innerText)).forEach(l=>{const b=l.querySelector('input');if(!b.checked)b.click()})"); await click('Continue'); await wait(600); await until('continue', async () => !['filling', 'tailoring', 'queued'].includes((await app1()).state), 15000); }
  a1 = await app1(); check('the application is ready', a1.state === 'ready', `${a1.state} ${a1.waiting || ''}`);
  const f1 = forms()[0]; if (f1) { f1.setPosition(-4000, 0); f1.showInactive(); /* off to the side, so the full-page picture is tested too */ fs.writeFileSync(path.join(out, '6-form.png'), (await f1.webContents.capturePage(undefined, { stayHidden: true })).toPNG()); await f1.webContents.executeJavaScript("[...document.querySelectorAll('label')].filter(l=>/I certify/.test(l.innerText)).forEach(l=>{const b=l.querySelector('input');if(!b.checked)b.click()})"); }
  check('nothing was sent yet', (await (await fetch((await state()).practiceUrl + '/api/sent').catch(() => ({ json: () => [] }))).json().catch(() => [])).length === 0);
  await click('Submit application'); check('Submit asks once more', /can’t be taken back/.test(await text('dialog'))); await click('Submit'); await until('sent, with a confirmation number', async () => { const a = await app1(); return a.state === 'submitted' && /APP-|number|Confirm/i.test(a.confirmation || ''); }, 15000); await wait(400); await shot('6-sent'); const proof = path.join(out, 'data', 'practice', 'jobs', a1.jobId || '', 'confirmation.jpg'); check('a picture of the confirmation is kept', fs.existsSync(proof) && fs.statSync(proof).size > 8000, proof);

  }
  // ---------- the list of the day, LinkedIn ----------
  if (part('f')) {
  await js("for (const [k,v] of [['hoursFrom',9],['minFit',40],['dnd',true],['applyMode','auto']]) await recruiter.call('settings:set',k,v)"); await go('hunt'); await click('Find jobs now'); await until('the list of the day is there', async () => (await data('hunt')).daily.jobs.length > 2); await wait(300); await shot('11-list'); const list = (await data('hunt')).daily.jobs;
  const flip = async (key, words) => { check(key + ' is off at first', (await state()).settings[key] === false); await js(`[...document.querySelectorAll('#daily label')].find(l=>l.innerText.includes(${JSON.stringify(words)})).querySelector('input').click()`); await until(key + ' is on', async () => (await state()).settings[key] === true); };
  await flip('standingAnswers', 'legal and personal questions'); await flip('truthBoxes', 'I certify this is true'); await js("document.querySelector('#daily .switches').scrollIntoView()"); await wait(200); await shot('11-switches'); await js("[...document.querySelectorAll('#daily button')].find(b=>b.innerText==='Not this one').click()"); await until('one taken out', async () => !(await data('hunt')).daily.jobs.some(j => j.id === list[0].id));
  await wait(300); const n = (await data('hunt')).daily.jobs.length; await click(n === 1 ? 'Approve and apply' : `Approve all ${n} and apply`); check('approving says what happens', /sends|himself/.test(await text('dialog'))); await click('Yes, apply'); await until('the progress is shown', has(/of \d+ done/)); await shot('11-batch'); const pops = () => BrowserWindow.getAllWindows().filter(x => /popup\.html/.test(x.webContents.getURL()) && x.isVisible()).length;
  await until('the whole list is worked through without a question', async () => { if (pops()) problems.push('a question came up during Do not disturb'); return !(await state()).status.batch; }, 45000); const last = (await state()).status.last; console.log('     the list came to:', JSON.stringify(last)); check('the list is summed up', !!last && last.total === n, JSON.stringify(last)); await go('applications'); await shot('11-after'); check('the questions wait together', (await data('answers')).questions.length > 1, (await data('answers')).questions.length);
  const north = async () => (await data('applications')).list.find(a => a.company === 'Northstar Labs'); if (await north()) {
    for (let i = 0; i < 4 && (await north()).state !== 'submitted'; i++) { for (const q of (await data('answers')).questions) await js(`return recruiter.call('answer', ${JSON.stringify(q.id)}, ${JSON.stringify(q.options ? q.options[0] : q.field_type === 'number' ? '2' : 'Yes')}, 'all').catch(()=>{})`); await wait(1200); await until('Alo goes on after the answers', async () => !['queued', 'tailoring', 'filling', 'submitting'].includes((await north()).state), 25000); }
    const a = await data('application', (await north()).id), box = a.answers.find(x => /^I certify/.test(x.label)); check('the form with "I certify this is true" is sent', a.state === 'submitted', a.state + ' ' + (a.waiting || '')); check('and it says who allowed the tick', /your permission/.test(box?.from || ''), box?.from);
  } else problems.push('Northstar Labs was not on the list');
  await go('linkedin'); await click('Read my page'); await until('the page is read', async () => (await data('linkedin')).page); await wait(200); await click('Suggest changes'); await until('suggestions', async () => (await data('linkedin')).tips.length === 3); await wait(300); check('the lie is left out', !/90 engineers/.test(await text())); await shot('11-linkedin'); await click('Approve'); await until('approved', has(/Put it on my LinkedIn page/)); await click('Put it on my LinkedIn page'); await until('it is in the edit box', async () => (await data('linkedin')).tips.some(t => t.state === 'filled'));
  const li = BrowserWindow.getAllWindows().find(x => /\/in\/me\//.test(x.webContents.getURL())); check('the text is in the box, not saved', !!li && /850 tests/.test(await li.webContents.executeJavaScript("document.querySelector('#li-box').value")));
  }
  // ---------- inbox, calendar ----------
  if (part('c')) {
  await go('inbox'); await click('Check mail now'); await until('practice mail is sorted', async () => (await data('inbox')).threads.length >= 5); await wait(500); await shot('7-inbox'); const box = await data('inbox'); check('the scam mail is marked, with no draft', box.threads.some(t => t.category === 'scam' && !t.draft));
  const dana = () => data('inbox').then(d => d.threads.find(t => /Dana/.test(t.from))); await js(`document.querySelector('.mail-row[data-a*="${(await dana()).id}"]').click()`); await wait(400);
  if (!(await dana()).draft) { await click('Write a reply'); await until('a reply is drafted', async () => (await dana()).draft); await wait(300); } await shot('7-draft'); await click('Approve and send'); check('sending asks once more', /Send this reply to dana/.test(await text('dialog'))); await click('Send'); await until('the reply is sent', async () => !(await dana()).draft);
  await go('inbox'); await until('the first look at the mail is done', async () => !(await state()).working.includes('inbox')); await click('Check mail now'); await until('the confirmed time is booked', async () => (await data('calendar')).list.some(i => i.company === 'Northstar Labs')); await go('calendar'); await wait(300); await shot('7-calendar');
  const meet = (await data('calendar')).list.find(i => i.company === 'Northstar Labs');

  // ---------- prep ----------
  await go('prep'); await until('the prep pack is made by itself or on request', async () => { const i = (await data('prep')).interviews.find(x => x.id === meet.id); if (i.prep_pack) return true; if (!(await state()).working.includes('prep')) await js("[...document.querySelectorAll('button')].find(b=>b.innerText==='Make a prep pack')?.click()"); await wait(400); return false; }); await wait(300); await go('prep'); await shot('8-prep'); await click('Open the pack'); await until('the pack opens', has(/Likely questions/)); await shot('8-pack');
  await go('prep'); await click('Start'); await until('a practice interview starts', has(/Question 1 of/)); await type('main textarea', 'At Brightpay I built a suite of 850 tests, um, and the release check went from 3 days to 4 hours.'); await click('Done with this answer'); await until('feedback comes back', async () => has(/Question 2 of/)() && !(await state()).working.includes('mock')); await wait(300); await shot('8-mock'); await click('Finish now'); await until('the summary', has(/Work on these/));
  await go('prep'); await click('Live notes or coach'); await js("document.querySelector('dialog input[value=coach]').click()"); await click('Start'); check('the coach needs both confirmations', /both confirmations|Set up speech/.test(await text('dialog')), await text('dialog .error')); await click('Cancel');

  // ---------- dashboard, offers, chat ----------
  await go('dashboard'); await click('Add an offer'); await type('dialog [data-keep="dlg.company"]', 'Northstar Labs'); await type('dialog [data-keep="dlg.title"]', 'QA Automation Lead'); await type('dialog [data-keep="dlg.base"]', '150000'); await click('Save'); await until('an offer is saved', async () => (await data('dashboard')).offers.length === 1); await click('Write the weekly report now'); await until('the weekly report', async () => (await data('dashboard')).reports.length > 0); await wait(300); await shot('9-dashboard'); await js("document.querySelector('#offers').scrollIntoView()"); await shot('9-offers');
  await js("document.querySelector('#askBtn').click()"); await type('#chatText', 'What should I do next?'); await js("document.querySelector('#chatForm').requestSubmit()"); await until('Alo answers in the chat', async () => (await state()).chat.length >= 2); await wait(400); await shot('9-chat'); await js("document.querySelector('#chat .iconbtn').click()");
  await screens('9-full');
  w.setContentSize(1000, 700); await wait(300); for (const id of ['home', 'profile', 'resume', 'boards', 'applications', 'inbox', 'dashboard', 'settings']) { await go(id); const wide = await layout(); check('small window ' + id, !wide, wide); } await go('resume'); await shot('9-small'); w.setContentSize(1440, 900);

  }
  // ---------- Autopilot, tray ----------
  if (part('d')) {
  if (!REAL) {
    await go('hunt'); await click('Find jobs now'); await until('the hunt finds jobs', async () => (await data('hunt')).counts.best > 3);
    await js("for (const [k,v] of [['hoursFrom',0],['hoursTo',24],['workDays',[0,1,2,3,4,5,6]],['minFit',40],['applyMode','auto']]) await recruiter.call('settings:set',k,v)"); await go('applications'); await click('Turn on Autopilot'); check('Autopilot says what it will do', /without asking you first/.test(await text('dialog'))); await click('Turn on');
    await until('Autopilot sends one by itself', async () => { await answerAll(); return (await data('applications')).list.some(a => a.state === 'submitted'); }, 30000); await shot('9-autopilot'); await js("await recruiter.call('settings:set','autopilot',false)");
  }
  check('tray menu', /Status:.*Today: \d+ of 10 applications.*Open AI Recruiter.*Pause all.*Quit/.test(menu.items.map(i => i.label).join('|')), menu.items.map(i => i.label).join());
  press('Pause all'); await wait(300); check('Pause all works', (await state()).settings.paused && /paused/i.test(await denied('work', 'hunt:run'))); press('Resume'); await wait(200);
  await js("document.querySelector('[data-mode=live]').click()"); await until('live data is untouched by practice', async () => { const d = await data('applications'), p = await data('home'); return (await state()).settings.mode === 'live' && !d.list.length && !p.profile.verified; });
  if (!process.argv.includes('--no-net')) { await js("document.querySelector('#tnet-update').click()"); for (let i = 0; i < 100 && !message; i++) await wait(100); check('update button says up to date', !!message && /up to date/.test(message.message), message && message.message + ' ' + message.detail); }
  w.close(); await wait(200); check('closing keeps the app running', !w.isDestroyed() && !w.isVisible());
  }
  console.log(problems.length ? `\n${problems.length} PROBLEMS:\n${problems.join('\n')}` : '\nALL GOOD'); app.exit(problems.length ? 1 : 0);
}).catch(e => { console.log('FAIL', e.stack); app.exit(1); });
