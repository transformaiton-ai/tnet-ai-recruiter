// Works through the line (SPEC 6.7): one application at a time. The list the user approved goes first and in
// one go. Autopilot's own picks keep a slow pace, inside the hours, sites and numbers the user chose. tick()
// is called by the scheduler and starts at most one thing.
const hunt = require('../discovery/hunt');
const sources = require('../discovery/sources');
const questions = require('../qa/questions');
const { OPEN, WAITS } = require('./engine');
const plans = require('../plans');
const allowance = require('./allowance');
const { now, localDay } = require('../text');

const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
// Applications worked on since midnight, for the limits of each site. The plan's own number runs over 24
// hours: allowance.js.
const today = (store, sourceId) => store.get(`SELECT COUNT(DISTINCT e.application_id) n FROM application_event e JOIN application a ON a.id=e.application_id WHERE e.kind IN ('ready','submitted') AND e.at>=? ${sourceId ? 'AND a.source_id=?' : ''} AND NOT EXISTS (SELECT 1 FROM application_event p WHERE p.application_id=e.application_id AND p.kind IN ('ready','submitted') AND p.at<?)`, ...(sourceId ? [dayStart(), sourceId, dayStart()] : [dayStart(), dayStart()])).n;
const inHours = (s, d = new Date()) => s.workDays.includes(d.getDay()) && (s.hoursFrom < s.hoursTo ? d.getHours() >= s.hoursFrom && d.getHours() < s.hoursTo : d.getHours() >= s.hoursFrom || d.getHours() < s.hoursTo);

function siteOk(ctx, sourceId) {
  if (sourceId === 'manual') return { ok: true };
  const { store } = ctx, src = store.get('SELECT * FROM source WHERE id=?', sourceId); if (!src) return { ok: true };
  const use = sources.canUse(store, sourceId, 'apply'); if (!use.ok) return use;
  const stop = store.setting('siteStops', {})[sourceId]; if (stop && stop.day === localDay()) return { ok: false, reason: `${src.name} is resting today. ${stop.why}` };
  if (today(store, sourceId) >= (src.daily_cap || 10)) return { ok: false, reason: `${src.name} reached its limit for today.` };
  return { ok: true };
}
// All practice jobs share one site, so practice never rests.
function siteStop(ctx, sourceId, why) { if (!sourceId || sourceId === 'manual' || sourceId === 'practice') return; ctx.store.saveSetting('siteStops', { ...ctx.store.setting('siteStops', {}), [sourceId]: { day: localDay(), why } }); }

// The daily number that counts: the user's own, but never more than the plan allows.
const quotaOf = ctx => Math.min(ctx.settings().quota, plans.current(ctx.live || ctx.store).perDay);
// The next job to work on: ones the user lined up, then the best new match over the minimum. What the user
// saved for later stays where it is until they say so.
function next(ctx) {
  const { store } = ctx, s = ctx.settings();
  const line = store.all("SELECT a.id, a.source_id, a.job_id FROM application a JOIN job j ON j.id=a.job_id WHERE a.state='queued' ORDER BY a.created_at").find(a => siteOk(ctx, a.source_id).ok); if (line) return { appId: line.id };
  const best = store.all("SELECT j.*, (SELECT source_id FROM job_listing l WHERE l.job_id=j.id ORDER BY l.url IS j.apply_url DESC LIMIT 1) src FROM job j WHERE j.status IN ('queue','new') AND j.apply_url IS NOT NULL AND NOT EXISTS (SELECT 1 FROM application a WHERE a.job_id=j.id)").filter(j => hunt.good(store, j) && (j.status === 'queue' || (j.fit_score || 0) >= s.minFit) && (j.ghost_score || 0) < 60 && siteOk(ctx, j.src || 'manual').ok).sort((a, b) => (b.status === 'queue') - (a.status === 'queue') || hunt.byBest(a, b))[0];
  return best ? { jobId: best.id } : null;
}

