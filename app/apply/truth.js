// "I certify that this information is true." With the switch truthBoxes on, Alo may tick a box like that, and
// no other. The rule is a list of allowed words: one word outside it, and the box waits for the user. So a box
// that also mentions terms, consent, age, a signature or who wrote the application is never ticked.
// One addition is allowed (Royal, 2026-12-25): a warning that false information can cost the user the application
// or the job. Every consequence in it must hang on something false, so "my employment may be terminated" alone,
// employment at will, fines, court or perjury still wait for the user.
const SAY = 'yes i hereby certify certifies attest confirm declare affirm acknowledge verify and or that the to of my in on this these is are was were be been have has all any each both everything';
const THING = 'information info answer answers response responses detail details data application resume résumé cv'; // what is true
const AROUND = 'form cover letter material materials document documents statement statements facts item items attached attachments provided given entered submitted contained included furnished supplied herein within here above with job employment best knowledge belief ability also as well a an for from at';
const TRUE = 'true correct accurate truthful', GOOD = 'complete honest factual full fully';
const set = (...l) => new Set(l.join(' ').split(' ')), ALLOWED = set(SAY, THING, AROUND, TRUE, GOOD), has = (w, l) => { const s = set(l); return w.some(x => s.has(x)); };
const FALSE = 'false falsified falsification falsifications misleading incomplete inaccurate untrue untruthful incorrect dishonest omission omissions omitted misrepresentation misrepresentations misrepresented misstatement misstatements';
const COST = 'result results lead leads grounds cause reject rejected rejection disqualify disqualified disqualification dismissal dismissed terminated termination withdraw withdrawn withdrawal discharge discharged refusal';
const WARN = set('i also further fully hereby understand acknowledge am aware that this the a an any all my me of or and in on at to from for by with as be being is are was been have has if may might could can will shall made provided given submitted contained found discovered later date hired employed employment job offer consideration considered immediate immediately sufficient information statement statements answer answers data detail details material fact facts application resume résumé cv form document documents', FALSE, COST);
const NEVER = /\bat[\s-]+will\b/, MAY = /\b(may|might|could|can|will|shall|is|are|be)\b/, WHO = /^(?:i|my|the|this|any|all|employment)\b/, OPEN = /^\s*(?:i\s+)?(?:am\s+)?(?:(?:also|further|fully|hereby)\s+)*(?:understand|acknowledge|aware)?\s*(?:that\s+)?/;
const VAGUE = /\b(above|these|following)\b(?=\s+(is|are|was|were|and|statements?|items?|facts)\b)/; // "the above is true": true about what?

const split = s => s.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
const states = s => { const w = split(s); return w.every(x => ALLOWED.has(x)) && has(w, TRUE) && has(w, THING); };
function warns(s) {
  const w = split(s); if (NEVER.test(s) || !w.every(x => WARN.has(x)) || !has(w, FALSE) || !has(w, COST)) return false; let given = false; // given: "if any of it is false, ..."
  for (const p of s.replace(OPEN, '').split(/,|\b(?:and|or)\b(?=\s+(?:i|my|the|this|any|all|employment)\b)/).map(x => x.trim())) { const bad = has(split(p), FALSE); if (!bad && !given && WHO.test(p) && MAY.test(p)) return false; if (bad && /\bif\b/.test(p)) given = true; }
  return true;
}

function truthOnly(label) {
  const t = String(label || '').toLowerCase().replace(/[’]/g, "'").replace(/\b(provided|given) by me\b/g, '$1'); if (!t || t.length > 560 || VAGUE.test(t)) return false; // a longer text may have been cut off
  let says = false;
  for (const s of t.split(/[.;!?\n]+/).filter(x => split(x).length)) {
    if (!has(split(s), FALSE)) { if (!states(s)) return false; says = true; continue; }
    // "... is true and I understand that false information may ...": each half is judged alone
    for (const half of s.split(/,?\s*\b(?:and|or)\s+(?=(?:i\s+)?(?:also\s+|further\s+|fully\s+)?(?:understand|acknowledge|am aware)\b|that\b)/).filter(x => split(x).length)) { if (states(half)) says = true; else if (!warns(half)) return false; }
  }
  return says;
}
// A tick box, or a list or pair of buttons where the answer is a plain yes. Never a line to type a name in.
// f.beside: legal words the page shows next to the box (browser/page.js).
function mayTick(f) {
  if (f.beside || !truthOnly(f.label)) return null; if (f.type === 'checkbox') return 'yes';
  if (!['radio', 'select', 'combo', 'checks'].includes(f.type) || !f.options?.length) return null;
  const yes = f.options.filter(o => /^yes\b/i.test(o.trim()) ? o.trim().length < 5 || truthOnly(o) : truthOnly(o)); return yes.length === 1 ? yes[0] : null;
}
module.exports = { truthOnly, mayTick };
