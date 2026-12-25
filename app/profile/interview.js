// The Career Interview (SPEC 6.1), a guided one. What you want, pay and skills are asked by this file with
// answers to choose from, so they are instant, cost nothing and can't be misread. Only the talk about each
// job and hidden strengths is open: the AI asks, and turns those answers into unconfirmed facts and stories.
const P = require('./profile');
const review = require('./review');
const D = require('../discovery/distance');
const { data, clean, long, now, norm } = require('../text');
const { obj, str, list } = require('./extract');
const qa = require('../qa/library');

const PHASES = [['targets', 'What you want'], ['logistics', 'Pay and start'], ['roles', 'Your jobs'], ['hidden', 'Hidden strengths'], ['skills', 'Your skills']];
const ROLE_QUESTIONS = 3, HIDDEN_QUESTIONS = 2, MAX_ROLES = 4, MAX_SKILLS = 10;
const HELP = 'Help me choose', dollars = n => '$' + n.toLocaleString('en-US'), steps = (from, to, by) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);
const YEARLY = [...steps(25000, 100000, 5000), ...steps(110000, 250000, 10000), 275000, 300000, 350000, 400000].map(n => [String(n), dollars(n) + ' a year']), HOURLY = [...steps(15, 60, 5), ...steps(70, 150, 10), 175, 200].map(n => [String(n), dollars(n) + ' an hour']);
const REMOTE = p => styleOf(p) === 'Remote', styleOf = p => OLD_STYLE[p.work_style] || p.work_style || '', OLD_STYLE = { 'Remote only': 'Remote', 'Remote or hybrid': 'Both', 'Any, near me': 'Both', Anywhere: 'Both' };
// What a deal breaker looks like in a posting. The score reads these, so the choice is kept in code.
const BREAKERS = { 'Night shifts': /\b(night|overnight|graveyard) shifts?\b/i, 'Weekend work': /\bweekends? (work|shifts?|availability|hours|required)|work(ing)? (on )?weekends\b/i, 'On-call duty': /\bon[- ]call\b/i, 'Commission-only pay': /\bcommission[- ]only\b|\b100% commission\b/i, 'Cold calling': /\bcold[- ]call/i, 'A lot of travel': /\b([3-9]\d|100) ?% (of )?(the time )?travel|travel (up to |of )?([3-9]\d|100) ?%/i, 'Gambling companies': /\b(gambling|casinos?|sports ?betting|igaming)\b/i, 'Defense and weapons': /\b(weapons?|munitions?|defen[cs]e contractor)\b/i, 'Tobacco, vape or cannabis': /\b(tobacco|vap(e|ing)|cannabis|marijuana)\b/i, 'Crypto companies': /\b(crypto(currency)?|blockchain|web3)\b/i };

