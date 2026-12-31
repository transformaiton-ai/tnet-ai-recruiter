// One click and it is done (Royal, 2026-12-30). SEND and SKIP take an email out of the list at once. What
// they mean for the mailbox waits here and is worked off one by one, also after a restart: send the reply,
// then move the email to the trash. Only something that did not work comes back into the list.
const { uid, now, clean, long, parse, secrets } = require('../text');
const { claimsFile, PAY } = require('./rules');
const inbox = () => require('./inbox');

const TRIES = 4, BATCH = 25, later = minutes => new Date(Date.now() + minutes * 60000).toISOString();
const thread = (store, id) => { const t = store.get('SELECT * FROM thread WHERE id=?', id); if (!t) throw new Error('That conversation is gone.'); return t; };
const setInfo = (store, id, x) => store.run('UPDATE thread SET info_json=? WHERE id=?', JSON.stringify({ ...parse(store.get('SELECT info_json FROM thread WHERE id=?', id)?.info_json, {}), ...x }), id);
const mailIds = (store, id) => store.all("SELECT provider_id p FROM message WHERE thread_id=? AND direction='in' AND provider_id IS NOT NULL", id).map(m => m.p);
const add = (store, kind, threadId, { draftId = null, ids = null, auto = false } = {}) => store.run('INSERT INTO mail_job (kind,thread_id,draft_id,ids,auto,created_at) VALUES (?,?,?,?,?,?)', kind, threadId, draftId, ids && JSON.stringify(ids), auto ? 1 : 0, now());
const kick = ctx => { ctx.changed?.(); ctx.kickMail?.(); };

// What stands in the way of this text, whoever sends it.
function refuse(t, body, resume) {
  if (!long(body)) throw new Error('The reply is empty.'); const bad = secrets(body); if (bad.length) throw new Error(`This looks like ${bad[0]}. AI Recruiter never sends that.`);
  if (t.category === 'scam' || t.scam_score >= 50) throw new Error('This conversation looks like a scam. Alo does not write back.');
  if (/no-?reply|donotreply/i.test(t.from_addr || '')) throw new Error('This address does not read replies.');
  if (claimsFile(body)) throw new Error(`Mail connections can’t attach files. ${resume ? 'Your resume goes along as text: write that it is below.' : 'Take the word “attached” out.'}`);
}
// SEND: the reply goes out, and the email goes to the trash.
function send(ctx, draftId, { body, auto = false } = {}) {
  const { store } = ctx; let d = store.get('SELECT * FROM draft WHERE id=?', draftId); if (!d || d.state !== 'pending') throw new Error('This draft was already handled.'); const t = thread(store, d.thread_id);
  if (body !== undefined && long(body, 6000) !== d.body_md) { inbox().edit(ctx, draftId, body); d = store.get('SELECT * FROM draft WHERE id=?', draftId); } refuse(t, d.body_md, !!d.attachments);
  store.tx(() => { store.run("UPDATE draft SET state='approved', auto_send_allowed=? WHERE id=?", auto ? 1 : 0, draftId); store.run('UPDATE thread SET removed_at=? WHERE id=?', now(), t.id); setInfo(store, t.id, { sendProblem: undefined }); add(store, 'send', t.id, { draftId, auto }); }); kick(ctx); return true;
}
// SKIP: no reply, and the email goes to the trash.
function skip(ctx, id, { auto = false } = {}) {
  const { store } = ctx, t = thread(store, id); if (t.removed_at) return false;
  store.tx(() => { store.run("UPDATE draft SET state='discarded' WHERE thread_id=? AND state='pending'", id); store.run("UPDATE thread SET state='handled', removed_at=? WHERE id=?", now(), id); toTrash(store, t, auto); }); kick(ctx); return true;
}
function toTrash(store, t, auto = false) { const ids = mailIds(store, t.id); if (t.mailbox !== 'pasted' && ids.length) add(store, 'trash', t.id, { ids, auto }); }
// Out of the Deleted tab, back into the list, and out of the trash of the mailbox if it is there already.
function restore(ctx, id) {
  const { store } = ctx, t = thread(store, id); if (!t.removed_at) return false; if (store.get("SELECT 1 x FROM mail_job WHERE thread_id=? AND state='running'", id)) throw new Error('Alo is working on this one right now. Try again in a moment.');
  store.tx(() => { store.run("DELETE FROM mail_job WHERE thread_id=? AND state IN ('waiting','failed')", id); store.run("UPDATE draft SET state='pending' WHERE thread_id=? AND state='approved'", id); store.run("UPDATE thread SET removed_at=NULL, state=CASE WHEN state='handled' THEN 'open' ELSE state END WHERE id=?", id); if (t.trashed_at) add(store, 'restore', id, { ids: mailIds(store, id) }); }); kick(ctx); return true;
}
// EMPTY: gone from this app. Emails that did not reach the trash yet get another try first.
function empty(ctx) {
  const { store } = ctx, list = store.all('SELECT * FROM thread WHERE removed_at IS NOT NULL AND purged_at IS NULL'); let n = 0;
  store.tx(() => { for (const t of list) { if (!t.trashed_at && !store.get("SELECT 1 x FROM mail_job WHERE thread_id=? AND state IN ('waiting','running')", t.id)) { store.run("DELETE FROM mail_job WHERE thread_id=? AND kind='trash'", t.id); toTrash(store, t); } store.run('UPDATE thread SET purged_at=? WHERE id=?', now(), t.id); if (!store.get("SELECT 1 x FROM draft WHERE thread_id=? AND state IN ('sent','approved')", t.id)) store.run('UPDATE message SET body_md=NULL WHERE thread_id=?', t.id); n++; } }); kick(ctx); return n;
}

