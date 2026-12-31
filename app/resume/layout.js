// Turns resume content into one list of blocks. The screen, the PDF and the Word file all draw this same
// list, so what the user sees is what gets sent. Names, titles, employers and dates always come from the
// confirmed profile here, never from the AI.
const { monthOf, newestFirst } = require('../profile/profile');
const D = require('./designs');

const TEMPLATES = D.DESIGNS;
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
const inline = b => (b.t === 'skills' ? `<p>${b.label ? `<b>${esc(b.label)}:</b> ` : ''}${esc(b.text)}</p>` : b.t === 'company' ? `<p class="r-company">${esc(b.text)}</p>` : b.t === 'role' ? `<p class="r-role"><b>${esc(b.text)}</b> <span>${esc(b.right)}</span></p>` : `<p>${esc(b.text)}</p>`);
const run = l => { let out = '', open = false; for (const b of l) { if (b.t === 'bullet') { out += (open ? '' : '<ul>') + `<li>${esc(b.text)}</li>`; open = true; continue; } if (open) out += '</ul>'; open = false; out += b.job ? `<div class="r-job">${run(b.job)}</div>` : inline(b); } return out + (open ? '</ul>' : ''); };
const contactLine = text => `<p class="r-contact">${text.split(' | ').map(x => `<span>${esc(x)}</span>`).join('<i> | </i>')}</p>`;
const initials = name => String(name || '').split(/\s+/).filter(Boolean).map(w => w[0]).filter((_, i, a) => !i || i === a.length - 1).join('').toUpperCase();
function html(blocks, template = 'classic', { title = 'Resume', photo = '' } = {}) {
  const key = TEMPLATES[template] ? template : 'classic', t = TEMPLATES[key], a = D.arrange(blocks, key), aside = !!t.side && !!(a.side.length || a.main.length), section = s => `<section class="r-sec" data-h="${esc(s.title)}">${s.title ? `<h2 class="r-h">${esc(s.title)}</h2>` : ''}<div class="r-body">${run(s.parts)}</div></section>`;
  const contact = a.top.contact ? contactLine(a.top.contact.text) : '', beside = aside && t.top !== 'band', face = photo ? `<img class="r-photo" src="${photo}" alt="">` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'${photo ? '; img-src data:' : ''}"><title>${esc(title)}</title><style>
${D.page(key)}
${D.css(key)}
</style></head><body><div class="d-${key}"><header class="r-top">${beside ? '' : face}${a.top.name ? `<h1 class="r-name">${esc(a.top.name.text)}</h1>` : ''}${a.top.headline ? `<p class="r-headline">${esc(a.top.headline.text)}</p>` : ''}${beside ? '' : contact}</header><main class="r-main">${a.main.map(section).join('')}</main>${aside ? `<aside class="r-side" data-initials="${esc(initials(a.top.name?.text))}">${beside ? face : ''}${beside ? `<section class="r-sec"><h2 class="r-h">Contact</h2><div class="r-body">${contact}</div></section>` : ''}${a.side.map(section).join('')}</aside>` : ''}</div></body></html>`;
}
// A letter uses the same fonts, with the contact line on top.
function letterHtml(letter, profile, template) {
  const c = profile.contact, blocks = [{ t: 'name', text: [c.first_name, c.last_name].filter(Boolean).join(' ') }, { t: 'contact', text: [c.phone, c.email].filter(Boolean).join(' | ') }];
  return html(blocks, plainOf(template), { title: 'Cover letter' }).replace('</main>', `<div style="margin-top:20pt">${letter.split(/\n{2,}/).map(p => `<p style="margin-bottom:9pt">${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</div></main>`);
}
// A letter has nothing to put into a second column.
const plainOf = key => (TEMPLATES[key]?.side ? 'modern' : key);
module.exports = { TEMPLATES, layout, plain, asText, html, letterHtml, initials };
