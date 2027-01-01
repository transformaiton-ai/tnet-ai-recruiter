// Everything a screen may ask for. Each entry gets the current desk. "work" entries use the AI or a site:
// one of each kind runs at a time, and Pause and the tray know about them.
const fs = require('node:fs');
const path = require('node:path');
const settings = require('./settings');
const sources = require('./discovery/sources');
const boards = require('./boards/setup');
const hunt = require('./discovery/hunt');
const P = require('./profile/profile');
const extract = require('./profile/extract');
const career = require('./profile/interview');
const review = require('./profile/review');
const photo = require('./profile/photo');
const linkedin = require('./boards/linkedin');
const rank = require('./resume/score');
const ranker = require('./resume/ranker');
const daily = require('./apply/daily');
const routes = require('./profile/routes');
const jobsFinder = require('./profile/jobsfinder');
const { readResume } = require('./profile/import');
const { RESUME } = require('./practice/sample');
const studio = require('./resume/studio'), designs = require('./resume/designs');
const T = require('./resume/terms');
const qa = require('./qa/library');
const questions = require('./qa/questions');
const apply = require('./apply/engine');
const autopilot = require('./apply/autopilot');
const allowance = require('./apply/allowance');
const inbox = require('./mail/inbox');
const queue = require('./mail/queue');
const rules = require('./mail/rules');
const connect = require('./mail/connect');
const Cal = require('./calendar/interviews');
const prep = require('./interviews/prep');
const coach = require('./coach/coach');
const dash = require('./insights/dashboard');
const monitor = require('./monitor');
const offers = require('./insights/offers');
const { MODELS } = require('./speech/whisper');
const { now, clean, parse, norm, localDay } = require('./text');

