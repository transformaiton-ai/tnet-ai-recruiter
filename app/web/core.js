/* Shared by all screens. All data comes from main.js through window.recruiter; this page can't reach files or the network. */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { onState, on } = window.recruiter;
// A failure keeps its kind, so the page can answer "that needs a bigger plan" with the plans, not with a red line.
const call = async (name, ...a) => { const r = await window.recruiter.ask(name, ...a); if (!r.ok) throw Object.assign(new Error(r.error), { kind: r.kind }); return r.value; };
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
const KIND_OF = { 'career:next': 'interview', 'career:answer': 'interview', 'career:skip': 'interview', 'routes:build': 'routes', 'resume:import': 'resume', 'resume:master': 'resume', 'resume:tailor': 'resume', 'resume:recheck': 'files', 'resume:rank': 'resume', 'resume:rankApply': 'resume', 'resume:rankAnswer': 'resume', 'resume:export': 'files', 'hunt:run': 'hunt', 'job:link': 'hunt', 'inbox:check': 'inbox', 'inbox:paste': 'inbox', 'inbox:draft': 'inbox', 'inbox:job': 'inbox', 'prep:pack': 'prep', 'coach:analyse': 'review', 'boards:check': 'site', 'boards:write': 'site', 'boards:fill': 'site', 'linkedin:scan': 'site', 'linkedin:save': 'site', 'linkedin:suggest': 'linkedin', 'linkedin:again': 'linkedin', 'linkedin:import': 'resume' };
const pill = (kind, label) => `<span class="status ${kind}">${esc(label)}</span>`;
const when = iso => (iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const day = iso => (iso ? new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');
const ago = iso => { const d = Math.floor((Date.now() - Date.parse(iso)) / 86400e3); return !iso || Number.isNaN(d) ? 'no date' : d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
const k = n => (n == null ? 'n/a' : n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(Math.round(n)));
const money = n => '$' + Number(n).toLocaleString('en-US');
const pay = p => (p ? `${money(p.low)} to ${money(p.high)} ${p.basis === 'hour' ? 'an hour' : 'a year'}` : '');
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const head = (title, sub, right = '') => `<div class="head"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>${right ? `<div class="row">${right}</div>` : ''}</div>${how(view)}`; // help.js
const card = (title, body, { right = '', id = '', cls = '' } = {}) => `<section class="card ${cls}" ${id ? `id="${id}"` : ''}>${title ? `<div class="card-head"><h2>${esc(title)}</h2>${right}</div>${tipOf(title)}` : ''}${body}</section>`;
const empty = (img, title, text, more = '') => `<section class="card empty"><img src="assets/${img}.png" alt=""><div><h2>${esc(title)}</h2><p>${esc(text)}</p>${more ? `<div class="row">${more}</div>` : ''}</div></section>`;
const field = (key, label, value = '', { type = 'text', rows, options, hint, placeholder = '' } = {}) => `<label class="field"><span>${esc(label)}</span>${options ? `<select data-keep="${esc(key)}">${options.map(o => { const [v, l] = [].concat(o); return `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(l ?? v)}</option>`; }).join('')}</select>` : rows ? `<textarea data-keep="${esc(key)}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>` : `<input data-keep="${esc(key)}" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}">`}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
const choice = (key, options, value) => `<div class="tabs" role="group">${options.map(([v, l, n]) => `<button data-act="local" data-a="${args([key, v])}" aria-pressed="${v === value}">${esc(l)}${n ? ` <i>${n}</i>` : ''}</button>`).join('')}</div>`;
// One choice of a few, side by side. o: [value, label, off]
const seg = (label, options, value, act, a = []) => `<div class="seg" role="group" aria-label="${esc(label)}">${options.map(([v, l, off]) => `<button data-act="${act}" data-a="${args([...a, v])}" aria-pressed="${v === value}" ${off ? 'disabled' : ''}>${esc(l)}</button>`).join('')}</div>`;
// A ring that fills up to n of 100.
const ring = (n, cls = '') => `<div class="ring ${cls || (n >= 85 ? 'high' : n >= 60 ? 'mid' : 'low')}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="track" cx="50" cy="50" r="43"/><circle class="fill" cx="50" cy="50" r="43" pathLength="100" stroke-dasharray="${Math.max(0, Math.min(100, n))} 100" transform="rotate(-90 50 50)"/></svg><div><b>${n}</b><span>of 100</span></div></div>`;
// A mailbox or calendar the way its owner knows it.
const boxName = x => (x.address ? `${x.address} (${x.kind || x.label})` : x.label || x.server);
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

// ---------- plans: the day's number is used, or something needs a paid plan ----------
const aDay = t => (t.perDay === Infinity ? 'No daily limit' : `${t.perDay} applications a day`);
const planTiles = (now, hot) => `<div class="tiers">${S.tier.tiers.map(x => `<div class="tier ${x.id === now ? 'on' : ''} ${x.id === hot ? 'hot' : ''}">${x.id === hot ? '<span class="flag">Next step</span>' : ''}<b>${esc(x.label)}</b><span class="big">${x.perDay === Infinity ? 'No limit' : x.perDay}</span><span>${x.perDay === Infinity ? 'apply all day' : 'applications a day'}</span><span class="price">${esc(x.price || '$0')}</span><small>${x.coach ? 'With the live teleprompter' : 'Everything but the teleprompter'}</small>${x.id === now ? pill('good', 'Your plan') : ''}</div>`).join('')}</div>`;
function upgradeBox(kind = 'allowance', text = '') {
  const t = S.tier, next = t.next, d = $('#dlg'), coach = kind === 'coach', full = t.left <= 0;
  d.innerHTML = `<form class="wide-plans"><h2>${coach ? 'The teleprompter comes with a paid plan' : full ? `Today’s ${t.perDay} applications are used` : 'Let Alo apply to more jobs'}</h2>
    <p>${coach ? 'It listens to the live interview and shows you what to say, from your own facts. Every paid plan has it. Prep packs, practice interviews and notes are free.' : full ? `The next ${t.perDay} open <b>${esc(t.opensText)}</b>. Wait until then, or go on now with a bigger plan.` : esc(text || 'Each plan opens more applications in every 24 hours.')}</p>${planTiles(t.id, next?.id)}
    <p class="muted">Only applying by himself${coach ? ' and the teleprompter' : ''} depends on the plan. Searching, favorites, resumes, replies and interview prep stay on, always.</p>
    <div class="row">${next ? '<button type="button" class="btn primary" data-shop>See the plans in the shop</button>' : ''}<button type="button" class="btn" data-close>${full && !coach ? 'I’ll wait' : 'Not now'}</button></div>
    <div class="codebox"><label class="field"><span>You have a code already?</span><input name="code" placeholder="TNET-…" autocomplete="off"></label><button class="btn">Use this code</button></div><p class="error" role="alert"></p></form>`;
  const f = d.querySelector('form'); d.onclose = null; f.querySelector('[data-close]').onclick = () => d.close(); f.querySelector('[data-shop]')?.addEventListener('click', () => openShop());
  f.onsubmit = async e => { e.preventDefault(); try { await useCode(f.code.value); d.close(); } catch (x) { f.querySelector('.error').textContent = x.message; } };
  if (d.open) d.close(); d.showModal();
}
const openShop = () => call('plan:shop').then(() => toast('The shop opens in your browser. After you pay you get a code: paste it here.')).catch(e => toast(e.message, true));
async function useCode(code) { if (!String(code).trim()) throw new Error('Paste your code first.'); const p = await call('plan:use', code); toast(`${p.label} is on: ${aDay(p).toLowerCase()}.`); S = await call('state'); await refresh(); return p; }
Object.assign(ACTIONS, { upgrade: (_e, kind) => upgradeBox(kind), shop: () => openShop() });
// Shown where Alo would apply, as long as today's number is used up.
function limitCard() {
  const t = S.tier; if (t.left > 0) return ''; const n = t.next;
  return `<section class="card limit"><div class="grow"><h2>Today’s ${t.perDay} applications are used</h2><p>The next ${t.perDay} open <b>${esc(t.opensText)}</b>. ${n ? `Don’t want to wait? ${esc(n.label)} gives you ${n.perDay === Infinity ? 'as many as you like' : `${n.perDay} a day`} for ${esc(n.price)}.` : ''} You can keep searching, saving favorites and getting your resumes ready.</p></div><div class="row">${n ? btn('Get more a day', { act: 'upgrade', a: ['allowance'], primary: true }) : ''}</div></section>`;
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
  try { const r = await fn(); if (done) toast(done); return r === undefined ? true : r; } catch (e) { if (['allowance', 'coach'].includes(e.kind)) { S = await call('state'); upgradeBox(e.kind, e.message); } else toast(e.message, true); return undefined; } finally { busy.delete(key); S = await call('state'); await refresh(); }
}
const doit = (name, ...a) => call('do', name, ...a);
const work = (name, ...a) => run(name + JSON.stringify(a), () => call('work', name, ...a));

// ---------- voice ----------
let voices = []; const loadVoices = () => { voices = speechSynthesis.getVoices(); }; loadVoices(); speechSynthesis.onvoiceschanged = loadVoices;
// A name like "alo:af_heart" is one of the human voices on this computer (speech/voices.js). Everything else is a
// voice of the system. It also steps in when the human one can't speak.
let talk = 0, sound = null;
const hush = () => { talk++; speechSynthesis.cancel(); try { sound?.stop(); } catch { /* over already */ } sound = null; };
const human = name => S.natural.ready && (!name || /^alo:/.test(name));
// Sentence by sentence: the next one is made while this one is heard.
const sentences = text => String(text).split(/(?<=[.!?])(?<!\b(?:Mr|Mrs|Ms|Dr|St|Inc|No|vs)\.)\s+/).reduce((a, s) => { if (a.length && (a.at(-1).length < 40 || s.length < 15)) a[a.length - 1] += ' ' + s; else a.push(s); return a; }, []);
const play = (s, volume) => new Promise(done => {
  const c = new AudioContext({ sampleRate: s.rate }), b = c.createBuffer(1, s.samples.length, s.rate), n = c.createBufferSource(), g = c.createGain(); let over = false; const end = () => { if (!over) { over = true; c.close(); done(); } };
  b.copyToChannel(s.samples, 0); n.buffer = b; g.gain.value = volume / 100; n.connect(g).connect(c.destination); n.onended = end; sound = n; n.start(); setTimeout(end, s.samples.length / s.rate * 1000 + 1500);
});
const robot = (text, voice, volume) => new Promise(done => { const u = new SpeechSynthesisUtterance(text); u.voice = voices.find(v => v.name === voice) || voices.find(v => /en-US/i.test(v.lang)) || null; u.volume = volume / 100; u.onend = u.onerror = () => done(); speechSynthesis.speak(u); setTimeout(done, 4000 + text.length * 95); });
// Ends when the last word was said, or when something else is said instead.
async function speak(text, { voice = S.settings.voiceName, volume = S.settings.voiceVolume } = {}) {
  hush(); const id = talk; let left = sentences(text);
  if (human(voice)) try {
    let next = call('voice:say', left[0], voice.slice(4)); while (left.length) { const s = await next; if (id !== talk) return; next = left[1] ? call('voice:say', left[1], voice.slice(4)) : null; next?.catch(() => {}); await play(s, volume); if (id !== talk) return; left = left.slice(1); } return;
  } catch (e) { console.info('voice', e.message); if (id !== talk) return; }
  await robot(left.join(' '), voice, volume);
}
function chime(volume = S.settings.voiceVolume) { const c = new AudioContext(), t = c.currentTime; [[659, 0], [880, 0.14]].forEach(([f, at]) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.18 * volume / 100 + 0.0002, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.45); o.connect(g).connect(c.destination); o.start(t + at); o.stop(t + at + 0.5); }); setTimeout(() => c.close(), 900); }

// The microphone button next to an answer box: press, talk, press again.
let ear = null, earKey = '';
const micBtn = key => `<button class="btn mic${earKey === key ? ' on' : ''}" data-act="mic" data-a="${args([key])}" aria-pressed="${earKey === key}">${earKey === key ? 'Stop' : busy.has('hearing') ? 'Writing…' : 'Speak'}</button>`;
ACTIONS.mic = async (_el, key) => {
  if (ear) return ear.stop(); if (busy.has('hearing')) return undefined;
  if (!S.speech.ready) { toast('Set up speech first. It is under Settings, Talking to Alo.', true); return undefined; }
  try { call('speech:warm'); const stream = await myVoice(); hush(); earKey = key; ear = new Ear({ stream, onPiece: async w => { ear = null; earKey = ''; if (!w) { toast('I heard nothing. Check your microphone.', true); return draw(); } busy.add('hearing'); draw(); try { const t = await call('speech:text', w); if (!t) toast('I could not make out any words.', true); else { const was = val(key).trim(); drafts[key] = was ? was + ' ' + t : t; } } catch (e) { toast(e.message, true); } finally { busy.delete('hearing'); lastHtml = ''; draw(); } }, onLevel: l => document.querySelector('.mic.on')?.style.setProperty('--level', l.toFixed(2)) }); lastHtml = ''; draw(); } catch (e) { ear = null; earKey = ''; toast(/denied|NotAllowed/i.test(e.name + e.message) ? 'The microphone is blocked. Allow it in your computer’s privacy settings.' : e.message, true); }
  return undefined;
};