// ---------- auto mode ----------
// Why this reply waits for the user, also in auto mode. Empty: nothing stands in the way.
function waits(d, t) {
  const x = parse(d.info_json, {}), body = d.body_md || '';
  if (t.mailbox === 'pasted') return 'You pasted this email, so you send the reply yourself.'; if (t.category === 'offer') return 'It is an offer. You decide what to say.'; if (t.category === 'assessment') return 'The test is something only you can do.';
  if (x.unknown?.length) return 'Alo does not know the answer to a question in it.'; if (x.problems?.length) return x.problems[0]; if (x.pay || PAY.test(body)) return 'It is about pay.'; if (t.scam_score >= 25) return 'Something about this email looks odd.';
  if ((x.accept || x.slots?.length) && x.noCalendar) return 'No calendar is connected, so Alo can’t tell if you are free.'; if (x.accept && x.guessedZone) return 'They named a time without a time zone.'; if (/no-?reply|donotreply/i.test(t.from_addr || '')) return 'This address does not read replies.';
  return secrets(body).length || claimsFile(body) ? 'The text needs a look.' : '';
}
// Emails that only tell something: nothing to answer, nothing to do.
const TOLD = ['rejection', 'received'];
// What auto mode does with one email. True: it is off the list.
function handle(ctx, id) {
  const { store } = ctx, t = thread(store, id); if (t.removed_at || t.category === 'scam' || t.state !== 'open' || t.mailbox === 'pasted') return false;
  const d = store.get("SELECT * FROM draft WHERE thread_id=? AND state='pending'", id); if (!d) return TOLD.includes(t.category) ? skip(ctx, id, { auto: true }) : false;
  return waits(d, t) ? false : send(ctx, d.id, { auto: true });
}
// Switched on: everything that waits now is looked at once.
const sweep = ctx => ctx.store.all("SELECT id FROM thread WHERE removed_at IS NULL AND state='open' AND category NOT IN ('scam','other') ORDER BY last_message_at").filter(t => handle(ctx, t.id)).length;

