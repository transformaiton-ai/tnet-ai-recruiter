/* Monitor: what Alo works on right now and what he waits for. Log: everything that was sent, with the last page. */
const waited = iso => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'a moment' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : plural(Math.round(m / 1440), 'day'); };
const clockAt = iso => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const place = p => (p.chrome ? 'Your Chrome' : 'Alo’s window');
const stepLines = l => (l.length ? `<ul class="log-list steps-now">${l.slice(0, 6).map(s => `<li><time>${clockAt(s.at)}</time>${esc(s.text)}</li>`).join('')}</ul>` : '');
function watchCard(w, d) {
  const it = w.must.length > 1 ? 'them' : 'it', there = (label = 'Take me there') => btn(label, { act: 'showApp', a: [w.id], primary: true }), alo = (label, primary) => btn(label, { work: 'apply:submit', a: [w.id], primary, title: 'Alo presses Submit now' }), mine = btn('I submitted it', { run: 'apply:mark', a: [w.id] });
  const buttons = { submit: there() + alo('You click Submit'), steps: there() + alo(`I did ${it}, you click Submit`), yours: there() + mine, sign_in: there() + btn('I’m signed in', { run: 'apply:signedIn', a: [w.id], done: 'Alo goes on, also with your other applications there.' }), robot: there() + btn('Done, go on', { work: 'apply:prepare', a: [w.id] }), look: there() + btn('Done, go on', { work: 'apply:prepare', a: [w.id] }) + mine, unclear: btn('It went through', { run: 'apply:mark', a: [w.id], primary: true }) + btn('Open the job page', { act: 'jobPage', a: [w.jobId] }) + btn('It did not, try again', { run: 'apply:again', a: [w.id] }), answer: '' }[w.why];
  return `<section class="card watch" id="w-${w.id}"><div class="watch-head"><b class="wait-tag">${esc(w.head)}</b><span class="muted">for ${esc(waited(w.since))}</span></div>
    <h2>${link(`${w.title}, ${w.company}`, { act: 'open', a: ['application', w.id] })}</h2><p class="muted">${esc([w.site, w.open ? place(w) : 'page closed'].filter(Boolean).join(' · '))}${w.tab ? ` · tab “● ${esc(w.tab)}”` : ''}</p>
    <p class="gap-s">${esc(w.text)}</p>${w.must.length ? list(w.must) : ''}${w.why === 'answer' ? d.questions.filter(q => q.application_id === w.id).map(questionCard).join('') : ''}
    ${w.open || ['answer', 'unclear'].includes(w.why) ? '' : '<p class="muted">Its page was closed. Alo opens and fills it again first, which takes a minute or two.</p>'}
    <div class="row">${buttons}<span class="grow"></span>${btn('Skip this job', { run: 'apply:skip', a: [w.id], small: true })}</div></section>`;
}
SCREENS.monitor = { draw(d) {
  const you = d.waits, now = d.now, other = S.working.map(w => [w, WORK_NAMES[w] ?? w]).filter(([w, t]) => t && !['apply', 'send', 'show'].includes(w)), c = S.chrome, idle = !now.length && !other.length && !d.others.length;
  const tile = (n, t, s) => `<div><span>${t}</span><b>${n}</b><small>${esc(s)}</small></div>`;
  return head('Monitor', 'Every page Alo has open, what he is doing there, and what he waits for.', btn('Log of everything sent', { go: 'log' })) + (c.held ? heldBox() : '') +
    `<div class="glance still">${tile(you.length, 'Waiting for you', you.length ? 'see below' : 'nothing right now')}${tile(now.length + other.length, 'Working on', now[0]?.company || other[0]?.[1] || 'nothing right now')}${tile(d.line.length, 'In line', d.line.length ? 'one after the other' : 'empty')}${tile(d.tabs, 'Pages open', d.tabs ? [d.chrome && `${d.chrome} in your Chrome`, d.tabs - d.chrome && `${d.tabs - d.chrome} in Alo’s window`].filter(Boolean).join(', ') : 'all closed')}</div>` +
    you.map(w => watchCard(w, d)).join('') +
    card('Working on now', now.map(a => `<div class="line top"><span class="pulse" aria-hidden="true"></span><div><b>${link(`${a.title}, ${a.company}`, { act: 'open', a: ['application', a.id] })}</b><span>${esc([a.site, a.open ? place(a) : ''].filter(Boolean).join(' · '))}</span><p class="now-text">${esc(a.progress || a.label)}${a.doing ? `. ${esc(a.doing)}` : ''}</p>${stepLines(a.steps)}</div>${statePill(a)}</div>`).join('') +
      d.others.map(o => `<div class="line top"><span class="${Date.now() - Date.parse(o.at) < 20000 ? 'pulse' : 'dot'}" aria-hidden="true"></span><div><b>${esc(o.title)}</b><span>${esc([o.host, place(o)].filter(Boolean).join(' · '))}</span><p class="now-text">${esc(o.doing)}</p>${stepLines(o.steps)}</div><span class="tools">${btn('Take me there', { act: 'showPage', a: [o.id], small: true })}${btn('Close it', { run: 'monitor:close', a: [o.id], small: true })}</span></div>`).join('') +
      other.map(([, t]) => `<div class="line"><span class="pulse" aria-hidden="true"></span><div><b>${esc(t)}</b></div></div>`).join('') + (idle ? `<p class="muted">${S.settings.paused ? 'All work is paused.' : 'Nothing right now. When Alo opens a page, you see it here.'}</p>` : '')) +
    (d.line.length ? card(`In line (${d.line.length})`, d.line.map(a => `<div class="line"><div><b>${link(`${a.title}, ${a.company}`, { act: 'open', a: ['application', a.id] })}</b><span>${esc(a.site)} · ${esc(a.why)}</span></div><span class="tools">${btn('Save for later', { run: 'apply:later', a: [a.id], small: true })}</span></div>`).join('')) : '') +
    (d.past.length ? card('Pages he closed', d.past.map(p => `<div class="line"><div><b>${p.appId ? link(p.title, { act: 'open', a: ['application', p.appId] }) : esc(p.title)}</b><span>${esc(p.site || '')}</span></div><span class="muted">${clockAt(p.closed)}</span>${p.label ? pill(STATE_KIND[p.state] || 'off', p.label) : ''}</div>`).join('')) : '');
}, after() { if (arg && $('#w-' + CSS.escape(arg)) && local.sawWait !== arg) { local.sawWait = arg; $('#w-' + CSS.escape(arg)).scrollIntoView({ block: 'center' }); } } };

