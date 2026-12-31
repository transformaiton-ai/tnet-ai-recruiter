// The Dashboard (SPEC 6.14): counts straight from the database, what works better, what to follow up on,
// what it costs of the plan, and the weekly report.
const { now, clean, uid, parse, localDay } = require('../text');
const inbox = require('../mail/inbox');

const REPLIED = ['responded', 'screening', 'interview', 'offer', 'accepted', 'declined', 'rejected'], TALKED = ['interview', 'offer', 'accepted', 'declined'], OFFERED = ['offer', 'accepted', 'declined'];
const LABEL = { conservative: 'Conservative', balanced: 'Balanced', bold: 'Bold', ...Object.fromEntries(Object.entries(require('../resume/designs').DESIGNS).map(([k, t]) => [k, t.label])) };
// How far an application ever got, not only where it stands now: a rejection after an interview is still an interview.
function reached(store, since = '') {
  const rows = store.all('SELECT a.id, a.state, a.submitted_at, a.creativity, a.source_id, a.job_id, s.name source, r.template, j.title, j.company FROM application a JOIN job j ON j.id=a.job_id LEFT JOIN source s ON s.id=a.source_id LEFT JOIN resume r ON r.id=a.resume_id WHERE a.submitted_at IS NOT NULL AND a.submitted_at>=?', since), seen = {};
  for (const e of store.all('SELECT DISTINCT application_id id, kind FROM application_event')) (seen[e.id] ||= new Set()).add(e.kind);
  const met = new Set(store.all("SELECT DISTINCT application_id id FROM interview WHERE application_id IS NOT NULL AND status<>'cancelled'").map(x => x.id));
  return rows.map(r => { const was = k => k.includes(r.state) || k.some(x => seen[r.id]?.has(x)); return { ...r, offered: was(OFFERED), talked: was(TALKED) || met.has(r.id), replied: was(REPLIED) || met.has(r.id) }; });
}
const tally = rows => ({ applied: rows.length, replied: rows.filter(r => r.replied).length, interview: rows.filter(r => r.talked || r.offered).length, offer: rows.filter(r => r.offered).length });
const group = (rows, key, name = k => k) => Object.values(rows.reduce((o, r) => { const k = r[key] || 'unknown'; (o[k] ||= { key: k, name: name(k), rows: [] }).rows.push(r); return o; }, {})).map(g => ({ name: g.name, ...tally(g.rows), rate: Math.round(tally(g.rows).replied / g.rows.length * 100) })).sort((a, b) => b.applied - a.applied);
// A tip needs enough applications on both sides, or it is only luck.
function tip(groups, what) { const big = groups.filter(g => g.applied >= 10 && g.name !== 'unknown').sort((a, b) => b.rate - a.rate); if (big.length < 2 || big[0].rate < big.at(-1).rate * 1.5 || big[0].replied < 3) return null; const [a, b] = [big[0], big.at(-1)]; return `${a.name} gets ${b.rate ? `${Math.round(a.rate / b.rate * 10) / 10} times the replies of` : 'replies, unlike'} ${b.name} for you (${what}).`; }

function weeks(store, n = 8) {
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - start.getDay()); const rows = reached(store), out = [];
  for (let i = n - 1; i >= 0; i--) { const a = new Date(start); a.setDate(a.getDate() - i * 7); const b = new Date(a); b.setDate(b.getDate() + 7); const inIt = r => r.submitted_at >= a.toISOString() && r.submitted_at < b.toISOString(); out.push({ from: localDay(a), ...tally(rows.filter(inIt)), found: store.get('SELECT COUNT(*) n FROM job WHERE first_seen>=? AND first_seen<?', a.toISOString(), b.toISOString()).n }); }
  return out;
}
function routesOf(store, rows) { const { titleFits } = require('../discovery/hunt'); return store.all('SELECT title, search_titles FROM career_route WHERE chosen=1').map(r => { const hit = rows.filter(x => titleFits(x.title, [r.title, ...parse(r.search_titles, [])])); return { name: r.title, ...tally(hit), rate: hit.length ? Math.round(tally(hit).replied / hit.length * 100) : 0 }; }).filter(r => r.applied); }