class Autopilot {
  constructor(ctx, applier) { this.ctx = ctx; this.applier = applier; this.nextAt = 0; this.fails = {}; this.status = 'Off'; this.asked = []; this.holdUntil = 0; this.held = ''; }
  // Unanswered questions time out here, so one silent evening never blocks the line.
  timeouts(at = Date.now()) {
    const { store } = this.ctx, s = this.ctx.settings(); if (s.whenSilent !== 'later' || s.dnd || this.batch) return 0; let n = 0;
    for (const a of store.all("SELECT id, waiting_since FROM application WHERE state='needs_answer'")) if (a.waiting_since && at - Date.parse(a.waiting_since) > s.answerMinutes * 60000) { store.run("UPDATE application SET state='later', waiting_since=NULL, updated_at=? WHERE id=?", now(), a.id); this.applier.event(a.id, 'later', 'No answer in time'); this.applier.closePage(a.id); n++; }
    if (n) this.ctx.changed?.(); return n;
  }
  // Answers that arrive put their application back at the front, also after a timeout.
  answered(applicationId) {
    const { store } = this.ctx; if (!applicationId || questions.waiting(store, applicationId)) return false;
    const a = store.get('SELECT state FROM application WHERE id=?', applicationId); if (!a || !['needs_answer', 'later'].includes(a.state)) return false;
    this.applier.set(applicationId, 'queued'); this.ask(applicationId); return true;
  }
  // Signed in once: every application that waited for the same site goes on.
  signedIn(id) {
    const { store } = this.ctx, host = u => { try { return new URL(u).hostname; } catch { return ''; } }, all = store.all("SELECT a.id, j.apply_url u FROM application a JOIN job j ON j.id=a.job_id WHERE a.state='needs_you' AND a.needs='sign_in'"), at = host(all.find(a => a.id === id)?.u || store.get('SELECT j.apply_url u FROM application a JOIN job j ON j.id=a.job_id WHERE a.id=?', id)?.u);
    const go = [id, ...all.filter(a => a.id !== id && at && host(a.u) === at).map(a => a.id)]; for (const x of go) { this.applier.set(x, 'queued'); this.ask(x); } return go.length;
  }
  // ---------- a batch: what was worked on since the last summary ----------
  get batch() { return this.ctx.store.setting('batch', null); }
  startBatch(ids) { const b = this.batch; this.ctx.store.saveSetting('batch', { at: b?.at || now(), listed: true, ids: [...new Set([...(b?.ids || []), ...ids])] }); this.nextAt = 0; this.holdUntil = 0; }
  batchView(b = this.batch) {
    if (!b?.ids?.length) return null; const { store } = this.ctx, rows = store.all(`SELECT a.id, a.state, a.needs, a.approved, a.waiting_for, j.title, j.company FROM application a JOIN job j ON j.id=a.job_id WHERE a.id IN (${b.ids.map(() => '?').join(',')})`, ...b.ids), n = f => rows.filter(f).length, sent = new Set(['submitted', 'responded', 'interview', 'offer', 'accepted', 'declined', 'rejected', 'ghosted']);
    return { at: b.at, listed: !!b.listed, total: rows.length, sent: n(a => sent.has(a.state)), going: n(a => ['queued', 'tailoring', 'filling', 'submitting'].includes(a.state)), questions: n(a => a.state === 'needs_answer'), ready: n(a => a.state === 'ready'), signIn: n(a => a.state === 'needs_you' && a.needs === 'sign_in'), you: n(a => a.state === 'needs_you' && a.needs !== 'sign_in'), failed: n(a => a.state === 'failed'), off: n(a => ['skipped', 'later'].includes(a.state)), now: rows.find(a => a.id === this.applier.running) || null };
  }
  // Nothing left to work on: say how it went, once, and only now ask what was collected on the way.
  finish() {
    const b = this.batch; if (!b) return null; const v = this.batchView(b); this.ctx.store.saveSetting('batch', null); if (!v || !(b.listed || v.total > 1 || this.ctx.settings().dnd)) return null;
    this.ctx.store.saveSetting('lastBatch', { ...b, done: now() }); this.ctx.notify?.('batch_done', v); return v;
  }
  // Applications the user asked for or answered go first, also when Autopilot is off.
  ask(id) { if (!this.asked.includes(id)) this.asked.push(id); }
  // Work that was cut short goes on where it stopped, before anything else.
  back(id) { this.asked = [id, ...this.asked.filter(x => x !== id)]; }
  // Why an application in line is not being worked on right now, in the user's words.
  whyWaits(a) {
    const stop = this.gate(), ok = siteOk(this.ctx, a.source_id); if (!ok.ok) return ok.reason;
    if (stop === 'Paused') return 'All work is paused.'; if (stop && stop !== 'Working') return stop;
    if (Date.now() < this.holdUntil) return `${this.holdWhy}. Alo tries again at ${new Date(this.holdUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
    return stop === 'Working' ? 'Its turn comes after the one Alo is on.' : Date.now() < this.nextAt ? `Starts at ${new Date(this.nextAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'Starts in a moment.';
  }
  gate(at = new Date()) {
    const { store } = this.ctx, s = this.ctx.settings(), limit = store.setting('limitUntil', '');
    if (s.paused) return 'Paused'; if (this.applier.running) return 'Working';
    if (limit && Date.parse(limit) > +at) return `Your plan’s limit is reached. I’ll continue at ${new Date(limit).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
    return '';
  }
  async tick(o) { const p = this.pick(o); return p ? this.work(p.id, p.o) : null; }
  // What to work on now, or null with the reason in status.
  pick({ force = false } = {}) {
    const { store } = this.ctx, s = this.ctx.settings(); this.timeouts();
    const stop = this.gate(); if (stop) { this.status = stop; return null; }
    if (Date.now() < this.holdUntil) { this.status = this.holdWhy; return null; }
    while (this.asked.length) { const id = this.asked.shift(); if (store.get("SELECT 1 x FROM application WHERE id=? AND state='queued'", id)) return { id, o: { resumePage: !!this.applier.page(id) } }; }
    // The approved list needs neither Autopilot nor its hours: the user just pressed the button.
    // Neither does one that was started before and stopped in the middle: nothing is left lying in the line.
    const line = store.all("SELECT id, source_id FROM application WHERE state='queued' ORDER BY approved>0 DESC, created_at, rowid").find(a => siteOk(this.ctx, a.source_id).ok);
    if (line) { if (Date.now() < this.nextAt) { this.status = 'Working through your list'; return null; } return { id: line.id }; }
    const quota = quotaOf(this.ctx), idle = why => { this.status = why; this.finish(); return null; };
    if (!s.autopilot && !force) return idle('Off');
    if (!force && !inHours(s)) return idle(`Outside your hours (${s.hoursFrom}:00 to ${s.hoursTo}:00)`);
    const v = allowance.view(this.ctx); if (!v.left) { this.usedUp(v); return idle(allowance.usedUp(v)); }
    if (v.used >= quota || !this.applier.left()) return idle(`Done for today: ${v.used} of ${quota}`);
    if (Date.now() < this.nextAt) { this.status = `Next one at ${new Date(this.nextAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`; return null; }
    const n = next(this.ctx);
    if (!n) return idle(`Nothing left worth applying to. ${v.used} done today.`);
    return { id: n.appId || this.applier.add(n.jobId) };
  }
  // The plan's number is used and there would be more to do. Said once in each 24 hours.
  usedUp(v) { const { store } = this.ctx; if (store.setting('toldUsedUp', '') === v.opens || !next(this.ctx)) return; store.saveSetting('toldUsedUp', v.opens); this.ctx.notify?.('allowance', v); }
  async work(id, o) {
    const app = this.applier.row(id), src = this.ctx.store.get('SELECT kind FROM source WHERE id=?', app.source_id)?.kind, own = !src || src === 'ats_api', b = this.batch; this.status = 'Working';
    if (b ? !b.ids.includes(id) : true) this.ctx.store.saveSetting('batch', { ...(b || { at: now() }), ids: [...(b?.ids || []), id] });
    try {
      const r = await this.applier.prepare(id, o); this.fails[app.source_id] = 0; this.again = 0; this.pace(app, own); return { id, state: r };
    } catch (e) {
      // Chrome or the plan can't be reached. Nothing is wrong with the job, so the whole line waits.
      if (e.again || WAITS.has(e.kind)) this.back(id);
      if (e.again && (this.again = (this.again || 0) + 1) <= 3) { this.nextAt = Date.now() + 2000; return { id, state: 'queued' }; } // Claude stopped in the middle; a new run goes on
      if (WAITS.has(e.kind) && e.kind !== 'limit') { this.holdUntil = Date.now() + 10 * 60000; this.holdWhy = e.kind === 'chrome' ? 'Waiting for your Chrome' : 'Waiting for your plan'; this.held = e.message; this.ctx.notify?.('held', { text: e.message, chrome: e.kind === 'chrome' }); return { id, state: 'queued', held: e.message }; }
      if (e.kind === 'limit') { this.ctx.store.saveSetting('limitUntil', new Date(Date.now() + 30 * 60000).toISOString()); this.ctx.notify?.('limit', { text: 'Your plan’s limit is reached. I’ll continue when it resets.' }); return { id, state: 'queued', limit: true }; }
      // Every company on Greenhouse, Lever or Ashby has a form of its own, so two bad ones say less there.
      this.fails[app.source_id] = (this.fails[app.source_id] || 0) + 1; if (this.fails[app.source_id] >= (own ? 4 : 2)) siteStop(this.ctx, app.source_id, 'Several applications in a row did not work.');
      this.pace(app, own); return { id, state: 'failed', error: e.message };
    }
  }
  // An approved list runs on without a break where each company has its own page. On one shared job site, and
  // for Autopilot's own picks, there is a pause, so no site gets many visits in a row.
  pace(app, own) { this.nextAt = Date.now() + (this.ctx.fast ? 1500 : app?.approved ? (own ? 3000 : 60000) : 120000 + Math.random() * 300000); }
  tryAgain() { this.again = 0; this.holdUntil = 0; this.held = ''; this.nextAt = 0; }
}
module.exports = { quotaOf, Autopilot, today, inHours, siteOk, siteStop, next, OPEN };
