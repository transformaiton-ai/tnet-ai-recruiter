// Runs inside the web page, in a separate script world the page can't see or change. It lists the form
// fields and buttons, and sets a value when the app says so. It decides nothing by itself.
/* global window, document, Event, MouseEvent, KeyboardEvent, HTMLInputElement, HTMLTextAreaElement, DataTransfer, File, getComputedStyle, CSS, location */
function kit() {
  const MAP = (window.__tnet = window.__tnet || { n: 0, els: new Map() });
  const text = el => (el ? (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim() : '');
  const shown = el => { if (!el || !el.getClientRects().length) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) !== 0; };
  const key = el => { let k = el.getAttribute('data-tnet-k'); if (!k || MAP.els.get(k) !== el) { k = String(++MAP.n); el.setAttribute('data-tnet-k', k); MAP.els.set(k, el); } return k; };
  // Some systems (SmartRecruiters) build their form from components with their own hidden tree. These look
  // inside all of them, and climb out of one into the page around it.
  const roots = () => { const l = [document]; for (let i = 0; i < l.length; i++) for (const e of l[i].querySelectorAll('*')) if (e.shadowRoot) l.push(e.shadowRoot); return l; };
  const every = sel => { const r = roots(), l = r.flatMap(x => [...x.querySelectorAll(sel)]); if (r.length === 1 || l.length > 600) return l; const at = new Map(l.map(e => { const b = e.getBoundingClientRect(); return [e, Math.round(b.top) * 10000 + b.left]; })); return l.sort((a, b) => at.get(a) - at.get(b)); };
  const up = el => el.parentElement || (el.getRootNode() !== document && el.getRootNode().host) || null;
  const bodyText = () => roots().map(r => (r === document ? text(document.body) : [...r.children].filter(c => !['STYLE', 'SCRIPT'].includes(c.tagName)).map(text).join(' '))).filter(Boolean).join(' ');
  const said = el => { let t = text(el); for (let r = el.getRootNode(), i = 0; !t && r !== document && r.host && i < 3; r = r.host.getRootNode(), i++) t = text(r.host).slice(0, 90); return t; };
  const byIds = (ids, el) => { const r = el ? el.getRootNode() : document; return (ids || '').split(/\s+/).filter(Boolean).map(i => text(r.getElementById(i))).filter(Boolean).join(' '); };
  const STAR = /\s*(\*|✱|\(required\)|required$)\s*/gi;
  const box = el => el.closest('fieldset,[role=radiogroup],[role=group],[class*=field],[class*=question],[class*=form-group],li,section') || el.parentElement;

  function labelOf(el) {
    const own = byIds(el.getAttribute('aria-labelledby'), el) || (el.labels && [...el.labels].map(l => { const c = l.cloneNode(true); c.querySelectorAll('input,select,textarea,ul,[role=listbox],[class*=dropdown],[class*=no-results],[class*=loading],.error').forEach(x => x.remove()); return text(c); }).filter(Boolean).join(' ')) || el.getAttribute('aria-label') || '';
    if (own) return own;
    for (let b = up(el), i = 0; b && i < 4; b = up(b), i++) { const l = b.querySelector('label,legend,[class*=label],[class*=title],h3,h4'); if (l && !l.contains(el) && text(l)) return text(l); }
    return el.getAttribute('placeholder') || el.getAttribute('title') || el.name || '';
  }
  // The question a group of choices belongs to: the text around it that is not one of the choices.
  function groupLabel(els, options) {
    let b = up(els[0]); while (b && els.length > 1 && !els.every(e => b.contains(e))) b = b.parentElement;
    for (let i = 0; b && i < 5; b = up(b), i++) {
      const named = byIds(b.getAttribute('aria-labelledby'), b) || b.getAttribute('aria-label') || text(b.querySelector(':scope > legend')); if (named) return named;
      const lead = [...b.children].filter(c => !els.some(e => c.contains(e)) && !/error/i.test(c.className)).map(text).filter(t => t && !options.includes(t))[0]; if (lead && lead.length < 600) return lead;
    }
    return els[0].name || '';
  }
  const near = el => { const b = el.closest('fieldset,section,[role=group],form'), h = b && b.querySelector('legend,h2,h3'); return text(h).slice(0, 200); };
  // Legal words next to a tick box that are not in its own label, so a harmless label can't hide them.
  const LEGAL = /\b(terms|conditions|agree\w*|arbitrat\w*|consent\w*|authori[sz]\w*|privacy|polic(y|ies)|signature|sign(ing|ed)?|waive\w*|releas\w*|background|at[- ]will|perjury|penalt\w*|acknowledg\w*|understand)\b/gi;
  const beside = (el, label) => { const t = (text(box(el)) + ' ' + byIds(el.getAttribute('aria-describedby'), el)).split(label).join(' '); return [...new Set((t.match(LEGAL) || []).map(x => x.toLowerCase()))].slice(0, 6).join(' '); };
  // What a file box is for. The words are often outside its own label ("Choose a file").
  const FILE = /(resume|résumé|\bcv\b|cover letter)/i, AUTO = /(auto-?\s?(fill|complete)|apply-with-resume|parse.{0,12}resume)/i;
  function fileLabel(el) {
    for (let b = el, i = 0; b && i < 7; b = up(b), i++) { const t = text(b); if (t.length > 300) break; if (AUTO.test(b.tagName + ' ' + t)) return 'Autofill from resume'; }
    const own = labelOf(el), m = own.match(FILE); if (m) return own.length > 60 ? (/cover/i.test(m[0]) ? 'Cover letter' : 'Resume') : own;
    for (let b = up(el), i = 0; b && i < 9; b = up(b), i++) { const t = text(b); if (t.length > 400) break; const hit = t.match(FILE) || (b.tagName + ' ' + b.id + ' ' + (typeof b.className === 'string' ? b.className : '')).match(/(resume|cover.?letter)/i); if (hit) return /cover/i.test(hit[0]) ? 'Cover letter' : 'Resume'; }
    return (own + ' ' + text(box(el)).slice(0, 120)).trim();
  }
  const errorOf = el => { const d = byIds(el.getAttribute('aria-errormessage'), el) || (el.getAttribute('aria-invalid') === 'true' ? byIds(el.getAttribute('aria-describedby'), el) : ''); if (d) return d.slice(0, 200); const b = box(el), e = b && [...b.querySelectorAll('[class*=error],[role=alert]')].find(x => shown(x) && text(x)); return e && text(e).length < 200 && b.querySelectorAll('input:not([type=hidden]),select,textarea').length < 12 ? text(e) : ''; };
  const needs = (el, label) => el.required || el.getAttribute('aria-required') === 'true' || /(\*|✱|\(required\))/i.test(label);
  const optionText = el => { const l = el.labels && el.labels[0] ? text(el.labels[0]) : ''; return l || el.getAttribute('aria-label') || text(el) || text(el.nextElementSibling) || el.value; };

  function fields() {
    const out = [], done = new Set(), add = (el, f) => { const label = String(f.label || '').slice(0, 600); out.push({ k: key(el), ...f, label: label.replace(STAR, ' ').replace(/\s+/g, ' ').trim(), required: f.required || needs(el, label), nearby: near(el), error: errorOf(el) }); };
    const all = every('input,select,textarea,[role=combobox],[role=radio],[role=checkbox],button[aria-haspopup=listbox]').filter(e => !e.disabled && e.getAttribute('aria-hidden') !== 'true' && !e.closest('[role=search],header nav,footer'));
    for (const el of all) {
      if (done.has(el)) continue; done.add(el);
      const tag = el.tagName.toLowerCase(), type = tag === 'input' ? (el.type || 'text').toLowerCase() : tag, role = el.getAttribute('role');
      if (['hidden', 'submit', 'button', 'image', 'reset', 'search'].includes(type) && role !== 'combobox') continue;
      if (type === 'file') { const b = box(el); add(el, { type: 'file', label: fileLabel(el), value: el.files && el.files.length ? el.files[0].name : (text(b).match(/[\w .()-]+\.(pdf|docx?|rtf|txt)\b/i) || [''])[0].trim(), accept: el.accept || '' }); continue; }
      if (type === 'radio' || role === 'radio' || type === 'checkbox' || role === 'checkbox') {
        const radio = type === 'radio' || role === 'radio', holder = el.closest('fieldset,[role=radiogroup],[role=group]');
        let group = all.filter(o => (o.type === el.type && o.getAttribute('role') === role) && (el.name ? o.name === el.name && o.form === el.form : holder && holder.contains(o)));
        if (!radio && group.length < 2 && holder) { const g = all.filter(o => o.type === 'checkbox' && holder.contains(o)); if (g.length > 1 && holder.querySelector('legend')) group = g; }
        if (!group.includes(el)) group = [el]; group.forEach(o => done.add(o));
        if (!group.some(o => shown(o) || (o.labels && [...o.labels].some(shown)))) continue;
        const on = o => o.checked === true || o.getAttribute('aria-checked') === 'true';
        if (radio || group.length > 1) { const options = group.map(o => optionText(o).slice(0, 200)); add(el, { type: radio ? 'radio' : 'checks', label: groupLabel(group, options), options, keys: group.map(key), value: radio ? options[group.findIndex(on)] || '' : options.filter((_, i) => on(group[i])).join('; '), required: group.some(o => needs(o, '')) }); }
        else { const label = optionText(el) || labelOf(el); add(el, { type: 'checkbox', label, value: on(el) ? 'yes' : '', beside: beside(el, label) }); }
        continue;
      }
      if (!shown(el)) continue;
      if (tag === 'select') { const opts = [...el.options].filter(o => !o.disabled && o.value !== '' && !/^(-+|select|choose|please select|please choose)\b/i.test(o.text.trim())); add(el, { type: el.multiple ? 'checks' : 'select', label: labelOf(el), options: opts.map(o => o.text.trim()).slice(0, 300), value: el.selectedIndex >= 0 && opts.includes(el.options[el.selectedIndex]) ? el.options[el.selectedIndex].text.trim() : '' }); continue; }
      if (role === 'combobox' || el.getAttribute('aria-haspopup') === 'listbox' || el.getAttribute('aria-autocomplete') === 'list') { const b = box(el), chosen = el.value || text(b && b.querySelector('[class*=singleValue],[class*=single-value],[class*=selected]')) || (tag === 'button' && !/select|choose/i.test(text(el)) ? text(el) : ''); add(el, { type: 'combo', label: labelOf(el), value: chosen }); continue; }
      add(el, { type: { textarea: 'textarea', number: 'number', email: 'email', tel: 'tel', url: 'url', date: 'date', password: 'password' }[type] || 'text', label: labelOf(el), value: el.value || '' });
    }
    // Yes and No drawn as two buttons.
    const plain = every('button,[role=button]').filter(b => shown(b) && !done.has(b));
    for (const yes of plain.filter(b => /^yes$/i.test(text(b)))) { const no = plain.find(b => /^no$/i.test(text(b)) && b.parentElement === yes.parentElement); if (!no) continue; const on = b => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true' || /(selected|active|checked)/i.test(b.className); const label = groupLabel([yes, no], ['Yes', 'No']); add(yes, { type: 'radio', label, options: ['Yes', 'No'], keys: [key(yes), key(no)], value: on(yes) ? 'Yes' : on(no) ? 'No' : '', required: /(\*|✱)/.test(label) }); }
    return out;
  }
  const buttons = () => every('button,input[type=submit],input[type=button],a[href],[role=button]').filter(b => shown(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !b.closest('nav,footer,header,[role=listbox]')).map(b => ({ k: key(b), text: (said(b) || b.value || b.getAttribute('aria-label') || '').slice(0, 90), link: b.tagName === 'A', submit: b.type === 'submit' })).filter(b => b.text).slice(0, 150);

  const FRAME = /(greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|workable\.com|myworkdayjobs\.com|icims\.com|jobvite\.com|bamboohr\.com)/i;
  function read() {
    const body = bodyText(), middle = text(document.querySelector('main,[role=main],article')), main = middle.length > 200 ? middle : body;
    const robot = [...document.querySelectorAll('iframe')].some(f => shown(f) && f.offsetHeight > 60 && /(recaptcha|hcaptcha|turnstile|arkoselabs|captcha)/i.test(f.src) && !/size=invisible/.test(f.src) && !f.closest('.grecaptcha-badge')) || /(i['’]?m not a robot|verify (that )?you are (a )?human|are you a (person|robot|human)|checking your browser|press (and|&) hold)/i.test(body.slice(0, 4000));
    const frames = [...document.querySelectorAll('iframe')].filter(shown).map(f => f.src).filter(s => FRAME.test(s));
    return { url: location.href, title: document.title, text: main.slice(0, 6000), fields: fields(), buttons: buttons(), frames, flags: { captcha: robot, password: every('input[type=password]').some(shown), closed: /(no longer (accepting|available|open)|position (has been|is) (filled|closed)|job (is|has) (closed|expired|been filled)|posting (has|is) (closed|expired))/i.test(body.slice(0, 6000)), warning: /(automated (activity|access|requests?|traffic)|unusual (activity|traffic)|temporarily (restricted|blocked|limited)|account (has been )?restricted)/i.test(body.slice(0, 4000)) } };
  }

  const fire = (el, ...types) => types.forEach(t => el.dispatchEvent(new Event(t, { bubbles: true })));
  const mouse = (el, ...types) => types.forEach(t => el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, button: 0 })));
  function type(el, v) {
    el.focus(); const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); fire(el, 'input', 'change');
  }
  const get = k => { const el = MAP.els.get(String(k)); if (!el || !el.isConnected) throw new Error('That field is not on the page any more.'); return el; };
  function set(k, kind, value) {
    const el = get(k); el.scrollIntoView({ block: 'center' });
    if (kind === 'select') { const i = [...el.options].findIndex(o => o.text.trim() === value); if (i < 0) return false; el.selectedIndex = i; fire(el, 'input', 'change'); return true; }
    if (kind === 'click') { if (el.checked || el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-pressed') === 'true') return true; (el.labels && el.labels[0] && !shown(el) ? el.labels[0] : el).click(); return true; }
    if (kind === 'open') { el.focus(); mouse(el, 'mousedown', 'mouseup', 'click'); return true; }
    if (kind === 'keys') { type(el, value); return true; }
    type(el, value); el.blur(); fire(el, 'blur'); return true;
  }
  const choices = () => every('[role=option]').filter(shown).map(o => ({ k: key(o), text: text(o) })).slice(0, 200);
  const pick = k => { const el = get(k); el.scrollIntoView({ block: 'nearest' }); mouse(el, 'mousemove', 'mousedown', 'mouseup', 'click'); return true; };
  const press = k => { const el = get(k); el.scrollIntoView({ block: 'center' }); el.click(); return true; };
  // Rings around the fields that wait for the user, so they are easy to find.
  const mark = ks => { every('[data-tnet-ring]').forEach(e => { e.style.outline = ''; e.removeAttribute('data-tnet-ring'); }); let first; for (const k of ks) { const el = MAP.els.get(String(k)); if (!el) continue; const b = el.closest('fieldset,label') || el; b.style.outline = '3px solid #f5a524'; b.style.outlineOffset = '4px'; b.setAttribute('data-tnet-ring', ''); first = first || b; } if (first) first.scrollIntoView({ block: 'center' }); return true; };
  const quiet = () => [location.href, document.readyState, every('input,select,textarea,button').length, (document.body ? document.body.innerText.length : 0)].join('|');
  // Job links of a results page, each with the lines of the card around it.
  const links = pattern => { const re = new RegExp(pattern), seen = new Set(), out = []; for (const a of document.querySelectorAll('a[href]')) { if (!re.test(a.href) || !shown(a)) continue; const title = (a.getAttribute('aria-label') || text(a)).replace(/^(view |job details for )/i, ''); if (title.length < 4 || seen.has(a.href)) continue; seen.add(a.href); let c = a.closest('li,article,tr,[class*=card],[data-testid*=card]') || a.parentElement; for (let i = 0; i < 4 && c.parentElement && c.innerText.split('\n').filter(x => x.trim()).length < 3; i++) c = c.parentElement; out.push({ url: a.href, title: title.slice(0, 200), lines: c.innerText.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 16) }); if (out.length >= 60) break; } return out; };
  const signedOut = () => [...document.querySelectorAll('a,button')].some(b => shown(b) && /^(sign in|log ?in|sign in \/ .*|login\/register|join now|sign up|create account)$/i.test(text(b)));
  // Whole moves in one go, for the user's own Chrome, where every step costs a round trip.
  const nap = ms => new Promise(r => setTimeout(r, ms));
  async function settle(max = 10000) { const end = Date.now() + max; let last = '', same = 0; while (Date.now() < end) { const q = quiet(); if (q === last && document.readyState === 'complete') { if (++same >= 2) return; } else same = 0; last = q; await nap(250); } }
  async function fill(f, v, typed) {
    if (f.type === 'combo') { const o = (await offer(f.k, typed)).find(x => x.text === v); if (!o) return false; pick(o.k); await nap(200); return true; }
    if ((f.type === 'radio' || f.type === 'checks') && f.keys) { for (const x of [].concat(v)) { const i = f.options.indexOf(x); if (i < 0) return false; set(f.keys[i], 'click'); } return true; }
    return f.type === 'checkbox' ? set(f.k, 'click') : f.type === 'select' ? set(f.k, 'select', v) : set(f.k, 'text', String(v));
  }
  async function offer(k, typed) { set(k, 'open'); await nap(300); let l = choices(); if (typed && (!l.length || l.length > 60)) { set(k, 'keys', typed); await nap(900); l = choices(); } return l; }
  async function shut(k) { const el = get(k); for (const t of ['keydown', 'keyup']) el.dispatchEvent(new KeyboardEvent(t, { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })); el.blur(); await nap(120); }
  function attach(k, name, type, b64) { const el = get(k), d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name, { type })); el.files = d.files; fire(el, 'input', 'change'); return el.files.length === 1 || !el.isConnected; }
  // The page in a shape that fits through Chrome's tool: short texts, lists of at most 100, no link details,
  // and nothing nested deep, because the tool cuts that off. So the choices of a field travel beside it.
  const lines = l => { const out = []; for (const x of l) { const t = String(x).replace(/\n/g, ' ').slice(0, 900); if (out.length && out[out.length - 1].length + t.length < 940) out[out.length - 1] += '\n' + t; else out.push(t); } return out.slice(0, 90); };
  const pieces = (t, n) => Array.from({ length: Math.min(n, Math.ceil(t.length / 900)) }, (_, i) => t.slice(i * 900, i * 900 + 900));
  const short = u => { try { const x = new URL(u); let h = 0; for (const c of x.search + x.hash) h = (h * 31 + c.charCodeAt(0)) % 99991; return x.origin + x.pathname + (h ? '#' + h : ''); } catch { return ''; } };
  // Lists a site draws itself show their choices only once they are open, so each is opened once and shut.
  const LISTS = window.__tnetLists = window.__tnetLists || {};
  async function look() { for (const f of fields()) if (f.type === 'combo' && !f.value && !(f.k in LISTS)) { LISTS[f.k] = []; try { LISTS[f.k] = (await offer(f.k)).map(o => o.text); await shut(f.k); } catch { /* it is left for the user */ } } return pack(); }
  function pack() {
    const p = read(); for (const f of p.fields) if (f.type === 'combo' && LISTS[f.k] && LISTS[f.k].length) f.options = LISTS[f.k]; const all = p.fields.slice(0, 95), opts = all.flatMap(f => (f.options ? lines(f.options).map(l => f.k + '|' + l) : [])); return { opts: opts.slice(0, 95), opts2: opts.slice(95, 190), url: short(p.url), title: p.title.slice(0, 200), text: pieces(p.text, 5), frames: p.frames.map(short), marks: Object.entries({ robot: p.flags.captcha, login: p.flags.password, closed: p.flags.closed, warning: p.flags.warning }).filter(x => x[1]).map(x => x[0]).join(), signedOut: signedOut(),
      fields: all.map(({ options, ...f }) => ({ ...f, label: f.label.slice(0, 600), value: String(f.value || '').slice(0, 900), nearby: f.nearby.slice(0, 200), ...(f.keys ? { keys: f.keys.join(',') } : {}) })), buttons: lines(p.buttons.map(b => [b.k, b.link ? 1 : 0, b.submit ? 1 : 0, b.text].join('|'))) };
  }
  // Links that want a new tab open in this one, so Alo stays with the form (the app's own window does the same).
  function here(el) { const a = el.closest('a[target]'); if (a) a.target = '_self'; if (window.__tnetOpen) return; window.__tnetOpen = window.open; window.open = u => { if (/^https?:/i.test(new URL(u, location.href).href)) location.href = u; return null; }; setTimeout(() => { window.open = window.__tnetOpen; delete window.__tnetOpen; }, 5000); }
  // Presses a button and reads what comes next. If the press opens another page, says so before this one is gone.
  // Each press has a number. When Chrome's answer got lost, the same number comes again: what was done is not done twice.
  const DID = window.__tnetDid = window.__tnetDid || new Set();
  const once = (n, k, again) => { if (DID.has(n) || (again && !(MAP.els.get(String(k)) || {}).isConnected)) return false; DID.add(n); return true; };
  // Fills everything of one step. Asked again with the same number, it only tells how that went and touches nothing.
  const OUT = window.__tnetOut = window.__tnetOut || {};
  async function fillAll(n, items, gap) {
    if (DID.has(n)) for (let i = 0; i < 60 && !OUT[n]; i++) await nap(250);
    else { DID.add(n); const out = []; for (const [f, v, t] of items) { try { out.push(await fill(f, v, t)); } catch { out.push(false); } await nap(gap); } OUT[n] = out; }
    await settle(3000); return { ...pack(), out: (OUT[n] || []).map(Number).join(',') };
  }
  async function go(k, n, again) { if (!once(n, k, again)) { await settle(6000); return look(); } here(get(k)); let left; const moved = new Promise(r => { left = () => r({ moved: true }); window.addEventListener('beforeunload', left, { once: true }); }); press(k); const r = await Promise.race([moved, settle(6000).then(look)]); window.removeEventListener('beforeunload', left); return r; }
  // The form lives in a frame of a known system: open it by itself. Its address never leaves the page.
  function enter(n) { const f = [...document.querySelectorAll('iframe')].filter(shown).map(x => x.src).filter(s => FRAME.test(s))[n]; if (!f) return false; setTimeout(() => { location.href = f; }, 50); return true; }
  // ---- The user's own LinkedIn page (boards/linkedin.js). Its class names change all the time, so everything
  // here goes by what a person sees: the words, the names of the pencils, the open window and its Save button.
  const area = () => document.querySelector('main,[role=main]') || document.body;
  const within = (el, root) => { for (let e = el; e; e = up(e)) if (e === root) return true; return false; };
  const called = el => (el.getAttribute('aria-label') || text(el)).trim();
  const plainly = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // Scrolls down once, because the lower parts only load then, and opens texts that were cut off.
  async function grow(gap = 280) {
    await settle(6000); const s = [document.scrollingElement, area()].find(b => b && b.scrollHeight > b.clientHeight + 200 && /(auto|scroll|visible)/.test(getComputedStyle(b).overflowY)) || document.scrollingElement;
    for (let y = 0, i = 0; i < 16 && y < s.scrollHeight; i++) { y += window.innerHeight * 0.85; s.scrollTo(0, y); await nap(gap); }
    for (const b of every('button')) if (/^((…|\.\.\.) ?(see )?more|see more)$/i.test(text(b)) && shown(b) && within(b, area())) { b.click(); await nap(60); }
    s.scrollTo(0, 0); await nap(gap); return true;
  }
  // The whole page line by line, in one step: scroll, open what is folded, read, and say if a sign-in or a check is
  // in the way. LinkedIn writes many lines twice, once for screen readers.
  async function member(gap) {
    await grow(gap); const f = read().flags, marks = Object.entries({ robot: f.captcha, warning: f.warning, login: f.password, out: signedOut() }).filter(x => x[1]).map(x => x[0]);
    const rows = []; for (const l of area().innerText.split('\n')) { const t = l.replace(/\s+/g, ' ').trim(); if (t && t !== rows[rows.length - 1]) rows.push(t); }
    const pics = every('img').filter(i => within(i, area())).map(i => i.src), photo = pics.some(s => /profile-(display|framed)photo/.test(s)) ? 'yes' : pics.length ? 'no' : '';
    return pieces([`@marks ${marks.join()}`, `@url ${location.origin}${location.pathname}`, `@name ${text(area().querySelector('h1'))}`, `@photo ${photo}`, ...rows].join('\n'), 40);
  }
  const PENCIL = { headline: [/\/edit\/(forms\/)?intro/i, /^edit (your )?(intro|profile|introduction)\b/i], about: [/\/edit\/forms\/summary/i, /^(edit|add)\b.{0,12}\b(about|summary)\b/i], skill: [/\/skills?\/edit\/forms\/new|\/edit\/forms\/skill\/new/i, /^add (a )?(new )?skill/i], job: [/\/edit\/forms\/(position\/)?\d+/i, /^edit\b/i] };
  const BOXES = { headline: /headline/i, about: /\babout\b|summary/i, job: /description/i, skill: /skill/i };
  function pencil(kind, names) {
    const [href, label] = PENCIL[kind], l = every('a[href],button,[role=button]').filter(b => shown(b) && within(b, area()) && (href.test(b.getAttribute('href') || '') || label.test(called(b)))); if (kind !== 'job') return l[0] || null;
    // The pencil of one job: the smallest piece of the page around it that names the job.
    for (const want of [names, names.slice(0, 1)]) {
      const has = t => want.every(w => plainly(t).includes(plainly(w))), hits = l.map(b => { if (has(called(b))) return [b, 0]; let e = b; for (let i = 0; e && i < 9 && e !== area(); i++, e = up(e)) if (has(text(e))) return [b, text(e).length]; return null; }).filter(Boolean).sort((a, b) => a[1] - b[1]);
      if (hits.length && (want.length > 1 || hits.length === 1 || hits[0][1] < hits[1][1])) return hits[0][0];
    }
    return null;
  }
  const windowOf = () => { const l = every('[role=dialog],dialog[open],[aria-modal=true]').filter(shown); return l[l.length - 1] || area(); };
  function boxOf(kind) {
    const w = windowOf(), l = every('textarea,input,[contenteditable=true],[contenteditable=""],[contenteditable=plaintext-only],[role=textbox]').filter(e => shown(e) && !e.disabled && within(e, w) && (e.tagName !== 'INPUT' || ['text', 'search'].includes(e.type)));
    const hit = l.find(e => BOXES[kind].test(`${labelOf(e)} ${e.id} ${e.getAttribute('name') || ''}`)), big = l.filter(e => e.tagName !== 'INPUT'); return hit || (['about', 'job'].includes(kind) && w !== area() && big.length === 1 ? big[0] : null);
  }
  const written = el => (el.value !== undefined ? el.value : el.innerText);
  function pen(el, v) {
    if (el.value !== undefined) return type(el, v);
    el.focus(); const s = window.getSelection(), r = document.createRange(); r.selectNodeContents(el); s.removeAllRanges(); s.addRange(r);
    if (!document.execCommand('insertText', false, v) || plainly(written(el)) !== plainly(v)) { el.textContent = v; fire(el, 'input', 'change'); } return undefined;
  }
  const leaving = () => new Promise(r => window.addEventListener('beforeunload', () => r('moved'), { once: true }));
  // Presses the pencil and waits until its box is there.
  async function tap(n, kind, names) {
    if (boxOf(kind)) return 'open'; const b = DID.has(n) ? null : pencil(kind, names); if (!b && !DID.has(n)) return 'none'; const gone = leaving(); if (b) { DID.add(n); here(b); b.scrollIntoView({ block: 'center' }); await nap(150); b.click(); }
    return Promise.race([gone, (async () => { for (let i = 0; i < 28; i++) { await nap(250); if (boxOf(kind)) return 'open'; } return 'closed'; })()]);
  }
  // Writes the text the user approved, presses Save in the same window, and says how that ended. Asked again
  // with the same number it only answers. After the page changed it touches nothing.
  async function put(n, kind, v, again) {
    if (DID.has(n)) { for (let i = 0; i < 60 && !OUT[n]; i++) await nap(250); return OUT[n] || { at: 'moved' }; } if (again) return { at: 'moved' }; DID.add(n); return (OUT[n] = await putIn(kind, v));
  }
  async function putIn(kind, v) {
    let el; for (let i = 0; i < 24 && !(el = boxOf(kind)); i++) await nap(250); if (!el) return { at: 'no_box' };
    const w = windowOf(), was = plainly(written(el)); el.scrollIntoView({ block: 'center' }); if (was === plainly(v)) return { at: 'same' }; pen(el, v);
    if (kind === 'skill') { let c; for (let i = 0; i < 12 && !c; i++) { await nap(250); c = choices().find(o => plainly(o.text) === plainly(v)); } if (c) { pick(c.k); await nap(400); } }
    await nap(300); if (plainly(written(el)) !== plainly(v) && !(kind === 'skill' && plainly(text(w)).includes(plainly(v)))) return { at: 'cut' };
    // Saving a change must not tell the user's whole network about it.
    for (const t of every('[role=switch],input[type=checkbox]')) if (within(t, w) && (t.checked || t.getAttribute('aria-checked') === 'true') && /notify|share.{0,40}(network|update)/i.test(labelOf(t))) { (t.labels && t.labels[0] && !shown(t) ? t.labels[0] : t).click(); await nap(150); }
    const save = every('button,[role=button],input[type=submit]').find(b => shown(b) && within(b, w) && /^save( changes)?$/i.test(text(b) || b.value || '')); if (!save || save.disabled || save.getAttribute('aria-disabled') === 'true') return { at: 'no_save' };
    const gone = leaving().then(() => ({ at: 'moved' })); save.scrollIntoView({ block: 'center' }); save.click();
    return Promise.race([gone, (async () => { for (let i = 0; i < 32; i++) { await nap(250); if (!el.isConnected || !shown(el) || !shown(w)) return { at: 'closed' }; const e = every('[role=alert],[class*=error]').find(x => shown(x) && within(x, w) && text(x) && text(x).length < 300); if (e && i > 2) return { at: 'refused', said: text(e) }; } return { at: 'stuck' }; })()]);
  }
  const cards = pattern => links(pattern).map(l => [short(l.url).split('#')[0], l.title, ...l.lines].map(x => x.replace(/\n/g, ' ').slice(0, 160)).join('\n').slice(0, 950));
  // The words in front of the tab's title tell the user, and front.js, which tab it is.
  const flag = why => { document.title = '● ' + why + ': ' + document.title.replace(/^● [^:]*: /, ''); return true; };
  // Did the user type or click here? Then their tab is never closed behind their back.
  const mine = e => { if (e.isTrusted) window.__tnetTouched = 1; }; if (!window.__tnetWatch) { window.__tnetWatch = 1; for (const t of ['input', 'change', 'click', 'keydown']) window.addEventListener(t, mine, true); }
  const touched = () => !!window.__tnetTouched;
  // Puts "Thank you for applying" in view, so the picture shows it.
  const thanks = re => { const r = new RegExp(re, 'i'), l = every('h1,h2,h3,h4,p,div,span,section,[role=alert],[role=status]').filter(e => shown(e) && r.test(text(e))); const el = l.filter(e => !l.some(x => x !== e && e.contains(x)))[0] || l[l.length - 1]; if (el) el.scrollIntoView({ block: 'center' }); else window.scrollTo(0, 0); return !!el; };
  return { read, set, choices, pick, press, mark, quiet, links, signedOut, nap, settle, fill, offer, shut, attach, flag, touched, thanks, lines, pack, look, once, fillAll, go, enter, member, tap, put, cards };
}
module.exports = { SOURCE: `(${kit.toString()})()` };
