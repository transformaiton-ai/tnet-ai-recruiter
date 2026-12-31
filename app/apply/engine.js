// Prepares one application at a time and takes it as far as it may go (SPEC 6.7). The end of the road is
// "ready": a filled form with a picture of it. Submit happens on the user's click, or in Auto and Full
// auto when nothing on the form is the user's own step.
const fs = require('node:fs');
const path = require('node:path');
const studio = require('../resume/studio');
const sources = require('../discovery/sources');
const hunt = require('../discovery/hunt');
const questions = require('../qa/questions');
const qa = require('../qa/library');
const { docx } = require('../resume/docx');
const { readResume } = require('../profile/import');
const { plan, choose, askType } = require('./fields');
const { mayTick } = require('./truth');
const plans = require('../plans');
const allowance = require('./allowance');
const { stillOpen } = require('../discovery/lookup');
const { uid, now, clean, long, parse, norm } = require('../text');

// Before and during the form, then what happens after it was sent.
const STATES = { queued: 'In line', tailoring: 'Writing the resume', filling: 'Filling the form', needs_answer: 'Needs an answer', needs_you: 'Needs you', ready: 'Ready to submit', submitting: 'Submitting', later: 'Saved for later', failed: 'Did not work', skipped: 'Skipped', submitted: 'Submitted', responded: 'They replied', interview: 'Interview', offer: 'Offer', accepted: 'Accepted', declined: 'Declined by you', rejected: 'Not selected', ghosted: 'No reply' };
const BUSY = new Set(['tailoring', 'filling', 'submitting']), OPEN = ['queued', 'tailoring', 'filling', 'needs_answer', 'needs_you', 'ready', 'submitting', 'later', 'failed'], SENT = ['submitted', 'responded', 'interview', 'offer', 'accepted', 'declined', 'rejected', 'ghosted'];
const NEXT = /^(save (and|&) continue|save (and|&) next|next( step)?|continue|proceed|review( (my |your )?application)?|go to (next|review).*)\b/i, SEND = /\b(submit|send|finish|complete)\b.*\b(application|form)\b|^(submit|send|apply|finish|complete)( now)?$|^submit\b/i, APPLY = /^(apply( now| here| online| for this (job|position|role)| to this (job|position)| on company (web)?site)?|i'?m interested|start (my |your )?application|easy apply|quick apply)\b/i, BACK = /\b(back|cancel|previous|save (as draft|for later)|sign ?in|log ?in|linkedin|indeed|dropbox|google drive|autofill|import|share|refer|remove|delete)\b/i;
const SENT_TEXT = /(application (has been |was |is )?(successfully )?(submitted|received|sent|complete)|thank(s| you) for (applying|your application|your interest|submitting)|we('ve| have) received your application|successfully applied)/i;
// The words above also stand in job ads ("thank you for your interest"). So they only count when they are new
// on the page, or when the form they stand next to is gone.
const said = t => [...String(t || '').matchAll(new RegExp(SENT_TEXT.source, 'gi'))].length, isForm = p => p.fields.some(f => f.type === 'file' || f.required);
const ALREADY = /(you('ve| have) already (applied|submitted)|already applied (to|for) this|you applied (on|to this))/i;
// The words in front of a waiting tab's title.
const TAB = { ready: 'Press Submit', needs_answer: 'Question for you', needs_you: 'Your turn', sign_in: 'Sign in' };
const LOOKS = { near: [10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600], far: [60, 150, 300, 720] }; // seconds between two looks at a tab in Chrome; each one is a step of the plan
const WAITS = new Set(['limit', 'chrome', 'auth', 'missing']); // the plan or Chrome is not there: the job itself is fine
const LIVE_PAGES = 3; // forms kept open while they wait; older ones are filled again when needed

class Applier {
  constructor(ctx) { this.ctx = ctx; this.pages = new Map(); this.running = null; this.sending = new Set(); this.tried = new Set(); this.stop = false; this.seen = new Map(); this.looks = new Map(); }
  get store() { return this.ctx.store; }

  // ---------- records ----------
  row(id) { const a = this.store.get('SELECT * FROM application WHERE id=?', id); if (!a) throw new Error('That application is gone.'); return a; }
  set(id, state, extra = {}) {
    const cols = Object.entries({ state, updated_at: now(), waiting_since: ['needs_answer', 'needs_you'].includes(state) ? now() : null, waiting_for: null, progress: null, ...extra });
    this.store.run(`UPDATE application SET ${cols.map(([k]) => `${k}=?`).join(',')} WHERE id=?`, ...cols.map(([, v]) => (v && typeof v === 'object' ? JSON.stringify(v) : v ?? null)), id);
    this.event(id, state, extra.waiting_for || extra.notes || ''); this.ctx.changed?.();
  }
  event(id, kind, detail = '') { this.store.run('INSERT INTO application_event (application_id,at,kind,detail) VALUES (?,?,?,?)', id, now(), kind, clean(typeof detail === 'string' ? detail : JSON.stringify(detail), 1000)); }
  say(id, text) { this.store.run('UPDATE application SET progress=?, updated_at=? WHERE id=?', text, now(), id); this.ctx.changed?.(); }
  log(text, ref = null) { this.store.run('INSERT INTO run_log (at,kind,text,ref) VALUES (?,?,?,?)', now(), 'apply', clean(text, 400), ref); }

  add(jobId, { creativity } = {}) {
    const job = hunt.getJob(this.store, jobId), was = this.store.get('SELECT * FROM application WHERE job_id=?', jobId);
    if ((job.scam_score || 0) >= hunt.SUSPICIOUS) throw new Error('This job looks like a scam, so Alo won’t apply. The reasons are on its card.');
    if (was) { if (SENT.includes(was.state)) throw new Error('You already applied to this job.'); if (['skipped', 'later', 'failed'].includes(was.state)) this.set(was.id, 'queued'); return was.id; }
    this.room(1);
    const id = uid('app'), src = this.store.get('SELECT source_id FROM job_listing WHERE job_id=? AND url IS ? LIMIT 1', jobId, job.apply_url)?.source_id || this.store.get('SELECT source_id FROM job_listing WHERE job_id=? LIMIT 1', jobId)?.source_id || 'manual';
    this.store.run('INSERT INTO application (id,job_id,state,source_id,creativity,created_at,updated_at) VALUES (?,?,?,?,?,?,?)', id, jobId, 'queued', src, creativity || this.ctx.settings().creativity, now(), now());
    this.store.run("UPDATE job SET status='queue' WHERE id=?", jobId); this.event(id, 'queued'); this.ctx.changed?.(); return id;
  }

  // How many more applications the plan allows in these 24 hours. One that is still on its way counts too.
  left() {
    const v = allowance.view(this.ctx);
    const going = this.store.get("SELECT COUNT(*) n FROM application a WHERE (state IN ('queued','tailoring','filling','submitting') OR (state='needs_answer' AND updated_at>=?)) AND NOT EXISTS (SELECT 1 FROM application_event e WHERE e.application_id=a.id AND e.kind IN ('ready','submitted'))", v.since).n;
    return Math.max(0, v.left - going);
  }
  room(n) { if (this.left() >= n) return; const v = allowance.view(this.ctx); throw plans.needsPlan(v.left ? `Your plan covers ${v.perDay} applications a day, and Alo is still working on the last of them.` : allowance.usedUp(v), 'allowance'); }

  // ---------- files ----------
  letterFile(app, job, text) {
    const p = studio.profileOrStop(this.store), dir = path.join(this.ctx.dir, 'resumes', app.resume_id || app.id), file = path.join(dir, studio.fileName(p, 'Cover Letter ' + job.company) + '.docx'); fs.mkdirSync(dir, { recursive: true });
    const blocks = [{ t: 'name', text: `${p.contact.first_name} ${p.contact.last_name}` }, { t: 'contact', text: [p.contact.phone, p.contact.email].filter(Boolean).join(' | ') }, ...text.split(/\n+/).filter(Boolean).map(t => ({ t: 'para', text: t }))];
    fs.writeFileSync(file, docx(blocks, this.ctx.settings().template, { title: 'Cover letter', author: `${p.contact.first_name} ${p.contact.last_name}` })); return file;
  }
  async resume(app, job) {
    if (app.resume_id) { const r = studio.get(this.store, app.resume_id); if (r.files.docx) return r; return studio.exportFiles(this.ctx, app.resume_id); }
    if (this.ctx.settings().tailor === false) { // the user wants the main resume to go everywhere
      const main = studio.latestMaster(this.store); if (!main) throw new Error('Make your main resume in Resume Studio first, or switch on “Optimize my resume for each job”.');
      this.store.run('UPDATE application SET resume_id=? WHERE id=?', main.id, app.id); const r = studio.get(this.store, main.id); return r.files.docx ? r : studio.exportFiles(this.ctx, main.id);
    }
    this.set(app.id, 'tailoring', { progress: 'Writing a resume for this job' });
    const made = await studio.tailor(this.ctx, job.id, { creativity: app.creativity }); this.store.run('UPDATE application SET resume_id=? WHERE id=?', made.id, app.id);
    this.say(app.id, 'Checking the resume'); return studio.exportFiles(this.ctx, made.id);
  }

  // ---------- the way through a form ----------
  page(id) { const h = this.pages.get(id); return h && h.alive ? h : null; }
  async open(app, job) {
    let h = this.page(app.id);
    if (!h) {
      const waiting = [...this.pages.keys()].filter(k => k !== app.id && !this.sending.has(k)); let over = waiting.length - LIVE_PAGES + 1;
      for (const k of waiting) { if (over <= 0) break; if (await this.page(k)?.busy?.()) continue; this.closePage(k); over--; } // never the one the user is working on
      h = await this.ctx.openHands({ id: app.id, job }); this.pages.set(app.id, h); h.onClosed?.(() => { if (this.pages.get(app.id) === h) this.pages.delete(app.id); });
    }
    await h.open(job.apply_url); return h;
  }
  closePage(id) { const h = this.pages.get(id); this.pages.delete(id); clearTimeout(this.looks.get(id)); this.looks.delete(id); try { h?.close(); } catch {} }
  closeAll() { for (const id of [...this.pages.keys()]) this.closePage(id); }

  async prepare(id, { resumePage = false } = {}) {
    if (this.running) throw new Error('Alo is already on another application. One at a time.');
    this.running = id; this.stop = false;
    let app = this.row(id); const job = hunt.getJob(this.store, app.job_id);
    try {
      this.mayApply(app, job);
      if (!job.apply_url) { this.set(id, 'needs_you', { waiting_for: 'This job has no link to apply. Open the employer’s site, apply there, then mark it as submitted.' }); return 'needs_you'; }
      if (!resumePage && !this.page(id)) {
        this.set(id, 'tailoring', { progress: 'Checking that the job is still open' });
        if (await (this.ctx.stillOpen || stillOpen)(job) === false) return this.gone(id, job);
      }
      const resume = await this.resume(app, job); app = this.row(id); this.halt();
      this.set(id, 'filling', { progress: resumePage ? 'Going on with the form' : 'Opening the form' });
      const h = resumePage && this.page(id) ? this.page(id) : await this.open(app, job);
      return await this.waits(id, await this.walk(id, h, job, resume, resumePage));
    } catch (e) {
      if (e.halted) { this.set(id, 'queued'); return 'queued'; }
      if (WAITS.has(e.kind)) { this.set(id, 'queued', { notes: e.message }); this.closePage(id); throw e; } // not this job's fault: it stays in line
      if (e.silent && !this.tried.has(id)) { this.tried.add(id); this.closePage(id); this.set(id, 'queued', { notes: e.message }); return 'queued'; } // the page stayed silent, nothing was sent: one more try
      this.set(id, 'failed', { notes: e.message }); this.log(`${job.title} at ${job.company}: ${e.message}`, id); throw Object.assign(e, { appId: id });
    } finally { this.running = null; this.ctx.changed?.(); }
  }
  // LinkedIn and Indeed: never before the user accepted the warning and switched applying on, whatever
  // way the job came in.
  mayApply(app, job) {
    const host = (() => { try { return new URL(job.apply_url).hostname; } catch { return ''; } })(), id = /(^|\.)linkedin\.com$/.test(host) ? 'linkedin' : /(^|\.)indeed\.com$/.test(host) ? 'indeed' : app.source_id, src = this.store.get('SELECT * FROM source WHERE id=?', id);
    if (src?.gate) { const use = sources.canUse(this.store, id, 'apply'); if (!use.ok) throw new Error(use.reason); }
  }
  halt() { if (this.stop) throw Object.assign(new Error('Stopped.'), { halted: true }); }
  gone(id, job) { this.store.run("UPDATE job SET status='closed' WHERE id=?", job.id); this.set(id, 'skipped', { notes: 'The job is closed.' }); this.closePage(id); this.log(`${job.title} at ${job.company} is closed.`, id); return 'skipped'; }
  needsYou(id, why, needs = 'look') { this.set(id, 'needs_you', { waiting_for: why, needs }); this.ctx.notify?.(needs === 'sign_in' ? 'sign_in' : 'needs_you', { id, text: why }); return 'needs_you'; }
  // The site wants an account. Name and email are filled in, so signing up is quick. The password, the terms
  // and the button are the user's.
  async signIn(id, h, page, job) {
    const items = page.fields.filter(f => ['text', 'email'].includes(f.type) && !f.value && /name|e-?mail/i.test(f.label)).map(f => ({ f, value: qa.fromProfile(this.store, f.label) })).filter(x => x.value);
    // The tab is marked first: filling in can make a password manager step in, and then Chrome lets go of the tab.
    await h.mark(page.fields.filter(f => f.type === 'password').map(f => f.k), TAB.sign_in);
    const filled = items.length ? (await h.fillMany(items).catch(() => [])).some(Boolean) : false;
    return this.needsYou(id, `${job.company} needs an account. ${h.chrome ? 'In Chrome, open the tab marked “● Sign in”' : 'In Alo’s window'}, sign in, or choose a password and create the account${filled ? ' (your name and email are filled in)' : ''}. Then press “I’m signed in”. I never type passwords.`, 'sign_in');
  }

  // ---------- a form that waits for the user ----------
  // Its tab says so, and Alo looks now and then whether the user has sent it.
  async waits(id, state) {
    const h = this.page(id); if (!h || !['ready', 'needs_you', 'needs_answer'].includes(state)) return state;
    await h.flag?.(state === 'needs_you' && this.row(id).needs === 'sign_in' ? TAB.sign_in : TAB[state]); if (state !== 'needs_answer') this.follow(id); return state;
  }
  follow(id, near = false) {
    clearTimeout(this.looks.get(id)); const h = this.page(id); if (!h?.peek) return; let i = 0;
    const plan = h.chrome ? LOOKS[near ? 'near' : 'far'] : null, open = () => this.page(id) === h && ['ready', 'needs_you'].includes(this.row(id).state) && !this.sending.has(id);
    const next = () => { const s = plan ? plan[i++] : 4; if (!s) return; const t = setTimeout(look, s * (this.ctx.fast ? 150 : 1000)); t.unref?.(); this.looks.set(id, t); };
    const look = async () => {
      try { if (!open()) return; if (this.running === id) return next(); const p = await h.peek(); if (open() && this.went(id, p)) { await this.sent(id, p, h, 'you'); return; } if (open()) this.did(id, p); } catch { /* the page is loading, or gone */ }
      if (this.pages.get(id) === h) next();
    };
    next();
  }
  // Does the page say that the application is in?
  went(id, page) {
    const was = this.seen.get(id), n = said(page.text); if (!was || !n || page.fields.some(f => f.required && !f.value)) return false;
    return n > was.said || (was.form && !isForm(page));
  }
  see(id, page) { if (page.fields.length) this.seen.set(id, { said: said(page.text), form: isForm(page) }); }
  // What only the user can do on this form before it can go out.
  mustDo(id) { const ok = this.confirmed(id) || {}; return parse(this.row(id).left_json, []).filter(l => l.required && !l.done && !(l.label in ok)); }
  // The user did one of them on the page: it leaves the list of what is still theirs.
  did(id, page) {
    const left = parse(this.row(id).left_json, []); let n = 0; for (const l of left) if (l.required && !l.done && page.fields.some(f => f.label === l.label && f.value)) { l.done = true; n++; }
    if (n) { this.store.run('UPDATE application SET left_json=? WHERE id=?', JSON.stringify(left), id); this.ctx.changed?.(); }
  }

  async walk(id, h, job, resume, resumed = false) {
    const { store } = this, app = this.row(id); const answers = new Map(parse(app.answers_json, []).map(a => [a.label, a])), confirmed = this.confirmed(id), drafts = Object.fromEntries([...answers.values()].filter(a => a.written).map(a => [a.label, a.value]));
    let left = resumed ? parse(app.left_json, []) : [], stuck = 0, ahead = null; const seen = new Set();
    const letter = async () => { let t = this.row(id).cover_letter; if (!t) { this.say(id, 'Writing the cover letter'); t = await studio.letter(this.ctx, job.id); store.run('UPDATE application SET cover_letter=? WHERE id=?', t, id); } return t; };
    const files = { resume: resume.files.docx, resumeName: path.basename(resume.files.docx), letter: async () => this.letterFile(this.row(id), job, await letter()) };
    const keep = () => store.run('UPDATE application SET answers_json=?, left_json=? WHERE id=?', JSON.stringify([...answers.values()]), JSON.stringify(left), id);
    for (let step = 0; step < 16; step++) {
      this.halt();
      let page = ahead || await h.read(); ahead = null;
      if (page.flags.password && !page.flags.captcha && !page.flags.warning) { keep(); return this.signIn(id, h, page, job); }
      const stop = this.trouble(id, page, job); if (stop) { keep(); return stop; }
      this.see(id, page);
      if (!page.fields.length) {
        if (page.frames.length && !seen.has(page.frames[0])) { seen.add(page.frames[0]); await (h.enter ? h.enter(0) : h.open(page.frames[0])); continue; } // the form lives in a frame of a known system: open it directly
        const go = page.buttons.find(b => APPLY.test(b.text) && !BACK.test(b.text)) || (step ? page.buttons.find(b => NEXT.test(b.text)) : null);
        if (go && !seen.has(page.url + go.text)) { seen.add(page.url + go.text); await h.press(go); await h.settle(); continue; }
        keep(); return this.needsYou(id, 'I can’t find the application form on this page. Open it, go to the form, then press Continue.');
      }
      // Pages with an Apply button and only a search or newsletter box are not the form yet.
      const real = page.fields.filter(f => f.type === 'file' || f.required || /name|phone|resume|cv/i.test(f.label)), applyBtn = page.buttons.find(b => APPLY.test(b.text) && !BACK.test(b.text));
      if (!real.length && applyBtn && !page.buttons.some(b => SEND.test(b.text) && b.k !== applyBtn.k) && !seen.has(page.url + applyBtn.text)) { seen.add(page.url + applyBtn.text); await h.press(applyBtn); await h.settle(); continue; }

      // A resume upload often fills other fields by itself, so it goes first and the page is read again.
      const cx = { app, job, files, letter, drafts, confirmed, truth: this.mayTickTruth(app) };
      for (const f of page.fields.filter(x => x.type === 'file')) { const p = await plan(this.ctx, f, cx); if (p.do === 'upload') { this.say(id, `Uploading ${p.value}`); await h.upload(f, p.file); answers.set(p.label, { label: p.label, value: p.value, from: p.from }); } }
      if (page.fields.some(x => x.type === 'file')) page = await h.read();

      const todo = [], asks = [], user = [];
      for (const f of page.fields) {
        this.halt();
        const p = f.type === 'file' && [...answers.values()].some(a => a.label === (clean(f.label, 300) || 'A field without a name')) ? { do: 'skip' } : await plan(this.ctx, f, cx);
        if (p.do === 'fill' || p.do === 'combo') todo.push(p); else if (p.do === 'ask') asks.push(p); else if (p.do === 'user') user.push(p);
        else if (p.do === 'done') answers.set(p.label, { label: p.label, value: p.value, from: p.from, sensitive: p.sensitive, written: p.written });
      }
      this.say(id, todo.length ? `Filling ${todo.length} field${todo.length === 1 ? '' : 's'}` : 'Checking the form');
      const went = p => { if (p.qa_id) qa.used(store, p.qa_id); answers.set(p.label, { label: p.label, value: [].concat(p.value).join('; '), from: p.from, sensitive: p.sensitive, written: p.written, standing: p.standing }); };
      const refused = p => { if (!p.f.required) return; if (p.truth) user.push({ ...p, do: 'user', why: 'attestation', signs: true, required: true }); else if (p.sensitive && !p.standing) user.push({ ...p, do: 'user', why: p.sensitive, options: p.f.options || null, required: true }); else asks.push({ ...p, do: 'ask' }); };
      const go = [];
      for (const p of todo) {
        this.halt(); if (p.do !== 'combo') { go.push(p); continue; }
        // A list the site draws itself: choose from what it offers. Long ones only answer to typing.
        const best = l => (p.among ? p.among(l) : choose(l, p.value)); let pick = p.f.options?.length ? best(p.f.options) : null;
        if (!pick && (!p.f.options?.length || p.f.options.length >= 60)) { const list = await h.choices(p.f, String(p.value)); pick = list.length ? best(list.map(c => c.text)) : null; if (pick && h.pick) { await h.pick(list.find(c => c.text === pick)); went({ ...p, value: pick }); continue; } if (!pick) p.f.options = list.map(c => c.text); }
        if (pick) go.push({ ...p, value: pick, typed: String(p.value) }); else refused(p);
      }
      const took = go.length ? await h.fillMany(go) : []; go.forEach((p, i) => (took[i] ? went(p) : refused(p)));
      // A list the site draws itself only shows its choices once it is open.
      for (const a of asks) if (a.f.type === 'combo' && !a.f.options) { const list = await h.choices(a.f).catch(() => []); if (list.length) a.f.options = list.map(c => c.text).slice(0, 60); }
      left = [...left.filter(l => !user.some(u => u.label === l.label) && !answers.has(l.label)), ...user.map(u => ({ label: u.label, why: u.why, signs: !!u.signs, truth: !!u.truth, hint: u.hint || null, options: u.options || null, required: !!u.required, page: page.url }))]; keep();

      if (asks.length) {
        for (const a of asks) questions.ask(store, { applicationId: id, question: a.label, type: a.f.options?.length ? (askType(a.f) === 'yesno' ? 'yesno' : 'choice') : askType(a.f), options: a.f.options?.length ? a.f.options : null, onSilence: this.ctx.settings().whenSilent });
        this.set(id, 'needs_answer', { waiting_for: asks.length === 1 ? asks[0].label : `${asks.length} questions` }); this.ctx.notify?.('question', { id, n: asks.length, text: asks[0].label, job: `${job.title} at ${job.company}` }); return 'needs_answer';
      }
      // Look again: did the page take every value?
      const after = go.length || !h.chrome ? await h.read() : page, bad = todo.filter(p => p.do === 'fill').filter(p => { const f = after.fields.find(x => x.k === p.f.k); return f && !f.value && !['checks'].includes(f.type); });
      if (bad.length) { keep(); await h.mark(bad.map(p => p.f.k)); return this.needsYou(id, `The page did not take my answer for “${bad[0].label}”. Fill it in the window, then press Continue.`); }

      const buttons = after.buttons.filter(b => !BACK.test(b.text)), next = buttons.find(b => NEXT.test(b.text)), send = buttons.filter(b => SEND.test(b.text)).sort((a, b) => Number(b.submit) - Number(a.submit))[0], must = user.filter(u => u.required);
      if (next && !(send && send.submit && !next.submit)) {
        if (must.length) { await h.mark(must.map(u => u.f.k), TAB.needs_you); return this.needsYou(id, must.length === 1 ? `Only you can answer this: ${must[0].label}` : `${must.length} questions here only you can answer.`, 'steps'); }
        const before = this.sign(after); await h.press(next); await h.settle();
        const now2 = await h.read(), errors = now2.fields.filter(f => f.error);
        if (this.sign(now2) === before || errors.length) {
          if (errors.length) { await h.mark(errors.map(f => f.k)); return this.needsYou(id, `The site wants something changed: ${errors[0].label}: ${errors[0].error}`); }
          if (++stuck > 1) return this.needsYou(id, 'The page does not go on when I press its button. Take a look, then press Continue.');
        } else stuck = 0;
        ahead = now2; continue;
      }
      if (send) return this.ready(id, h, job, left, answers, user, after);
      return this.needsYou(id, 'I filled this page but found no button to go on. Take a look, then press Continue.');
    }
    return this.needsYou(id, 'This form has more pages than I expected. Take a look, then press Continue.');
  }
  sign(page) { return page.url + '|' + page.fields.map(f => f.label + f.type).join('|').slice(0, 3000); }

  // Pages where Alo stops.
  trouble(id, page, job) {
    if (page.flags.warning) { this.ctx.siteStop?.(this.row(id).source_id, 'The site warned about automated activity.'); return this.needsYou(id, 'This site shows a warning about automated activity. I stopped using it for today.', 'robot'); }
    if (page.flags.captcha) { this.ctx.siteStop?.(this.row(id).source_id, 'The site asked for a robot check.'); return this.needsYou(id, 'The site wants to know you are a person. Do the check on the page, then press Continue.', 'robot'); }
    if (page.flags.password) return this.needsYou(id, `${job.company} needs an account. Sign in or create one yourself, then press Continue. I never type passwords.`, 'sign_in');
    if (page.flags.closed && !page.fields.length) return this.gone(id, job);
    if (this.went(id, page)) return this.sent(id, page, this.page(id), 'you');
    if (ALREADY.test(page.text) && !isForm(page) && !page.buttons.some(b => APPLY.test(b.text))) return this.sent(id, page, this.page(id), 'you', 'The site says you already applied');
    return null;
  }

  async ready(id, h, job, left, answers, user, page) {
    const dir = path.join(this.ctx.dir, 'jobs', job.id), byItself = this.auto(id, left, answers); fs.mkdirSync(dir, { recursive: true });
    // In Chrome a picture costs a step. When Alo goes straight on, the picture of the confirmation is the proof.
    const file = path.join(dir, 'form.jpg'); if (!(byItself && h.chrome)) try { fs.writeFileSync(file, await h.shot()); } catch (e) { this.event(id, 'no_picture', e.message); }
    if (user.length) await h.mark(user.map(u => u.f.k), byItself ? '' : TAB.ready);
    this.set(id, 'ready', { evidence_path: fs.existsSync(file) ? file : null, answers_json: [...answers.values()], left_json: left });
    this.log(`${job.title} at ${job.company} is ready to submit.`, id);
    if (byItself) return this.submit(id, { auto: true, inside: true, page });
    this.ctx.notify?.('ready', { id, text: `${job.title} at ${job.company}`, must: left.filter(l => l.required).length }); return 'ready';
  }
  // May this one go out without a click? Never when the form has a step that belongs to the user.
  auto(id, left, answers) {
    const s = this.ctx.settings(), app = this.row(id), src = this.store.get('SELECT * FROM source WHERE id=?', app.source_id);
    if (src?.user_submits || app.approved === 2) return false;
    // Approved on the daily list: the user agreed that Alo sends it, open questions from confirmed facts included.
    // Voluntary questions that only the user may answer stay empty. A required one still holds it.
    if (app.approved === 1) return !left.some(l => l.required);
    // Everything else goes out alone only while auto mode is on. Without it, a job the user had prepared waits for them.
    if (!s.autopilot || s.applyMode === 'review' || left.length || src?.user_submits || [...answers.values()].some(a => a.sensitive && a.sensitive !== 'personal' && a.sensitive !== 'normal' && !a.standing || a.written)) return false;
    if (s.applyMode === 'auto') return true;
    return this.store.get("SELECT COUNT(*) n FROM application WHERE source_id=? AND mode='review' AND submitted_at IS NOT NULL", app.source_id).n >= 5;
  }

  // Answers to user-only questions that the user confirmed for this one application.
  confirmed(id) { const e = this.store.get("SELECT detail FROM application_event WHERE application_id=? AND kind='confirmed_answers' ORDER BY id DESC", id); return e ? parse(e.detail, {}) : null; }
  confirm(id, given) {
    const left = parse(this.row(id).left_json, []), ok = {};
    for (const [label, v] of Object.entries(given || {})) { const l = left.find(x => x.label === label); if (l && !l.signs && l.why !== 'never_auto' && clean(v)) ok[label] = clean(v, 300); }
    this.store.run('INSERT INTO application_event (application_id,at,kind,detail) VALUES (?,?,?,?)', id, now(), 'confirmed_answers', JSON.stringify({ ...this.confirmed(id), ...ok })); return Object.keys(ok).length;
  }

  // The switch "Tick “I certify this is true” for me". Never for sites where the user submits, like USAJOBS.
  mayTickTruth(app) { return this.ctx.settings().truthBoxes === true && !this.store.get('SELECT user_submits FROM source WHERE id=?', app.source_id)?.user_submits; }

  // When Claude stops before the button was pressed, nothing is lost: the form is filled again and sent, once.
  async submit(id, o = {}) {
    try { return await this.waits(id, await this.press(id, o)); } catch (e) {
      if (!(e.again || e.silent) || o.inside || o.second || this.row(id).state !== 'ready') throw e;
      this.event(id, 'again', e.message); this.closePage(id); return this.submit(id, { ...o, page: null, second: true });
    }
  }
  async press(id, { auto = false, inside = false, page: seen = null } = {}) {
    const app = this.row(id), job = hunt.getJob(this.store, app.job_id), src = this.store.get('SELECT * FROM source WHERE id=?', app.source_id);
    if (app.state !== 'ready') throw new Error('This application is not ready to submit.');
    if (src?.user_submits) throw new Error('You always submit government applications yourself. Open the form and press its button.');
    // A finished form can be sent while Alo works on another application: each has its own window.
    if (this.sending.has(id)) throw new Error('This one is being sent already.');
    if (!inside && this.running && !this.page(id)) throw new Error('Its form is closed, and Alo is on another application. Try again in a few minutes.');
    this.sending.add(id);
    try {
      let h = this.page(id);
      if (!h) { // the window was closed or the app restarted: fill it again from the saved answers
        const s = await this.prepare(id); if (s !== 'ready') return s; h = this.page(id);
      }
      let page = seen || await h.read();
      // Switched on after the form was filled: tick those boxes now.
      const boxes = this.mayTickTruth(app) ? page.fields.filter(f => f.required && !f.value && f.type === 'checkbox' && mayTick(f)) : [];
      if (boxes.length) { await h.fillMany(boxes.map(f => ({ f, value: 'yes' }))); page = await h.read(); this.event(id, 'ticked', boxes.map(f => f.label).join(' / ')); }
      const blank = page.fields.filter(f => f.required && !f.value), stop = this.trouble(id, page, job); if (stop) return stop;
      if (blank.length && !auto) { await h.mark(blank.map(f => f.k)); await h.show(TAB.ready); this.sending.delete(id); this.follow(id, true); throw new Error(`One step is yours first: “${clean(blank[0].label, 120)}”${blank.length > 1 ? ` and ${blank.length - 1} more` : ''}. I opened the form. Do it there and press Submit on the page, or let Alo press it.`); }
      if (blank.length) { await h.mark(blank.map(f => f.k)); return this.needsYou(id, `Still empty: ${blank[0].label}. ${blank.length > 1 ? `And ${blank.length - 1} more. ` : ''}Fill it in the window, then press Continue.`); }
      const btn = page.buttons.filter(b => SEND.test(b.text) && !BACK.test(b.text)).sort((a, b) => Number(b.submit) - Number(a.submit))[0];
      if (!btn) return this.needsYou(id, 'I can’t see the Submit button any more. Take a look at the window.');
      this.see(id, page); this.set(id, 'submitting', { mode: auto ? (app.approved === 1 ? 'approved' : this.ctx.settings().applyMode) : 'review' }); // saved before the press, so a crash can't send it twice
      await h.press(btn, { send: true });
      for (let i = 0; i < 12; i++) {
        await h.settle(4000); const after = await h.read();
        if (this.went(id, after)) return await this.sent(id, after, h);
        const errors = after.fields.filter(f => f.error); if (errors.length) { await h.mark(errors.map(f => f.k)); return this.needsYou(id, `The site did not accept it yet: ${errors[0].label}: ${errors[0].error}`); }
        if (after.flags.captcha) return this.trouble(id, after, job);
        await new Promise(r => setTimeout(r, this.ctx.fast ? 20 : 1200));
      }
      return this.needsYou(id, 'I pressed Submit but saw no confirmation. Look at the window: if it went through, press “I submitted it”.');
    } catch (e) {
      if (this.row(id).state !== 'submitting') throw e;
      // It may have gone out. So it never goes back in line, whatever went wrong: that could send it twice.
      this.event(id, 'unclear', e.message); return this.needsYou(id, `Something went wrong after I pressed Submit. Look at the ${this.page(id) ? 'form' : 'site or your mail'}: if it went through, press “I submitted it”.`);
    }
    finally { this.sending.delete(id); this.ctx.changed?.(); }
  }
  // "who" pressed Submit: Alo, or the user on the page. The last page is kept as a picture, and its tab closed.
  async sent(id, page, h = this.page(id), who = '', words = '') {
    const app = this.row(id), job = hunt.getJob(this.store, app.job_id), number = page.text.match(/(?:confirmation|reference|application)(?: (?:number|id|code|#))?\s*[:#]?\s*([A-Z]{0,5}-?[A-Z0-9]*\d[A-Z0-9-]{3,})/i)?.[1] || '';
    // It went through, so that is saved first. The picture comes after: nothing that goes wrong with it may leave a sent application open.
    this.set(id, 'submitted', { submitted_at: now(), confirmation: words || number || clean(page.text.match(SENT_TEXT)?.[0] || 'Confirmed by the site', 120), mode: who || app.mode || 'review' });
    this.store.run("UPDATE job SET status='applied' WHERE id=?", job.id); questions.drop(this.store, id); this.log(`Applied to ${job.title} at ${job.company}.`, id); this.ctx.notify?.('submitted', { id, text: `${job.title} at ${job.company}` });
    const dir = path.join(this.ctx.dir, 'jobs', job.id), file = path.join(dir, 'confirmation.jpg'); fs.mkdirSync(dir, { recursive: true }); try { if (h?.alive) { await h.thanks?.(SENT_TEXT.source); fs.writeFileSync(file, await h.shot()); this.store.run('UPDATE application SET evidence_path=? WHERE id=?', file, id); this.ctx.changed?.(); } } catch (e) { this.event(id, 'no_picture', e.message); }
    this.seen.delete(id); if (h?.chrome) this.closePage(id); else setTimeout(() => this.closePage(id), this.ctx.fast ? 0 : 2500).unref?.(); return 'submitted';
  }
  // Their mail says "we got your application" while the form still waits here: then it did go through.
  arrived(id, at = now()) {
    const a = this.row(id); if (!['ready', 'needs_you', 'submitting'].includes(a.state)) return false;
    this.set(id, 'submitted', { submitted_at: at, confirmation: 'Confirmed by their email' }); this.store.run("UPDATE job SET status='applied' WHERE id=?", a.job_id); questions.drop(this.store, id); this.closePage(id); return true;
  }
  // The user pressed Submit on the site themselves.
  async markSubmitted(id) {
    const h = this.page(id), app = this.row(id); if (h && !SENT.includes(app.state)) { const p = await (h.peek ? h.peek() : h.read()).catch(() => null); if (p && said(p.text) && !p.fields.some(f => f.required && !f.value)) return this.sent(id, p, h, 'you'); }
    if (SENT.includes(app.state)) return app.state;
    this.set(id, 'submitted', { submitted_at: now(), confirmation: 'You said you submitted it', mode: 'you' }); this.store.run("UPDATE job SET status='applied' WHERE id=?", app.job_id); questions.drop(this.store, id); this.closePage(id); return 'submitted';
  }
  // Takes the user to the form. Is its page closed, Alo opens and fills it again first.
  async show(id) {
    let h = this.page(id); const again = !h;
    if (!h && ['ready', 'needs_you'].includes(this.row(id).state)) { const r = await this.prepare(id); if (SENT.includes(r)) return { sent: true }; h = this.page(id); }
    if (!h) throw new Error('This form is not open. Press Try again first.');
    const a = this.row(id), front = await h.show(a.needs === 'sign_in' ? TAB.sign_in : TAB[a.state] || TAB.needs_you); this.follow(id, true); return { front: front !== false, tab: h.mine || '', again };
  }
  later(id, state = 'later') { if (BUSY.has(this.row(id).state) && this.running === id) this.stop = true; questions.drop(this.store, id); this.set(id, state); this.closePage(id); if (state === 'skipped') this.store.run("UPDATE job SET status='skipped' WHERE id=?", this.row(id).job_id); }

  // After a crash, a restart or a night of sleep.
  recover() {
    for (const a of this.store.all("SELECT * FROM application WHERE state IN ('tailoring','filling','submitting')")) {
      if (a.state === 'submitting') this.set(a.id, 'needs_you', { waiting_for: 'AI Recruiter closed just as it pressed Submit. Check your mail for a confirmation. If it arrived, press “I submitted it”.' });
      else this.set(a.id, 'queued');
    }
  }
}

const list = store => store.all('SELECT a.*, j.title, j.company, j.location, j.apply_url, j.fit_score, s.name source_name, s.user_submits FROM application a JOIN job j ON j.id=a.job_id LEFT JOIN source s ON s.id=a.source_id ORDER BY a.updated_at DESC').map(a => ({ id: a.id, jobId: a.job_id, title: a.title, company: a.company, location: a.location, url: a.apply_url, fit: a.fit_score, source: a.source_name || 'Added by you', userSubmits: !!a.user_submits, state: a.state, label: STATES[a.state] || a.state, progress: a.progress, waiting: a.waiting_for, needs: a.state === 'needs_you' ? a.needs || 'look' : null, approved: a.approved, notes: a.notes, resumeId: a.resume_id, letter: a.cover_letter, creativity: a.creativity, answers: parse(a.answers_json, []), left: parse(a.left_json, []), confirmation: a.confirmation, picture: !!a.evidence_path, submittedAt: a.submitted_at, updatedAt: a.updated_at, mode: a.mode, createdAt: a.created_at }));
const history = (store, id) => store.all("SELECT at, kind, detail FROM application_event WHERE application_id=? AND kind<>'confirmed_answers' ORDER BY id DESC LIMIT 40", id).map(e => ({ ...e, label: STATES[e.kind] || { ticked: 'Ticked with your permission', no_picture: 'No picture of the page', unclear: 'Not clear if it was sent', again: 'Alo started again' }[e.kind] || e.kind }));
// Stages after sending are the user's to change (the pipeline from TNet Jobs Finder).
function stage(store, id, state) {
  if (![...SENT, 'skipped', 'later'].includes(state)) throw new Error('Unknown stage.');
  const a = store.get('SELECT * FROM application WHERE id=?', id); if (!a) throw new Error('That application is gone.');
  store.run('UPDATE application SET state=?, submitted_at=CASE WHEN ? THEN COALESCE(submitted_at,?) ELSE submitted_at END, updated_at=? WHERE id=?', state, SENT.includes(state) ? 1 : 0, now(), now(), id);
  store.run('INSERT INTO application_event (application_id,at,kind,detail) VALUES (?,?,?,?)', id, now(), state, 'Changed by you');
}
const note = (store, id, text) => store.run('INSERT INTO application_event (application_id,at,kind,detail) VALUES (?,?,?,?)', id, now(), 'note', long(text, 2000));

module.exports = { WAITS, Applier, STATES, OPEN, SENT, BUSY, list, history, stage, note, SENT_TEXT, norm };