// What one application costs of the plan: every AI run between "added" and "ready" for that job.
const PER_APP = ['resume_tailored', 'truth_check', 'cover_letter', 'form_essay', 'answer_match', 'job_read'];
function cost(store, usage, quota) {
  const n = store.get("SELECT COUNT(DISTINCT application_id) n FROM application_event WHERE kind='ready'").n, q = store.all(`SELECT kind, SUM(COALESCE(input_tokens,0)+COALESCE(output_tokens,0)) t, SUM(COALESCE(cost_estimate,0)) c FROM ai_run WHERE ok=1 GROUP BY kind`), sum = ks => q.filter(x => !ks || ks.includes(x.kind)).reduce((a, x) => ({ t: a.t + x.t, c: a.c + x.c }), { t: 0, c: 0 }), apps = sum(PER_APP), all = sum(null), met = store.get("SELECT COUNT(*) n FROM interview WHERE status<>'cancelled'").n;
  void usage; return { measured: n >= 5, applications: n, perApplication: n ? { tokens: Math.round(apps.t / n), cost: apps.c / n } : null, today: n ? { tokens: Math.round(apps.t / n * quota), cost: apps.c / n * quota } : null, perInterview: met ? { tokens: Math.round(all.t / met), cost: all.c / met } : null };
}

// Applications without a word for a week, or two, where a person to write to is known.
function followUps(store, at = Date.now()) {
  return store.all("SELECT a.id, a.submitted_at, j.title, j.company FROM application a JOIN job j ON j.id=a.job_id WHERE a.state='submitted' AND a.submitted_at IS NOT NULL").map(a => {
    const days = Math.floor((at - Date.parse(a.submitted_at)) / 86400e3), sent = store.get("SELECT COUNT(*) n FROM draft d JOIN thread t ON t.id=d.thread_id WHERE t.application_id=? AND d.category='follow_up' AND d.state<>'discarded'", a.id).n, step = days >= 14 ? 2 : days >= 7 ? 1 : 0; if (!step || sent >= step || days > 45) return null;
    const { companyKey } = require('../discovery/hunt'), contact = store.all('SELECT * FROM contact WHERE email IS NOT NULL').find(c => companyKey(c.company || '') === companyKey(a.company)) || null; return { id: a.id, title: a.title, company: a.company, days, step, contact };
  }).filter(Boolean).sort((a, b) => b.days - a.days);
}
// Drafts for the ones with a contact. They wait for Approve like every other mail.
// The day after an interview: a thank-you note to the person who wrote about it. Once for each interview.
async function draftThanks(ctx, at = Date.now()) {
  let n = 0; const { store } = ctx;
  for (const i of store.all("SELECT * FROM interview WHERE status IN ('booked','moved','done') AND ends_at<? AND ends_at>?", new Date(at - 3 * 3600e3).toISOString(), new Date(at - 3 * 86400e3).toISOString())) if (!store.get("SELECT 1 x FROM draft d JOIN thread t ON t.id=d.thread_id WHERE d.category='thank_you' AND t.company=? AND d.created_at>?", i.company, i.ends_at)) if (await thankYous(ctx, i.id, false).catch(e => { console.error('thanks', e.message); return null; })) n++;
  return n;
}
async function draftFollowUps(ctx, at) { let n = 0; for (const f of followUps(ctx.store, at)) if (f.contact && await inbox.note(ctx, { applicationId: f.id, kind: 'follow_up', contact: f.contact, company: f.company, role: f.title })) n++; if (n) ctx.changed?.(); return n; }
async function thankYous(ctx, interviewId, asked = true) { const i = ctx.store.get('SELECT * FROM interview WHERE id=?', interviewId), t = ctx.store.all("SELECT from_name name, from_addr email FROM thread WHERE company=? AND from_addr NOT LIKE '%reply%' ORDER BY last_message_at DESC", i.company)[0]; if (!t) throw new Error('I don’t know an email address at this company yet.'); return inbox.note(ctx, { applicationId: i.application_id, kind: 'thank_you', contact: t, company: i.company, role: i.role, asked }); }
// What today looks like, said once every morning. Written by code from the database and the calendar.
async function morning(ctx, at = new Date()) {
  const { store } = ctx, a = new Date(at), b = new Date(at); a.setHours(0, 0, 0, 0); b.setHours(24, 0, 0, 0); const s = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, clock = iso => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), count = (sql, ...x) => store.get(sql, ...x).n;
  const met = store.all("SELECT id, company, role, starts_at, ends_at FROM interview WHERE status IN ('booked','moved') AND starts_at>=? ORDER BY starts_at LIMIT 10", at.toISOString()), today = met.filter(i => i.starts_at < b.toISOString()), next = met.find(i => i.starts_at >= b.toISOString());
  let busy = []; const cal = await ctx.calendar?.(); if (cal) try { busy = (await cal.busy(a.toISOString(), b.toISOString())).filter(x => x.start >= at.toISOString() && x.start < b.toISOString() && !today.some(i => i.starts_at < x.end && i.ends_at > x.start)); } catch (e) { if (e.kind === 'limit') throw e; console.error('morning', e.message); }
  const found = count("SELECT COUNT(*) n FROM job WHERE first_seen>=? AND status IN ('new','queue','saved')", new Date(+at - 86400e3).toISOString()), drafts = count("SELECT COUNT(*) n FROM draft WHERE state='pending'"), ready = count("SELECT COUNT(*) n FROM application WHERE state IN ('ready','needs_you')"), asks = count('SELECT COUNT(*) n FROM pending_question WHERE answered_at IS NULL');
  const lines = [today.length ? `You have ${s(today.length, 'interview')} today: ${today.map(i => `${i.company} at ${clock(i.starts_at)}`).join(', ')}.` : `You have no interview today.${next ? ` The next one is ${next.company} on ${new Date(next.starts_at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} at ${clock(next.starts_at)}.` : ''}`, busy.length ? `Your calendar has ${s(busy.length, 'other thing')} today, the first at ${clock(busy.map(x => x.start).sort()[0])}.` : '', found ? `Alo found ${s(found, 'new job')} since yesterday.` : '', drafts ? `${s(drafts, 'reply waits', 'replies wait')} for your OK.` : '', ready ? `${s(ready, 'application needs', 'applications need')} you.` : '', asks ? `Alo has ${s(asks, 'question')} for you.` : ''].filter(Boolean);
  const out = { day: localDay(at), at: at.toISOString(), lines, today: today.map(i => i.id) }; store.saveSetting('morning', out); return out;
}
// No reply for 45 days counts as no reply.
function age(store, at = Date.now()) { return store.run("UPDATE application SET state='ghosted', updated_at=? WHERE state='submitted' AND submitted_at<?", now(), new Date(at - 45 * 86400e3).toISOString()).changes; }

