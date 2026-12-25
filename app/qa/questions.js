// Questions waiting for the user (SPEC 6.8). They come from forms and emails. An answer goes into the
// Answers Library, so the same question is never asked twice.
const qa = require('./library');
const { uid, now, clean, parse, norm } = require('../text');

const view = q => ({ ...q, options: parse(q.options, null) });
const open = store => store.all('SELECT p.*, j.title job_title, j.company FROM pending_question p LEFT JOIN application a ON a.id=p.application_id LEFT JOIN job j ON j.id=a.job_id WHERE p.answered_at IS NULL ORDER BY p.asked_at, p.rowid').map(view);
function ask(store, { applicationId = null, question, type = 'text', options = null, onSilence = 'later' }) {
  const text = clean(question, 500), same = open(store).find(q => norm(q.question) === norm(text) && q.application_id === applicationId); if (same) return same.id;
  const id = uid('ask'); store.run('INSERT INTO pending_question VALUES (?,?,?,?,?,?,?,?,?)', id, applicationId, text, type, options ? JSON.stringify(options.slice(0, 60)) : null, now(), null, null, onSilence); return id;
}
// Returns the application that can go on, if this was its last open question.
function answer(store, id, value, { remember = 'all' } = {}) {
  const q = store.get('SELECT p.*, a.job_id FROM pending_question p LEFT JOIN application a ON a.id=p.application_id WHERE p.id=?', id); if (!q || q.answered_at) throw new Error('That question is already answered.');
  const v = clean(value, 4000); if (!v) throw new Error('Type an answer, or skip the job.');
  const options = parse(q.options, null); if (options?.length && !options.some(o => norm(o) === norm(v))) throw new Error('Pick one of the choices.');
  if (q.field_type === 'number' && !/^\$?[\d,.]+\s*%?$/.test(v)) throw new Error('This one needs a number.');
  const context = remember === 'job' && q.job_id ? { job_id: q.job_id } : null;
  const saved = qa.save(store, { canonical: q.question, answer: v, answer_type: { number: 'number', yesno: 'yesno', choice: 'choice', date: 'date' }[q.field_type] || 'text', context });
  // The same question on other forms is answered with it, and those applications go on as well.
  const also = [];
  store.tx(() => {
    store.run('UPDATE pending_question SET answered_at=?, qa_id=? WHERE id=?', now(), saved, id);
    if (!context) for (const other of open(store)) if (norm(other.question) === norm(q.question)) { store.run('UPDATE pending_question SET answered_at=?, qa_id=? WHERE id=?', now(), saved, other.id); if (other.application_id && other.application_id !== q.application_id) also.push(other.application_id); }
  });
  return { qa_id: saved, applicationId: q.application_id, also };
}
const drop = (store, applicationId) => store.run("UPDATE pending_question SET answered_at=?, timeout_action='dropped' WHERE application_id=? AND answered_at IS NULL", now(), applicationId);
const waiting = (store, applicationId) => store.get('SELECT COUNT(*) n FROM pending_question WHERE application_id=? AND answered_at IS NULL', applicationId).n;
module.exports = { ask, open, answer, drop, waiting };
