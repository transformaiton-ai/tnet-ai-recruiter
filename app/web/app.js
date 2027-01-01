/* Puts the screens together: navigation, clicks, typing, chat, and news from the main program. */
// Plain line drawings, 24 by 24.
const ICON = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c.8-3.6 3.8-5.5 7.5-5.500s6.7 1.9 7.5 5.5', resume: 'M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v4h4M9 12h6M9 16h6', linkedin: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 11v5M8 8v.01M12 16v-5M12 13a2 2 0 0 1 4 0v3', boards: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  hunt: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.300L20 20', applications: 'M20 4L10 14M20 4l-6 16-4-6-6-4z', monitor: 'M4 5h16v11H4zM9 20h6M12 16v4M7.500 11.500l2.500-2.500 2.500 2.500 4-4', log: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', answers: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 9h8M8 12h5', inbox: 'M4 6h16v12H4zM4 7l8 6 8-6', calendar: 'M5 6h14v14H5zM5 10h14M9 3.500V7M15 3.500V7', prep: 'M12 15a3 3 0 0 0 3-3V7a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zM6 12a6 6 0 0 0 12 0M12 18v3', dashboard: 'M5 20v-7M10 20V9M15 20v-9M20 20V5', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
};
const icon = id => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[id]}"/></svg>`;
const NAV = [
  ['', [['home', 'Home']]],
  ['Get ready', [['profile', 'Career profile'], ['resume', 'Resume Studio'], ['linkedin', 'LinkedIn page'], ['boards', 'Boards']]],
  ['Find and apply', [['hunt', 'Job hunt'], ['monitor', 'Monitor'], ['applications', 'Applications'], ['log', 'Application log'], ['answers', 'Answers']]],
  ['Land the job', [['inbox', 'Inbox'], ['calendar', 'Calendar'], ['prep', 'Interview prep'], ['dashboard', 'Dashboard']]],
  ['', [['settings', 'Settings']]],
];
let chatOpen = false, chatBusy = false, chatPending = '';
const WORK_NAMES = { hunt: 'Hunting for jobs', apply: 'On an application', resume: 'Writing a resume', interview: 'Thinking of the next question', routes: 'Working out career routes', inbox: 'Reading mail', prep: 'Preparing your interview', chat: '', site: 'On a website', calendar: 'Updating the calendar', 'plan test': 'Testing your plan', 'check mail': 'Looking for your mailbox', download: 'Downloading speech', 'voice download': 'Downloading the voices', offer: 'Writing an email', files: 'Making the files', send: 'Sending the application', show: 'Opening the form', letter: 'Writing a cover letter', 'send mail': 'Working off your mail', mock: 'Reading your answer', review: 'Going over the interview', follow: 'Writing follow-ups', morning: 'Looking at your day', linkedin: 'Looking at your LinkedIn page', 'chrome test': 'Looking for your Chrome' };

function chrome() {
  const at = parent(view), html = NAV.map(([title, items]) => `${title ? `<h2>${title}</h2>` : ''}${items.map(([id, label]) => `<button data-go="${id}" ${id === at ? 'aria-current="page"' : ''}>${icon(id)}<span>${label}</span>${S.badges[id] ? `<small class="badge">${S.badges[id]}</small>` : ''}</button>`).join('')}`).join('');
  if ($('#nav').dataset.html !== html) { const had = document.activeElement?.closest?.('#nav') && document.activeElement.dataset.go; $('#nav').innerHTML = html; $('#nav').dataset.html = html; if (had) document.querySelector(`#nav [data-go="${had}"]`)?.focus(); }
  const practice = S.settings.mode === 'practice', now = S.importing ? ['Reading your resume'] : S.working.map(w => WORK_NAMES[w] ?? w).filter(Boolean), batch = S.status.batch;
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === S.settings.mode)));
  $('#modeNote').innerHTML = S.settings.paused ? '<b>All work is paused.</b> <button class="link" data-act="resumeWork">Resume</button>' : practice ? 'Pretend jobs and mail. Nothing real is sent.' : '';
  $('#workNote').textContent = batch?.listed && !S.importing ? `Applying: ${batch.total - batch.going} of ${batch.total} done` : now.length ? now[0] + '…' : ''; const [kind, label] = planState();
  $('#planPill').innerHTML = `${esc(S.plans[S.settings.plan].label)} ${pill(kind, label)}`; $('#version').textContent = 'v' + S.version; document.body.classList.toggle('practice', practice);
  renderChat();
}
function renderChat() {
  $('#chat').hidden = !chatOpen; $('#askBtn').setAttribute('aria-expanded', String(chatOpen)); if (!chatOpen) return;
  const p = S.plans[S.settings.plan]; $('#chatSub').textContent = p.found ? `On your ${p.label}` : 'Built-in answers only';
  const log = $('#log'), html = (S.chat.length ? S.chat : [{ role: 'alo', text: 'Hi, I’m Alo. Ask me how this works, or anything about your job search.' }]).map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'alo'}">${esc(m.text)}</div>`).join('') + (chatPending ? `<div class="msg me">${esc(chatPending)}</div>` : '') + (chatBusy ? '<div class="msg alo thinking">Alo is thinking…</div>' : '');
  if (log.dataset.html !== html) { log.innerHTML = html; log.dataset.html = html; log.scrollTop = log.scrollHeight; } $('#chatForm button').disabled = chatBusy;
}
Object.assign(ACTIONS, {
  local: (_e, key, value) => { local[key] = value === undefined ? !local[key] : value; draw(); }, resumeWork: () => call('settings:set', 'paused', false),
  chat: () => { chatOpen = !chatOpen; renderChat(); if (chatOpen) $('#chatText').focus(); }, chatClear: () => call('alo:clear'),
});