// Each question: key, label on the profile page, how it is answered, and when it applies.
// kind: choice (one of), number (one of, saved as a plain number), multi (any of), title (one of, or their own), zip.
const TARGETS = [
  { key: 'dream_role', label: 'Job title you want', kind: 'title', question: 'Which job title do you want next?', why: 'It decides what I search for.', choices: (store, p) => titles(store, p) },
  { key: 'work_style', label: 'Where you want to work', kind: 'choice', question: 'Where do you want to work?', why: 'I only show jobs that fit. “On site” includes hybrid jobs, where you go in on some days.', choices: ['Remote', 'On site', 'Both'] },
  { key: 'zip', label: 'Your home zip code', kind: 'zip', question: 'What is your home zip code?', why: 'I use it to work out how far a job is from you. That happens on this computer; the zip code is not sent anywhere.', when: p => !REMOTE(p) },
  { key: 'miles', label: 'How far you would go', kind: 'choice', question: 'How far from home would you go for work on site?', why: 'Jobs farther away are left out.', choices: ['10 miles', '25 miles', '50 miles', '100 miles', 'Any distance'], when: p => !REMOTE(p) },
  { key: 'relocate', label: 'Would move', kind: 'choice', question: 'Would you move to another city for the right job?', why: 'Many forms ask this.', choices: ['Yes', 'No', 'Maybe'] },
  { key: 'work_authorization', label: 'Allowed to work in the US', kind: 'choice', question: 'Are you allowed to work in the United States?', why: 'Almost every form asks this.', choices: ['Yes', 'No'] },
  { key: 'sponsorship', label: 'Needs a visa sponsor', kind: 'choice', question: p => (p.work_authorization === 'No' ? 'Do you need a company to sponsor a visa for you?' : 'Will you need a company to sponsor a visa for you later, for example when your permit ends?'), why: 'If yes, I leave out jobs that say they do not sponsor.', choices: ['Yes', 'No'] },
  { key: 'next_step', label: 'What should be better', kind: 'multi', question: 'What should be better in your next job?', why: 'It helps me rank jobs. Pick as many as you like.', choices: ['Higher pay', 'More responsibility', 'Better hours', 'Less travel', 'More stability', 'New skills', 'A better team', 'More flexibility'] },
  { key: 'industries', label: 'Industries you like', kind: 'multi', question: 'Which industries do you like?', why: 'I rank these higher. Pick as many as you like.', choices: ['Any industry', 'Software and tech', 'Healthcare', 'Finance and insurance', 'Retail and e-commerce', 'Education', 'Government', 'Manufacturing', 'Construction and real estate', 'Media and marketing', 'Transport and logistics', 'Hospitality and travel', 'Energy', 'Nonprofit'] },
  { key: 'company_size', label: 'Company size', kind: 'choice', question: 'What size of company suits you?', why: 'It helps me rank jobs.', choices: ['No preference', 'Startup', 'Mid-size', 'Large company'] },
  { key: 'deal_breakers', label: 'Deal breakers', kind: 'multi', question: 'What would make you say no right away?', why: 'Jobs that mention one of these are left out. Pick as many as you like.', choices: ['None of these', ...Object.keys(BREAKERS)] },
];
const LOGISTICS = [
  { key: 'salary_floor', label: 'Lowest salary', kind: 'number', question: 'What is the lowest yearly salary you would accept?', why: 'Jobs that pay less are left out. Only you see this number.', choices: YEARLY },
  { key: 'salary_target', label: 'Salary goal', kind: 'number', question: 'And what yearly salary are you aiming for?', why: 'I use it to rank jobs and to answer salary questions.', choices: (store, p) => YEARLY.filter(([v]) => Number(v) >= (Number(p.salary_floor) || 0)) },
  { key: 'contract', label: 'Contract work', kind: 'choice', question: 'Would you take contract work?', why: 'It opens more jobs, usually paid by the hour.', choices: ['Yes, W2 only', 'Yes, W2 or 1099', 'Yes, any kind', 'No'] },
  { key: 'hourly_floor', label: 'Lowest hourly rate', kind: 'number', question: 'For contract work, what is your lowest hourly rate?', why: 'Contract jobs below it are left out.', choices: HOURLY, when: p => p.contract !== 'No' },
  { key: 'travel_pct', label: 'Travel', kind: 'number', question: 'How much travel is fine for you?', why: 'Many forms ask this.', choices: [['0', 'No travel'], ['10', 'Up to 10% of my time'], ['25', 'Up to 25% of my time'], ['50', 'Up to half of my time'], ['75', 'More than half of my time']] },
  { key: 'notice', label: 'Can start', kind: 'choice', question: 'How soon could you start after an offer?', why: 'Almost every form asks this.', choices: ['Right away', 'One week', 'Two weeks', 'One month', 'Two months'] },
];
const DEFS = [...TARGETS, ...LOGISTICS], def = key => DEFS.find(d => d.key === key);
function titles(store, p) { const c = P.contact(store), all = [...store.all('SELECT title FROM career_route WHERE chosen=1').map(r => r.title), p.dream_role, c.headline, ...P.read(store).experience.slice(0, 5).map(e => e.title)].map(x => clean(x, 80)).filter(Boolean); return [...all.filter((x, i) => all.findIndex(y => norm(y) === norm(x)) === i).slice(0, 7), HELP]; }
const pairs = l => (l || []).map(c => (Array.isArray(c) ? c : [c, c])), choicesOf = (store, d, p = P.prefs(store)) => pairs(typeof d.choices === 'function' ? d.choices(store, p) : d.choices), applies = (d, p) => !d.when || d.when(p), wording = (d, p) => (typeof d.question === 'function' ? d.question(p) : d.question);
// What is saved for a question, or '' when it is missing or not one of the answers (older versions had free text).
function current(store, d, p = P.prefs(store)) {
  const v = d.key === 'work_style' ? styleOf(p) : p[d.key] || ''; if (!v) return '';
  if (d.kind === 'zip') return D.zipAt(v) ? v : ''; if (d.kind === 'number') return /^\d+$/.test(v) ? v : ''; if (d.kind === 'title' || d.kind === 'multi') return v;
  return pairs(d.choices).find(([x]) => norm(x) === norm(v))?.[0] || '';
}
// Checks an answer against the choices and saves it. Used by the interview and by the page.
function set(store, key, value) {
  const d = def(key); if (!d) throw new Error('Unknown question.'); const p = P.prefs(store), all = choicesOf(store, d, p), hit = v => all.find(([x, l]) => norm(x) === norm(v) || norm(l) === norm(v))?.[0]; let v;
  if (d.kind === 'multi') { const picked = [].concat(value).flatMap(x => { const h = hit(x); return h ? [h] : String(x).split(';').map(y => hit(y)); }); if (!picked.length || picked.includes(undefined)) throw new Error('Choose from the list.'); const none = picked.find(x => /^(none of these|any industry)$/i.test(x)); v = none && picked.length === 1 ? none : [...new Set(picked.filter(x => x !== none))].join('; '); }
  else if (d.kind === 'zip') { v = String(value).trim().slice(0, 5); if (!/^\d{5}$/.test(v)) throw new Error('Type your 5-digit zip code.'); if (!D.zipAt(v)) throw new Error('I don’t know that zip code. Check the numbers.'); }
  else if (d.kind === 'title') { v = clean(value, 80); if (!v) throw new Error('Choose a title or type your own.'); if (v === HELP) v = ''; }
  else { v = hit(value) ?? (d.kind === 'number' && /^\d+$/.test(String(value)) ? String(value) : undefined); if (v === undefined) throw new Error('Choose one of the answers.'); }
  P.setPref(store, key, v); const lib = TO_LIBRARY[key]; if (lib) qa.save(store, { canonical: lib[0], answer: v, answer_type: lib[1] }); return v;
}
// What the user wants, as plain lines for the AI. The zip code stays out.
const wishes = p => DEFS.filter(d => d.key !== 'zip' && p[d.key] && applies(d, p)).map(d => `${d.label}: ${pairs(typeof d.choices === 'function' ? [] : d.choices).find(([v]) => v === p[d.key])?.[1] || (d.key === 'salary_target' ? dollars(Number(p[d.key]) || 0) + ' a year' : p[d.key])}`).join('\n');
// The same questions as a page of menus. An empty value counts as "not answered yet".
const sheet = store => { const p = P.prefs(store); return DEFS.filter(d => applies(d, p)).map(d => ({ key: d.key, label: d.label, kind: d.kind, value: current(store, d, p), choices: choicesOf(store, d, p), note: d.kind === 'zip' && p.zip ? D.cityOf(p.zip) || '' : '' })); };
// These answers also go straight into the Answers Library, so no form has to ask again.
const TO_LIBRARY = {
  salary_target: ['What is your desired annual salary?', 'number'], hourly_floor: ['What is your desired hourly rate?', 'number'], relocate: ['Are you willing to relocate?', 'yesno'],
  travel_pct: ['How much are you willing to travel?', 'number'], notice: ['When can you start?', 'text'], zip: ['What is your zip code?', 'text'],
  work_authorization: ['Are you legally authorized to work in this country?', 'yesno'], sponsorship: ['Will you now or in the future require visa sponsorship?', 'yesno'],
};

