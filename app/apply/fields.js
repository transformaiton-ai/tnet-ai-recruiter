// Decides what goes into one form field. The only possible values are the user's contact details, saved
// answers, the resume and letter for this job, and a drafted text that passed the truth guard.
const qa = require('../qa/library');
const G = require('../resume/guard');
const P = require('../profile/profile');
const { mayTick } = require('./truth');
const { norm, words, clean, similar, data } = require('../text');
const { obj, str, list } = require('../profile/extract');

const NEVER = /password|passcode|one.?time code|verification code/i;
const YES = /^(yes|y|true|i do|i am|i have)\b/i, NO = /^(no|n|false|i do not|i don'?t|i am not|none)\b/i;

// "I don't wish to answer", in the ways forms say it.
const DECLINE = /\b(decline|prefer not|rather not|choose not|(do not|don['’]?t|not) (wish|want|care|choose)|not (to )?(disclose|specified|say|identify|answer))\b/i;
// Matches a saved answer to the choices a form offers.
function choose(options, value) {
  const v = String(value).trim(), n = norm(v); if (!options?.length) return null;
  const exact = options.find(o => norm(o) === n); if (exact) return exact;
  const yes = YES.test(v), no = NO.test(v);
  if (yes || no) { const hit = options.filter(o => (yes ? YES.test(o.trim()) && !NO.test(o.trim()) && !/\bnot\b/i.test(o) : NO.test(o.trim()) || /^i (am|do|have|will) not\b/i.test(o.trim()))); if (hit.length === 1) return hit[0]; }
  const num = v.replace(/[$,]/g, '').match(/^\d+(\.\d+)?/);
  if (num) {
    const x = Number(num[0]), money = x >= 1000;
    for (const o of options) {
      const t = o.replace(/,/g, '').replace(/(\d)\s*k\b/gi, '$1000'), ns = [...t.matchAll(/\d+(\.\d+)?/g)].map(m => Number(m[0])); if (!ns.length) continue;
      if (ns.length >= 2 && x >= ns[0] && x <= ns[1]) return o;
      if (ns.length === 1 && (/(\+|or more|and (up|above)|more than|over|at least|>)/i.test(o) ? x >= ns[0] : /(less than|under|up to|below|<)/i.test(o) ? x < ns[0] || (/(up to)/i.test(o) && x === ns[0]) : !money && x === ns[0])) return o;
    }
    return null;
  }
  const close = options.map(o => [o, similar(o, v)]).sort((a, b) => b[1] - a[1]); if (close[0][1] >= 0.75 && close[0][1] > (close[1]?.[1] || 0)) return close[0][0];
  const holds = options.filter(o => words(v).length && words(v).every(w => words(o).includes(w))); return holds.length === 1 ? holds[0] : null;
}

const kindOf = f => (NEVER.test(f.label) || f.type === 'password' ? 'password' : f.type === 'file' ? (/cover/i.test(f.label) && !/(resume|\bcv\b)/i.test(f.label) ? 'letter_file' : /(resume|\bcv\b|curriculum)/i.test(f.label) ? 'resume' : 'other_file') : /cover letter/i.test(f.label) ? 'letter' : 'question');
const isEssay = f => f.type === 'textarea' && /\b(tell|describe|why|explain|share|what (makes|interests|excites|is your)|how (would|did|do) you|example|proud|experience)\b/i.test(f.label);

const ESSAY = obj({ sentences: { type: 'array', maxItems: 8, items: obj({ text: str, refs: list(str) }) }, can_answer: { type: 'boolean' } });
// A written answer from confirmed facts. Returns null when the facts can't answer it.
async function essay(ctx, f, job) {
  const p = P.verified(ctx.store), b = G.basis(p), s = P.shortBrief(p);
  const r = await ctx.brain.quick('form_essay', `Answer one question on a job application for this person, in first person, 50 to 110 words, plain and specific.
Use only the confirmed facts. Each sentence lists the ids of the facts it uses. Never add a number, tool, result, rank or feeling that is not there. If the facts cannot answer the question, return can_answer=false and no sentences.
${data('QUESTION', f.label, 800)}
${data('CONFIRMED FACTS', s.text)}
${data('JOB', `${job.title} at ${job.company}\n${job.description_md}`, 5000)}`, ESSAY, { ref: job.id });
  if (!r.can_answer) return null;
  const ok = r.sentences.map(x => ({ text: clean(x.text, 500), refs: x.refs.map(i => s.id(i) || i).filter(i => b.byId.has(i)) })).filter(x => x.text && !G.check(x.text, x.refs, b, { allow: `${job.title} ${job.company} ${job.description_md}` }).filter(q => !(q.kind === 'no_source' && !/\d/.test(x.text) && !/\b(led|built|created|managed|increased|reduced|won|achieved)\b/i.test(x.text))).length);
  const text = ok.map(x => x.text).join(' '); return words(text).length >= 15 ? text : null;
}

// "How did you hear about us?" Alo found the job, so he knows. He never says a friend or a recruiter sent the
// user. For a job the user brought themselves, only the user knows: null.
const HEARD = /\b(how|where) did you (first )?(hear (about|of)|find (out about|this|our)|learn (about|of) (this|the|our|us)|see (this|our))\b/i, PERSON = /friend|family|employee|referr|recruiter|agency|event|fair|school|social|other/i;
function heard(store, job, options) {
  if (job.brought) return null; const src = store.get('SELECT s.id, s.name FROM job_listing l JOIN source s ON s.id=l.source_id WHERE l.job_id=? ORDER BY l.seen_at LIMIT 1', job.id); if (!src) return null;
  const own = / company boards$/.test(src.name) || src.id === 'practice'; if (!options?.length) return own ? `${job.company} careers page` : src.name;
  const pick = re => options.find(o => re.test(o) && !PERSON.test(o));
  return (own ? pick(/\b(company|our|employer\S*|corporate|careers?)\b.*\b(web ?site|site|page)\b|^(web ?site|careers?)$/i) : options.find(o => norm(o).includes(norm(src.name))) || pick(/job (board|site|search)/i)) || pick(/\b(internet|online|web search)\b/i) || null;
}

// What to do with one field: fill it, upload, ask the user, leave it, or stop because only the user may.
async function plan(ctx, f, { app, job, files, letter, drafts, confirmed, truth = false }) {
  const kind = kindOf(f), label = clean(f.label, 300) || 'A field without a name', leave = why => ({ do: 'leave', f, label, why });
  if (kind === 'password') return { do: 'user', f, label, why: 'password', required: true };
  if (kind === 'resume' && !f.required && /^autofill/i.test(label)) return leave('only copies the resume into the form'); // Alo fills the fields itself, from the confirmed profile
  if (kind === 'resume') return files.resume ? (f.value && norm(f.value).includes(norm(files.resumeName).slice(0, 20)) ? { do: 'done', f, label, value: f.value, from: 'your resume' } : { do: 'upload', f, label, file: files.resume, value: files.resumeName, from: 'your resume' }) : leave('no resume');
  if (kind === 'letter_file' || kind === 'letter') {
    const when = ctx.settings().coverLetters; if (when === 'never' && !f.required) return leave('letters are off'); if (when === 'asked' && !f.required) return leave('optional');
    if (kind === 'letter') { if (f.value) return { do: 'done', f, label, value: f.value, from: 'your cover letter' }; const t = await letter(); return { do: 'fill', f, label, value: t, from: 'your cover letter' }; }
    if (f.value) return { do: 'done', f, label, value: f.value, from: 'your cover letter' }; const file = await files.letter(); return { do: 'upload', f, label, file, value: file.split(/[\\/]/).pop(), from: 'your cover letter' };
  }
  if (kind === 'other_file') return f.required ? { do: 'user', f, label, why: 'file', required: true } : leave('optional file');

  // "My information is true": ticked only when the user switched that on. Asked before anything else, because
  // no saved answer and no AI has a say in it.
  const tick = mayTick(f); if (tick && truth && !f.value) return { do: f.type === 'combo' ? 'combo' : 'fill', f, label, value: tick, from: 'ticked with your permission', sensitive: 'attestation', standing: true, truth: true };
  const r = await qa.resolve(ctx.store, ctx.brain, { label, nearby: f.type === 'checkbox' ? '' : f.nearby, options: f.options }, job, { standing: ctx.settings().standingAnswers });
  if (r.status === 'user_only' || r.status === 'standing') {
    // Values the user confirmed for this one application, with a click, may be filled in. A box that signs
    // or certifies something is never ticked here at all.
    const signs = f.type === 'checkbox' || /\b(certify|attest|agree|agreement|arbitrat\w*|acknowledg\w*|consent|signature|sign here|terms|privacy|policy|true and|have read)\b|\bconfirm (that|the|with|and)\b/i.test(label);
    const ok = confirmed && Object.hasOwn(confirmed, label) ? confirmed[label] : null;
    if (f.value) return { do: 'done', f, label, value: f.value, from: 'you', sensitive: r.sensitivity };
    const put = f.type === 'combo' ? 'combo' : 'fill';
    if (ok && !signs && r.sensitivity !== 'never_auto') { const v = f.options ? choose(f.options, ok) : ok; if (v) return { do: put, f, label, value: v, from: 'you, for this application', sensitive: r.sensitivity }; }
    // The user switched on "use my saved answers": what they answered once goes in again. Voluntary questions
    // without a saved answer get "I don't wish to answer". Anything that signs or certifies still waits.
    if (r.status === 'standing' && !signs) {
      const saved = r.suggestion ? (f.options ? choose(f.options, r.suggestion) : r.suggestion) : null, v = saved || (r.sensitivity === 'eeo' ? (f.options || []).find(o => DECLINE.test(o)) : null);
      if (v) return { do: put, f, label, value: v, from: saved ? 'your saved answer' : 'no answer given', sensitive: r.sensitivity, standing: true, qa_id: saved ? r.qa_id : undefined };
      if (f.required) return { do: 'ask', f, label }; return leave('optional');
    }
    const hint = r.suggestion && !signs ? (f.options ? choose(f.options, r.suggestion) : r.suggestion) : null;
    return { do: 'user', f, label, why: r.sensitivity, signs, truth: !!tick, hint, options: f.options || null, required: f.required };
  }
  let value = r.status === 'ok' ? r.value : null, from = r.from === 'profile' ? 'your profile' : 'your answers', written = false;
  if (value == null && drafts?.[label]) { value = drafts[label]; from = 'written by Alo'; written = true; }
  let among; if (value == null && HEARD.test(label) && (value = heard(ctx.store, job, f.options))) { from = 'where Alo found it'; among = l => heard(ctx.store, job, l); }
  if (value == null && isEssay(f)) { const t = await essay(ctx, f, job); if (t) { value = t; from = 'written by Alo'; written = true; } }
  if (value == null && f.type === 'checkbox') return f.required ? { do: 'user', f, label, why: 'box', signs: true, required: true } : leave('optional box');
  if (value == null) return f.required ? { do: 'ask', f, label } : leave('optional');
  if (f.type === 'checkbox') return YES.test(value) ? { do: 'fill', f, label, value: 'yes', from } : leave('answer is no');
  if (f.type === 'combo') return { do: 'combo', f, label, value, from, qa_id: r.qa_id, among };
  if (f.options) { const pick = f.type === 'checks' ? String(value).split(/;\s*/).map(v => choose(f.options, v)).filter(Boolean) : choose(f.options, value); if (!pick || !pick.length) return f.required ? { do: 'ask', f, label, was: value } : leave('no matching choice'); value = pick; }
  if (f.type === 'number') { const n = String(value).replace(/[$,]/g, '').match(/\d+(\.\d+)?/); if (!n) return f.required ? { do: 'ask', f, label } : leave('not a number'); value = n[0]; }
  if (f.value && norm(f.value) === norm([].concat(value).join('; '))) return { do: 'done', f, label, value: f.value, from, qa_id: r.qa_id, written };
  return { do: 'fill', f, label, value, from, qa_id: r.qa_id, written };
}
const askType = f => (f.options?.length === 2 && f.options.some(o => YES.test(o)) && f.options.some(o => NO.test(o)) ? 'yesno' : f.options?.length ? 'choice' : f.type === 'number' || /how many|number of|years of/i.test(f.label) ? 'number' : f.type === 'date' ? 'date' : 'text');

module.exports = { DECLINE, HEARD, heard, choose, plan, kindOf, isEssay, essay, askType, YES, NO };
