// The Answers Library (SPEC 6.8): every question a form ever asked, and the user's answer.
// Sensitive questions are recognised here in code. When in doubt, the user decides.
const { uid, now, clean, long, words, norm, similar, data, secrets, parse } = require('../text');
const P = require('../profile/profile');
const { obj, str } = require('../profile/extract');

// Order matters: the strictest class wins.
const CLASSES = [
  ['never_auto', /\b(ssn|social security|date of birth|birth ?date|dob|passport|driver'?s? licen[sc]e (number|no)|national id|tax id|bank (account|details)|routing|credit card|convict\w*|felon\w*|criminal|arrest\w*|misdemeanors?|crime|password|mother'?s maiden)\b/i],
  ['eeo', /\b(gender|sex\b|pronoun|race|racial|ethnic|hispanic|latino|veteran|disab|sexual orientation|transgender|lgbt|age range|religio|marital)/i],
  ['attestation', /\b(certif(y|ies)|attest|i (agree|acknowledge|consent|confirm|understand|declare|authorize|accept|have read)|agree|agreement|acknowledg\w*|arbitrat\w*|(ai|candidate|applicant|recruiting|usage) policy|(confirm|accept)\b.{0,60}\b(true|accurate|own work|above|terms|policy|read|conditions)|by (checking|submitting|signing|clicking)|terms (and|of|&)|privacy (policy|notice)|background (check|investigation|screen)|drug (test|screen)|signature|sign here|electronic(ally)? sign|authori[sz]ed? to work|legally (authorized|allowed|entitled|eligible)|work (authorization|permit)|right to work|eligible to work|sponsor(ship)?|visa|h-?1b|non-?compete|true and (correct|complete|accurate)|citizen\w*|security clearance|consent)\b/i],
  ['personal', /\b(phone|mobile|address|street|zip|postal|city|state|country|email|name|linkedin|website|portfolio|start date|available|availability|notice)\b/i],
];
const classify = (question, nearby = '') => {
  const q = String(question || '');
  for (const [name, re] of CLASSES) if (re.test(q) || (name !== 'personal' && re.test(nearby))) return name;
  return 'normal';
};
const PAUSES = new Set(['attestation', 'eeo', 'never_auto']); // always the user's own step (SPEC D6)

const rows = store => store.all('SELECT * FROM qa ORDER BY updated_at DESC').map(r => ({ ...r, variants: parse(r.variants, []), context: parse(r.context_rule, null) }));

function save(store, { id, canonical, answer, answer_type = 'text', context = null, variants = [] }) {
  const question = clean(canonical, 500), value = long(answer, 4000), sensitivity = classify(question);
  if (!question) throw new Error('Type the question.');
  if (sensitivity === 'never_auto') throw new Error('That one is not saved. You fill it in yourself each time, so it never sits on this computer.');
  const bad = secrets(value); if (bad.length) throw new Error(`That looks like ${bad[0]}. AI Recruiter never stores those.`);
  if (!value) throw new Error('Type the answer.');
  const all = rows(store), was = id ? all.find(r => r.id === id) : all.find(r => norm(r.canonical) === norm(question) && JSON.stringify(r.context) === JSON.stringify(context));
  if (was) {
    store.run('UPDATE qa SET canonical=?, answer=?, answer_type=?, sensitivity=?, variants=?, context_rule=?, updated_at=? WHERE id=?', question, value, answer_type, sensitivity, JSON.stringify([...new Set([...was.variants, ...variants])].slice(0, 30)), context ? JSON.stringify(context) : null, now(), was.id);
    return was.id;
  }
  const nid = uid('qa');
  store.run('INSERT INTO qa VALUES (?,?,?,?,?,?,?,?,?,?)', nid, question, JSON.stringify(variants), answer_type, value, context ? JSON.stringify(context) : null, sensitivity, 0, now(), now());
  return nid;
}
const remove = (store, id) => store.run('DELETE FROM qa WHERE id=?', id);
const used = (store, id) => store.run('UPDATE qa SET times_used=times_used+1 WHERE id=?', id);
function addVariant(store, id, question) { const r = rows(store).find(x => x.id === id); if (r && norm(r.canonical) !== norm(question) && !r.variants.some(v => norm(v) === norm(question))) store.run('UPDATE qa SET variants=? WHERE id=?', JSON.stringify([...r.variants, clean(question, 500)].slice(-30)), id); }