const turns = store => store.all('SELECT * FROM interview_turn ORDER BY id').map(t => ({ ...t, choices: t.choices ? JSON.parse(t.choices) : null }));
const answered = (store, phase, ref) => store.all('SELECT * FROM interview_turn WHERE phase=? AND (answered_at IS NOT NULL) ORDER BY id', phase).filter(t => ref === undefined || t.ref === ref);
const skippedPhase = (store, phase) => P.pref(store, 'interview_skip_' + phase) === 'yes';

function skillGaps(store) {
  const done = new Set(answered(store, 'skills').map(t => t.ref));
  return P.read(store).facts.filter(f => (f.kind === 'skill' || f.kind === 'tool') && !f.years && !f.level && !done.has(f.id)).slice(0, Math.max(0, MAX_SKILLS - done.size));
}
function roleGaps(store) {
  return P.read(store).experience.slice(0, MAX_ROLES).filter(e => { const t = answered(store, 'roles', e.id); return t.length < ROLE_QUESTIONS && !t.some(x => x.skipped === 2); });
}
const missing = (store, defs, phase) => { const p = P.prefs(store), done = new Set(store.all('SELECT ref FROM interview_turn WHERE answered_at IS NOT NULL AND expects IS NOT NULL AND (skipped>0 OR ref=?) AND phase=?', 'dream_role', phase).map(t => t.ref)); return defs.filter(d => applies(d, p) && !done.has(d.key) && !current(store, d, p)); };

