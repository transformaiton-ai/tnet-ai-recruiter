// "Import from TNet Jobs Finder": copies saved jobs, notes, documents, company boards and the profile. It
// only reads the other app's data.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const P = require('./profile');
const A = require('../discovery/ats-public');
const hunt = require('../discovery/hunt');
const { stage, note } = require('../apply/engine');
const { uid, now, clean, long, parse, norm } = require('../text');

const file = () => path.join(process.env.TNET_JOBS_DATA || path.join(os.homedir(), '.transformaiton', 'data', 'tnet-jobs-finder'), 'workspace.sqlite');
const available = () => fs.existsSync(file());
const STAGE = s => (/offer/i.test(s) ? 'offer' : /interview/i.test(s) ? 'interview' : /reject|closed|not selected/i.test(s) ? 'rejected' : /appl/i.test(s) ? 'submitted' : null);

function run(store, from = file()) {
  if (!fs.existsSync(from)) throw new Error('TNet Jobs Finder has no data on this computer.');
  const db = new DatabaseSync(from, { readOnly: true }); let body; try { body = parse(db.prepare("SELECT body FROM spaces WHERE name='live'").get()?.body, null); } finally { db.close(); } if (!body) throw new Error('Jobs Finder has nothing saved yet.');
  const out = { jobs: 0, documents: 0, boards: 0, profile: false }, ids = {}, p = body.profile || {};
  store.tx(() => {
    const c = P.contact(store); if (p.name && !c.first_name) { const parts = clean(p.name, 120).split(' '); P.saveContact(store, { first_name: parts[0], last_name: parts.slice(1).join(' '), city: clean(p.location, 100), headline: clean(p.role, 160) }); out.profile = true; }
    for (const s of String(p.skills || '').split(',').map(x => clean(x, 100)).filter(Boolean)) P.addFact(store, { kind: 'skill', label: s }, { source: 'jobs_finder', verified: 0 });
    if (p.role && !P.pref(store, 'dream_role')) P.setPref(store, 'dream_role', p.role); if (p.resume) P.setPref(store, 'jobs_finder_resume', long(p.resume, 60000));
    for (const b of body.customBoards || []) { const have = hunt.custom(store); if (b?.provider && b.slug && ![...A.boards, ...have].some(x => A.boardKey(x).toLowerCase() === A.boardKey(b).toLowerCase())) { store.saveSetting('customBoards', [...have, { name: clean(b.name, 120), provider: b.provider, slug: clean(b.slug, 160) }]); out.boards++; } }
    for (const j of body.jobs || []) {
      if (!j?.title || !j.company) continue; const n = A.normalize({ title: j.title, company: j.company, location: j.location, url: j.url, description: j.description, salary: j.salary, date: j.date, source: j.source || 'TNet Jobs Finder' }), r = hunt.upsert(store, n, A.providerId(j.source) || 'manual', { status: 'saved' }); ids[j.id] = r.id; out.jobs++;
      const s = STAGE(j.stage || ''), text = [j.notes, j.followup ? `Follow up: ${j.followup}` : ''].filter(Boolean).join('\n'); if (!s && !text) continue;
      let a = store.get('SELECT id FROM application WHERE job_id=?', r.id); if (!a) { a = { id: uid('app') }; store.run('INSERT INTO application (id,job_id,state,source_id,created_at,updated_at) VALUES (?,?,?,?,?,?)', a.id, r.id, 'later', 'manual', now(), now()); }
      if (s) { stage(store, a.id, s); if (Date.parse(j.savedAt)) store.run('UPDATE application SET submitted_at=? WHERE id=?', new Date(j.savedAt).toISOString(), a.id); store.run("UPDATE job SET status='applied' WHERE id=?", r.id); } if (text) note(store, a.id, text);
    }
    for (const d of body.docs || []) if (d?.body) { const a = ids[d.jobId] && store.get('SELECT id FROM application WHERE job_id=?', ids[d.jobId]); if (a) note(store, a.id, `${d.title || 'Document'}\n${d.body}`); else P.setPref(store, 'jobs_finder_doc_' + clean(d.id || uid('d'), 40), `${d.title || 'Document'}\n${long(d.body, 1900)}`); out.documents++; }
  });
  hunt.scoreByRules(store, store.all('SELECT id FROM job WHERE fit_score IS NULL').map(x => x.id)); void norm; return out;
}
module.exports = { available, run, file };