const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const picture = f => { try { return f && fs.existsSync(f) ? 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64') : null; } catch { return null; } };

// "3" to "How many years of Kafka?" is also a fact, so later resumes and scores know it.
function yearsFact(store, question, value) {
  const known = /\byears?\b/i.test(question) ? T.claims(question) : [], v = String(value).trim(), n = Number(v); if (known.length !== 1 || v === '' || !Number.isFinite(n) || n < 0) return;
  const label = question.match(new RegExp(known[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'))?.[0] || known[0]; P.addFact(store, { kind: 'skill', label, years: n || null, level: n ? 'used it' : 'no' }, { source: 'answer', verified: 1 });
}

// What Alo made better: the resume the user came with against the one he wrote, part by part.
function better(d) {
  const a = importScore(d), b = masterScore(d); if (!a || !b) return a || b ? { before: a, after: b, parts: [] } : null;
  return { before: a, after: b, parts: b.parts.map(p => { const was = a.parts.find(x => x.id === p.id || x.label === p.label); return { label: p.label, of: p.of, before: was ? was.got : 0, after: p.got }; }) };
}
// Reads a resume, or the words of a LinkedIn page, into the Career profile. Everything waits there for the user's yes.
async function importResume(d, { file, text }) {
  const step = s => { d.progress.import = { step: s, at: Date.now() }; d.ctx.changed(); };
  try {
    step('open'); const r = file ? await readResume(fs.readFileSync(file), path.basename(file)) : { text, kind: 'text', layout: [] }; if (clean(r.text).length < 80) throw new Error('I found almost no text in there. If it is a scan, paste the text instead.');
    const layout = [...r.layout, ...(clean(r.headerText).length > 8 ? ['header'] : [])], out = await extract.importResume(d.store, d.ctx.brain, r.text, { step, layout }); step('check'); await new Promise(x => setTimeout(x, d.practice ? 50 : 700)); return { ...out, layout };
  } finally { d.progress.import = null; d.ctx.changed(); }
}
const importScore = d => rank.ofImport(P.read(d.store), d.store.setting('importedResume', null));
const profile = d => ({ review: review.view(d.store), sheet: career.sheet(d.store), photo: photo.url(d), imported: d.store.setting('importedResume', null), score: importScore(d), masterScore: masterScore(d), better: better(d), linkedin: linkedin.view(d.store), contact: P.contact(d.store), ready: P.contactReady(d.store), ...P.read(d.store), counts: P.counts(d.store), kinds: P.KINDS, interview: { open: career.open(d.store), progress: career.progress(d.store), last: career.turns(d.store).filter(t => t.answered_at && !t.skipped).slice(-6) }, routes: routes.all(d.store), jobsFinder: !d.practice && jobsFinder.available(), jobsFinderResume: !!P.pref(d.store, 'jobs_finder_resume'), sample: RESUME });
const masterScore = d => { const m = studio.latestMaster(d.store); return m ? ranker.measure(d.store, studio.get(d.store, m.id)) : null; };
const status = d => { const s = d.ctx.settings(), batch = d.autopilot.batchView(); return { on: s.autopilot, text: d.applier.running ? 'Working' : d.autopilot.gate() || (s.autopilot || batch ? d.autopilot.status : 'Off'), running: d.applier.running, today: allowance.view(d.ctx).used, quota: autopilot.quotaOf(d.ctx), batch, last: d.autopilot.batchView(d.store.setting('lastBatch', null)), mode: s.applyMode, stops: d.store.setting('siteStops', {}) }; };

// What the user can set right on Job hunt. The same answers as in the Career profile.
const CRITERIA = ['work_style', 'zip', 'miles', 'salary_floor', 'contract', 'hourly_floor', 'industries', 'deal_breakers'];
const SCREENS = {
  home: d => {
    const c = P.counts(d.store), g = career.progress(d.store), apps = d.store.all('SELECT state FROM application'), n = s => apps.filter(a => s.includes(a.state)).length;
    const m = d.store.setting('morning', null);
    return { better: better(d), morning: m && m.day === localDay() ? m : null, review: review.view(d.store), daily: daily.size(d) ? daily.build(d).jobs.length : 0, profile: { ready: P.contactReady(d.store), ...c }, interviewLeft: g.reduce((x, p) => x + p.left, 0), routes: routes.all(d.store).filter(r => r.chosen).map(r => r.title), wanted: hunt.searches(d.store), master: !!studio.latestMaster(d.store), hunted: d.store.setting('lastHunt', null)?.at || null, digest: hunt.digest(d.store).map(hunt.view), ready: n(['ready']), needs: n(['needs_answer', 'needs_you']), submitted: n(apply.SENT), autopilot: status(d), questions: questions.open(d.store), drafts: inbox.todo(d.store), interviews: Cal.all(d.store).filter(i => ['booked', 'moved'].includes(i.status) && Date.parse(i.ends_at) > Date.now()).slice(0, 3), log: d.store.all('SELECT at, kind, text FROM run_log WHERE at>=? ORDER BY id DESC LIMIT 12', dayStart()) };
  },
  profile,
  resume: (d, id) => { const list = studio.all(d.store).map(r => ({ ...r, job: r.job_id ? d.store.get('SELECT title, company FROM job WHERE id=?', r.job_id) : null })), pick = id && list.some(r => r.id === id) ? id : list[0]?.id; return { list, current: pick ? scored(d, studio.get(d.store, pick)) : null, photo: !!photo.url(d), better: better(d), templates: designs.menu(), levels: studio.LEVELS, ready: P.contactReady(d.store) && P.counts(d.store).roles > 0 }; },
  boards: d => boards.view(d.store),
  linkedin: d => { const e = [...d.monitor.pages.values()].filter(x => x.site === 'linkedin').pop(); return { ...linkedin.view(d.store), photo: photo.url(d), ready: review.view(d.store).ready, tab: e ? { id: e.id, keep: !!e.h.keep, chrome: e.chrome } : null }; },
  linkedinPicture: d => ({ image: picture(linkedin.picture(d.store)) }),
  hunt: d => ({ ...hunt.board(d.store), criteria: hunt.criteria(d.store), sheet: career.sheet(d.store).filter(x => CRITERIA.includes(x.key)), daily: daily.build(d), ready: review.view(d.store), progress: d.progress.hunt || '', on: sources.list(d.store).filter(s => s.enabled_search && !s.locked).length }),
  job: (d, id) => { const j = hunt.one(d.store, id), app = j.application ? apply.list(d.store).find(a => a.id === j.application.id) : null; return { ...j, app, resume: app?.resumeId ? studio.get(d.store, app.resumeId) : studio.all(d.store).filter(r => r.job_id === id).map(r => studio.get(d.store, r.id))[0] || null }; },
  applications: d => ({ list: apply.list(d.store), autopilot: status(d), questions: questions.open(d.store), states: apply.STATES, sent: apply.SENT, cost: dash.cost(d.store, null, autopilot.quotaOf(d.ctx)) }),
  application: (d, id) => { const a = apply.list(d.store).find(x => x.id === id); if (!a) throw new Error('That application is gone.'); return { ...a, history: apply.history(d.store, id), image: picture(d.applier.row(id).evidence_path), resume: a.resumeId ? studio.get(d.store, a.resumeId) : null, open: !!d.applier.page(id), must: a.state === 'ready' ? d.applier.mustDo(id).map(l => l.label) : [], questions: questions.open(d.store).filter(q => q.application_id === id), sentStates: apply.SENT, confirmed: d.applier.confirmed(id) || {} }; },
  monitor: d => ({ ...d.monitor.view(d), questions: questions.open(d.store), autopilot: status(d) }),
  log: d => ({ list: monitor.log(d.store, f => !!f && fs.existsSync(f)), open: monitor.unfinished(d.store), today: localDay() }),
  shot: (d, id) => { const a = d.store.get('SELECT a.evidence_path f, j.title, j.company FROM application a JOIN job j ON j.id=a.job_id WHERE a.id=?', String(id)); return { image: picture(a?.f), title: a ? `${a.title} at ${a.company}` : '' }; },
  answers: d => ({ rows: qa.rows(d.store).map(r => ({ ...r, job: r.context?.job_id ? d.store.get('SELECT title, company FROM job WHERE id=?', r.context.job_id) : null })), questions: questions.open(d.store) }),
  inbox: d => {
    const c = d.practice ? null : d.connector(), box = c?.mail, s = d.ctx.settings(), all = c ? c.found.filter(f => f.mail).length : 1;
    return { ...inbox.view(d.store), practice: d.practice, connected: d.practice || !!box, canSend: d.practice || !!c.canSend, canTrash: d.practice || !!c.canTrash, box: d.practice ? { label: 'Practice mailbox', address: 'you@practice.example', others: 0 } : box ? { label: box.label, address: s.mailAddress || box.address || '', others: all - 1 } : null, auto: s.mailAuto };
  },
  rules: d => ({ ...rules.all(d.ctx), lessons: queue.lessons(d.store), auto: d.ctx.settings().mailAuto, connected: d.practice || !!d.connector().mail, canSend: d.practice || d.connector().canSend, calendar: d.practice || !!d.connector().cal }),
  calendar: d => ({ list: Cal.all(d.store).filter(i => i.status !== 'live'), connected: d.practice || !!d.connector().cal }),
  prep: d => ({ interviews: Cal.all(d.store).filter(i => ['booked', 'moved', 'done'].includes(i.status)).map(i => ({ ...i, transcript: !!i.transcript_path })), past: prep.past(d.store), modes: prep.MODES, coach: d.coach.view() }),
  tryout: d => ({ coach: d.coach.view() }),
  mock: (d, id) => prep.view(d.store, id),
  pack: (d, id) => ({ interview: id ? Cal.all(d.store).find(i => i.id === id) || null : null }),
  transcript: (d, id) => ({ interview: Cal.all(d.store).find(i => i.id === id), text: coach.transcript(d.store, id) }),
  dashboard: d => ({ ...dash.view(d.store, { quota: autopilot.quotaOf(d.ctx) }), offers: offers.all(d.store) }),
  settings: () => ({}),
};

const rescore = d => hunt.scoreByRules(d.store, d.store.all("SELECT id FROM job WHERE status IN ('new','saved','queue')").map(x => x.id));
// quick: database only. work: [kind, function].
const quick = {
  'profile:contact': (d, c) => P.saveContact(d.store, c, { confirmed: true }),
  'profile:fact': (d, f) => (f.id ? P.editFact(d.store, f.id, f) : P.addFact(d.store, f, { source: 'user_edit', verified: 1, ref: f.ref || null })),
  'profile:job': (d, e) => P.saveExperience(d.store, e, { id: e.id }),
  'profile:story': (d, s) => P.saveStory(d.store, s, { id: s.id, verified: 1 }),
  'profile:confirm': (d, t, ids, yes) => P.confirm(d.store, t, ids, yes !== false),
  'profile:confirmAll': d => P.confirmResume(d.store),
  'profile:remove': (d, t, id) => P.remove(d.store, t, id),
  'profile:pref': (d, k, v) => { career.set(d.store, k, v); rescore(d); },
  'hunt:list': (d, key, values) => { const all = hunt.setList(d.store, key, values); rescore(d); return all; }, 'job:allow': (d, company) => hunt.allow(d.store, company),
  'review:confirm': (d, part) => review.confirm(d.store, part), 'photo:remove': d => photo.remove(d),
  'linkedin:paste': (d, text) => linkedin.paste(d.ctx, text), 'linkedin:approve': (d, id, text) => linkedin.approve(d.store, id, text), 'linkedin:drop': (d, id) => linkedin.drop(d.store, id), 'linkedin:done': (d, id) => linkedin.done(d.store, id), 'linkedin:address': (d, t) => linkedin.setAddress(d.store, t),
  'daily:remove': (d, id) => daily.remove(d, id), 'daily:approve': (d, o) => daily.approve(d, o || {}), 'daily:stop': d => daily.stop(d), 'apply:signedIn': (d, id) => { const n = d.autopilot.signedIn(id); d.kick?.(); return n; },
  'career:reopen': (d, phase) => career.reopen(d.store, phase),
  'routes:choose': (d, id, on) => routes.choose(d.store, id, on),
  'jobsfinder:import': d => jobsFinder.run(d.store),
  'resume:edit': (d, id, at, text) => studio.edit(d.store, id, at, text), 'resume:template': (d, id, t) => studio.setTemplate(d.store, id, t), 'resume:gallery': (d, id) => studio.gallery(d.store, id), 'resume:css': () => designs.allCss(), 'resume:confirm': (d, id, at) => studio.confirmText(d.store, id, at), 'resume:remove': (d, id) => studio.remove(d.store, id), 'resume:rankSkip': (d, id, n) => ranker.skip(d.store, id, n),
  'boards:set': (d, id, action, on) => sources.setEnabled(d.store, id, action, !!on), 'boards:cap': (d, id, n) => sources.setCap(d.store, id, Number(n)), 'boards:accept': (d, id) => sources.acceptGate(d.store, id), 'boards:withdraw': (d, id) => sources.withdrawGate(d.store, id),
  'boards:company': (d, url) => hunt.addBoard(d.store, url), 'boards:companyRemove': (d, key) => hunt.removeBoard(d.store, key), 'boards:companyOn': (d, key, on) => { const off = hunt.boardsOff(d.store); if (on) off.delete(key); else off.add(key); d.store.saveSetting('boardsOff', [...off]); },
  'boards:approve': (d, id, c) => boards.save(d.store, id, c),
  'job:status': (d, id, s) => hunt.setStatus(d.store, id, s), 'job:never': (d, company) => hunt.doNotApply(d.store, company, 'You asked'), 'job:manual': (d, j) => { if (!clean(j.title) || !clean(j.company)) throw new Error('Type the job title and the company.'); return hunt.addManual(d.ctx, j); },
  'hunt:stop': d => { d.stopHunt = true; },
  'apply:add': (d, id, creativity) => { const a = d.applier.add(id, { creativity }); d.autopilot.ask(a); d.kick?.(); return a; }, 'apply:later': (d, id) => d.applier.later(id), 'apply:skip': (d, id) => d.applier.later(id, 'skipped'), 'apply:again': (d, id) => { d.applier.set(id, 'queued'); d.autopilot.ask(id); d.kick?.(); }, 'apply:confirm': (d, id, given) => d.applier.confirm(id, given),
  'apply:mark': (d, id) => d.applier.markSubmitted(id), 'monitor:close': (d, id) => { const e = d.monitor.page(id); if (!e) return; if (e.appId) d.applier.closePage(e.appId); else { for (const [k, h] of d.windows) if (h === e.h) d.windows.delete(k); e.h.close(); } }, 'apply:stage': (d, id, s) => apply.stage(d.store, id, s), 'apply:note': (d, id, t) => apply.note(d.store, id, t),
  'apply:letter': (d, id, text) => { const a = d.applier.row(id), job = hunt.getJob(d.store, a.job_id), bad = studio.letterIssues(d.store, text, job); if (bad.length) throw new Error(`${bad[0].why} Change it, or add it to your profile first.`); d.store.run('UPDATE application SET cover_letter=? WHERE id=?', String(text).slice(0, 8000), id); },
  'qa:save': (d, r) => qa.save(d.store, r), 'qa:remove': (d, id) => qa.remove(d.store, id), 'qa:import': (d, text) => qa.importAll(d.store, text),
  'inbox:edit': (d, id, body) => inbox.edit(d.ctx, id, body), 'inbox:sent': (d, id) => inbox.markSent(d.ctx, id),
  // One click and it is done: the mailbox follows in the background, mail/queue.js.
  'inbox:out': (d, id, body) => queue.send(d.ctx, id, { body }), 'inbox:skip': (d, id) => queue.skip(d.ctx, id), 'inbox:restore': (d, id) => queue.restore(d.ctx, id), 'inbox:empty': d => queue.empty(d.ctx), 'inbox:notJob': (d, id) => inbox.notJob(d.ctx, id),
  'inbox:auto': (d, on) => { settings.set(d.live, 'mailAuto', !!on); return on ? queue.sweep(d.ctx) : 0; }, 'inbox:teach': (d, id, x) => queue.teach(d.ctx, id, x || {}), 'inbox:forget': (d, id) => queue.forget(d.store, id),
  'mail:rule': (d, kind, x) => rules.save(d.ctx, kind, x || {}), 'mail:note': (d, t) => rules.saveNote(d.ctx, t),
  'calendar:outcome': (d, id, t) => Cal.outcome(d.store, id, t),
  'mock:start': (d, o) => prep.start(d.store, o),
  'coach:forget': (d, id) => coach.forget(d.store, id),
  'offer:save': (d, o) => offers.save(d.store, o), 'offer:state': (d, id, s) => offers.state(d.store, id, s), 'offer:remove': (d, id) => offers.remove(d.store, id),
  'report:now': d => dash.weekly(d.store),
};
const work = {
  'resume:import': ['resume', (d, x) => importResume(d, x)],
  'linkedin:scan': ['site', d => linkedin.scan(d.ctx)], 'linkedin:suggest': ['linkedin', (d, o) => linkedin.suggest(d.ctx, o)], 'linkedin:again': ['linkedin', (d, id, tone) => linkedin.again(d.ctx, id, tone)], 'linkedin:save': ['site', (d, id) => linkedin.save(d.ctx, id)],
  'linkedin:import': ['resume', d => { const p = d.store.setting('linkedinPage', null); if (!p) throw new Error('Let Alo read your page first.'); return importResume(d, { text: p.text }); }],
  'career:next': ['interview', d => career.next(d.store, d.ctx.brain)], 'career:answer': ['interview', (d, id, text) => career.answer(d.store, d.ctx.brain, id, text)], 'career:skip': ['interview', (d, id, scope) => career.skip(d.store, d.ctx.brain, id, scope)],
  'routes:build': ['routes', d => { const r = review.view(d.store); if (!r.ready) throw new Error(r.why); const cache = settings.internal(d.live, 'blsCache'); return routes.build(d.store, d.ctx.brain, { cache }).finally(() => settings.setInternal(d.live, 'blsCache', cache)); }],
  'resume:master': ['resume', (d, template) => studio.makeMaster(d.ctx, { template })], 'resume:tailor': ['resume', (d, jobId, creativity) => studio.tailor(d.ctx, jobId, { creativity })], 'resume:rank': ['resume', (d, id) => ranker.advise(d.ctx, id)], 'resume:rankApply': ['resume', (d, id, picked) => ranker.apply(d.ctx, id, picked)], 'resume:rankAnswer': ['resume', (d, id, n, text) => ranker.answer(d.ctx, id, n, text)], 'resume:recheck': ['files', (d, id) => studio.recheck(d.ctx, id)], 'resume:export': ['files', (d, id) => studio.exportFiles(d.ctx, id)],
  'monitor:show': ['show', async (d, id) => { const e = d.monitor.page(id); if (!e) throw new Error('That page is closed.'); return { front: await e.h.show('Here') !== false, tab: e.h.mine || '' }; }], 'boards:open': ['site', (d, id, page) => boards.open(d.ctx, id, page)], 'boards:check': ['site', (d, id) => boards.check(d.ctx, id)], 'boards:write': ['site', (d, id) => boards.write(d.ctx, id)], 'boards:fill': ['site', (d, id) => boards.fill(d.ctx, id)],
  'hunt:run': ['hunt', async (d, query) => { d.stopHunt = false; try { return await hunt.hunt(d.ctx, { query }); } finally { d.progress.hunt = ''; } }],
  'job:link': ['hunt', (d, url) => hunt.addLink(d.ctx, url)], 'job:read': ['hunt', (d, id) => hunt.scoreByAi(d.ctx, [id])],
  'apply:prepare': ['apply', async (d, id) => { const r = await d.autopilot.work(id, { resumePage: !!d.applier.page(id) }); if (r.error) throw new Error(r.error); return r; }], 'apply:submit': ['send', (d, id) => d.applier.submit(id)], 'apply:show': ['show', (d, id) => d.applier.show(id)], 'apply:makeLetter': ['letter', async (d, id) => { const a = d.applier.row(id), t = await studio.letter(d.ctx, a.job_id); d.store.run('UPDATE application SET cover_letter=? WHERE id=?', t, id); return t; }],
  'inbox:check': ['inbox', d => inbox.check(d.ctx)], 'inbox:paste': ['inbox', (d, t) => inbox.paste(d.ctx, t)], 'inbox:draft': ['inbox', (d, id, hint) => inbox.draft(d.ctx, id, { hint })], 'inbox:asDraft': ['inbox', (d, id) => inbox.deliver(d.ctx, id, { asDraft: true })], 'inbox:job': ['inbox', (d, id) => inbox.isJob(d.ctx, id)],
  'calendar:book': ['calendar', (d, x) => Cal.book(d.ctx, x)], 'calendar:cancel': ['calendar', (d, id) => Cal.cancel(d.ctx, id)], 'calendar:thanks': ['calendar', (d, id) => dash.thankYous(d.ctx, id)],
  'prep:pack': ['prep', (d, x) => prep.pack(d.ctx, x)], 'mock:answer': ['mock', (d, id, t) => prep.answer(d.ctx, id, t)], 'mock:finish': ['mock', (d, id) => prep.finish(d.ctx, id)], 'coach:analyse': ['review', (d, id) => coach.analyse(d.ctx, id)],
  'follow:draft': ['follow', d => dash.draftFollowUps(d.ctx)], 'offer:negotiate': ['offer', (d, id, ask) => offers.negotiate(d.ctx, id, ask)],
};
// An answer from the popup, the Answers screen or an application.
async function answerQuestion(d, id, value, remember) {
  const q = questions.open(d.store).find(x => x.id === id), r = questions.answer(d.store, id, value, { remember }); if (q) yearsFact(d.store, q.question, value);
  const goes = [r.applicationId, ...r.also].map(x => d.autopilot.answered(x)).some(Boolean); if (goes) d.kick?.(); if (q && !d.ctx.settings().paused) inbox.answered(d.ctx, q.question).catch(e => console.error('draft', e.message)); d.ctx.changed(); return { goes };
}
const scored = (d, r) => ({ ...r, score: ranker.measure(d.store, r), rank: ranker.view(d.store, r) });
module.exports = { photo, daily, SCREENS, quick, work, answerQuestion, yearsFact, status, sortMail: connect.find, MODELS, parse, norm, now };
