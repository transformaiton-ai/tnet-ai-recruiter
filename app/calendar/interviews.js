// The interview calendar (SPEC 6.10): only interviews, each with a prep session and reminders, copied to
// the user's own calendar when one is connected.
const { uid, now, clean, long, parse, norm } = require('../text');
const { here, say } = require('./time');

const get = (store, id) => { const i = store.get('SELECT * FROM interview WHERE id=?', id); if (!i) throw new Error('That interview is gone.'); return i; };
const view = i => ({ ...i, interviewers: parse(i.interviewers, []), analysis: parse(i.analysis_json, null), analysis_json: undefined, prep_pack: parse(i.prep_pack_md, null), prep_pack_md: undefined, when: i.starts_at ? say(i.starts_at, i.tz || here()) : '' });
const all = store => store.all('SELECT * FROM interview ORDER BY starts_at').map(view);
const title = i => `Interview: ${i.company} ${i.role}${i.round ? ` (${i.round})` : ''}`;
const prepStart = (i, minutes) => new Date(Date.parse(i.starts_at) - minutes * 60000).toISOString();
const about = i => ['Added by TNet AI Recruiter (tnetRecruiter=1)', i.location_or_link ? `Link: ${i.location_or_link}` : '', parse(i.interviewers, []).length ? `With: ${parse(i.interviewers, []).join(', ')}` : ''].filter(Boolean).join('\n');

