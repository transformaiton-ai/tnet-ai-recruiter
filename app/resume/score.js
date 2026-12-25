// The resume score, 0 to 100, with what to fix first. It is counted by code from rules anyone can read here,
// so the same resume always gets the same number, and no AI flatters the user.
const { words, norm } = require('../text');

const VERBS = new Set(words('achieved analyzed architected automated built closed coached completed coordinated created cut decreased delivered designed developed directed drove earned eliminated engineered established expanded founded generated grew handled headed hired implemented improved increased installed introduced launched led maintained managed mentored migrated modernized negotiated operated organized oversaw owned planned prepared presented processed produced programmed ran rebuilt reduced redesigned repaired replaced resolved reviewed rewrote saved scaled secured served set shipped simplified sold solved streamlined supervised supported taught tested trained tuned won wrote found'));
const FLAGS = { tables: 'It uses tables, and some screening software reads them in the wrong order.', columns: 'It has two columns, and some screening software mixes them up.', 'text boxes': 'It has text boxes, which screening software often skips.', pictures: 'It has pictures. Screening software can’t read text in them.', 'hidden text': 'It has hidden text. Employers treat that as a trick, so take it out.', header: 'It has text in the page header, where some screening software doesn’t look.' };
const share = (l, f) => (l.length ? l.filter(f).length / l.length : 0), part = (id, label, of, rate, fix) => { const got = Math.round(of * Math.max(0, Math.min(1, rate))); return { id, label, got, of, fix: got < of * 0.85 ? fix : '' }; };

// r: { contact, bullets, recent (bullets of the last job), skills, words, layout, headline, target, readBack }
function score(r) {
  const numbers = share(r.bullets, b => /\d/.test(b.replace(/\b(19|20)\d\d\b/g, ''))), verbs = share(r.bullets, b => VERBS.has(words(b)[0])), flags = [...new Set(r.layout || [])], c = r.contact || {}, has = [c.first_name && c.last_name, c.email, c.phone, c.city, c.linkedin_url || c.portfolio_url], names = ['your name', 'your email', 'your phone number', 'your city', 'a LinkedIn or website link'];
  const target = new Set(words(r.target || '')), title = new Set(words(r.headline || '')), hits = target.size ? [...target].filter(w => title.has(w)).length / target.size : r.headline ? 1 : 0, readable = r.readBack != null ? r.readBack / 100 : 1 - Math.min(1, flags.length * 0.4);
  const parts = [
    part('results', 'Results with numbers', 25, numbers / 0.5, `${Math.round(numbers * 100)}% of your lines have a number. Aim for half: how many, how much, how fast.`),
    part('readable', 'Screening software can read it', 20, readable, flags.map(f => FLAGS[f] || f).join(' ') || 'Some of the text did not come through when it was read back.'),
    part('skills', 'Skills', 15, r.skills / 10, r.skills ? `Only ${r.skills} ${r.skills === 1 ? 'skill is' : 'skills are'} listed. Name 10 or more that you really have.` : 'No skills are listed.'),
    part('recent', 'Your latest job', 10, r.recent / 4, r.recent ? `Your latest job has ${r.recent} line${r.recent === 1 ? '' : 's'}. Give it at least 4.` : 'Your latest job says nothing about what you did.'),
    part('contact', 'Contact details', 10, share(has, Boolean), `Missing: ${names.filter((_, i) => !has[i]).join(', ')}.`),
    part('verbs', 'Strong first words', 10, verbs / 0.8, 'Start lines with what you did: built, led, cut, launched.'),
    part('title', r.target ? 'Fits the job you want' : 'Clear job title', 5, hits, r.target ? `Your title does not say “${r.target}”. Use it only if it is true for you.` : 'Put your job title under your name.'),
    part('length', 'Length', 5, r.words < 150 ? 0.2 : r.words < 300 ? 0.6 : r.words <= 1000 ? 1 : 0.4, r.words < 300 ? 'It is short. Add what you did in each job.' : 'It is long. Two pages are enough.'),
  ];
  const total = parts.reduce((n, p) => n + p.got, 0); return { score: total, label: total >= 85 ? 'Strong' : total >= 70 ? 'Good' : total >= 50 ? 'Needs work' : 'Weak', parts, fixes: parts.filter(p => p.fix).sort((a, b) => b.of - b.got - (a.of - a.got)).slice(0, 4) };
}
// The resume as the user brought it: the lines read from it, confirmed or not.
function ofImport(p, imported) {
  if (!imported || !p.experience.length) return null; const mine = p.facts.filter(f => f.source === 'resume' || f.source === 'user_edit'), bullets = mine.filter(f => f.kind === 'achievement'), last = p.experience[0];
  return score({ contact: p.contact, bullets: bullets.map(f => f.label), recent: bullets.filter(f => f.source_ref === last.id).length, skills: mine.filter(f => ['skill', 'tool'].includes(f.kind)).length, words: imported.words, layout: imported.layout, headline: p.contact.headline || last.title, target: p.prefs.dream_role });
}
// A resume written here.
function ofResume(r, p) {
  const c = r.content, bullets = c.roles.flatMap(x => x.bullets.map(b => b.text)), text = [c.headline, c.summary?.text, ...bullets, ...c.projects.map(x => x.text), ...c.skills.flatMap(s => s.items.map(i => i.label))].join(' ');
  return score({ contact: p.contact, bullets, recent: c.roles[0]?.bullets.length || 0, skills: c.skills.reduce((n, s) => n + s.items.length, 0), words: words(text).length + 40, layout: [], headline: c.headline, target: r.kind === 'master' ? p.prefs.dream_role || '' : r.job?.title || '', readBack: r.parse_score ?? 100 });
}
module.exports = { score, ofImport, ofResume, norm };