const fits = (context, job) => !context || Object.entries(context).every(([k, v]) => (k === 'job_id' ? job?.id === v : norm(job?.[k] || '').includes(norm(v))));

// ---------- answers that come from the profile ----------
const CONTACT = [
  [/^(legal |your )?(first|given) name/i, c => c.first_name], [/^(legal |your )?(last|family) name|^surname/i, c => c.last_name],
  [/^(your |full |legal )*name\b|^full name|^what('s| is) your (full |legal )*name\b/i, c => [c.first_name, c.last_name].filter(Boolean).join(' ')], [/\be-?mail/i, c => c.email], [/\b(phone|mobile|telephone)/i, c => c.phone],
  [/linkedin/i, c => c.linkedin_url], [/\b(website|portfolio|personal site)/i, c => c.portfolio_url], [/^(current )?(location|city and state|city, state)/i, c => [c.city, c.region].filter(Boolean).join(', ')],
  [/^where (are you|do you) (currently )?(located|based|live)\b/i, c => [c.city, c.region].filter(Boolean).join(', ')],
  [/^((in )?(what|which) )?(current )?city/i, c => c.city], [/^((in )?(what|which) )?(state|region|province)\b/i, c => c.region], [/^((in )?(what|which) )?(current )?country/i, c => c.country],
];
const ZIP = /^((in )?(what|which)('s| is)? )?(your )?(home |current )?(zip|postal|post) ?(\/ ?postal )?(code)?\b/i;
const OTHERS = /\b(emergency|references?|referr\w*|spouse|manager|supervisor|recruiter|employer|company|school|university)\b/i; // somebody else's name, mail or phone
function fromProfile(store, question) {
  const q = clean(question), p = P.verified(store);
  if (P.contactReady(store) && !OTHERS.test(q)) for (const [re, get] of CONTACT) if (re.test(q)) return get(p.contact) || null; if (ZIP.test(q) && !OTHERS.test(q)) return p.prefs.zip || null;
  // "How many years of X": every distinctive word of the question has to be the name of one confirmed skill.
  if (/\b(years?|how long)\b/i.test(q)) {
    const topic = rare(q), same = f => { const w = rare(f.label); return topic.size > 0 && w.size === topic.size && [...w].every(x => topic.has(x)); };
    const f = p.facts.find(x => (x.kind === 'skill' || x.kind === 'tool') && x.years && same(x)); if (f) return String(f.years);
    if (P.read(store).facts.some(x => x.level === 'no' && x.verified && same(x))) return '0';
  }
  return null;
}

const JUDGE = obj({ match: { type: 'integer', minimum: 0, maximum: 3 }, sure: { type: 'boolean' } });

// A saved answer to offer for a sensitive question. It is only ever shown next to a button the user presses.
const TOPICS = [/sponsor|visa/i, /authori[sz]ed|right to work|eligible to work|work permit/i, /gender|\bsex\b/i, /race|ethnic|hispanic/i, /veteran/i, /disab/i, /citizen/i, /clearance/i];
function sameTopic(all, question, country) {
  const t = TOPICS.find(re => re.test(question)); if (!t || require('../discovery/score').abroad(question, country || 'United States')) return null;
  return all.find(r => t.test(r.canonical) && TOPICS.find(re => re.test(r.canonical)) === t);
}

// Finds the answer to one form question. "user_only" means the app must stop and ask, "standing" that the
// user allowed the app to use what they saved for such questions.
async function resolve(store, brain, field, job = null, { standing = false } = {}) {
  const question = clean(field.label, 500), sensitivity = classify(question, field.nearby);
  if (sensitivity === 'never_auto') return { status: 'user_only', sensitivity };
  const all = rows(store).filter(r => fits(r.context, job)).sort((a, b) => !!b.context - !!a.context);
  const exact = all.find(r => [r.canonical, ...r.variants].some(v => norm(v) === norm(question)));
  const hit = exact || all.map(r => ({ r, s: Math.max(...[r.canonical, ...r.variants].map(v => similar(v, question))) })).filter(x => x.s > 0.85 && sameNumbers(x.r, question)).sort((a, b) => b.s - a.s)[0]?.r;
  if (PAUSES.has(sensitivity)) return { status: standing ? 'standing' : 'user_only', sensitivity, suggestion: (hit || sameTopic(all, question, P.contact(store).country))?.answer || null, qa_id: hit?.id };
  if (hit) return done(hit);
  const own = fromProfile(store, question); if (own) return { status: 'ok', value: own, from: 'profile', sensitivity };
  const near = all.filter(r => !PAUSES.has(r.sensitivity)).map(r => ({ r, s: Math.max(...[r.canonical, ...r.variants].map(v => similar(v, question))) })).filter(x => x.s > 0.2).sort((a, b) => b.s - a.s).slice(0, 3);
  if (near.length && brain) {
    const r = await brain.quick('answer_match', `Does one of the saved questions ask for exactly the same information as the new question, so its answer can be used as it is? Different skills, countries, pay bases or time frames are NOT the same. Answer match=0 when none fits or you are not sure.

${data('NEW QUESTION', question + (field.options?.length ? '\nChoices: ' + field.options.join(' | ') : ''), 1500)}
${near.map((x, i) => `${i + 1}. ${data('SAVED QUESTION', x.r.canonical, 500)}`).join('\n')}`, JUDGE);
    const pick = near[r.match - 1]?.r; if (pick && r.sure) { addVariant(store, pick.id, question); return done(pick); }
  }
  return { status: 'ask', sensitivity };
  function done(r) { return { status: 'ok', value: r.answer, qa_id: r.id, from: 'library', sensitivity }; }
}
const rare = s => new Set(words(s).filter(w => !COMMON.has(w)));
// "Years with Java" and "Years with JavaScript" look alike; every distinctive word has to match.
const COMMON = new Set('a an the of with in to do does did you your have has had is are was be for on and or how many much what which when will would can could please years year experience using use used work working worked professional total any currently this that role job position usd us dollars optional required hands-on hands'.split(' '));
function sameNumbers(r, question) { const q = rare(question); return [r.canonical, ...r.variants].some(v => { const x = rare(v); return x.size === q.size && [...x].every(w => q.has(w)); }); }

const exportAll = store => JSON.stringify({ app: 'tnet-ai-recruiter', kind: 'answers', answers: rows(store).map(({ canonical, answer, answer_type, variants, context }) => ({ canonical, answer, answer_type, variants, context })) }, null, 2);
function importAll(store, text) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('That is not an answers file.'); }
  if (j?.kind !== 'answers' || !Array.isArray(j.answers)) throw new Error('That is not an answers file.');
  let n = 0, skipped = 0; for (const a of j.answers.slice(0, 2000)) { try { save(store, { canonical: a.canonical, answer: a.answer, answer_type: ['text', 'number', 'yesno', 'choice', 'date'].includes(a.answer_type) ? a.answer_type : 'text', variants: (Array.isArray(a.variants) ? a.variants : []).map(v => clean(v, 500)).slice(0, 30), context: a.context && typeof a.context === 'object' ? a.context : null }); n++; } catch { skipped++; } }
  return { added: n, skipped };
}

module.exports = { classify, PAUSES, rows, save, remove, used, addVariant, resolve, fromProfile, exportAll, importAll };
