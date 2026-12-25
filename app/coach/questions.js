// Finds interview questions in what the interviewer says, and the prepared answer that fits. Both run on
// this computer without the AI, so the first cue is there at once.
const { words } = require('../text');
const ASK = /\b(tell (me|us) (about|how|why)|walk (me|us) through|describe (a|an|the|your|how)|give (me|us) an example|how (would|do|did|have|does|many|much) (you|your)|what (would|do|did|is|are|was|were|has|makes|made|kind|does)|why (do|did|are|would|should|this|us)|when (did|was|can|could)|have you (ever|worked|used|led|had|done)|are you (comfortable|familiar|able|willing|looking)|can you (tell|explain|describe|talk|share|give)|could you (tell|explain|describe|talk|share|walk)|do you (have|know|think|prefer)|talk (me|us)? ?(through|about)|what's your|where do you see)\b/i;
const SMALL = /^(how are you|can you hear me|can you see|does that make sense|is that okay|any questions|do you have any questions|are you ready|shall we|right|okay|ok|you know|sounds good)\b/i;
function findQuestion(text) {
  const parts = String(text || '').split(/(?<=[.?!])\s+/).map(s => s.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) { const s = parts[i], bare = s.replace(/^(so|okay|ok|great|and|well|now|alright|all right|yeah|right)[,.\s]+/i, ''); if (SMALL.test(bare) || bare.split(/\s+/).length < 4) continue; if (ASK.test(bare) || /\?$/.test(bare)) return bare; }
  return null;
}
const STOP = new Set('tell about would could describe your have with that this what when where which time give example walk through from they them then than there their been were does into over more some'.split(' '));
const key = t => new Set(words(t).filter(w => w.length > 3 && !STOP.has(w)).map(w => w.replace(/(ing|ed|es|s)$/, '')));
function prepared(question, pack) {
  const q = key(question); let best = null; if (!pack || !q.size) return null;
  for (const x of pack.questions || []) { if (!x.outline?.length) continue; const k = key(x.question), hit = [...q].filter(w => k.has(w)).length, score = hit / Math.sqrt(q.size * (k.size || 1)); if (hit && score > (best?.score || 0.45)) best = { score, question: x.question, lines: x.outline.slice(0, 5) }; }
  if (!best && /about yourself|your background|introduce yourself/i.test(question)) { const x = (pack.questions || []).find(y => y.kind === 'intro' && y.outline?.length); if (x) best = { score: 1, question: x.question, lines: x.outline.slice(0, 5) }; }
  return best;
}
module.exports = { findQuestion, prepared };
