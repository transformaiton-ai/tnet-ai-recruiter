// The daily list: the best new jobs of the day, as many as the plan allows. The user takes out what they
// don't like and the next best moves up. One press sends the rest to Alo, who works through them in one go.
const hunt = require('../discovery/hunt');
const autopilot = require('./autopilot');
const allowance = require('./allowance');
const plans = require('../plans');
const { localDay, now } = require('../text');

const EMPTY = { site: 0, low: 0 };
// Jobs worth an application that have none yet, best first.
function candidates(ctx, skip = new Set(), why = { ...EMPTY }) {
  const { store } = ctx, s = ctx.settings();
  return store.all("SELECT j.*, (SELECT source_id FROM job_listing l WHERE l.job_id=j.id ORDER BY l.url IS j.apply_url DESC LIMIT 1) src FROM job j WHERE j.status IN ('new','saved','queue') AND j.apply_url IS NOT NULL AND j.fit_score IS NOT NULL AND NOT EXISTS (SELECT 1 FROM application a WHERE a.job_id=j.id)")
    .filter(j => !skip.has(j.id) && hunt.good(store, j) && (j.ghost_score || 0) < 60)
    .filter(j => { if (j.status === 'new' && j.fit_score < s.minFit) { why.low++; return false; } if (!autopilot.siteOk(ctx, j.src || 'manual').ok) { why.site++; return false; } return true; })
    .sort((a, b) => (b.status !== 'new') - (a.status !== 'new') || hunt.byBest(a, b));
}
const size = desk => Math.min(Math.max(0, autopilot.quotaOf(desk.ctx) - allowance.view(desk.ctx).used), desk.applier.left());

const MORE = 20; // so many the user can choose from, however small the plan
// Today's list, filled up to the number that is still free today. "others" are the next best ones to choose instead.
function build(desk) {
  const { store, ctx } = desk, day = localDay(), rows = store.all('SELECT * FROM daily_pick WHERE day=?', day), why = { ...EMPTY }, known = new Set(rows.filter(r => r.state !== 'listed').map(r => r.job_id)), fit = candidates(ctx, known, why), ok = new Map(fit.map(j => [j.id, j])), want = size(desk);
  const caps = {}, room = j => { const id = j.src || 'manual', cap = id === 'manual' ? 99 : (store.get('SELECT daily_cap c FROM source WHERE id=?', id)?.c || 10) - (caps[id] ??= autopilot.today(store, id)); if (cap <= 0) return false; caps[id]++; return true; };
  const listed = rows.filter(r => r.state === 'listed' && ok.has(r.job_id)).map(r => ok.get(r.job_id)).filter(room).slice(0, want), have = new Set(listed.map(j => j.id));
  for (const j of fit) { if (listed.length >= want) break; if (!have.has(j.id) && room(j)) { store.run("INSERT INTO daily_pick (day,job_id,state,at) VALUES (?,?,'listed',?) ON CONFLICT(day,job_id) DO NOTHING", day, j.id, now()); listed.push(j); } }
  const mine = new Set(listed.map(j => j.id)), others = fit.filter(j => !mine.has(j.id)).slice(0, Math.max(0, MORE - listed.length)).map(hunt.view);
  return { jobs: listed.sort(hunt.byBest).map(hunt.view), others, want, quota: autopilot.quotaOf(ctx), today: allowance.view(ctx).used, more: Math.max(0, fit.length - listed.length), why, removed: rows.filter(r => r.state === 'removed').length };
}
function remove(desk, jobId) {
  const { store } = desk; store.run("INSERT INTO daily_pick (day,job_id,state,at) VALUES (?,?,'removed',?) ON CONFLICT(day,job_id) DO UPDATE SET state='removed', at=excluded.at", localDay(), jobId, now()); hunt.setStatus(store, jobId, 'skipped'); return build(desk);
}
// send: Alo presses Submit himself. Otherwise he fills everything in and the user presses it.
function approve(desk, { send = true, only = null } = {}) {
  const { store, ctx } = desk, list = build(desk), jobs = only ? [...list.jobs, ...list.others].filter(j => only.includes(j.id)) : list.jobs, ids = [], left = desk.applier.left();
  if (only && jobs.length > left) throw plans.needsPlan(left ? `You chose ${jobs.length} jobs, and ${left} more ${left === 1 ? 'is' : 'are'} open now. Take some out, or get a bigger plan.` : allowance.usedUp(allowance.view(ctx)), 'allowance');
  if (!jobs.length) throw new Error(only && list.jobs.length ? 'Choose at least one job first.' : 'Your list is empty. Press Find jobs first.');
  for (const j of jobs) { const id = desk.applier.add(j.id); store.run('UPDATE application SET approved=? WHERE id=?', send ? 1 : 2, id); store.run("UPDATE daily_pick SET state='approved', at=? WHERE day=? AND job_id=?", now(), localDay(), j.id); ids.push(id); }
  store.run('INSERT INTO run_log (at,kind,text) VALUES (?,?,?)', now(), 'apply', `You approved ${ids.length} job${ids.length === 1 ? '' : 's'}.`); desk.autopilot.startBatch(ids); desk.kick?.(); return ids.length;
}
// Takes back what has not started yet.
function stop(desk) { const { store, applier } = desk; let n = 0; for (const a of store.all("SELECT id, job_id FROM application WHERE approved>0 AND state='queued'")) { applier.set(a.id, 'later', { notes: 'You stopped the list.' }); store.run('UPDATE application SET approved=0 WHERE id=?', a.id); n++; } if (applier.running) { store.run('UPDATE application SET approved=0 WHERE id=?', applier.running); applier.stop = true; } return n; }
module.exports = { build, remove, approve, stop, candidates, size };
