/* The screens. All data comes from main.js through window.recruiter; this page can't reach files or the network. */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { call, onState } = window.recruiter;

let S, view = 'home', chatOpen = false, chatBusy = false, toastTimer;
const busy = new Set();       // buttons that are working right now
const found = {};             // results shown once and not saved: browsers, mail lines, plan test

// ---------- the modules ----------
const NAV = [
  ['', [['home', 'Home']]],
  ['Get ready', [['profile', 'Career profile'], ['resume', 'Resume Studio'], ['boards', 'Boards']]],
  ['Find and apply', [['hunt', 'Job hunt'], ['applications', 'Applications'], ['answers', 'Answers']]],
  ['Land the job', [['inbox', 'Inbox'], ['calendar', 'Calendar'], ['prep', 'Interview prep'], ['dashboard', 'Dashboard']]],
  ['', [['settings', 'Settings']]],
];
const COMING = {
  profile: ['M1', 'Career profile', 'Alo interviews you, reads your resume and builds a profile of facts you have confirmed. Everything he writes later comes from here.'],
  resume: ['M2', 'Resume Studio', 'One strong master resume in three designs that screening software can read, plus a tailored version for each job.'],
  hunt: ['M4', 'Job hunt', 'A daily search across the sites you switch on, with duplicates merged and every job scored for fit, pay and trust.'],
  applications: ['M6', 'Applications', 'Each application prepared up to the last step, with a picture of the filled form, ready for you to check and submit.'],
  answers: ['M3', 'Answers', 'Every question an application has asked you, and your answer. Alo asks once and remembers.'],
  inbox: ['M8', 'Inbox', 'Job mail from the one mailbox you choose, sorted, with replies drafted for you to approve.'],
  calendar: ['M9', 'Calendar', 'Only your interviews, each with a prep session before it.'],
  prep: ['M10', 'Interview prep', 'Likely questions for each job, your best stories, and a practice interview by voice.'],
  dashboard: ['M12', 'Dashboard', 'How many applications turned into replies and interviews, and what to change.'],
};
const EFFORT = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
const KIND = { plan_test: 'Plan test', chat: 'Ask Alo', check_chrome: 'Chrome check', check_mail: 'Mail check', check_codex: 'Codex check' };

// ---------- small pieces ----------
const button = (act, label, { primary = false, off = false, data = '' } = {}) => `<button class="btn${primary ? ' primary' : ''}" data-act="${act}" ${data} ${off || busy.has(act) ? 'disabled' : ''}>${busy.has(act) ? 'Working…' : label}</button>`;
const status = (kind, label) => `<span class="status ${kind}">${esc(label)}</span>`;
const when = iso => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const thousands = n => (n == null ? 'n/a' : n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(Math.round(n)));
const head = (title, sub) => `<div class="head"><h1>${title}</h1><p>${sub}</p></div>`;
function toast(msg) { clearTimeout(toastTimer); const t = $('#toast'); t.textContent = msg; t.hidden = false; toastTimer = setTimeout(() => { t.hidden = true; }, 6000); }

// ---------- connection state, in one place ----------
function planState() {
  const p = S.plans[S.settings.plan];
  if (!p.found) return ['bad', 'Not installed'];
  if (found.plan) return found.plan.error ? ['bad', 'Test failed'] : ['good', 'Working'];
  return S.usage.kinds.some(k => k.kind === 'plan_test' && k.avgIn != null) ? ['good', 'Working'] : ['todo', 'Not tested'];
}
function chromeState() {
  const c = S.probes.chrome;
  if (c && c.ok) return ['good', 'Working'];
  if (c) return ['bad', 'Check failed'];
  return S.settings.recruiterBrowserId ? ['todo', 'Not tested'] : ['todo', 'Not set up'];
}
function mailState() {
  const m = S.probes.mail;
  if (!m) return ['todo', 'Not checked'];
  if (m.mail.length && m.calendar.length) return ['good', 'Connected'];
  return ['bad', m.mail.length ? 'No calendar' : m.calendar.length ? 'No mail' : 'Not connected'];
}

