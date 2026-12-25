/* Shared by all screens. All data comes from main.js through window.recruiter; this page can't reach files or the network. */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { call, onState, on } = window.recruiter;
const SCREENS = {}, ACTIONS = {};           // filled by the screens-*.js files
let S, D = null, view = 'home', arg = null; // app state, data of the open screen, which screen
const drafts = {};                          // what is typed but not saved yet, so a redraw never loses it
const local = {};                           // small choices of the page: open tab, filter, last result
const busy = new Set();

// ---------- pieces ----------
const args = a => esc(JSON.stringify(a));
const attr = o => Object.entries(o).filter(([, v]) => v !== undefined && v !== false).map(([k, v]) => `${k}="${esc(v === true ? '' : v)}"`).join(' ');
function btn(label, { act, run, work, go, to, primary, small, off, ask, title, cls = '', a = [], done } = {}) {
  const key = work || run || act, on = busy.has(key + JSON.stringify(a)) || (work && S.working.includes(KIND_OF[work]));
  return `<button class="btn${primary ? ' primary' : ''}${small ? ' small' : ''} ${cls}" ${attr({ 'data-act': act, 'data-run': run, 'data-work': work, 'data-go': go, 'data-to': to, 'data-ask': ask, 'data-done': done, 'data-a': JSON.stringify(a), title, disabled: !!(off || on) })}>${on ? 'Working…' : esc(label)}</button>`;
}
const link = (label, o) => btn(label, { ...o, cls: 'aslink' });
const KIND_OF = { 'career:next': 'interview', 'career:answer': 'interview', 'career:skip': 'interview', 'routes:build': 'routes', 'resume:import': 'resume', 'resume:master': 'resume', 'resume:tailor': 'resume', 'resume:recheck': 'files', 'resume:export': 'files', 'hunt:run': 'hunt', 'job:link': 'hunt', 'inbox:check': 'inbox', 'inbox:paste': 'inbox', 'inbox:draft': 'inbox', 'prep:pack': 'prep', 'coach:analyse': 'review', 'boards:check': 'site', 'boards:write': 'site', 'boards:fill': 'site', 'linkedin:scan': 'site', 'linkedin:fill': 'site', 'linkedin:suggest': 'linkedin' };
const pill = (kind, label) => `<span class="status ${kind}">${esc(label)}</span>`;
const when = iso => (iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const day = iso => (iso ? new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');
const ago = iso => { const d = Math.floor((Date.now() - Date.parse(iso)) / 86400e3); return !iso || Number.isNaN(d) ? 'no date' : d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
const k = n => (n == null ? 'n/a' : n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(Math.round(n)));
const money = n => '$' + Number(n).toLocaleString('en-US');
const pay = p => (p ? `${money(p.low)} to ${money(p.high)} ${p.basis === 'hour' ? 'an hour' : 'a year'}` : '');
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const head = (title, sub, right = '') => `<div class="head"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>${right ? `<div class="row">${right}</div>` : ''}</div>`;
const card = (title, body, { right = '', id = '', cls = '' } = {}) => `<section class="card ${cls}" ${id ? `id="${id}"` : ''}>${title ? `<div class="card-head"><h2>${esc(title)}</h2>${right}</div>` : ''}${body}</section>`;
const empty = (img, title, text, more = '') => `<section class="card empty"><img src="assets/${img}.png" alt=""><div><h2>${esc(title)}</h2><p>${esc(text)}</p>${more ? `<div class="row">${more}</div>` : ''}</div></section>`;
const field = (key, label, value = '', { type = 'text', rows, options, hint, placeholder = '' } = {}) => `<label class="field"><span>${esc(label)}</span>${options ? `<select data-keep="${esc(key)}">${options.map(o => { const [v, l] = [].concat(o); return `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(l ?? v)}</option>`; }).join('')}</select>` : rows ? `<textarea data-keep="${esc(key)}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>` : `<input data-keep="${esc(key)}" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}">`}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
const choice = (key, options, value) => `<div class="tabs" role="group">${options.map(([v, l, n]) => `<button data-act="local" data-a="${args([key, v])}" aria-pressed="${v === value}">${esc(l)}${n ? ` <i>${n}</i>` : ''}</button>`).join('')}</div>`;
const list = a => (a.length ? `<ul class="plain">${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
const val = key => { const el = document.querySelector(`[data-keep="${CSS.escape(key)}"]`); return el ? el.value : drafts[key] ?? ''; };
const vals = (prefix, keys) => Object.fromEntries(keys.map(x => [x, val(prefix + x)]));
const forget = prefix => { for (const x of Object.keys(drafts)) if (x.startsWith(prefix)) delete drafts[x]; };

let toastTimer;
function toast(msg, bad = false) { clearTimeout(toastTimer); const t = $('#toast'); t.textContent = msg; t.classList.toggle('bad', bad); t.hidden = false; toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 9000 : 5000); }

// ---------- dialogs ----------
function confirmBox(text, yes = 'Yes, do it') { return new Promise(done => { const d = $('#dlg'); d.innerHTML = `<form method="dialog"><p class="big">${esc(text)}</p><div class="row end"><button class="btn" value="no">Cancel</button><button class="btn primary" value="yes">${esc(yes)}</button></div></form>`; d.onclose = () => done(d.returnValue === 'yes'); d.returnValue = 'no'; d.showModal(); }); }
// fields: [key, label, value, options for field()]. ok(values) may throw; its message is shown in the dialog.
function formBox({ title, text = '', fields, yes = 'Save', ok }) {
  const d = $('#dlg'), pre = 'dlg.'; forget(pre);
  d.innerHTML = `<form><h2>${esc(title)}</h2>${text ? `<p class="muted">${esc(text)}</p>` : ''}<div class="fields one">${fields.map(([key, label, value, o]) => field(pre + key, label, value ?? '', o)).join('')}</div><p class="error" role="alert"></p><div class="row end"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">${esc(yes)}</button></div></form>`;
  const form = d.querySelector('form'), shut = () => { d.close(); forget(pre); }; d.onclose = null; d.querySelector('[data-close]').onclick = shut;
  form.onsubmit = async e => { e.preventDefault(); const b = form.querySelector('.primary'); b.disabled = true; try { await ok(vals(pre, fields.map(f => f[0]))); shut(); await refresh(); } catch (x) { d.querySelector('.error').textContent = x.message; } finally { b.disabled = false; } };
  d.showModal(); d.querySelector('input,textarea,select')?.focus();
}

// ---------- drawing ----------
const parent = v => SCREENS[v]?.under || v;
let lastHtml = '', loading = 0;
function draw() {
  const main = $('#view'), screen = SCREENS[view]; let html;
  try { html = D === null && screen.load !== false ? '<p class="muted">Loading…</p>' : screen.draw(D); } catch (e) { console.error(e); html = `<p>This screen could not be drawn: ${esc(e.message)}</p>`; }
  if (html === lastHtml) return; const top = main.scrollTop, on = document.activeElement?.closest?.('main') ? document.activeElement : null, key = on?.dataset?.keep, act = on && !key ? on.getAttribute('data-act') + '|' + on.getAttribute('data-run') + '|' + on.getAttribute('data-a') : null, sel = key && 'selectionStart' in on && on.type !== 'number' && on.type !== 'date' ? [on.selectionStart, on.selectionEnd] : null, open = new Set([...main.querySelectorAll('details[open]')].map(d => d.dataset.id));
  main.innerHTML = lastHtml = html; main.scrollTop = top; lastHtml = html;
  for (const el of main.querySelectorAll('[data-keep]')) if (Object.hasOwn(drafts, el.dataset.keep)) el.value = drafts[el.dataset.keep];
  for (const d of main.querySelectorAll('details')) if (open.has(d.dataset.id)) d.open = true;
  const again = key ? main.querySelector(`[data-keep="${CSS.escape(key)}"]`) : act ? [...main.querySelectorAll('button')].find(b => b.getAttribute('data-act') + '|' + b.getAttribute('data-run') + '|' + b.getAttribute('data-a') === act) : null; if (again) { again.focus({ preventScroll: true }); if (sel) try { again.setSelectionRange(...sel); } catch { /* not a text box */ } }
  screen.after?.(D);
}
async function refresh() {
  const n = ++loading, at = view, a = arg; if (SCREENS[at].load === false) { D = {}; draw(); chrome(); return; }
  try { const d = await call('screen', SCREENS[at].load || at, a); if (n !== loading || at !== view || a !== arg) return; D = d; } catch (e) { if (n !== loading) return; if (SCREENS[at].under) { toast(e.message, true); return go(SCREENS[at].under); } toast(e.message, true); }
  draw(); chrome();
}
function go(name, to = null, spot) {
  if (!SCREENS[name]) return; SCREENS[view]?.leave?.(); view = name; arg = to; D = null; lastHtml = ''; chrome(); draw(); $('#view').scrollTop = 0;
  refresh().then(() => { if (spot) document.getElementById(spot)?.scrollIntoView({ block: 'start' }); });
}

// Runs something that takes time. A button never stays stuck, and every failure is shown.
async function run(key, fn, done) {
  if (busy.has(key)) return undefined; busy.add(key); draw();
  try { const r = await fn(); if (done) toast(done); return r === undefined ? true : r; } catch (e) { toast(e.message, true); return undefined; } finally { busy.delete(key); S = await call('state'); await refresh(); }
}
const doit = (name, ...a) => call('do', name, ...a);
const work = (name, ...a) => run(name + JSON.stringify(a), () => call('work', name, ...a));

// ---------- voice ----------
let voices = []; const loadVoices = () => { voices = speechSynthesis.getVoices(); }; loadVoices(); speechSynthesis.onvoiceschanged = loadVoices;
function speak(text, { voice = S.settings.voiceName, volume = S.settings.voiceVolume } = {}) { return new Promise(done => { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = voices.find(v => v.name === voice) || voices.find(v => /en-US/i.test(v.lang)) || null; u.volume = volume / 100; u.onend = u.onerror = () => done(); speechSynthesis.speak(u); setTimeout(done, 60000); }); }
function chime(volume = S.settings.voiceVolume) { const c = new AudioContext(), t = c.currentTime; [[659, 0], [880, 0.14]].forEach(([f, at]) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.18 * volume / 100 + 0.0002, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.45); o.connect(g).connect(c.destination); o.start(t + at); o.stop(t + at + 0.5); }); setTimeout(() => c.close(), 900); }

// The microphone button next to an answer box: press, talk, press again.
let ear = null, earKey = '';
const micBtn = key => `<button class="btn mic${earKey === key ? ' on' : ''}" data-act="mic" data-a="${args([key])}" aria-pressed="${earKey === key}">${earKey === key ? 'Stop' : busy.has('hearing') ? 'Writing…' : 'Speak'}</button>`;
ACTIONS.mic = async (_el, key) => {
  if (ear) return ear.stop(); if (busy.has('hearing')) return undefined;
  if (!S.speech.ready) { toast('Set up speech first. It is under Settings, Voice and speech.', true); return undefined; }
  try { call('speech:warm'); const stream = await myVoice(); speechSynthesis.cancel(); earKey = key; ear = new Ear({ stream, onPiece: async w => { ear = null; earKey = ''; if (!w) { toast('I heard nothing. Check your microphone.', true); return draw(); } busy.add('hearing'); draw(); try { const t = await call('speech:text', w); if (!t) toast('I could not make out any words.', true); else { const was = val(key).trim(); drafts[key] = was ? was + ' ' + t : t; } } catch (e) { toast(e.message, true); } finally { busy.delete('hearing'); lastHtml = ''; draw(); } }, onLevel: l => document.querySelector('.mic.on')?.style.setProperty('--level', l.toFixed(2)) }); lastHtml = ''; draw(); } catch (e) { ear = null; earKey = ''; toast(/denied|NotAllowed/i.test(e.name + e.message) ? 'The microphone is blocked. Allow it in your computer’s privacy settings.' : e.message, true); }
  return undefined;
};