// ---------- the work ----------
const due = store => store.all("SELECT * FROM mail_job WHERE state='waiting' AND (next_at IS NULL OR next_at<=?) ORDER BY CASE kind WHEN 'send' THEN 0 WHEN 'restore' THEN 1 ELSE 2 END, id", now());
const close = (store, jobs, state, error = null) => { for (const j of jobs) store.run('UPDATE mail_job SET state=?, error=?, done_at=? WHERE id=?', state, error, now(), j.id); };
// Back into the list, with the reason. The user decides what happens next.
function back(ctx, j, why) { const { store } = ctx; store.tx(() => { close(store, [j], 'failed', why); store.run("UPDATE draft SET state='pending' WHERE id=? AND state='approved'", j.draft_id); store.run("UPDATE thread SET state='open', removed_at=NULL WHERE id=?", j.thread_id); setInfo(store, j.thread_id, { sendProblem: why }); }); ctx.notify?.('mail_problem', { id: j.thread_id, text: why }); }
const wait = (ctx, jobs, e) => { const limit = e.kind === 'limit'; if (limit) ctx.store.saveSetting('limitUntil', later(30)); for (const j of jobs) ctx.store.run("UPDATE mail_job SET state='waiting', error=?, next_at=? WHERE id=?", clean(e.message, 300), later(limit ? 30 : 3 * (j.tries + 1)), j.id); return limit; };
const SOFT = ['limit', 'auth', 'missing', 'timeout', 'turns', 'other'];
async function work(ctx) {
  const { store } = ctx; let n = 0, box = null;
  for (;;) {
    if (ctx.settings().paused) return n; const list = due(store), first = list[0]; if (!first) return n;
    const jobs = first.kind === 'send' ? [first] : list.filter(j => j.kind === first.kind).slice(0, BATCH); for (const j of jobs) store.run("UPDATE mail_job SET state='running', tries=tries+1 WHERE id=?", j.id); ctx.changed?.();
    try {
      if (first.kind === 'send') {
        const r = await inbox().deliver(ctx, first.draft_id, { auto: !!first.auto }); if (!r.sent) { back(ctx, first, 'Your mail connection can only save drafts. The reply is in your drafts: send it there.'); continue; }
        store.tx(() => { close(store, jobs, 'done'); toTrash(store, thread(store, first.thread_id), !!first.auto); });
      } else {
        box ||= await ctx.mail(); const up = first.kind === 'restore', ids = [...new Set(jobs.flatMap(j => parse(j.ids, [])))], threads = [...new Set(jobs.map(j => thread(store, j.thread_id).provider_thread_id).filter(Boolean))];
        if (ids.length) await box.trash({ messages: ids, threads, back: up }); store.tx(() => { close(store, jobs, 'done'); for (const j of jobs) store.run('UPDATE thread SET trashed_at=? WHERE id=?', up ? null : now(), j.thread_id); });
      }
      n += jobs.length;
    } catch (e) {
      // A reply that may be out already is never sent a second time by itself.
      if (first.kind === 'send' && e.out && e.kind) back(ctx, first, 'The connection broke off while this went out. Look in your Sent folder: if it is there, press SKIP. If not, press SEND again.');
      else if (e.kind && SOFT.includes(e.kind) && (first.tries < TRIES || e.kind === 'limit')) { if (wait(ctx, jobs, e)) return n; }
      else if (first.kind === 'send') back(ctx, first, `Not sent. ${clean(e.message, 260)}`);
      else if (first.tries + 1 < TRIES && e.kind !== 'unsupported') wait(ctx, jobs, e);
      else close(store, jobs, 'failed', clean(e.message, 300));
    }
    ctx.changed?.();
  }
}
// After a crash: a reply that was on its way may be out. The rest is simply done again.
function recover(ctx) { const { store } = ctx; for (const j of store.all("SELECT * FROM mail_job WHERE state='running'")) { if (j.kind === 'send') back(ctx, j, 'The app was closed while this went out. Look in your Sent folder: if it is there, press SKIP. If not, press SEND again.'); else store.run("UPDATE mail_job SET state='waiting' WHERE id=?", j.id); } }

// ---------- what the user taught ----------
function teach(ctx, draftId, { text = '', better = '' } = {}) {
  const { store } = ctx, d = store.get('SELECT * FROM draft WHERE id=?', draftId); if (!d) throw new Error('That email is gone.'); const t = long(text, 1000), b = long(better, 4000), changed = b && b !== long(d.body_md); if (!t && !changed) throw new Error('Write what Alo should do better, or change the reply the way you would have liked it.'); if (secrets(t + ' ' + b).length) throw new Error('Leave ID and card numbers out.');
  store.run('DELETE FROM lesson WHERE draft_id=?', draftId); store.run('INSERT INTO lesson (id,kind,draft_id,text,better,at) VALUES (?,?,?,?,?,?)', uid('lesson'), d.category, draftId, t, changed ? b : null, now()); return true;
}
const lessons = store => store.all('SELECT l.*, t.subject, t.from_name FROM lesson l LEFT JOIN draft d ON d.id=l.draft_id LEFT JOIN thread t ON t.id=d.thread_id ORDER BY l.at DESC');
const forget = (store, id) => store.run('DELETE FROM lesson WHERE id=?', id);
// For one reply: what was taught on this kind of email first, then the rest, newest first.
function taught(store, kind) { const l = lessons(store); return { own: l.some(x => x.kind === kind), list: [...l.filter(x => x.kind === kind), ...l.filter(x => x.kind !== kind)].slice(0, 12) }; }

const counts = store => { const n = k => store.get("SELECT COUNT(*) n FROM mail_job WHERE kind=? AND state IN ('waiting','running')", k).n, w = store.get("SELECT error, next_at FROM mail_job WHERE state='waiting' AND next_at>? AND error IS NOT NULL ORDER BY next_at", now()); return { sending: n('send'), deleting: n('trash'), restoring: n('restore'), waiting: w ? { why: w.error, until: w.next_at } : null }; };
module.exports = { send, skip, restore, empty, waits, handle, sweep, work, recover, teach, lessons, forget, taught, counts, due, setInfo };