document.addEventListener('click', async e => {
  const el = e.target.closest('button'); if (!el || el.disabled) return; const d = el.dataset, a = d.a ? JSON.parse(d.a) : [];
  if (d.mode) { if (d.mode === S.settings.mode) return; if (busy.size || S.working.length) return toast('Wait until the current work is done, then switch.', true); try { S = await call('settings:set', 'mode', d.mode); for (const x of Object.keys(drafts)) delete drafts[x]; for (const x of Object.keys(local)) delete local[x]; go('home'); } catch (x) { toast(x.message, true); } return; }
  if (d.go) return go(d.go, a[0] ?? null, d.to); if (!d.act && !d.run && !d.work) return;
  if (d.ask && !await confirmBox(d.ask)) return;
  if (d.run) return run(d.run + JSON.stringify(a), () => doit(d.run, ...a), d.done);
  if (d.work) { const r = await work(d.work, ...a); if (r !== undefined) { if (d.done) toast(d.done); if (d.work === 'resume:master') go('resume', r.id); } return; }
  ACTIONS[d.act]?.(el, ...a);
});
document.addEventListener('input', e => { const key = e.target.dataset?.keep; if (!key) return; drafts[key] = e.target.value; if ('live' in e.target.dataset) draw(); });
document.addEventListener('change', async e => {
  const el = e.target, d = el.dataset; if (d.act && el.tagName !== 'BUTTON') return ACTIONS[d.act]?.(el, ...(d.a ? JSON.parse(d.a) : [])); const key = d.set; if (!key) return;
  const value = el.type === 'checkbox' ? el.checked : typeof S.settings[key] === 'number' ? Number(el.value) : el.value; if (['plan', 'model'].includes(key)) local.plan = null;
  try { if (key === 'plan') { await call('settings:set', 'model', 'best'); await call('settings:set', 'lightModel', 'same'); } S = await call('settings:set', key, value); } catch (x) { toast(x.message, true); lastHtml = ''; } refresh();
});
$('#chatForm').addEventListener('submit', async e => {
  e.preventDefault(); const box = $('#chatText'), text = box.value.trim(); if (!text || chatBusy) return; box.value = ''; chatBusy = true; chatPending = text; renderChat();
  try { const r = await call('alo:chat', text); if (r.note) toast(r.note); } catch (x) { toast(x.message, true); box.value = text; } finally { chatBusy = false; chatPending = ''; S = await call('state'); chrome(); box.focus(); }
});
$('#chatText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#chatForm').requestSubmit(); } });

// News from the main program redraws the screen, but never under an open menu or while a word is composed.
let composing = false; document.addEventListener('compositionstart', () => { composing = true; }); document.addEventListener('compositionend', () => { composing = false; });
onState(s => { S = s; if (composing || document.activeElement?.matches?.('main select')) return chrome(); refresh(); });
on('go', (screen, a) => { if ($('#dlg').open) $('#dlg').close(); go(screen, a ?? null); });
on('say', async m => { if (ear || view === 'mock' || view === 'tryout') return; if (m.chime) { chime(m.volume); await new Promise(r => setTimeout(r, 650)); } speak(m.text, m); });
call('state').then(s => { S = s; go('home'); }).catch(e => { $('#view').textContent = e.message; });