function gaps(store) {
  return { targets: missing(store, TARGETS, 'targets').length, roles: roleGaps(store).reduce((n, e) => n + ROLE_QUESTIONS - answered(store, 'roles', e.id).length, 0), hidden: Math.max(0, HIDDEN_QUESTIONS - answered(store, 'hidden').length), skills: skillGaps(store).length, logistics: missing(store, LOGISTICS, 'logistics').length };
}
function progress(store) {
  const g = gaps(store);
  return PHASES.map(([id, label]) => ({ id, label, left: skippedPhase(store, id) ? 0 : g[id], answered: answered(store, id).filter(t => !t.skipped).length, skipped: skippedPhase(store, id) }));
}

function ask(store, t) {
  store.run('INSERT INTO interview_turn (asked_at,phase,ref,question,why,expects,choices) VALUES (?,?,?,?,?,?,?)', now(), t.phase, t.ref || null, clean(t.question, 600), clean(t.why, 300) || null, t.expects || 'text', t.choices ? JSON.stringify(t.choices) : null);
  return open(store);
}
const open = store => { const t = turns(store).find(x => !x.answered_at); if (!t || !['targets', 'logistics', 'skills'].includes(t.phase) || (t.phase === 'skills' ? t.expects === 'years' : def(t.ref)?.kind === t.expects)) return t || null; store.run('DELETE FROM interview_turn WHERE id=?', t.id); return null; };

const NEXT = obj({
  facts: list(obj({ kind: { type: 'string', enum: ['skill', 'tool', 'cert', 'achievement', 'project'] }, label: str, detail: str, years: { type: ['number', 'null'] }, has_it: { type: 'boolean' } })),
  story: { type: ['object', 'null'], additionalProperties: false, required: ['title', 'situation', 'task', 'action', 'result', 'metrics', 'skills'], properties: { title: str, situation: str, task: str, action: str, result: str, metrics: str, skills: str } },
  question: str, why: str,
});

function prompt(store, { phase, role, last }) {
  const p = P.read(store), log = turns(store).filter(t => t.answered_at && !t.skipped && (phase === 'hidden' || t.ref === role?.id)).slice(-8);
  const n = role ? answered(store, 'roles', role.id).length : answered(store, 'hidden').length;
  return `You are Alo, a warm, sharp recruiter interviewing a job seeker to build their profile. Do two things.

1. ${last ? `Read the last answer and pull out only what it says, in the person's own words:
- facts: skills, tools, certifications, projects, and results they achieved. Put a number of years only if they said it. If they say they do not have something, list it with has_it=false.
- story: when the answer tells what they did and what came of it, one story with situation, task, action, result, and metrics holding only numbers they said. Otherwise null.
Never add a skill, number or result they did not say.` : 'There is no answer yet: return an empty facts list and story null.'}

2. Ask ONE next question, under 35 words, plain and friendly, with no greeting and no praise.
${phase === 'roles' ? `It is about the job "${role.title}" at ${role.employer}. This is question ${n + 1} of ${ROLE_QUESTIONS} for this job. Cover what is still missing: what they personally built or owned, the scale (users, data, team size), and one result with a number.`
    : `It is a hidden-strengths question. Find work, tools or results that their resume leaves out or plays down. Look at the profile for hints, for example an older specialty, a side project, or people they trained. Make it specific to them.`}
"why" is one short sentence that tells them why you ask.

${data('PROFILE SO FAR', P.brief(p, { max: 14000 }))}
${log.length ? data('THIS CONVERSATION', log.map(t => `Alo: ${t.question}\nPerson: ${t.answer}`).join('\n')) : ''}
${last ? data('LAST ANSWER', last.answer, 8000) : ''}`;
}

function keep(store, r, turn) {
  const ref = turn.phase === 'roles' ? turn.ref : null;
  for (const f of r.facts.slice(0, 20)) {
    if (!clean(f.label)) continue;
    P.addFact(store, { kind: f.kind, label: f.label, detail: f.detail, years: f.years, level: f.has_it ? null : 'no' }, { source: 'interview', ref: f.kind === 'achievement' ? ref : 'turn_' + turn.id });
  }
  if (r.story && clean(r.story.title) && clean(r.story.action)) P.saveStory(store, { ...r.story, experience_id: ref });
}

