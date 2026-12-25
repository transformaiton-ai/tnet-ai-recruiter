// The job sites AI Recruiter knows (SPEC.md appendix B) and the one place that decides whether a site
// may be used. Every search and every application must pass canUse() first.
const GATE_WARNING = {
  linkedin: 'LinkedIn does not allow automated activity, and that includes automated searching. Using AI Recruiter there can get your account restricted or banned.',
  indeed: 'Indeed restricts automated access, and that includes automated searching. Using AI Recruiter there can get your account restricted or banned.',
};

// id, name, kind, on for searching from the start, extra
const CATALOG = [
  ['greenhouse', 'Greenhouse company boards', 'ats_api', 1],
  ['lever', 'Lever company boards', 'ats_api', 1],
  ['ashby', 'Ashby company boards', 'ats_api', 1],
  ['smartrecruiters', 'SmartRecruiters company boards', 'ats_api', 0],
  ['workable', 'Workable company boards', 'ats_api', 0],
  ['recruitee', 'Recruitee company boards', 'ats_api', 0],
  ['workday', 'Workday company boards', 'board_browser', 0],
  ['icims', 'iCIMS company boards', 'board_browser', 0],
  ['linkedin', 'LinkedIn', 'board_browser', 0, { gate: 'linkedin' }],
  ['indeed', 'Indeed', 'board_browser', 0, { gate: 'indeed' }],
  ['dice', 'Dice', 'board_browser', 0],
  ['ziprecruiter', 'ZipRecruiter', 'board_browser', 0],
  ['monster', 'Monster', 'board_browser', 0],
  ['glassdoor', 'Glassdoor', 'board_browser', 0],
  ['lensa', 'Lensa', 'board_browser', 0],
  ['careerbuilder', 'CareerBuilder', 'board_browser', 0],
  ['simplyhired', 'SimplyHired', 'board_browser', 0],
  ['wellfound', 'Wellfound', 'board_browser', 0],
  ['builtin', 'Built In', 'board_browser', 0],
  ['remoteok', 'Remote OK', 'rss', 1],
  ['weworkremotely', 'We Work Remotely', 'rss', 1],
  ['usajobs', 'USAJOBS', 'board_browser', 0, { userSubmits: 1 }],
];

// Adds sites that are new in this version. Never changes a choice the user already made.
function seed(store) {
  store.tx(() => CATALOG.forEach(([id, name, kind, search, x = {}], i) => store.run(
    `INSERT INTO source (id,name,kind,enabled_search,enabled_apply,daily_cap,account_status,gate,user_submits,sort) VALUES (?,?,?,?,0,10,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, kind=excluded.kind, sort=excluded.sort`,
    id, name, kind, search, kind === 'board_browser' ? 'unknown' : 'not_needed', x.gate || null, x.userSubmits || 0, i)));
}

const list = store => store.all('SELECT * FROM source ORDER BY sort').map(s => ({ ...s, locked: !!s.gate && !s.gate_accepted_at, warning: s.gate ? GATE_WARNING[s.gate] : '' }));

function find(store, id) {
  const s = store.get('SELECT * FROM source WHERE id=?', id);
  if (!s) throw new Error('Unknown job site.');
  return s;
}
const column = action => { const c = { search: 'enabled_search', apply: 'enabled_apply' }[action]; if (!c) throw new Error('Unknown action.'); return c; };

function canUse(store, id, action) {
  const s = find(store, id), on = s[column(action)] === 1;
  if (s.gate && !s.gate_accepted_at) return { ok: false, reason: `${s.name} stays off until you read and accept its warning.` };
  return on ? { ok: true } : { ok: false, reason: `${action === 'search' ? 'Searching' : 'Applying'} on ${s.name} is off.` };
}

function setEnabled(store, id, action, on) {
  const s = find(store, id), col = column(action);
  if (on && s.gate && !s.gate_accepted_at) throw new Error(`Read and accept the ${s.name} warning first.`);
  store.run(`UPDATE source SET ${col}=? WHERE id=?`, on ? 1 : 0, id);
}

// Accepting the warning only unlocks the switches. Searching and applying still start off.
function acceptGate(store, id, at = new Date().toISOString()) {
  const s = find(store, id);
  if (!s.gate) throw new Error('This site has no warning to accept.');
  store.run('UPDATE source SET gate_accepted_at=? WHERE id=?', at, id);
}
function withdrawGate(store, id) {
  if (!find(store, id).gate) throw new Error('This site has no warning to accept.');
  store.run('UPDATE source SET enabled_search=0, enabled_apply=0, gate_accepted_at=NULL WHERE id=?', id);
}

// Practice has one site of its own, only in the practice database.
function seedPractice(store) { seed(store); store.run("UPDATE source SET enabled_search=0, enabled_apply=0"); store.run("INSERT INTO source (id,name,kind,enabled_search,enabled_apply,daily_cap,account_status,user_submits,sort) VALUES ('practice','Practice Jobs','practice',1,1,50,'not_needed',0,-1) ON CONFLICT(id) DO NOTHING"); }
const setCap = (store, id, n) => { find(store, id); if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error('Pick a number from 1 to 50.'); store.run('UPDATE source SET daily_cap=? WHERE id=?', n, id); };
const warn = (store, id, text) => store.run('UPDATE source SET last_warning=? WHERE id=?', String(text).slice(0, 300), id);

module.exports = { seedPractice, setCap, warn, CATALOG, seed, list, canUse, setEnabled, acceptGate, withdrawGate };
