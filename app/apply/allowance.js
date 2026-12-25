// How many applications Alo may still make (Royal's rule, 2026-12-25). The day's number opens with the first
// application and opens again 24 hours later. Only what Alo did himself counts: he got the form ready or sent
// it. What the user fills in and sends alone is always free.
const plans = require('../plans');

const HOUR = 3600e3, DAY = 24 * HOUR;
const COUNTED = "(e.kind='ready' OR (e.kind='submitted' AND a.mode IS NOT 'you' AND COALESCE(e.detail,'')<>'Changed by you'))";
const times = store => store.all(`SELECT MIN(e.at) at FROM application_event e JOIN application a ON a.id=e.application_id WHERE ${COUNTED} GROUP BY e.application_id ORDER BY 1`).map(r => Date.parse(r.at));

// The 24 hours that run now. They start on the full hour, so the time of day doesn't creep later every day.
function window24(store, at = Date.now()) {
  let start = 0, used = 0;
  for (const t of times(store)) if (t >= start + DAY) { start = Math.floor(t / HOUR) * HOUR; used = 1; } else used++;
  return start && at < start + DAY ? { used, since: new Date(start).toISOString(), opens: new Date(start + DAY).toISOString() } : { used: 0, since: new Date(at - DAY).toISOString(), opens: null };
}
function view(ctx, at = Date.now()) {
  const tier = plans.current(ctx.live || ctx.store), w = window24(ctx.store, at);
  return { ...w, perDay: tier.perDay, left: Math.max(0, tier.perDay - w.used), opensText: w.opens ? sayWhen(w.opens, at) : '' };
}
function sayWhen(iso, at = Date.now()) {
  const d = new Date(iso), day = x => new Date(x).toLocaleDateString('en-CA'), time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day(d) === day(at) ? 'today' : 'tomorrow'} at ${time}`;
}
const usedUp = v => `Alo has used today’s ${v.perDay} applications. The next ${v.perDay} open ${v.opensText}.`;
module.exports = { window24, view, sayWhen, usedUp, times };