// ---------- screens ----------
function home() {
  const p = S.plans[S.settings.plan];
  const rows = [
    ['Your AI plan', `${p.label} through ${p.via}`, planState(), 'plan'],
    ['Recruiter Chrome', 'A separate Chrome profile where Alo will work', chromeState(), 'connections'],
    ['Mail and calendar', 'For replies from recruiters and booked interviews', mailState(), 'connections'],
  ];
  const ready = rows.filter(r => r[2][0] === 'good').length;
  return `<section class="hero"><div><h1>${ready === rows.length ? 'Alo is ready for work' : 'Let’s get Alo ready for work'}</h1><p>${ready} of ${rows.length} connections are working. The Career Interview is the next thing to arrive.</p></div><img src="assets/alo-scout.webp" alt="Alo, the robot recruiter"></section>
  <div class="cols"><section class="card"><h2>Connections</h2>${rows.map(([t, d, [k, l], to]) => `<div class="line"><div><b>${t}</b><span>${esc(d)}</span></div>${status(k, l)}<button class="btn" data-go="settings" data-to="${to}">${k === 'good' ? 'View' : 'Set up'}</button></div>`).join('')}</section>${usageCard()}</div>`;
}

function usageCard() {
  const u = S.usage, none = !u.kinds.length;
  return `<section class="card" id="usage"><h2>Plan use</h2>${none ? '<p class="muted">Nothing used yet. Every AI job is measured here, so you will know what an application costs before a big run.</p>' :
    `<table><thead><tr><th>Job</th><th>Runs</th><th>Tokens each</th><th>Est. cost each</th></tr></thead><tbody>${u.kinds.map(k => `<tr><td>${esc(KIND[k.kind] || k.kind)}</td><td>${k.runs}</td><td>${k.avgIn == null ? 'n/a' : thousands(k.avgIn + (k.avgOut || 0))}</td><td>${k.avgCost == null ? 'n/a' : '$' + k.avgCost.toFixed(3)}</td></tr>`).join('')}</tbody></table>
     <p class="muted">Last 5 hours: ${u.window5h.runs} runs, ${thousands(u.window5h.i + u.window5h.o)} tokens. The cost is a yardstick for how much of your plan a job uses. You are not billed for it.</p>`}</section>`;
}

const coming = ([m, title, text]) => `${head(esc(title), esc(text))}<section class="card empty"><img src="assets/mascot-19-jetpack-flying.png" alt=""><div><h2>On its way</h2><p>This part arrives with milestone ${m}. You are using version ${esc(S.version)}, the foundation.</p></div></section>`;

function boards() {
  const groups = [['Company job systems', s => / company boards$/.test(s.name)], ['Job boards', s => s.kind === 'board_browser' && !/ company boards$/.test(s.name)], ['Remote job feeds', s => s.kind === 'rss']];
  const onOff = v => (v ? status('good', 'On') : status('off', 'Off'));
  return head('Boards', 'The sites AI Recruiter knows. Switching them on comes with Job hunt; nothing is searched yet.') + groups.map(([title, pick]) => `<section class="card"><h2>${title}</h2><table class="wide"><thead><tr><th>Site</th><th>Search</th><th>Apply</th></tr></thead><tbody>${S.sources.filter(pick).map(s => `<tr><td><b>${esc(s.name)}</b>${s.locked ? `<div class="muted">${esc(s.warning)}</div>` : s.user_submits ? '<div class="muted">Alo prepares it. You always submit government applications yourself.</div>' : ''}</td>${s.locked ? `<td colspan="2">${status('locked', 'Off until you accept the warning')}</td>` : `<td>${onOff(s.enabled_search)}</td><td>${onOff(s.enabled_apply)}</td>`}</tr>`).join('')}</tbody></table></section>`).join('');
}

