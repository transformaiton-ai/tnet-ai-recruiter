// The control center: every page Alo opened, what he does there and what he waits for. It only watches; the
// work itself is in apply/engine.js, boards/ and discovery/.
const { STATES, SENT } = require('./apply/engine');
const { now } = require('./text');

const STEPS = 12, PAST = 25;
const WAIT = {
  submit: ['WAITING FOR YOUR SUBMIT', 'Everything is filled in. Press Submit on the page, or let Alo press it.'],
  steps: ['WAITING FOR A STEP FROM YOU', ''],
  yours: ['WAITING FOR YOUR SUBMIT', 'This site must be submitted by you. Alo filled in the rest.'],
  sign_in: ['WAITING FOR YOUR SIGN-IN', 'Sign in or create the account on the page. Alo never types passwords.'],
  robot: ['WAITING FOR YOUR ROBOT CHECK', 'The site wants to know that you are a person.'],
  answer: ['WAITING FOR YOUR ANSWER', ''],
  unclear: ['DID IT GO THROUGH?', ''],
  look: ['WAITING FOR A LOOK FROM YOU', ''],
};

class Monitor {
  constructor({ store, changed = () => {} }) { Object.assign(this, { store, changed }); this.pages = new Map(); this.past = []; this.n = 0; }
  // Follows one page from now until it is closed. "h" is a Hands or a ChromeHands.
  track(h, { kind, title, appId = null, site = '' }) {
    const e = { id: ++this.n, kind, title, appId, site, chrome: !!h.chrome, opened: now(), at: now(), doing: 'Opening the page', steps: [], h }; this.pages.set(e.id, e);
    h.onStep = text => { e.at = now(); e.doing = text; e.host = h.host || e.host; if (e.steps[0]?.text !== text) { e.steps.unshift({ at: e.at, text }); e.steps.length = Math.min(e.steps.length, STEPS); } this.changed(); };
    h.onClosed?.(() => { if (!this.pages.delete(e.id)) return; this.past.unshift({ ...e, h: null, closed: now() }); this.past.length = Math.min(this.past.length, PAST); this.changed(); });
    return h;
  }
  page(id) { return this.pages.get(Number(id)) || null; }
  // Pages outside of applications that wait for the user, such as LinkedIn asking to sign in.
  waiting() { return [...this.pages.values()].filter(e => !e.appId && /^WAITING FOR YOU: /.test(e.doing)).length; }
  view(desk) {
    const { store, applier, autopilot } = desk, busy = e => applier.running === e.appId || applier.sending.has(e.appId);
    const rows = store.all("SELECT a.*, j.title, j.company, j.apply_url, s.name source_name, s.user_submits, (SELECT MAX(id) FROM application_event e WHERE e.application_id=a.id AND e.kind='unclear') unclear, (SELECT MAX(id) FROM application_event e WHERE e.application_id=a.id AND e.kind IN ('ready','queued')) fresh FROM application a JOIN job j ON j.id=a.job_id LEFT JOIN source s ON s.id=a.source_id WHERE a.state IN ('queued','tailoring','filling','submitting','needs_answer','needs_you','ready') ORDER BY a.created_at, a.rowid");
    const host = u => { try { const h = new URL(u).hostname.replace(/^www\./, ''); return h === '127.0.0.1' ? 'practice site' : h; } catch { return ''; } };
    const app = a => { const h = applier.page(a.id), e = [...this.pages.values()].find(x => x.appId === a.id); return { id: a.id, jobId: a.job_id, title: a.title, company: a.company, source: a.source_name || 'Added by you', site: host(a.apply_url), state: a.state, label: STATES[a.state], progress: a.progress, since: a.updated_at, open: !!h, chrome: !!h?.chrome, tab: h?.mine || '', doing: e?.doing || '', at: e?.at || a.updated_at, steps: e?.steps || [] }; };
    const waits = rows.filter(a => ['ready', 'needs_you', 'needs_answer'].includes(a.state) && applier.running !== a.id).map(a => {
      const must = a.state === 'ready' ? applier.mustDo(a.id).map(l => l.label) : [], unclear = a.state === 'needs_you' && a.unclear > (a.fresh || 0);
      const why = a.state === 'needs_answer' ? 'answer' : a.state === 'ready' ? (a.user_submits ? 'yours' : must.length ? 'steps' : 'submit') : unclear ? 'unclear' : WAIT[a.needs] ? a.needs : 'look';
      return { ...app(a), why, head: WAIT[why][0], text: why === 'steps' && must.length ? `Only you can do ${must.length === 1 ? 'this' : 'these'} on the form, then press Submit there.` : a.waiting_for || WAIT[why][1], must };
    });
    return {
      waits, now: rows.filter(a => applier.running === a.id || applier.sending.has(a.id)).map(app), line: rows.filter(a => a.state === 'queued' && applier.running !== a.id).map(a => ({ ...app(a), why: autopilot.whyWaits(a) })),
      others: [...this.pages.values()].filter(e => !e.appId).map(({ h, ...e }) => ({ ...e, host: h.host || e.host || '', keep: !!h.keep, wait: (e.doing.match(/^WAITING FOR YOU: (.*)/s) || [])[1] || '' })), tabs: this.pages.size, chrome: [...this.pages.values()].filter(e => e.chrome).length, working: [...this.pages.values()].some(busy),
      past: this.past.map(e => { const a = e.appId && store.get('SELECT state, confirmation FROM application WHERE id=?', e.appId); return { id: e.id, title: e.title, site: e.host || e.site, closed: e.closed, appId: e.appId, state: a?.state || '', label: a ? STATES[a.state] : '', sent: !!a && SENT.includes(a.state) }; }),
    };
  }
}

// ---------- the log of everything that was sent ----------
const LOG = [...SENT];
const localDate = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function log(store, has = () => false) {
  const rows = store.all(`SELECT a.id, a.job_id, a.state, a.submitted_at, a.confirmation, a.mode, a.evidence_path, a.resume_id, j.title, j.company, j.location, j.apply_url, s.name source_name FROM application a JOIN job j ON j.id=a.job_id LEFT JOIN source s ON s.id=a.source_id WHERE a.state IN (${LOG.map(() => '?').join(',')}) AND a.submitted_at IS NOT NULL ORDER BY a.submitted_at DESC`, ...LOG);
  return rows.map(a => ({ id: a.id, title: a.title, company: a.company, location: a.location, source: a.source_name || 'Added by you', state: a.state, label: STATES[a.state], at: a.submitted_at, day: localDate(a.submitted_at), confirmation: a.confirmation || '', by: a.mode === 'you' ? 'you' : 'alo', auto: ['auto', 'approved', 'after5'].includes(a.mode), picture: has(a.evidence_path), proof: /confirmation\.jpg$/.test(a.evidence_path || '') }));
}
// Those that did not get there, so none is forgotten.
const unfinished = store => store.all("SELECT a.id, a.state, a.waiting_for, a.notes, a.updated_at, j.title, j.company FROM application a JOIN job j ON j.id=a.job_id WHERE a.state IN ('queued','tailoring','filling','submitting','needs_answer','needs_you','ready','failed','later') ORDER BY a.updated_at DESC").map(a => ({ id: a.id, title: a.title, company: a.company, state: a.state, label: STATES[a.state], why: a.waiting_for || a.notes || '', at: a.updated_at, day: localDate(a.updated_at) }));
module.exports = { Monitor, log, unfinished, WAIT, localDate };
