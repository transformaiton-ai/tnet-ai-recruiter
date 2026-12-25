// Which skills a posting asks for, and which of them the resume shows (SPEC 6.3).
const T = require('./terms');
const { obj, str, list } = require('../profile/extract');
const { data, clean, parse } = require('../text');

const EXTRACT = obj({ must: { type: 'array', maxItems: 14, items: str }, nice: { type: 'array', maxItems: 12, items: str }, duties: { type: 'array', maxItems: 8, items: str }, seniority: { type: 'string', enum: ['junior', 'mid', 'senior', 'lead', 'manager', 'unknown'] }, years: { type: ['integer', 'null'] }, clearance: { type: 'boolean' }, license: str, sponsorship: { type: 'string', enum: ['offered', 'not_offered', 'unknown'] }, onsite: { type: 'string', enum: ['remote', 'hybrid', 'onsite', 'unknown'] } });

// "5+ years of test automation experience" asks for test automation. The years are checked apart from it.
const bare = t => t.replace(/^(at least )?\d+\s*\+?\s*(or more )?years?( of)?( experience)?( (in|with|of))?\s+/i, '').replace(/\s+(experience|skills?|knowledge)$/i, '').trim() || t;
// "A or B" is met by one of them, "A and B" by both.
const met = (test, term) => test(term) || (/\s(or|and)\s/i.test(term) && (/\sor\s/i.test(term) ? term.split(/,\s*(?:or\s+)?|\s+or\s+/i).filter(Boolean).some(x => met(test, x)) : term.split(/,\s*(?:and\s+)?|\s+and\s+/i).filter(Boolean).every(test)));

async function extract(store, brain, job) {
  const known = parse(job.extract_json, null); if (known) return known;
  const r = await brain.quick('job_read', `Read this job posting and list what it asks for.
- must: required skills, tools, certifications and degrees, in the posting's own words, 1 to 4 words each. One thing per entry: "Playwright or Selenium" stays together, a list becomes several entries. Leave out numbers of years and the word "experience". Only things a person can have. No soft skills.
- nice: the same for "preferred", "bonus" or "nice to have".
- duties: the main responsibilities, short.
- years: the lowest number of years of experience it requires, or null.
- license: a licence it requires by law, or "".

${data('JOB POSTING', `${job.title} at ${job.company}\n${job.description_md}`, 16000)}`, EXTRACT);
  // Every term has to be in the posting itself.
  const pad = T.pad(job.title + ' ' + job.description_md), real = l => [...new Map(l.map(t => bare(clean(t, 60))).filter(t => t && (T.mentions(pad, t) || T.words(t).every(w => pad.includes(' ' + w + ' ')))).map(t => [T.key(t), t])).values()];
  r.must = real(r.must); r.nice = real(r.nice).filter(t => !r.must.some(m => T.key(m) === T.key(t)));
  store.run('UPDATE job SET extract_json=? WHERE id=?', JSON.stringify(r), job.id);
  return r;
}
// A quick reading without the AI: the known skill names in the posting.
const fromRules = job => ({ must: [...new Set(T.claims(job.title + '. ' + job.description_md))].slice(0, 14), nice: [], duties: [], seniority: 'unknown', years: Number(String(job.description_md).match(/(\d{1,2})\+?\s*(?:or more )?years?(?: of)? (?:[\w-]+ ){0,4}experience/i)?.[1]) || null, clearance: /\b(security|secret|top secret|ts\/sci) clearance\b/i.test(job.description_md), license: '', sponsorship: /(no|not|unable to|cannot|can't)\b[^.]{0,40}sponsor/i.test(job.description_md) ? 'not_offered' : 'unknown', onsite: 'unknown' });

function coverage(ex, text, profilePad) {
  const doc = T.pad(text), row = need => term => ({ term, need, used: met(x => T.mentions(doc, x), term), have: met(x => T.has(profilePad, x) || (T.words(x).length > 1 && T.words(x).every(w => profilePad.includes(' ' + w + ' '))), term) });
  const terms = [...ex.must.map(row('must')), ...ex.nice.map(row('nice'))];
  const weight = t => (t.need === 'must' ? 3 : 1), total = terms.reduce((n, t) => n + weight(t), 0);
  return { terms, score: total ? Math.round(100 * terms.filter(t => t.used).reduce((n, t) => n + weight(t), 0) / total) : null, suggest: terms.filter(t => t.have && !t.used).map(t => t.term), gaps: terms.filter(t => !t.have).map(t => t.term) };
}
module.exports = { extract, fromRules, coverage };
