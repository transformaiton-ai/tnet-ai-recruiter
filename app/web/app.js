/* Puts the screens together: navigation, clicks, typing, chat, and news from the main program. */
const NAV = [
  ['', [['home', 'Home']]],
  ['Get ready', [['profile', 'Career profile'], ['resume', 'Resume Studio'], ['linkedin', 'LinkedIn page'], ['boards', 'Boards']]],
  ['Find and apply', [['hunt', 'Job hunt'], ['applications', 'Applications'], ['answers', 'Answers']]],
  ['Land the job', [['inbox', 'Inbox'], ['calendar', 'Calendar'], ['prep', 'Interview prep'], ['dashboard', 'Dashboard']]],
  ['', [['settings', 'Settings']]],
];
let chatOpen = false, chatBusy = false, chatPending = '';
const WORK_NAMES = { hunt: 'Hunting for jobs', apply: 'On an application', resume: 'Writing a resume', interview: 'Thinking of the next question', routes: 'Working out career routes', inbox: 'Reading mail', prep: 'Preparing your interview', chat: '', site: 'On a job site', calendar: 'Updating the calendar', 'plan test': 'Testing your plan', 'check mail': 'Looking for your mailbox', download: 'Downloading speech', offer: 'Writing an email', files: 'Making the files', send: 'Sending the application', show: 'Opening the form', letter: 'Writing a cover letter', 'send mail': 'Saving your reply', mock: 'Reading your answer', review: 'Going over the interview', follow: 'Writing follow-ups', linkedin: 'Looking at your LinkedIn page', 'chrome test': 'Looking for your Chrome' };

function chrome() {
  const at = parent(view), html = NAV.map(([title, items]) => `${title ? `<h2>${title}</h2>` : ''}${items.map(([id, label]) => `<button data-go="${id}" ${id === at ? 'aria-current="page"' : ''}><span>${label}</span>${S.badges[id] ? `<small class="badge">${S.badges[id]}</small>` : ''}</button>`).join('')}`).join('');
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
on('say', async m => { if (ear || view === 'mock') return; if (m.chime) { chime(m.volume); await new Promise(r => setTimeout(r, 650)); } speak(m.text, m); });
call('state').then(s => { S = s; go('home'); }).catch(e => { $('#view').textContent = e.message; });