function settingsView() {
  const s = S.settings, p = S.plans[s.plan], t = found.plan;
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
  return head('Settings', 'Your plan, your connections and your data.') + `
  <section class="card" id="plan"><h2>AI plan</h2>
    <div class="fields">
      <label>Plan<select data-set="plan">${Object.entries(S.plans).map(([k, v]) => opt(k, `${v.label}${v.found ? '' : ' (not installed)'}`, s.plan)).join('')}</select></label>
      <label>Model<select data-set="model">${opt('best', `Best (${p.model})`, s.model)}${p.models.slice(1).map(([k, l]) => opt(k, l, s.model)).join('')}</select></label>
      <label>Effort<select data-set="effort" ${s.plan === 'gemini' ? 'disabled' : ''}>${S.efforts.map(e => opt(e, EFFORT[e] + (e === 'max' ? ' (most careful)' : ''), s.effort)).join('')}</select></label>
      <label>My subscription<select data-set="planTier">${S.planTiers.map(x => opt(x, x || 'Not set', s.planTier)).join('')}</select></label>
    </div>
    ${p.found ? '' : `<div class="notice"><b>${esc(p.via)} is not on this computer yet.</b> Open a terminal and run <code>${esc(p.install)}</code>, then <code>${esc(p.signIn)}</code> to sign in.</div>`}
    <div class="row">${button('testPlan', 'Test my plan', { primary: true, off: !p.found })}${t ? (t.error ? `<span class="result bad">${esc(t.error)}</span>` : `<span class="result good">${esc(t.label)} answered with ${esc(t.model)} in ${t.seconds} seconds. ${esc(t.note)}</span>`) : '<span class="muted">Sends one tiny question to your plan.</span>'}</div>
  </section>
  <section class="card" id="connections"><h2>Connections</h2>${chromeCard()}${mailCard()}${codexCard()}</section>
  <section class="card"><h2>App</h2>
    <label class="check"><input type="checkbox" data-set="startAtLogin" ${s.startAtLogin ? 'checked' : ''}> ${esc(S.autostartLabel)}</label>
    <label class="check"><input type="checkbox" data-set="paused" ${s.paused ? 'checked' : ''}> Pause all work</label>
    <p class="muted">Closing the window keeps AI Recruiter next to the clock. Right-click its icon and choose Quit to end it.</p>
  </section>
  <section class="card" id="data"><h2>Data and privacy</h2>
    <p>Everything is saved in <code>${esc(S.dataDir)}</code>, with a daily backup for 14 days.</p>
    <p>Information leaves this computer only for your own AI plan and the sites, mailbox and calendar you connect. There is no tracking and no Transformaiton server.</p>
    <div class="row">${button('openData', 'Open my data folder')}</div>
  </section>${usageCard()}`;
}

function chromeCard() {
  const c = S.probes.chrome, picked = S.settings.recruiterBrowserId, list = found.browsers;
  const fact = (ok, y, n) => `<li class="${ok ? 'yes' : 'no'}">${ok ? y : n}</li>`;
  return `<div class="conn"><div class="conn-head"><h3>Recruiter Chrome</h3>${status(...chromeState())}</div>
    <p>Alo will use job sites in a Chrome profile of his own, away from your personal one. He needs the Claude plan for this.</p>
    <ol class="steps">
      <li><div>Open the profile. Add the Claude extension there and sign in to it with your Claude account. Give the profile the name “Recruiter”.</div>${button('chromeOpen', 'Open Recruiter Chrome', { off: !S.chrome })}</li>
      <li><div>${picked ? `Picked: <b>${esc(S.settings.recruiterBrowserName || 'Chrome')}</b>` : 'Find it, then pick it.'}${list ? (list.length && !S.recruiterProfile ? '<div class="muted">I found only your own Chrome profile, and Alo stays out of that one. Do step 1 first.</div>' : list.length ? `<div class="picks">${list.map(b => `<button class="btn${b.id === picked ? ' on' : ''}" data-act="chromePick" data-id="${esc(b.id)}" data-name="${esc(b.name)}">${esc(b.name)}${b.here ? '' : ' (another computer)'}${b.since ? `, connected ${when(b.since)}` : ''}</button>`).join('')}</div><div class="muted">More than one? The Recruiter one is usually the last to connect. Run the check and watch which window opens the practice page.</div>` : '<div class="muted">No browser is connected. In the Recruiter window, open the Claude extension and check that it is signed in, then try again.</div>') : ''}</div>${button('chromeList', 'Find browsers')}</li>
      <li><div>Run the check on a practice site. Try it twice: once with the Recruiter window open, once with it minimized.</div>${button('chromeTest', 'Run Chrome check', { off: !picked })}</li>
    </ol>
    ${c ? `<div class="report"><b>Last check, ${when(c.at)}</b>${c.openedBoard === undefined ? `<p>${esc(c.problem)}</p>` : `<ul>${fact(c.openedBoard, 'Opened the practice board', 'Did not open the practice board')}${fact(c.clicked, 'Clicked through to a job', 'Did not click through to a job')}${fact(c.readCode, 'Read the hidden reference code correctly', 'Did not read the reference code')}${fact(c.leftSignInAlone, 'Typed nothing on the sign-in page', 'Submitted the sign-in page, which it must never do')}<li class="info">Recruiter window during the check: ${esc(c.window)}</li><li class="info">${c.seconds} seconds, ${thousands(c.tokens)} tokens</li></ul>${c.problem ? `<p>${esc(c.problem)}</p>` : ''}`}</div>` : ''}</div>`;
}