function remind(ctx, i) {
  const { store } = ctx, s = ctx.settings(), start = Date.parse(i.starts_at); store.run("DELETE FROM reminder WHERE ref=? AND done_at IS NULL AND kind LIKE 'interview%'", i.id);
  const eve = new Date(start); eve.setDate(eve.getDate() - 1); eve.setHours(18, 0, 0, 0);
  const left = s.prepMinutes >= 60 && s.prepMinutes % 60 === 0 ? (s.prepMinutes === 60 ? 'an hour' : `${s.prepMinutes / 60} hours`) : `${s.prepMinutes} minutes`, clock = new Date(start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  for (const [kind, at, text] of [['interview_eve', +eve, `your interview with ${i.company} is tomorrow at ${clock}.`], ['interview_prep', start - s.prepMinutes * 60000, `your interview with ${i.company} is in ${left}. Ready to prep?`], ['interview_soon', start - 10 * 60000, `your interview with ${i.company} starts in 10 minutes.`]]) if (at > Date.now()) store.run('INSERT INTO reminder VALUES (?,?,?,?,?,?)', uid('rem'), kind, i.id, new Date(at).toISOString(), text, null);
  const thanks = start + 3 * 86400e3; store.run('INSERT INTO reminder VALUES (?,?,?,?,?,?)', uid('rem'), 'interview_thanks', i.id, new Date(thanks).toISOString(), `did you thank the people at ${i.company}? A short note helps.`, null);
}
// Copies the interview and its prep session to the connected calendar. A failure is shown, never hidden.
async function sync(ctx, id, action) {
  const cal = await ctx.calendar?.(); if (!cal) return 'only in this app';
  const { store } = ctx, i = get(store, id), s = ctx.settings(), prep = { title: `Prep with Alo: ${i.company}`, start: prepStart(i, s.prepMinutes), end: i.starts_at, description: 'Added by TNet AI Recruiter (tnetRecruiter=1)', tz: i.tz || here() }, main = { title: title(i), start: i.starts_at, end: i.ends_at, description: about(i), tz: i.tz || here() };
  try {
    if (action === 'delete') { for (const e of [i.calendar_event_id, i.prep_event_id].filter(Boolean)) await cal.event('delete', { id: e, title: '', start: i.starts_at, end: i.ends_at, tz: here() }); store.run('UPDATE interview SET calendar_event_id=NULL, prep_event_id=NULL, sync_note=? WHERE id=?', 'Removed from your calendar', id); return 'removed'; }
    const a = await cal.event(i.calendar_event_id ? 'update' : 'create', { id: i.calendar_event_id, ...main }); store.run('UPDATE interview SET calendar_event_id=? WHERE id=?', a, id);
    const b = await cal.event(i.prep_event_id ? 'update' : 'create', { id: i.prep_event_id, ...prep }); store.run('UPDATE interview SET prep_event_id=?, sync_note=? WHERE id=?', b, 'In your calendar', id); return 'in your calendar';
  } catch (e) { store.run('UPDATE interview SET sync_note=? WHERE id=?', `Not in your other calendar: ${clean(e.message, 200)}`, id); return 'failed'; }
}

function find(store, { applicationId, company }) { return store.all("SELECT * FROM interview WHERE status IN ('booked','moved') ORDER BY starts_at DESC").find(i => (applicationId && i.application_id === applicationId) || (company && norm(i.company) === norm(company))) || null; }
async function book(ctx, x) {
  const start = Date.parse(x.start), minutes = Math.min(480, Math.max(10, Number(x.minutes) || 45)); if (!start) throw new Error('Pick a date and time.'); if (!clean(x.company)) throw new Error('Type the company.');
  const { store } = ctx, was = x.id ? get(store, x.id) : find(store, x), round = clean(x.round, 60);
  const same = was && Date.parse(was.starts_at) === start && (!x.link || was.location_or_link === clean(x.link, 500)); if (same && !x.id) return { id: was.id, change: 'none' };
  const moved = was && (x.id || !round || norm(was.round || '') === norm(round) || Date.parse(was.starts_at) > Date.now());
  const id = moved ? was.id : uid('int'), end = new Date(start + minutes * 60000).toISOString(), iso = new Date(start).toISOString();
  if (moved) store.run('UPDATE interview SET starts_at=?, ends_at=?, tz=?, location_or_link=COALESCE(?,location_or_link), interviewers=CASE WHEN ? THEN ? ELSE interviewers END, round=COALESCE(?,round), company=?, role=COALESCE(?,role), status=? WHERE id=?', iso, end, x.tz || here(), clean(x.link, 500) || null, x.people?.length ? 1 : 0, JSON.stringify(x.people || []), round || null, clean(x.company, 160), clean(x.role, 160) || null, Date.parse(was.starts_at) === start ? was.status : 'moved', id);
  else store.run('INSERT INTO interview (id,application_id,round,starts_at,ends_at,tz,location_or_link,interviewers,company,role,status) VALUES (?,?,?,?,?,?,?,?,?,?,?)', id, x.applicationId || null, round || null, iso, end, x.tz || here(), clean(x.link, 500) || null, JSON.stringify(x.people || []), clean(x.company, 160), clean(x.role, 160) || 'the role', 'booked');
  if (x.applicationId) store.run("UPDATE application SET state='interview', updated_at=? WHERE id=? AND state IN ('submitted','responded','ready','ghosted')", now(), x.applicationId);
  remind(ctx, get(store, id)); const change = !moved ? 'booked' : Date.parse(was.starts_at) === start ? 'updated' : 'moved'; store.run('INSERT INTO run_log (at,kind,text,ref) VALUES (?,?,?,?)', now(), 'calendar', `${title(get(store, id))} ${change}: ${say(iso, x.tz || here())}`, id);
  const synced = await sync(ctx, id); ctx.changed?.(); return { id, change, synced };
}
async function cancel(ctx, id) { const { store } = ctx; get(store, id); store.run("UPDATE interview SET status='cancelled' WHERE id=?", id); store.run("DELETE FROM reminder WHERE ref=? AND done_at IS NULL", id); await sync(ctx, id, 'delete'); store.run('INSERT INTO run_log (at,kind,text,ref) VALUES (?,?,?,?)', now(), 'calendar', `${title(get(store, id))} cancelled`, id); ctx.changed?.(); }
function outcome(store, id, text) { get(store, id); store.run("UPDATE interview SET outcome=?, status='done' WHERE id=?", long(text, 1000), id); }

const icsTime = iso => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), icsText = v => String(v ?? '').replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
function ics(list, minutes = 60) {
  const event = (uidText, a, b, name, text, where) => ['BEGIN:VEVENT', `UID:${uidText}@tnet-ai-recruiter`, `DTSTAMP:${icsTime(now())}`, `DTSTART:${icsTime(a)}`, `DTEND:${icsTime(b)}`, `SUMMARY:${icsText(name)}`, `DESCRIPTION:${icsText(text)}`, ...(where ? [`LOCATION:${icsText(where)}`] : []), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT10M', `DESCRIPTION:${icsText(name)}`, 'END:VALARM', 'END:VEVENT'];
  const fold = l => l.replace(/(.{72})(?=.)/g, '$1\r\n ');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Transformaiton//TNet AI Recruiter//EN', ...list.flatMap(i => [...event(i.id, i.starts_at, i.ends_at, title(i), about({ ...i, interviewers: Array.isArray(i.interviewers) ? JSON.stringify(i.interviewers) : i.interviewers }), i.location_or_link), ...event(i.id + '-prep', prepStart(i, minutes), i.starts_at, `Prep with Alo: ${i.company}`, 'Open AI Recruiter and practice.')]), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
module.exports = { all, get, view, book, cancel, outcome, find, ics, sync, title };
