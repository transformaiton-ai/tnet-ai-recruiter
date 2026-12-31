// What happens by itself while the app is open (SPEC 4.6). Called twice a minute; starts one AI job at a
// time. Hunting, mail and reports run only on the live desk; reminders and Autopilot run on the current one.
const inbox = require('./mail/inbox');
const hunt = require('./discovery/hunt');
const dash = require('./insights/dashboard');
const prep = require('./interviews/prep');
const P = require('./profile/profile');
const { now, localDay } = require('./text');

const due = (last, minutes, at = Date.now()) => !last || at - Date.parse(last) >= minutes * 60000;
const huntDue = (last, every, d = new Date()) => (every === 24 ? !last || localDay(new Date(last)) !== localDay(d) : due(last, every * 60, +d)); // "every day" means the morning, not a day later to the minute
const reportDue = (last, d = new Date()) => { const sunday = new Date(d); sunday.setHours(18, 0, 0, 0); sunday.setDate(sunday.getDate() - sunday.getDay()); if (sunday > d) sunday.setDate(sunday.getDate() - 7); return !last || Date.parse(last) < +sunday; };

function reminders(desk, at = now()) {
  const { store, ctx } = desk, list = store.all('SELECT * FROM reminder WHERE done_at IS NULL AND due_at<=? ORDER BY due_at', at);
  for (const r of list) { store.run('UPDATE reminder SET done_at=? WHERE id=?', now(), r.id); if (Date.parse(at) - Date.parse(r.due_at) < 6 * 3600e3) ctx.notify('reminder', { id: r.ref, text: r.text, reminder: r.kind }); } // very old ones, from while the computer was off, are dropped
  return list.length;
}
// An interview gets its prep pack when it is booked, and a fresh one the day before.
function packDue(desk, at = Date.now()) {
  return desk.store.all("SELECT id, starts_at, prep_pack_md FROM interview WHERE status IN ('booked','moved') AND starts_at>?", new Date(at).toISOString()).find(i => { if (desk.packed?.has(i.id + (Date.parse(i.starts_at) - at < 86400e3 ? 'b' : 'a'))) return false; if (!i.prep_pack_md) return true; const made = Date.parse(JSON.parse(i.prep_pack_md).made); return Date.parse(i.starts_at) - at < 86400e3 && at - made > 36 * 3600e3; }) || null;
}
const morningDue = (store, s, d = new Date()) => { const from = s.quietTo >= 5 && s.quietTo <= 11 ? s.quietTo : 8; return d.getHours() >= from && d.getHours() < 18 && store.setting('morning', {}).day !== localDay(d); };
// What waits for the user is brought up again: after 20 minutes, then every hour, three times at most.
function nag(desk, at = Date.now()) {
  const { store, ctx } = desk, l = store.all("SELECT a.id, a.updated_at, j.company FROM application a JOIN job j ON j.id=a.job_id WHERE a.state IN ('ready','needs_you') ORDER BY a.id"), key = l.map(a => a.id).join(), was = store.setting('nag', {}), n = was.key === key ? was.n : 0;
  if (!l.length || desk.applier.running || n >= 3 || at - Math.max(...l.map(a => Date.parse(a.updated_at)), n ? was.at + 40 * 60000 : 0) < 20 * 60000) return false;
  store.saveSetting('nag', { key, n: n + 1, at }); ctx.notify('waiting', { n: l.length, text: `${[...new Set(l.map(a => a.company))].slice(0, 4).join(', ')}. Open the Monitor to finish.` }); return true;
}
async function tick(desk, { live, job, last, save, findMail }) {
  const { ctx, store } = desk, s = ctx.settings(); reminders(desk); if (live !== desk) reminders(live); if (s.paused) return false;
  if (s.weeklyReport && !desk.practice && reportDue(last.report)) { save('report'); const r = dash.weekly(store); if (r.applied || r.found) ctx.notify('report', { text: 'Your weekly report is ready.' }); }
  if (!desk.practice && last.daily !== localDay()) { save('daily', localDay()); dash.age(store); if (P.contactReady(store)) { await dash.draftFollowUps(ctx); await dash.draftThanks(ctx); } }
  if (!s.dnd) nag(desk); const d = new Date(), limited = Date.parse(store.setting('limitUntil', '')) > Date.now(); if (limited) return false;
  if (s.morning && P.contactReady(store) && P.counts(store).verified && morningDue(store, s)) { const m = await job('morning', () => dash.morning(ctx)); if (m) ctx.notify('morning', { text: m.lines.join(' '), today: m.today }); }
  const p = desk.autopilot.pick(); if (p) await job('apply', () => desk.autopilot.work(p.id, p.o)).catch(e => { if (!/already running/.test(e.message)) throw e; desk.autopilot.ask(p.id); });
  if (p && desk.autopilot.batch?.listed) return true; // the approved list goes first; everything else waits until it is done
  if (!desk.practice) {
    // Looks once a day whether a mailbox is connected on claude.ai. It only looks at the list of connections.
    if (findMail && s.plan === 'claude' && !s.mailServer && P.contactReady(store) && due(last.connect, 24 * 60)) { save('connect'); await job('check mail', () => findMail()).catch(e => console.error('connectors', e.message)); }
    // After an update the app may not know every tool of the mailbox yet, or whose mailbox it is.
    const box = findMail && desk.connector(); if (box?.mail && !box.mail.trashTools && due(last.tools, 60)) { save('tools'); await job('check mail', () => findMail()).catch(e => console.error('connectors', e.message)); }
    if (box?.mail && !s.mailAddress && due(last.who, 12 * 60)) { save('who'); await job('check mail', async () => ctx.mailAddress(await box.who())).catch(e => console.error('mailbox', e.message)); }
    if (s.huntEvery && d.getHours() >= 7 && d.getHours() < 21 && huntDue(last.hunt, s.huntEvery) && hunt.searches(store).length) { save('hunt'); await job('hunt', () => hunt.hunt(ctx)); ctx.notify('hunt', { text: store.setting('lastHunt').added }); }
    if (s.inboxEvery && desk.connector().mail && P.contactReady(store) && due(last.inbox, s.inboxEvery)) { save('inbox'); await job('inbox', () => inbox.check(ctx)); }
  }
  const i = P.counts(store).verified ? packDue(desk) : null; if (i) { (desk.packed ||= new Set()).add(i.id + (Date.parse(i.starts_at) - Date.now() < 86400e3 ? 'b' : 'a')); await job('prep', () => prep.pack(ctx, { interviewId: i.id })); }
  return !!p;
}
module.exports = { nag, morningDue, tick, due, huntDue, reportDue, reminders, packDue };
