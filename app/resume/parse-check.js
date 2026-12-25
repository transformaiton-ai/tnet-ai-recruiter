// Reads an exported file back the way screening software does and scores what survived (SPEC 6.3).
const { readResume } = require('../profile/import');
const { words } = require('../text');

const HEADINGS = ['Summary', 'Skills', 'Experience', 'Education', 'Certifications', 'Projects', 'Languages', 'Earlier Experience'];
const flat = s => words(s).join(' ');

async function parseCheck(bytes, name, blocks) {
  const fixes = [], file = await readResume(bytes, name), lines = file.text.split('\n').map(l => l.trim()).filter(Boolean), all = flat(file.text);
  let score = 100; const lose = (n, why) => { score -= n; fixes.push(why); };
  const get = t => blocks.find(b => b.t === t)?.text || '', top = flat(lines.slice(0, 8).join(' '));
  if (!flat(lines.slice(0, 2).join(' ')).includes(flat(get('name')))) lose(20, 'Your name is not the first thing in the file.');
  for (const part of get('contact').split(' | ')) if (part && !top.includes(flat(part))) lose(8, `“${part}” was not found near the top.`);
  // Reading order: every block has to be found, and found after the one before it.
  let at = 0, lost = 0, moved = 0;
  for (const b of blocks) for (const piece of [b.label, b.text, b.right].filter(Boolean)) {
    const p = flat(piece); if (!p) continue;
    const next = all.indexOf(p, at);
    if (next >= 0) { at = next + p.length; continue; }
    if (all.includes(p)) moved++; else { lost++; if (lost <= 3) fixes.push(`Text went missing: “${String(piece).slice(0, 70)}”.`); }
  }
  score -= Math.min(40, lost * 10) + Math.min(20, moved * 5); if (moved) fixes.push(`${moved} parts were read in a different order.`);
  const heads = blocks.filter(b => b.t === 'heading').map(b => b.text);
  if (!heads.includes('Experience')) lose(10, 'There is no Experience section.');
  if (heads.some(h => !HEADINGS.includes(h))) lose(5, 'A heading has a name screening software may not know.');
  for (const b of blocks.filter(x => x.t === 'role')) if (!/(19|20)\d\d/.test(b.right || '')) lose(4, `Add dates to ${b.text}.`);
  for (const l of file.layout) if (['tables', 'text boxes', 'columns', 'pictures', 'hidden text'].includes(l)) lose(l === 'hidden text' ? 60 : 15, `The file has ${l}.`);
  if (file.headerText) lose(10, 'Some text is in the page header, where screening software misses it.');
  if (file.pages > 2) lose(10, `The PDF has ${file.pages} pages. Keep it to 2.`);
  return { score: Math.max(0, score), fixes, pages: file.pages || null };
}
module.exports = { parseCheck, HEADINGS };
