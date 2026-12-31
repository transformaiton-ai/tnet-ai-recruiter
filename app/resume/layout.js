// Turns resume content into one list of blocks. The screen, the PDF and the Word file all draw this same
// list, so what the user sees is what gets sent. Names, titles, employers and dates always come from the
// confirmed profile here, never from the AI.
const { monthOf, newestFirst } = require('../profile/profile');

const TEMPLATES = {
  classic: { label: 'Classic', font: 'Georgia', stack: "Georgia, 'Times New Roman', serif", accent: '222222', size: 10.5, center: true },
  modern: { label: 'Modern', font: 'Calibri', stack: "Calibri, Carlito, 'Helvetica Neue', Arial, sans-serif", accent: '1F5C66', size: 11, center: false },
  compact: { label: 'Compact', font: 'Arial', stack: "Arial, 'Helvetica Neue', sans-serif", accent: '333333', size: 9.5, center: false },
};
const short = url => String(url || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

function layout(content, profile) {
  const c = profile.contact, out = [], byId = new Map([...profile.experience, ...profile.facts].map(x => [x.id, x]));
  out.push({ t: 'name', text: [c.first_name, c.last_name].filter(Boolean).join(' ') });
  if (content.headline) out.push({ t: 'headline', text: content.headline });
  out.push({ t: 'contact', text: [[c.city, c.region].filter(Boolean).join(', '), c.phone, c.email, short(c.linkedin_url), short(c.portfolio_url)].filter(Boolean).join(' | ') });
  if (content.summary?.text) out.push({ t: 'heading', text: 'Summary' }, { t: 'para', text: content.summary.text, at: 'summary' });
  const groups = (content.skills || []).filter(g => g.items?.length);
  const skills = () => { if (groups.length) out.push({ t: 'heading', text: 'Skills' }, ...groups.map(g => ({ t: 'skills', label: g.group, text: g.items.map(s => s.label).join(', ') }))); };
  const projects = () => { if (content.projects?.length) out.push({ t: 'heading', text: 'Projects' }, ...content.projects.map((x, i) => ({ t: 'bullet', text: x.text, at: `projects.${i}` }))); };
  skills(); if (content.creativity === 'bold') projects();
  const order = new Map(newestFirst((content.roles || []).map(r => byId.get(r.ref)).filter(Boolean)).map((e, i) => [e.id, i]));
  const roles = (content.roles || []).map((r, i) => ({ r, i, e: byId.get(r.ref) })).filter(x => x.e).sort((a, b) => order.get(a.e.id) - order.get(b.e.id));
  const old = new Date(); old.setFullYear(old.getFullYear() - 15);
  const earlier = roles.filter(x => !x.r.bullets?.length && (monthOf(x.e.end, true) || new Date()) < old), main = roles.filter(x => !earlier.includes(x));
  const dates = e => [e.start, e.end].filter(Boolean).join(' to ');
  if (main.length) { out.push({ t: 'heading', text: 'Experience' }); for (const { r, i, e } of main) { out.push({ t: 'role', text: e.title, right: dates(e) }, { t: 'company', text: [e.employer, e.remote ? 'Remote' : e.location].filter(Boolean).join(', ') }); (r.bullets || []).forEach((x, j) => out.push({ t: 'bullet', text: x.text, at: `roles.${i}.${j}` })); } }
  if (earlier.length) { out.push({ t: 'heading', text: 'Earlier Experience' }); for (const { e } of earlier) out.push({ t: 'para', text: [`${e.title}, ${e.employer}`, dates(e)].filter(Boolean).join(', ') }); }
  if (content.creativity !== 'bold') projects();
  const facts = kind => profile.facts.filter(f => f.kind === kind), line = f => [f.label, f.detail].filter(Boolean).join(', ');
  for (const [kind, title] of [['degree', 'Education'], ['cert', 'Certifications']]) if (facts(kind).length) out.push({ t: 'heading', text: title }, ...facts(kind).map(f => ({ t: 'para', text: line(f) })));
  if (facts('language').length) out.push({ t: 'heading', text: 'Languages' }, { t: 'para', text: facts('language').map(line).join('; ') });
  return out;
}
const plain = blocks => blocks.map(b => (b.t === 'skills' && b.label ? `${b.label}: ${b.text}` : b.right ? `${b.text}\t${b.right}` : b.text)).join('\n');

// The resume as plain text for an email, with headings and dashes that survive every mail program.
const asText = blocks => blocks.map(b => (b.t === 'heading' ? `\n${b.text.toUpperCase()}` : b.t === 'bullet' ? `- ${b.text}` : b.t === 'role' ? `\n${[b.text, b.right].filter(Boolean).join(', ')}` : b.t === 'skills' && b.label ? `${b.label}: ${b.text}` : b.text)).join('\n').replace(/\n{3,}/g, '\n\n').trim();

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function html(blocks, template = 'classic', { title = 'Resume', photo = '' } = {}) {
  const t = TEMPLATES[template] || TEMPLATES.classic;
  let body = '', list = false;
  const end = () => { if (list) { body += '</ul>'; list = false; } };
  for (const b of blocks) {
    if (b.t === 'bullet') { if (!list) { body += '<ul>'; list = true; } body += `<li>${esc(b.text)}</li>`; continue; }
    end();
    body += b.t === 'name' ? `<h1>${esc(b.text)}</h1>` : b.t === 'headline' ? `<p class="headline">${esc(b.text)}</p>` : b.t === 'contact' ? `<p class="contact">${esc(b.text)}</p>` : b.t === 'heading' ? `<h2>${esc(b.text)}</h2>` : b.t === 'role' ? `<p class="role"><b>${esc(b.text)}</b> <span>${esc(b.right)}</span></p>` : b.t === 'company' ? `<p class="company">${esc(b.text)}</p>` : b.t === 'skills' ? `<p>${b.label ? `<b>${esc(b.label)}:</b> ` : ''}${esc(b.text)}</p>` : `<p>${esc(b.text)}</p>`;
  }
  end();
  const s = t.size, tight = template === 'compact';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'${photo ? '; img-src data:' : ''}"><title>${esc(title)}</title><style>
@page{size:Letter;margin:${tight ? '0.55in 0.65in' : '0.7in 0.8in'}}*{box-sizing:border-box}body{margin:0;font:${s}pt/${tight ? 1.28 : 1.36} ${t.stack};color:#1b1b1b;background:#fff}
h1{margin:0;font-size:${tight ? 17 : 21}pt;line-height:1.15;color:#${t.accent};${t.center ? 'text-align:center;' : ''}}.headline{margin:2pt 0 0;font-size:${s + 1.5}pt;${t.center ? 'text-align:center;' : ''}}.contact{margin:3pt 0 0;${t.center ? 'text-align:center;' : ''}}
h2{margin:${tight ? 8 : 12}pt 0 ${tight ? 2 : 4}pt;padding-bottom:1pt;border-bottom:0.75pt solid #${t.accent};font-size:${s + 1.5}pt;color:#${t.accent};break-after:avoid}p{margin:0 0 ${tight ? 1 : 2}pt}
.role{margin-top:${tight ? 4 : 7}pt;display:flex;justify-content:space-between;gap:12pt;break-after:avoid}.role span{white-space:nowrap}.company{break-after:avoid;font-style:italic}ul{margin:${tight ? 1 : 2}pt 0 0;padding-left:14pt}li{margin:0 0 ${tight ? 1 : 2}pt;break-inside:avoid}
.photo{float:right;width:1in;height:1in;margin:0 0 6pt 12pt;border-radius:6pt}
</style></head><body>${photo ? `<img class="photo" src="${photo}" alt="">` : ''}${body}</body></html>`;
}
// A letter uses the same fonts, with the contact line on top.
function letterHtml(letter, profile, template) {
  const c = profile.contact, blocks = [{ t: 'name', text: [c.first_name, c.last_name].filter(Boolean).join(' ') }, { t: 'contact', text: [c.phone, c.email].filter(Boolean).join(' | ') }];
  return html(blocks, template, { title: 'Cover letter' }).replace('</body>', `<div style="margin-top:20pt">${letter.split(/\n{2,}/).map(p => `<p style="margin-bottom:9pt">${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</div></body>`);
}
module.exports = { TEMPLATES, layout, plain, asText, html, letterHtml };
