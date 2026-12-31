// Turns a resume into unconfirmed facts. The AI only sorts the text; code checks that every value it
// returns is really in the resume, so nothing made up can reach the Review screen as "from your resume".
const P = require('./profile');
const { data, words, norm, clean, long, now } = require('../text');

const str = { type: 'string' }, list = items => ({ type: 'array', items });
const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, required, properties });
const SCHEMA = obj({
  contact: obj({ first_name: str, last_name: str, email: str, phone: str, city: str, region: str, country: str, linkedin_url: str, portfolio_url: str, headline: str }),
  experience: list(obj({ employer: str, title: str, start: str, end: str, location: str, remote: { type: 'boolean' }, bullets: list(str) })),
  facts: list(obj({ kind: { type: 'string', enum: ['skill', 'tool', 'cert', 'degree', 'project', 'language'] }, label: str, detail: str })),
});

const PROMPT = text => `Sort this resume into fields. Copy the words exactly as they are written. Do not add, improve, guess or complete anything. Leave a field as "" when the resume does not say it.
- experience: every job, newest first. "start" and "end" as "Mon YYYY" or "YYYY", "Present" for a current job. "bullets": each responsibility or result as its own item, copied word for word.
- facts: every skill, tool, certification, degree, project and spoken language. One item each, never a list in one label. For a degree put the school and year in detail.
- headline: the job title the person uses for themself, if the resume has one.

${data('RESUME', text, 40000)}`;

// Every word of a value has to be in the resume. Small words don't count.
function grounded(value, bag) {
  const w = words(value).filter(x => x.length > 1 && !['the', 'and', 'of', 'in', 'at', 'for', 'to', 'present', 'current'].includes(x));
  return w.length > 0 && w.every(x => bag.has(x));
}

async function importResume(store, brain, text, { step = () => {}, layout = [] } = {}) {
  const t = long(text, 40000);
  if (t.length < 80) throw new Error('There is not enough text in that resume. Paste the whole text instead.');
  step('read'); const r = await brain.quick('resume_import', PROMPT(t), SCHEMA, { timeoutMs: 6 * 60000 }); step('sort');
  const bag = new Set(words(t)), raw = norm(t), out = { roles: 0, facts: 0, dropped: [] };
  const okText = v => (v && grounded(v, bag) ? v : '');
  store.tx(() => {
    const was = P.contact(store), add = {};
    for (const [k, v] of Object.entries(r.contact)) {
      const value = clean(v, 200); if (!value || was[k]) continue;
      const compact = value.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
      if (k === 'phone' ? t.replace(/\D/g, '').includes(value.replace(/\D/g, '')) && value.replace(/\D/g, '').length > 6 : ['email', 'linkedin_url', 'portfolio_url'].includes(k) ? t.toLowerCase().includes(compact) : grounded(value, bag)) add[k] = value;
    }
    try { P.saveContact(store, add); } catch { delete add.linkedin_url; delete add.portfolio_url; delete add.email; P.saveContact(store, add); }
    for (const e of r.experience) {
      if (!grounded(e.employer, bag) || !grounded(e.title, bag)) { out.dropped.push(`${e.title} at ${e.employer}`); continue; }
      const id = P.saveExperience(store, { ...e, start: okText(e.start), end: /present|current/i.test(e.end) ? 'Present' : okText(e.end), location: okText(e.location) }, { verified: 0 });
      out.roles++;
      for (const b of e.bullets.slice(0, 20)) if (raw.includes(norm(b).slice(0, 60)) && norm(b)) { if (P.addFact(store, { kind: 'achievement', label: b }, { source: 'resume', ref: id }).added) out.facts++; } else if (norm(b)) out.dropped.push(clean(b, 80));
    }
    for (const f of r.facts.slice(0, 150)) {
      if (!grounded(f.label, bag)) { out.dropped.push(f.label); continue; }
      if (P.addFact(store, { kind: f.kind, label: f.label, detail: okText(f.detail) }, { source: 'resume' }).added) out.facts++;
    }
    const c = P.contact(store);
    if (!c.years_experience) { const y = P.yearsWorked(P.read(store).experience); if (y) P.saveContact(store, { years_experience: y }); }
  });
  const top = t.match(/^[ \t]*(?:professional |career |executive )?(?:summary|profile|about(?: me)?|objective)[ \t]*:?[ \t]*\n+([^]{20,900}?)(?=\n[ \t]*\n|\n[ \t]*(?:[A-Z][A-Z &/]{3,40}|experience|skills|education|work history|employment)[ \t]*:?[ \t]*\n|$)/im);
  store.saveSetting('importedResume', { at: now(), words: words(t).length, layout, summary: clean(top?.[1], 900) }); return out;
}

module.exports = { importResume, grounded, SCHEMA, obj, str, list };