function view(store, { quota = 10 } = {}) {
  const rows = reached(store), creativity = group(rows, 'creativity', k => LABEL[k] || k), template = group(rows, 'template', k => LABEL[k] || k), today = new Date(); today.setHours(0, 0, 0, 0);
  return { funnel: { found: store.get('SELECT COUNT(*) n FROM job').n, ...tally(rows) }, weeks: weeks(store), sites: group(rows, 'source'), routes: routesOf(store, rows), creativity, template, tips: [tip(creativity, 'tailoring level'), tip(template, 'resume design')].filter(Boolean), followUps: followUps(store), cost: cost(store, null, quota), reports: store.all('SELECT * FROM report ORDER BY week DESC LIMIT 12').map(r => ({ ...r, body: parse(r.body, {}) })), appliedToday: rows.filter(r => r.submitted_at >= today.toISOString()).length };
}

// Written by code, so its numbers are always the database's numbers.
function weekly(store, at = new Date()) {
  const end = new Date(at); end.setHours(0, 0, 0, 0); end.setDate(end.getDate() - end.getDay()); const start = new Date(end); start.setDate(start.getDate() - (at.getDay() === 0 ? 7 : 0)); const from = start.toISOString(), week = localDay(start), rows = reached(store, from), t = tally(rows);
  const events = k => store.get('SELECT COUNT(DISTINCT application_id) n FROM application_event WHERE kind=? AND at>=?', k, from).n, next = store.all("SELECT company, starts_at FROM interview WHERE status IN ('booked','moved') AND starts_at>=? ORDER BY starts_at LIMIT 5", now()), found = store.get('SELECT COUNT(*) n FROM job WHERE first_seen>=?', from).n, due = followUps(store).length, open = store.get('SELECT COUNT(*) n FROM pending_question WHERE answered_at IS NULL').n, s = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const lines = [`Alo found ${s(found, 'job')} and you applied to ${t.applied}.`, `${s(events('responded') + events('interview') + events('rejected') + events('offer'), 'application')} got an answer: ${s(events('interview'), 'interview')}, ${s(events('offer'), 'offer')}, ${s(events('rejected'), 'no')}.`, next.length ? `Coming up: ${next.map(n => `${n.company} on ${new Date(n.starts_at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`).join(', ')}.` : 'No interviews are booked yet.', ...(due ? [`${s(due, 'application')} could use a follow-up.`] : []), ...(open ? [`${s(open, 'question')} waiting for your answer.`] : [])];
  const body = { from: week, lines, applied: t.applied, found }; store.run('INSERT INTO report VALUES (?,?,?,?) ON CONFLICT(week) DO UPDATE SET body=excluded.body, created_at=excluded.created_at', uid('report'), week, JSON.stringify(body), now()); return body;
}
module.exports = { draftThanks, morning, view, reached, tally, followUps, draftFollowUps, thankYous, age, weekly, cost, tip, group, clean };
