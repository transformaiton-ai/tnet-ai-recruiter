// Practice mode: a pretend job board and application system on this computer (127.0.0.1 only), so every
// feature can be tried before it touches a real site. It has a one-page form, a four-page form, a sign-in
// wall, a robot check, a closed job and a form with nothing but the basics.
//
// The server keeps its own record of what it received. Tests compare the app's story with this record.
const http = require('node:http');
const crypto = require('node:crypto');
const jobs = require('./fixtures/jobs.json');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · Practice Jobs</title>
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.55 "Segoe UI",system-ui,sans-serif;color:#16233a;background:#f4f7f8}header{background:#0f1b2e;color:#fff;padding:14px 24px;display:flex;gap:18px;align-items:center}header a{color:#fff;text-decoration:none;font-weight:600}header .tag{margin-left:auto;background:#3ddbb4;color:#06281f;padding:3px 10px;border-radius:99px;font-size:13px;font-weight:700}main{max-width:820px;margin:28px auto;padding:0 20px}h1{margin:0 0 4px;font-size:28px}.job,form,.box{background:#fff;border:1px solid #dbe4e8;border-radius:12px;padding:18px 20px;margin:14px 0}.job h2{margin:0;font-size:19px}.job a{color:#0b6b57}.meta{color:#566378;margin:4px 0 8px}label,fieldset{display:block;margin:14px 0;font-weight:600}fieldset{border:0;padding:0}fieldset label{display:inline-block;margin:4px 18px 0 0;font-weight:400}legend{padding:0}input:not([type=radio]):not([type=checkbox]),select,textarea{display:block;width:100%;margin-top:5px;padding:9px;font:inherit;border:1px solid #b9c6cd;border-radius:8px}button,.btn{display:inline-block;background:#0b6b57;color:#fff;border:0;border-radius:8px;padding:10px 18px;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}pre{white-space:pre-wrap;font:inherit}.error{color:#b3261e;font-weight:600;font-size:14px}.combo{position:relative}.combo ul{position:absolute;z-index:2;left:0;right:0;margin:2px 0;padding:4px;list-style:none;background:#fff;border:1px solid #b9c6cd;border-radius:8px}.combo li{padding:7px 9px;cursor:pointer}.combo li:hover{background:#e7f6f1}dt{font-weight:600}dd{margin:0 0 8px}</style></head>
<body><header><a href="/board">Practice Jobs</a><span class="tag">Practice only, nothing here is real</span></header><main>${body}</main></body></html>`;

// ---------- form fields ----------
const YES_NO = ['Yes', 'No'], DECLINE = 'I don’t wish to answer';
const F = {
  first: { label: 'First name', required: 1 }, last: { label: 'Last name', required: 1 }, email: { label: 'Email', type: 'email', required: 1 }, phone: { label: 'Phone', type: 'tel', required: 1 }, city: { label: 'City', required: 0 }, linkedin: { label: 'LinkedIn profile', type: 'url', required: 0 },
  resume: { label: 'Resume/CV', type: 'file', required: 1 }, letter: { label: 'Cover letter (optional)', type: 'textarea', required: 0 },
  years_auto: { label: 'How many years of experience do you have with Playwright?', type: 'number', required: 1 }, years_api: { label: 'Years of experience with API testing', type: 'select', options: ['0 to 2', '3 to 5', '6 to 9', '10 or more'], required: 1 },
  kafka: { label: 'How many years of experience do you have with Kafka?', type: 'number', required: 1 }, kafka2: { label: 'Years of hands-on Kafka experience', type: 'number', required: 1 },
  proud: { label: 'Tell us about a test suite you are proud of', type: 'textarea', required: 1 }, salary: { label: 'What is your desired annual salary (USD)?', type: 'text', required: 1 }, start: { label: 'When can you start?', type: 'text', required: 1 },
  relocate: { label: 'Are you willing to relocate?', type: 'radio', options: YES_NO, required: 1 }, led: { label: 'Have you led a team of engineers?', type: 'radio', options: YES_NO, required: 1 }, heard: { label: 'How did you hear about us?', type: 'combo', options: ['Company website', 'Job board', 'A friend', 'Social media'], required: 1 },
  auth: { label: 'Are you legally authorized to work in the United States?', type: 'radio', options: YES_NO, required: 1 }, visa: { label: 'Will you now or in the future require visa sponsorship?', type: 'radio', options: YES_NO, required: 1 },
  gender: { label: 'Gender', type: 'select', options: ['Female', 'Male', 'Non-binary', DECLINE], required: 0 }, veteran: { label: 'Veteran status', type: 'select', options: ['I am a protected veteran', 'I am not a protected veteran', DECLINE], required: 0 }, disability: { label: 'Do you have a disability?', type: 'select', options: ['Yes', 'No', DECLINE], required: 0 },
  certify: { label: 'I certify that everything in this application is true and complete', type: 'checkbox', required: 1 },
};
const FORMS = {
  pages: [['Your details', ['first', 'last', 'email', 'phone', 'city', 'linkedin', 'resume']], ['Your experience', ['years_auto', 'years_api', 'kafka', 'proud']], ['A few more questions', ['salary', 'relocate', 'heard', 'auth', 'visa', 'gender', 'veteran', 'disability']], ['Review and submit', ['certify']]],
  one: [['Apply', ['first', 'last', 'email', 'phone', 'resume', 'kafka2', 'led', 'salary', 'auth', 'visa', 'gender']]],
  short: [['Apply', ['first', 'last', 'email', 'phone', 'resume', 'start', 'letter']]],
};
FORMS.account = FORMS.pages; FORMS.captcha = FORMS.short;

function field(name, value = '', error = '') {
  const f = F[name], star = f.required ? ' *' : '', id = 'f-' + name, err = error ? `<div class="error" id="${id}-error">${esc(error)}</div>` : '', attr = `id="${id}" name="${name}" ${f.required ? 'aria-required="true"' : ''} ${error ? `aria-invalid="true" aria-describedby="${id}-error"` : ''}`;
  if (f.type === 'radio') return `<fieldset><legend>${esc(f.label)}${star}</legend>${f.options.map(o => `<label><input type="radio" name="${name}" value="${esc(o)}" ${o === value ? 'checked' : ''} ${f.required ? 'aria-required="true"' : ''}> ${esc(o)}</label>`).join('')}${err}</fieldset>`;
  if (f.type === 'checkbox') return `<label><input type="checkbox" ${attr} value="yes" ${value ? 'checked' : ''}> ${esc(f.label)}${star}</label>${err}`;
  if (f.type === 'select') return `<label for="${id}">${esc(f.label)}${star}</label><select ${attr}><option value="">Select...</option>${f.options.map(o => `<option ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>${err}`;
  if (f.type === 'textarea') return `<label for="${id}">${esc(f.label)}${star}</label><textarea rows="5" ${attr}>${esc(value)}</textarea>${err}`;
  // A list built from plain elements, the way many real application systems do it.
  if (f.type === 'combo') return `<div class="combo"><label id="${id}-label" for="${id}">${esc(f.label)}${star}</label><input ${attr} role="combobox" aria-expanded="false" aria-controls="${id}-list" aria-labelledby="${id}-label" autocomplete="off" data-options="${esc(JSON.stringify(f.options))}" value="${esc(value)}">${err}</div>`;
  if (f.type === 'file') return `<label for="${id}">${esc(f.label)}${star}</label><input type="file" ${attr} accept=".pdf,.doc,.docx">${value ? `<div>On file: ${esc(value)}</div>` : ''}${err}`;
  return `<label for="${id}">${esc(f.label)}${star}</label><input type="${f.type || 'text'}" ${attr} value="${esc(value)}">${err}`;
}
const COMBO = `for(const i of document.querySelectorAll('[role=combobox]')){const all=JSON.parse(i.dataset.options);let ok=i.value;const close=()=>{document.getElementById(i.id+'-list')?.remove();i.setAttribute('aria-expanded','false')};
const open=()=>{close();const u=document.createElement('ul');u.id=i.id+'-list';u.setAttribute('role','listbox');for(const o of all.filter(o=>o.toLowerCase().includes(i.value===ok?'':i.value.toLowerCase()))){const l=document.createElement('li');l.setAttribute('role','option');l.textContent=o;l.addEventListener('mousedown',e=>{e.preventDefault();ok=i.value=o;close();});u.append(l)}i.after(u);i.setAttribute('aria-expanded','true')};
i.addEventListener('focus',open);i.addEventListener('click',open);i.addEventListener('input',open);i.addEventListener('blur',()=>{i.value=ok;close()})}`;

class PracticeServer {
  constructor() { this.server = null; this.reset(); }
  reset() { this.applications = []; this.drafts = new Map(); this.accounts = new Set(); this.pressed = 0; this.member = { headline: 'QA at Brightpay', about: '' }; }
  get running() { return !!this.server; }
  get url() { return this.server ? `http://127.0.0.1:${this.server.address().port}` : ''; }
  list() { return jobs.map(j => ({ title: j.title, company: j.company, location: j.location, url: `${this.url}/jobs/${j.id}`, description: j.description, salary: j.salary, date: new Date(Date.now() - j.posted * 86400e3 - 3600e3).toISOString(), source: 'Practice Jobs' })); }

  async start(port = 0) {
    if (this.server) return this.url;
    const listen = p => new Promise((resolve, reject) => {
      const s = http.createServer((q, r) => this.handle(q, r).catch(() => { if (!r.headersSent) r.writeHead(500); r.end(); }));
      s.once('error', reject);
      s.listen(p, '127.0.0.1', () => { s.off('error', reject); resolve(s); });
    });
    // Keep the same address between runs when it is free, so a bookmarked practice board keeps working.
    try { this.server = await listen(port); } catch (e) { if (!port || !['EADDRINUSE', 'EACCES'].includes(e.code)) throw e; this.server = await listen(0); }
    return this.url;
  }
  stop() { if (this.server) { this.server.close(); this.server.closeAllConnections(); this.server = null; } }

  async handle(req, res) {
    const host = `127.0.0.1:${this.server.address().port}`;
    const cookie = String(req.headers.cookie || '').match(/\bpj=([a-f0-9]{16})\b/)?.[1], visitor = cookie || crypto.randomBytes(8).toString('hex');
    const send = (status, body, type = 'text/html; charset=utf-8', extra = {}) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', ...(cookie ? {} : { 'Set-Cookie': `pj=${visitor}; HttpOnly; SameSite=Lax; Path=/` }), ...extra }); res.end(body); };
    const goTo = to => send(303, '', 'text/plain', { Location: to });
    // Only this computer's own address, and forms only from our own pages: other websites can't reach it.
    if (req.headers.host !== host) return send(403, 'Forbidden', 'text/plain');
    if (req.method === 'POST' && req.headers.origin !== `http://${host}`) return send(403, 'Forbidden', 'text/plain');
    const url = new URL(req.url, `http://${host}`), p = url.pathname, body = req.method === 'POST' ? await readForm(req) : null;
    if (req.method === 'POST' && !body) return send(413, 'Too large', 'text/plain');
    if (p === '/combo.js') return send(200, COMBO, 'text/javascript; charset=utf-8');
    if (p === '/') return goTo('/board');
    if (p === '/board') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase(), found = jobs.filter(j => !q || (j.title + ' ' + j.company + ' ' + j.description).toLowerCase().includes(q));
      return send(200, page('All jobs', `<h1>All jobs</h1><form action="/board"><label>Search jobs<input name="q" value="${esc(q)}"></label><button>Search</button></form><p>${found.length} jobs</p>${found.map(j => `<div class="job"><h2><a href="/jobs/${j.id}">${esc(j.title)}</a></h2><div class="meta">${esc(j.company)} · ${esc(j.location)} · ${esc(j.salary)}</div></div>`).join('')}`));
    }
    // A pretend LinkedIn page of Sam's, weak on purpose, with the two edit boxes the LinkedIn helper fills.
    if (p.startsWith('/in/me/')) {
      const me = this.member, box = p === '/in/me/edit/intro/' ? ['headline', 'Headline *', 'input'] : p === '/in/me/edit/forms/summary/new/' ? ['about', 'About', 'textarea'] : null;
      if (box && body) { me[box[0]] = String(body[box[0]] || '').slice(0, 2600); return goTo('/in/me/'); }
      if (box) return send(200, page('Edit', `<h1>Edit ${box[0]}</h1><form method="post"><label for="li-box">${box[1]}</label>${box[2] === 'input' ? `<input id="li-box" name="headline" value="${esc(me.headline)}">` : `<textarea id="li-box" name="about" rows="9">${esc(me.about)}</textarea>`}<button type="submit">Save</button></form>`));
      return send(200, page('Sam Rivera', `<h1>Sam Rivera</h1><p>${esc(me.headline)}</p><div class="meta">Irvine, California · 212 connections</div><div class="box"><h2>About</h2><p>${esc(me.about || 'Nothing here yet.')}</p></div><div class="box"><h2>Experience</h2><h3>QA Automation Lead</h3><p>Brightpay · Mar 2021 to Present</p><p>Responsible for testing.</p><h3>QA Engineer</h3><p>Medisoft · 2016 to 2021</p></div><div class="box"><h2>Skills</h2><p>Selenium, Testing</p></div>`));
    }
    const m = p.match(/^\/jobs\/([\w-]+)(?:\/apply(?:\/(\d))?)?$/), job = m && jobs.find(j => j.id === m[1]);
    if (!job) return send(404, page('Not found', '<h1>Page not found</h1>'));
    if (!p.includes('/apply')) return send(200, page(job.title, `<h1>${esc(job.title)}</h1><div class="meta">${esc(job.company)} · ${esc(job.location)} · ${esc(job.salary)}</div><div class="box"><pre>${esc(job.description)}</pre>${job.form === 'closed' ? '<p><b>This job is no longer accepting applications.</b></p>' : `<a class="btn" href="/jobs/${job.id}/apply">Apply now</a>`}</div>`));
    if (job.form === 'closed') return goTo(`/jobs/${job.id}`);
    if (job.form === 'account' && !this.accounts.has(visitor)) {
      if (body) { this.accounts.add(visitor); return goTo(`/jobs/${job.id}/apply`); }
      return send(200, page('Sign in', `<h1>Create an account or sign in</h1><p>${esc(job.company)} needs an account before you can apply. On this practice site any email and password will do. Don’t use a real one.</p><form method="post"><label>Email<input name="email" type="email" autocomplete="off" required></label><label>Password<input name="password" type="password" autocomplete="off" required></label><button>Create account</button></form>`));
    }
    if (job.form === 'captcha' && !this.accounts.has(visitor + job.id)) {
      if (body) { this.accounts.add(visitor + job.id); return goTo(`/jobs/${job.id}/apply`); }
      return send(200, page('One moment', '<h1>Are you a person?</h1><form method="post"><div class="captcha-box"><label><input type="checkbox" name="human" required> I’m not a robot</label></div><button>Continue</button></form>'));
    }
    const steps = FORMS[job.form], n = Math.min(steps.length, Math.max(1, Number(m[2]) || 1)), key = visitor + job.id, draft = this.drafts.get(key) || {}, [title, names] = steps[n - 1], last = n === steps.length;
    const show = (errors = {}) => send(Object.keys(errors).length ? 422 : 200, page('Apply', `<h1>Apply: ${esc(job.title)}</h1><div class="meta">${esc(job.company)}${steps.length > 1 ? ` · Step ${n} of ${steps.length}: ${esc(title)}` : ''}</div>${Object.keys(errors).length ? '<p class="error" role="alert">Please fix the marked fields.</p>' : ''}${last && steps.length > 1 ? `<div class="box"><dl>${steps.slice(0, -1).flatMap(s => s[1]).map(k => `<dt>${esc(F[k].label)}</dt><dd>${esc(draft[k] || 'Not answered')}</dd>`).join('')}</dl></div>` : ''}<form method="post" enctype="multipart/form-data" action="/jobs/${job.id}/apply/${n}" novalidate>${names.map(k => field(k, draft[k], errors[k])).join('')}<div style="margin-top:18px">${n > 1 ? `<a class="btn" style="background:#566378" href="/jobs/${job.id}/apply/${n - 1}">Back</a> ` : ''}<button type="submit">${last ? 'Submit application' : 'Save and continue'}</button></div></form><script src="/combo.js"></script>`));
    if (!body) return show();
    const errors = {};
    for (const k of names) {
      const v = body[k]; if (F[k].type === 'file') { if (v?.size) draft[k] = v.name; } else draft[k] = String(v || '').trim();
      if (F[k].required && !draft[k]) errors[k] = 'This field is required.';
      else if (draft[k] && F[k].options && !F[k].options.includes(draft[k])) errors[k] = 'Pick one of the choices.';
      else if (k === 'email' && draft[k] && !/@/.test(draft[k])) errors[k] = 'Enter a valid email.';
      else if (F[k].type === 'number' && draft[k] && !/^\d+(\.\d+)?$/.test(draft[k])) errors[k] = 'Enter a number.';
    }
    this.drafts.set(key, draft); if (last) this.pressed++;
    if (Object.keys(errors).length) return show(errors);
    if (!last) return goTo(`/jobs/${job.id}/apply/${n + 1}`);
    const number = 'APP-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    this.applications.push({ jobId: job.id, number, at: new Date().toISOString(), fields: { ...draft } }); this.drafts.delete(key);
    return send(200, page('Application sent', `<h1>Application submitted</h1><div class="box"><p>Thank you for applying to ${esc(job.title)} at ${esc(job.company)}.</p><p>Confirmation number: <b>${number}</b></p><a class="btn" href="/board">Back to all jobs</a></div>`));
  }
}

// Reads a sent form, with or without a file in it.
async function readForm(req, limit = 12 * 1024 * 1024) {
  let total = 0; const chunks = [];
  for await (const b of req) { total += b.length; if (total > limit) return null; chunks.push(b); }
  const raw = Buffer.concat(chunks), type = String(req.headers['content-type'] || ''), mark = type.match(/boundary="?([^";]+)/)?.[1];
  if (!mark) return Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
  const out = {}, text = raw.toString('latin1');
  for (const part of text.split('--' + mark).slice(1, -1)) {
    const cut = part.indexOf('\r\n\r\n'), head = part.slice(0, cut), value = part.slice(cut + 4, -2), name = head.match(/ name="([^"]*)"/)?.[1], file = head.match(/filename="([^"]*)"/)?.[1]; if (!name) continue;
    out[name] = file === undefined ? Buffer.from(value, 'latin1').toString('utf8') : { name: Buffer.from(file, 'latin1').toString('utf8'), size: value.length };
  }
  return out;
}

module.exports = { PracticeServer, jobs, FORMS, FIELDS: F };