// ---------- the log ----------
const shots = new Map();   // pictures that were already looked at
const SPANS = [['today', 'Today'], ['week', 'Last 7 days'], ['month', 'Last 30 days'], ['all', 'All']];
const dayBack = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
const dayName = k => { const t = new Date(k + 'T12:00'); return k === dayBack(0) ? 'Today' : k === dayBack(1) ? 'Yesterday' : t.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', ...(t.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
SCREENS.log = { draw(d) {
  const tab = local.log === 'open' ? 'open' : 'sent', span = drafts['log.day'] ? 'day' : local.span || 'all', q = (drafts['log.find'] || '').toLowerCase(), from = { today: dayBack(0), week: dayBack(6), month: dayBack(29), all: '' }[span];
  const fits = a => (span === 'day' ? a.day === drafts['log.day'] : a.day >= from) && (!q || `${a.title} ${a.company} ${a.source || ''}`.toLowerCase().includes(q)), sent = d.list.filter(fits), open = d.open.filter(fits), l = tab === 'open' ? open : sent, days = [...new Set(l.map(a => a.day))];
  const row = a => `<div class="line logrow">${tab === 'sent' ? (a.picture ? `<button class="thumb" data-act="shotOpen" data-a="${args([a.id])}" data-shot="${a.id}" aria-label="See the last page of ${esc(a.company)}"></button>` : '<span class="thumb none">No picture</span>') : ''}<div><b>${link(a.title, { act: 'open', a: ['application', a.id] })}</b><span>${esc([a.company, a.source].filter(Boolean).join(' · '))}</span>${tab === 'open' ? `<span class="wait-text">${esc(a.why)}</span>` : `<span>${esc(`${clockAt(a.at)}, ${a.by === 'you' ? 'you pressed Submit' : a.auto ? 'Alo pressed Submit' : 'Alo pressed Submit after your OK'}`)}${a.confirmation ? `. ${esc(a.confirmation)}` : ''}</span>${a.picture && !a.proof ? '<span>The picture shows the filled form. The last page was not seen.</span>' : ''}`}</div>${statePill(a)}</div>`;
  return head('Application log', 'Every application that went out, with a picture of the last page.', btn('Monitor', { go: 'monitor' }) + (d.list.length ? btn('Save as a table', { act: 'logOut' }) : '')) +
    choice('log', [['sent', 'Sent', sent.length], ['open', 'Not finished', open.length]], tab) +
    card('', `<div class="row first">${SPANS.map(([v, t]) => `<button class="btn small ${span === v ? 'on' : ''}" data-act="span" data-a="${args([v])}" aria-pressed="${span === v}">${t}</button>`).join('')}<label class="inline daypick">On one day <input type="date" data-keep="log.day" data-live max="${dayBack(0)}" value="${esc(drafts['log.day'] || '')}"></label><input data-keep="log.find" data-live placeholder="Find a job or company" aria-label="Find a job or company"></div>`) +
    (l.length ? days.map(k => { const of = l.filter(a => a.day === k); return card(`${dayName(k)} (${of.length})`, of.map(row).join('')); }).join('') : empty('mascot-19-jetpack-flying', tab === 'open' ? 'Nothing left over' : 'Nothing sent here', tab === 'open' ? 'Every application from this time went out or was skipped.' : d.list.length ? 'No application went out in this time. Choose another day, or All.' : 'Once Alo sends an application, you find it here with the page that says it arrived.'));
}, async after() {
  // The pictures come after the list, one by one, so the list itself is there at once.
  for (const el of document.querySelectorAll('[data-shot]')) { const id = el.dataset.shot; if (!shots.has(id)) { try { shots.set(id, (await call('screen', 'shot', id)).image); } catch { shots.set(id, null); } } if (!el.isConnected) return; const src = shots.get(id); if (src && !el.firstChild) { const i = new Image(); i.alt = ''; i.src = src; el.append(i); } }
} };

Object.assign(ACTIONS, {
  showApp: (_e, id) => work('apply:show', id).then(r => { if (!r) return; if (r.sent) return toast('It is sent already.'); if (!r.front) toast(r.tab ? `It is open in your Chrome. Look for the tab “● ${r.tab}”.` : 'The page is open.'); }),
  showPage: (_e, id) => work('monitor:show', id).then(r => r && !r.front && toast(r.tab ? `Look for the tab “● ${r.tab}” in your Chrome.` : 'The page is open.')),
  jobPage: (_e, jobId) => call('link:job', jobId).catch(e => toast(e.message, true)),
  span: (_e, v) => { local.span = v; delete drafts['log.day']; lastHtml = ''; draw(); },
  shotOpen: async (_e, id) => { const r = await call('screen', 'shot', id), d = $('#dlg'); d.innerHTML = `<form method="dialog" class="wide-dlg"><div class="card-head"><h2>${esc(r.title)}</h2><button class="btn">Close</button></div>${r.image ? `<img src="${r.image}" alt="The last page Alo saw">` : '<p>There is no picture.</p>'}</form>`; d.onclose = null; d.showModal(); },
  logOut: () => call('file:log').then(ok => ok && toast('Saved.')).catch(e => toast(e.message, true)),
});
