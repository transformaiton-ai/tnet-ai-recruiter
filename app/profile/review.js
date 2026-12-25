// After a resume is read, the user goes through the page and confirms it section by section. The interview
// and the career routes start only then, because both build on what was confirmed.
const P = require('./profile');

const SECTIONS = [
  { id: 'jobs', label: 'Your jobs', kinds: ['achievement', 'role', 'project'], text: 'Check the job titles, companies and dates, and what you did there.' },
  { id: 'skills', label: 'Your skills', kinds: ['skill', 'tool'], text: 'Take out anything you would not want to be asked about.' },
  { id: 'education', label: 'Education and certificates', kinds: ['degree', 'cert'], text: 'Check the school, the year and the spelling.' },
  { id: 'more', label: 'Languages and more', kinds: ['language', 'preference'], text: 'Check these last ones.' },
];
const WAITS = new Set(['resume', 'jobs_finder']); // what the interview adds later is confirmed bit by bit
function view(store) {
  const p = P.read(store), contact = P.contactReady(store), roles = p.experience.filter(e => e.verified).length;
  // left: from the resume and not confirmed. open: the same plus what the interview added since.
  const sections = [{ id: 'contact', label: 'Contact details', text: 'Check your name, email, phone and city.', total: 1, left: contact ? 0 : 1, open: contact ? 0 : 1 }, ...SECTIONS.map(s => { const facts = p.facts.filter(f => s.kinds.includes(f.kind)), jobs = s.id === 'jobs' ? p.experience : []; return { id: s.id, label: s.label, text: s.text, total: facts.length + jobs.length, open: [...facts, ...jobs].filter(x => !x.verified).length, left: facts.filter(f => !f.verified && WAITS.has(f.source)).length + jobs.filter(e => !e.verified).length }; }).filter(s => s.total || s.id === 'jobs')];
  const open = sections.filter(s => s.left), started = p.experience.length > 0 || p.facts.length > 0, ready = contact && roles > 0 && !open.length;
  return { sections, started, ready, why: ready ? '' : !started ? 'Add your resume first. Then check what Alo read and confirm each part.' : open.length ? `First check and confirm: ${open.map(s => s.label.toLowerCase()).join(', ')}.` : 'Add at least one job first.' };
}
function confirm(store, id) {
  if (id === 'contact') { const c = P.contact(store); if (!c.first_name || !c.last_name || !c.email) throw new Error('Fill in your first name, last name and email first.'); P.saveContact(store, {}, { confirmed: true }); return; }
  const s = SECTIONS.find(x => x.id === id); if (!s) throw new Error('Unknown part.'); const p = P.read(store);
  store.tx(() => { P.confirm(store, 'fact', p.facts.filter(f => s.kinds.includes(f.kind) && !f.verified).map(f => f.id)); if (id === 'jobs') P.confirm(store, 'experience', p.experience.filter(e => !e.verified).map(e => e.id)); });
}
module.exports = { SECTIONS, view, confirm };