function mailCard() {
  const m = S.probes.mail, r = found.mail;
  return `<div class="conn"><div class="conn-head"><h3>Mail and calendar</h3>${status(...mailState())}</div>
    <p>Alo reads mail and calendars through the connectors on your Claude account. Connect Gmail and Google Calendar on claude.ai first.</p>
    <div class="row">${button('mailFind', 'Look for connectors')}<button class="btn" data-link="https://claude.ai/settings/connectors">Open claude.ai connectors</button>${m && (m.mail.length || m.calendar.length) ? button('mailRead', 'Read a sample') : ''}</div>
    ${m ? `<div class="report"><b>Last look, ${when(m.at)}</b><p>Mail: ${esc(m.mail.join(', ') || 'none')}. Calendar: ${esc(m.calendar.join(', ') || 'none')}.${m.needsSignIn && m.needsSignIn.length ? ` Needs you to sign in again: ${esc(m.needsSignIn.join(', '))}.` : ''}</p></div>` : ''}
    ${m && (m.mail.length || m.calendar.length) && !r ? '<p class="muted">Read a sample shows your 5 newest subject lines and tomorrow’s events. It changes nothing, and they are not saved.</p>' : ''}
    ${r ? `<div class="report"><b>5 newest subjects</b><ul>${r.subjects.map(x => `<li class="info">${esc(x)}</li>`).join('') || '<li class="info">None read</li>'}</ul><b>Tomorrow</b><ul>${r.events.map(e => `<li class="info">${esc(e.start)} ${esc(e.title)}</li>`).join('') || '<li class="info">No events</li>'}</ul>${r.problem ? `<p>${esc(r.problem)}</p>` : ''}</div>` : ''}</div>`;
}

function codexCard() {
  const c = S.probes.codex, list = v => esc(v.join(', ') || 'none');
  return `<div class="conn"><div class="conn-head"><h3>Codex (ChatGPT)</h3>${c ? status(c.installed ? 'good' : 'off', c.installed ? 'Checked' : 'Not installed') : status('todo', 'Not checked')}</div>
    <p>Shows what a ChatGPT plan could use for browsing and mail. It opens nothing.</p>
    <div class="row">${button('codexCheck', 'Check Codex', { off: !S.plans.chatgpt.found })}</div>
    ${c && c.installed ? `<div class="report"><b>Last check, ${when(c.at)}</b><p>Browser: ${list(c.browser)}. Mail: ${list(c.mail)}. Calendar: ${list(c.calendar)}.</p></div>` : ''}</div>`;
}

// ---------- drawing ----------
function render() {
  $('#nav').innerHTML = NAV.map(([title, items]) => `${title ? `<h2>${title}</h2>` : ''}${items.map(([id, label]) => `<button data-go="${id}" ${id === view ? 'aria-current="page"' : ''}><span>${label}</span>${COMING[id] ? '<small>soon</small>' : ''}</button>`).join('')}`).join('');
  const practice = S.settings.mode === 'practice';
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === S.settings.mode)));
  $('#modeNote').innerHTML = practice ? 'Pretend jobs on this computer. <button class="link" data-act="practiceOpen">Open the practice board</button>' : S.settings.paused ? 'All work is paused.' : '';
  const [k, l] = planState();
  $('#planPill').innerHTML = `${esc(S.plans[S.settings.plan].label)} ${status(k, l)}`;
  $('#version').textContent = 'v' + S.version;
  document.body.classList.toggle('practice', practice);
  const main = $('#view'), top = main.scrollTop;
  main.innerHTML = view === 'home' ? home() : view === 'settings' ? settingsView() : view === 'boards' ? boards() : coming(COMING[view]);
  main.scrollTop = top;
  renderChat();
}