// The next question. Returns null when the interview is complete.
async function next(store, brain, last = null) {
  if (!review.view(store).ready) throw new Error(review.view(store).why);
  const waiting = open(store); if (waiting) return waiting;
  let used = !last;
  for (const [phase] of PHASES) {
    if (skippedPhase(store, phase)) continue;
    if (phase === 'targets' || phase === 'logistics') {
      const q = missing(store, phase === 'targets' ? TARGETS : LOGISTICS, phase)[0];
      if (q) { await finish(); const p = P.prefs(store); return ask(store, { phase, ref: q.key, question: wording(q, p), why: q.why, expects: q.kind, choices: q.kind === 'zip' ? null : choicesOf(store, q, p) }); }
    } else if (phase === 'skills') {
      const f = skillGaps(store)[0];
      if (f) { await finish(); return ask(store, { phase, ref: f.id, question: `How many years have you used ${f.label}?`, why: 'Forms ask for years, and I never claim a skill you do not have.', expects: 'years' }); }
    } else {
      const role = phase === 'roles' ? roleGaps(store)[0] : null;
      if (phase === 'roles' ? !role : answered(store, 'hidden').length >= HIDDEN_QUESTIONS) continue;
      const r = await brain.quick('interview', prompt(store, { phase, role, last: used ? null : last }), NEXT);
      if (!used) { keep(store, r, last); used = true; }
      return ask(store, { phase, ref: role?.id, question: r.question, why: r.why });
    }
  }
  await finish();
  return null;
  // The last answer about a job may be followed by a plain question, so it still has to be read once.
  async function finish() {
    if (used) return; used = true;
    const role = last.phase === 'roles' ? store.get('SELECT * FROM experience WHERE id=?', last.ref) : null;
    keep(store, await brain.quick('interview', prompt(store, { phase: last.phase, role, last }), NEXT), last);
  }
}

const NO = /^\s*(no|none|nope|never|0|not really|don'?t|i don'?t|n\/a)\b/i;
const LEVELS = [['taught', /\b(taught|teach|trained|train|mentor)/i], ['led', /\b(led|lead|own|ran)\b/i], ['built with it', /\b(built|build|wrote|created|developed|daily|every day)/i], ['used it', /\b(used|use|some|basic|a little)/i]];

function saveScripted(store, t, answer) {
  if (t.phase === 'skills') {
    const f = store.get('SELECT * FROM fact WHERE id=?', t.ref); if (!f) return;
    const n = answer.match(/\d+(?:\.\d+)?/), no = NO.test(answer);
    store.run('UPDATE fact SET years=?, level=?, last_used=COALESCE(?,last_used), verified=1, updated_at=? WHERE id=?', no ? null : n ? Math.min(60, Number(n[0])) : null, no ? 'no' : (LEVELS.find(([, r]) => r.test(answer)) || ['used it'])[0], answer.match(/\b20\d\d\b/)?.[0] || null, now(), t.ref);
    return;
  }
  set(store, t.ref, answer);
}

async function answer(store, brain, id, text) {
  const t = turns(store).find(x => x.id === id); if (!t || t.answered_at) throw new Error('That question was already answered.');
  const a = long([].concat(text).join('; '), 6000); if (!a) throw new Error(t.choices ? 'Choose an answer first.' : 'Type or say your answer first.');
  const scripted = ['targets', 'logistics', 'skills'].includes(t.phase);
  store.tx(() => { if (scripted) saveScripted(store, t, t.expects === 'multi' ? text : a); store.run('UPDATE interview_turn SET answer=?, answered_at=? WHERE id=?', a, now(), id); });
  try { return await next(store, brain, scripted ? null : { ...t, answer: a }); }
  catch (e) {
    // The answer is only marked done once the AI has read it, so nothing the person said is lost.
    if (!scripted) store.run('UPDATE interview_turn SET answered_at=NULL WHERE id=?', id);
    throw e;
  }
}
async function skip(store, brain, id, scope = 'question') {
  const t = turns(store).find(x => x.id === id); if (!t || t.answered_at) throw new Error('That question was already answered.');
  store.run('UPDATE interview_turn SET answered_at=?, skipped=? WHERE id=?', now(), scope === 'role' ? 2 : 1, id);
  if (scope === 'phase') P.setPref(store, 'interview_skip_' + t.phase, 'yes');
  return next(store, brain);
}
function reopen(store, phase) { P.setPref(store, 'interview_skip_' + phase, ''); store.run('DELETE FROM interview_turn WHERE phase=? AND skipped>0', phase); }

module.exports = { wishes, HELP, BREAKERS, PHASES, DEFS, TARGETS, LOGISTICS, sheet, set, current, turns, open, next, answer, skip, reopen, progress, gaps, prompt, norm };
