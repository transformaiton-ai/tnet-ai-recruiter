// The verified profile (SPEC 6.2). Rows with verified=1 are the only things a document, an answer or an
// email may say about the candidate, and only the user can set verified=1.
const { uid, now, clean, long, norm } = require('../text');

const KINDS = ['skill', 'tool', 'cert', 'degree', 'achievement', 'role', 'project', 'language', 'preference'];
const CONTACT = ['first_name', 'last_name', 'email', 'phone', 'city', 'region', 'country', 'linkedin_url', 'portfolio_url', 'headline', 'years_experience'];

function contact(store) { return store.get('SELECT * FROM profile WHERE id=1') || { id: 1 }; }
function saveContact(store, input, { confirmed = false } = {}) {
  const was = contact(store), row = {};
  for (const k of CONTACT) row[k] = Object.hasOwn(input, k) ? (k === 'years_experience' ? (Number(input[k]) >= 0 && input[k] !== '' && input[k] != null ? Math.min(70, Number(input[k])) : null) : clean(input[k], 200) || null) : was[k] ?? null;
  if (row.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(row.email)) throw new Error('That email address does not look right.');
  for (const k of ['linkedin_url', 'portfolio_url']) if (row[k]) { const u = /^https?:\/\//i.test(row[k]) ? row[k] : 'https://' + row[k]; try { row[k] = new URL(u).href.replace(/\/$/, ''); } catch { throw new Error('Check the link: ' + row[k]); } }
  store.run(`INSERT INTO profile (id,${CONTACT.join(',')},updated_at) VALUES (1,${CONTACT.map(() => '?').join(',')},?) ON CONFLICT(id) DO UPDATE SET ${CONTACT.map(k => `${k}=excluded.${k}`).join(',')}, updated_at=excluded.updated_at`, ...CONTACT.map(k => row[k]), now());
  if (confirmed) setPref(store, 'contact_confirmed', 'yes');
}
const contactReady = store => { const c = contact(store); return !!(c.first_name && c.last_name && c.email && pref(store, 'contact_confirmed') === 'yes'); };

const pref = (store, key, fallback = '') => store.get('SELECT value FROM preference WHERE key=?', key)?.value ?? fallback;
const prefs = store => Object.fromEntries(store.all('SELECT key,value FROM preference').map(r => [r.key, r.value]));
const setPref = (store, key, value) => store.run('INSERT INTO preference VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', clean(key, 60), long(value, 2000));

// ---------- facts ----------
function addFact(store, f, { source, ref = null, verified = 0 }) {
  if (!KINDS.includes(f.kind)) throw new Error('Unknown kind of fact.');
  const label = clean(f.label, 400);
  if (!label) throw new Error('Type what this is.');
  const same = store.all('SELECT * FROM fact WHERE kind IN (?,?)', f.kind, f.kind === 'tool' ? 'skill' : f.kind === 'skill' ? 'tool' : f.kind).find(x => norm(x.label) === norm(label) && (f.kind !== 'achievement' || (x.source_ref || null) === (ref || null)));
  const years = Number(f.years) > 0 ? Math.min(60, Number(f.years)) : null;
  if (same) {
    // New details about a known fact. An unconfirmed change never touches what the user already confirmed.
    if (same.verified && !verified) return { id: same.id, added: false };
    store.run('UPDATE fact SET detail=COALESCE(?,detail), years=COALESCE(?,years), last_used=COALESCE(?,last_used), level=COALESCE(?,level), verified=MAX(verified,?), updated_at=? WHERE id=?', long(f.detail, 1500) || null, years, clean(f.last_used, 40) || null, clean(f.level, 40) || null, verified, now(), same.id);
    return { id: same.id, added: false };
  }
  const id = uid('fact');
  store.run('INSERT INTO fact VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id, f.kind, label, long(f.detail, 1500) || null, years, clean(f.last_used, 40) || null, clean(f.level, 40) || null, source, ref, verified, now(), now());
  return { id, added: true };
}
// What the user types in the profile is their own statement, so saving it confirms it.
function editFact(store, id, f) {
  const was = store.get('SELECT * FROM fact WHERE id=?', id); if (!was) throw new Error('That fact is gone.');
  const label = clean(f.label ?? was.label, 400); if (!label) throw new Error('Type what this is.');
  const kind = f.kind || was.kind; if (!KINDS.includes(kind)) throw new Error('Unknown kind of fact.');
  store.run('UPDATE fact SET kind=?, label=?, detail=?, years=?, last_used=?, level=?, source=?, verified=1, updated_at=? WHERE id=?', kind, label, long(f.detail ?? was.detail, 1500) || null, f.years === undefined ? was.years : Number(f.years) > 0 ? Number(f.years) : null, clean(f.last_used ?? was.last_used, 40) || null, f.level === undefined ? was.level : clean(f.level, 40) || null, 'user_edit', now(), id);
}

const TABLES = { fact: 'fact', experience: 'experience', story: 'story' };
const table = t => { if (!Object.hasOwn(TABLES, t)) throw new Error('Unknown list.'); return TABLES[t]; };
function confirm(store, t, ids, yes = true) { for (const id of [].concat(ids)) store.run(`UPDATE ${table(t)} SET verified=? WHERE id=?`, yes ? 1 : 0, id); }
function remove(store, t, id) {
  store.tx(() => {
    store.run(`DELETE FROM ${table(t)} WHERE id=?`, id);
    if (t === 'experience') { store.run("DELETE FROM fact WHERE source_ref=? AND kind='achievement'", id); store.run('DELETE FROM story WHERE experience_id=?', id); }
  });
}
function confirmResume(store) {
  store.tx(() => { store.run("UPDATE fact SET verified=1 WHERE source='resume'"); store.run("UPDATE experience SET verified=1"); });
}

function saveExperience(store, e, { id, verified = 1 } = {}) {
  const row = { employer: clean(e.employer, 160), title: clean(e.title, 160), start: clean(e.start, 30), end: clean(e.end, 30), location: clean(e.location, 120), remote: e.remote ? 1 : 0, summary: long(e.summary, 3000) };
  if (!row.employer || !row.title) throw new Error('Enter both the employer and the job title.');
  if (id) { store.run('UPDATE experience SET employer=?,title=?,start=?,"end"=?,location=?,remote=?,summary=?,verified=? WHERE id=?', ...Object.values(row), verified, id); return id; }
  const same = store.all('SELECT * FROM experience').find(x => norm(x.employer) === norm(row.employer) && norm(x.title) === norm(row.title) && norm(x.start) === norm(row.start));
  if (same) return same.id;
  const nid = uid('exp');
  store.run('INSERT INTO experience (id,employer,title,start,"end",location,remote,summary,verified,sort) VALUES (?,?,?,?,?,?,?,?,?,?)', nid, ...Object.values(row), verified, (store.get('SELECT MAX(sort) m FROM experience').m ?? -1) + 1);
  return nid;
}
function saveStory(store, s, { id, verified = 0 } = {}) {
  const v = ['experience_id', 'title', 'situation', 'task', 'action', 'result', 'metrics', 'skills'].map(k => long(Array.isArray(s[k]) ? s[k].join(', ') : s[k], 2000) || null);
  if (!v[1]) throw new Error('Give the story a title.');
  if (id) { store.run('UPDATE story SET experience_id=?,title=?,situation=?,task=?,action=?,result=?,metrics=?,skills=?,verified=? WHERE id=?', ...v, verified, id); return id; }
  const nid = uid('story'); store.run('INSERT INTO story VALUES (?,?,?,?,?,?,?,?,?,?)', nid, ...v, verified); return nid;
}

// ---------- reading ----------
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function monthOf(text, end = false) {
  const t = String(text || '').toLowerCase(); if (!t || /present|current|now|today/.test(t)) return end ? new Date() : null;
  const y = t.match(/(19|20)\d\d/); if (!y) return null;
  const word = t.match(/[a-z]{3}/), num = t.match(/\b(0?[1-9]|1[0-2])[/.-](?:19|20)\d\d/) || t.match(/(?:19|20)\d\d[/.-](0?[1-9]|1[0-2])\b/);
  return new Date(Number(y[0]), word && MONTHS[word[0]] !== undefined ? MONTHS[word[0]] : num ? Number(num[1]) - 1 : end ? 11 : 0, 1);
}
const newestFirst = list => [...list].sort((a, b) => (monthOf(b.end, true) || 0) - (monthOf(a.end, true) || 0) || (monthOf(b.start) || 0) - (monthOf(a.start) || 0) || a.sort - b.sort);
// Years worked, counting overlapping jobs once.
function yearsWorked(list) {
  const spans = list.map(e => [monthOf(e.start), monthOf(e.end, true)]).filter(([a, b]) => a && b && b >= a).sort((a, b) => a[0] - b[0]);
  let ms = 0, until = 0; for (const [a, b] of spans) { const from = Math.max(a, until); if (b > from) { ms += b - from; until = +b; } }
  return Math.floor(ms / (365.25 * 86400e3) * 2) / 2;
}

function read(store, { onlyVerified = false } = {}) {
  const w = onlyVerified ? 'WHERE verified=1' : '';
  let facts = store.all(`SELECT * FROM fact ${w} ORDER BY created_at, rowid`);
  if (onlyVerified) facts = facts.filter(f => f.level !== 'no');
  return { contact: contact(store), facts, experience: newestFirst(store.all(`SELECT * FROM experience ${w}`)), stories: store.all(`SELECT * FROM story ${w}`), prefs: prefs(store) };
}
const verified = store => read(store, { onlyVerified: true });
const counts = store => { const n = t => store.get(`SELECT COUNT(*) all_, COALESCE(SUM(verified),0) ok FROM ${t}`); const f = n('fact'), e = n('experience'), s = n('story'); return { verified: f.ok + e.ok + s.ok, waiting: f.all_ + e.all_ + s.all_ - f.ok - e.ok - s.ok, roles: e.ok }; };

// The verified profile as compact lines with ids, the form every prompt gets.
function brief(p, { max = 24000 } = {}) {
  const lines = [];
  for (const e of p.experience) {
    lines.push(`[${e.id}] ROLE ${e.title} at ${e.employer}, ${e.start || '?'} to ${e.end || '?'}${e.location ? ', ' + e.location : ''}${e.remote ? ' (remote)' : ''}${e.summary ? ': ' + e.summary : ''}`);
    for (const f of p.facts.filter(x => x.kind === 'achievement' && x.source_ref === e.id)) lines.push(`  [${f.id}] did: ${f.label}${f.detail ? ' (' + f.detail + ')' : ''}`);
    for (const s of p.stories.filter(x => x.experience_id === e.id)) lines.push(`  [${s.id}] story "${s.title}": situation ${s.situation || '-'}; action ${s.action || '-'}; result ${s.result || '-'}${s.metrics ? '; numbers ' + s.metrics : ''}${s.skills ? '; used ' + s.skills : ''}`);
  }
  const roleIds = new Set(p.experience.map(e => e.id));
  for (const s of p.stories.filter(x => !roleIds.has(x.experience_id))) lines.push(`[${s.id}] story "${s.title}": ${[s.situation, s.action, s.result, s.metrics].filter(Boolean).join('; ')}`);
  for (const f of p.facts.filter(x => x.kind !== 'achievement' || !roleIds.has(x.source_ref))) lines.push(`[${f.id}] ${f.kind}: ${f.label}${f.level === 'no' ? ' - DOES NOT HAVE THIS' : ''}${f.years ? `, ${f.years} years` : ''}${f.last_used ? `, last used ${f.last_used}` : ''}${f.level && f.level !== 'no' ? `, ${f.level}` : ''}${f.detail ? ` (${f.detail})` : ''}`);
  return lines.join('\n').slice(0, max);
}

// The same lines with short ids (F1, R2, S3), which cost fewer tokens and are copied back without mistakes.
function shortBrief(p, o) {
  const map = new Map(), n = { fact: 0, exp: 0, story: 0 }, tag = { fact: 'F', exp: 'R', story: 'S' };
  const text = brief(p, o).replace(/\[((fact|exp|story)_[0-9a-f]+)\]/g, (_, id, kind) => { const k = tag[kind] + ++n[kind]; map.set(k, id); return `[${k}]`; });
  return { text, id: k => map.get(String(k).replace(/[[\]\s]/g, '')) || null };
}

module.exports = { shortBrief, KINDS, contact, saveContact, contactReady, pref, prefs, setPref, addFact, editFact, confirm, remove, confirmResume, saveExperience, saveStory, read, verified, counts, brief, monthOf, newestFirst, yearsWorked };