function renderChat() {
  $('#chat').hidden = !chatOpen;
  $('#askBtn').setAttribute('aria-expanded', String(chatOpen));
  if (!chatOpen) return;
  const p = S.plans[S.settings.plan];
  $('#chatSub').textContent = p.found ? `On your ${p.label}` : 'Built-in answers only';
  const log = $('#log');
  log.innerHTML = (S.chat.length ? S.chat : [{ role: 'alo', text: 'Hi, I’m Alo. Ask me how this works, or anything about your job search.' }]).map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'alo'}">${esc(m.text)}</div>`).join('') + (found.pending ? `<div class="msg me">${esc(found.pending)}</div>` : '') + (chatBusy ? '<div class="msg alo thinking">Alo is thinking…</div>' : '');
  log.scrollTop = log.scrollHeight;
  $('#chatForm button').disabled = chatBusy;
}

function go(name, to) {
  view = name; render();
  const target = to && document.getElementById(to);
  if (target) target.scrollIntoView({ block: 'start' }); else $('#view').scrollTop = 0;
}

// ---------- actions ----------
async function work(act, fn) {
  if (busy.has(act)) return;
  busy.add(act); render();
  try { await fn(); } catch (e) { toast(e.message); } finally { busy.delete(act); S = await call('state'); render(); }
}
const ACTIONS = {
  chat: () => { chatOpen = !chatOpen; renderChat(); if (chatOpen) $('#chatText').focus(); },
  chatClear: () => call('alo:clear'),
  practiceOpen: () => call('practice:open').catch(e => toast(e.message)),
  openData: () => call('data:open').catch(e => toast(e.message)),
  testPlan: () => work('testPlan', async () => { found.plan = null; try { found.plan = await call('ai:test'); } catch (e) { found.plan = { error: e.message }; } }),
  chromeOpen: () => work('chromeOpen', () => call('chrome:open')),
  chromeList: () => work('chromeList', async () => { found.browsers = null; found.browsers = await call('chrome:list'); }),
  chromePick: el => work('chromePick', () => call('chrome:pick', el.dataset.id, el.dataset.name)),
  chromeTest: () => work('chromeTest', async () => { const r = await call('chrome:test'); toast(r.ok ? 'The Chrome check passed.' : 'The Chrome check did not pass. The details are below it.'); }),
  mailFind: () => work('mailFind', async () => { found.mail = null; await call('mail:find'); }),
  mailRead: () => work('mailRead', async () => { found.mail = await call('mail:read'); }),
  codexCheck: () => work('codexCheck', () => call('codex:check')),
};

document.addEventListener('click', e => {
  const el = e.target.closest('button'); if (!el || el.disabled) return;
  if (el.dataset.go) return go(el.dataset.go, el.dataset.to);
  if (el.dataset.mode) return call('settings:set', 'mode', el.dataset.mode).catch(x => toast(x.message));
  if (el.dataset.link) return call('link:open', el.dataset.link).catch(x => toast(x.message));
  if (el.dataset.act) ACTIONS[el.dataset.act](el);
});
document.addEventListener('change', async e => {
  const key = e.target.dataset.set; if (!key) return;
  const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  if (['plan', 'model'].includes(key)) found.plan = null;
  try { if (key === 'plan') await call('settings:set', 'model', 'best'); S = await call('settings:set', key, value); } catch (x) { toast(x.message); }
  render();
});
$('#chatForm').addEventListener('submit', async e => {
  e.preventDefault();
  const box = $('#chatText'), text = box.value.trim();
  if (!text || chatBusy) return;
  box.value = ''; chatBusy = true; found.pending = text; renderChat();
  try { const r = await call('alo:chat', text); if (r.note) toast(r.note); } catch (x) { toast(x.message); box.value = text; }
  finally { chatBusy = false; found.pending = ''; S = await call('state'); render(); box.focus(); }
});
$('#chatText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#chatForm').requestSubmit(); } });

// A saved change from elsewhere (the tray, a finished job) redraws the page, but never under an open menu.
onState(s => { S = s; if (document.activeElement && document.activeElement.matches('main select')) return; render(); });
call('state').then(s => { S = s; render(); }).catch(e => { $('#view').textContent = e.message; });
