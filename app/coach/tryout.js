// The test of the teleprompter: Alo plays the interviewer and asks three questions. It hears no computer sound,
// saves nothing and needs no paid plan, so everybody can see what the teleprompter does before a real interview.
const P = require('../profile/profile');

// Used until the user has confirmed something of their own.
const EXAMPLE = {
  contact: { first_name: 'Sam', last_name: 'Rivera', headline: 'QA Automation Lead', years_experience: 9 }, stories: [], prefs: {},
  experience: [{ id: 'exp_1', title: 'QA Automation Lead', employer: 'Brightpay', start: 'Mar 2021', end: 'Present', location: '', sort: 0, verified: 1 }],
  facts: [['achievement', 'Built a test suite of 850 tests'], ['achievement', 'Cut the release check from 3 days to 4 hours'], ['achievement', 'Led a team of 4 automation engineers'], ['skill', 'Playwright'], ['skill', 'TypeScript'], ['skill', 'SQL']].map(([kind, label], n) => ({ id: `fact_${n + 1}`, kind, label, source_ref: kind === 'achievement' ? 'exp_1' : null, verified: 1 })),
};
// The start of a fact, short enough to read at a glance and never cut in the middle of a thought.
const short = t => { const part = String(t).split(/,\s|;\s|\s(?:and|that|which|by|using|so|while|testing|for)\s/)[0].trim(), w = part.split(/\s+/); return w.length <= 10 && w.length > 2 ? part : String(t).split(/\s+/).length <= 10 ? String(t) : w.slice(0, 9).join(' ') + '…'; };
const some = (...a) => a.filter(Boolean).slice(0, 4);

function script(own) {
  const mine = own.experience.length > 0 && own.facts.length > 2, p = mine ? own : EXAMPLE, job = p.experience[0], c = p.contact, years = Number(c.years_experience) || Math.floor(P.yearsWorked(p.experience)) || 0;
  const did = p.facts.filter(f => f.kind === 'achievement'), best = [...did.filter(f => f.source_ref === job.id), ...did.filter(f => f.source_ref !== job.id)].sort((a, b) => /\d/.test(b.label) - /\d/.test(a.label)).map(f => short(f.label)), skills = p.facts.filter(f => ['skill', 'tool'].includes(f.kind)).slice(0, 3).map(f => f.label).join(', ');
  return { example: !mine, profile: p, role: job.title, questions: [
    { say: `Hi${own.contact?.first_name ? ` ${own.contact.first_name}` : ''}, thank you for your time today. Let us start. Tell me about yourself.`, ask: 'Tell me about yourself.', first: some(`${job.title} at ${job.employer}`, years > 1 && `${years} years of experience`, best[0], skills && `Strong in ${skills}`) },
    { say: `I see that you worked as ${job.title} at ${job.employer}. What did you do there that you are proud of?`, ask: `What did you do at ${job.employer} that you are proud of?`, first: some(best[0], best[1], best[2], 'End with what it changed') },
    { say: 'Last question for today. Why should we choose you for this role?', ask: 'Why should we choose you for this role?', first: some('Name what they need, then your proof', best[1] || best[0], skills && `You bring ${skills}`, 'Say why you want this company') },
  ] };
}
module.exports = { script, EXAMPLE, short };
