// The resume designs. Each one is a row of choices: fonts that are on every Windows and Mac computer, one
// accent colour, how the top and the headings look, one column or two. The same rules draw the PDF, the
// paper on the screen and the small previews; docx.js takes fonts, colours and headings from here too.
// The styles are the ones the big template sites list as most used in 2026 (docs/DECISIONS.md, "Designs").

const F = {
  georgia: ['Georgia', "Georgia, 'Times New Roman', serif"], times: ['Times New Roman', "'Times New Roman', Times, serif"], garamond: ['Garamond', "Garamond, 'EB Garamond', 'Hoefler Text', Georgia, serif"], cambria: ['Cambria', 'Cambria, Caladea, Georgia, serif'], palatino: ['Palatino Linotype', "'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif"], bookman: ['Bookman Old Style', "'Bookman Old Style', Bookman, Georgia, serif"], constantia: ['Constantia', "Constantia, Georgia, serif"],
  calibri: ['Calibri', "Calibri, Carlito, 'Helvetica Neue', Arial, sans-serif"], arial: ['Arial', "Arial, 'Helvetica Neue', sans-serif"], segoe: ['Segoe UI', "'Segoe UI', 'Helvetica Neue', Arial, sans-serif"], verdana: ['Verdana', 'Verdana, Geneva, sans-serif'], tahoma: ['Tahoma', 'Tahoma, Geneva, sans-serif'], trebuchet: ['Trebuchet MS', "'Trebuchet MS', 'Helvetica Neue', sans-serif"], gothic: ['Century Gothic', "'Century Gothic', 'Avenir Next', Avenir, sans-serif"], corbel: ['Corbel', "Corbel, 'Lucida Grande', sans-serif"], candara: ['Candara', "Candara, Optima, sans-serif"], franklin: ['Franklin Gothic Medium', "'Franklin Gothic Medium', 'Arial Narrow', Arial, sans-serif"], mono: ['Consolas', "Consolas, Menlo, 'Courier New', monospace"],
};
// label, group, what it is for, body font, heading font, accent, body size, name size, then the look.
const d = (label, group, about, body, head, accent, size, name, look = {}) => ({ label, group, about, font: F[body][0], stack: F[body][1], headFont: F[head][0], headStack: F[head][1], accent, size, name, top: 'left', heads: 'rule', dates: 'right', margin: [0.65, 0.75], line: 1.38, ...look });
const DESIGNS = {
  classic: d('Classic', 'Traditional', 'Centered name, serif letters. Right for law, finance and government.', 'georgia', 'georgia', '222222', 10.5, 21, { top: 'center' }),
  ivy: d('Ivy League', 'Traditional', 'The university style: small capitals and thin lines.', 'garamond', 'garamond', '111111', 11.5, 23, { top: 'center', heads: 'small' }),
  academic: d('Academic', 'Traditional', 'Dates in a column of their own. For teaching and research.', 'times', 'times', '1A1A1A', 11, 20, { heads: 'caps', dates: 'left' }),
  government: d('Government', 'Traditional', 'Plain and complete, the way public offices like it.', 'arial', 'arial', '000000', 10.5, 17, { heads: 'plaincaps', margin: [0.75, 0.9] }),
  bookish: d('Heritage', 'Traditional', 'Warm serif letters with a burgundy accent.', 'palatino', 'palatino', '7A1F2B', 10.5, 22, { top: 'center', heads: 'double' }),
  minimal: d('Minimalist', 'Clean', 'Black on white, much space, no lines. Fits almost any job.', 'segoe', 'segoe', '111111', 10, 22, { heads: 'plain', margin: [0.8, 0.95], line: 1.5, light: true }),
  modern: d('Modern', 'Clean', 'Clear and friendly, with a teal accent.', 'calibri', 'calibri', '1F5C66', 11, 21),
  compact: d('Compact', 'Clean', 'Small margins, so ten years fit on one page.', 'arial', 'arial', '333333', 9.5, 17, { margin: [0.55, 0.65], line: 1.28, tight: true }),
  chicago: d('Chicago', 'Clean', 'Blue capitals over a thin line. The most used one-column look.', 'calibri', 'calibri', '1D4F91', 11, 24, { heads: 'caps' }),
  swiss: d('Swiss', 'Clean', 'Headings in a column on the left, one red accent.', 'arial', 'arial', 'C8281E', 9.8, 25, { heads: 'side', black: true }),
  split: d('Split header', 'Clean', 'Name on the left, contact details on the right.', 'corbel', 'corbel', '2B4C5E', 11, 24, { top: 'split', heads: 'topline' }),
  slate: d('Slate', 'Clean', 'Quiet grey blue with a short line under each heading.', 'segoe', 'segoe', '3E5568', 9.8, 21, { heads: 'under' }),
  executive: d('Executive', 'Bold', 'Navy serif headings between two lines. For leaders.', 'cambria', 'cambria', '14284B', 10.8, 25, { top: 'ruled', heads: 'double' }),
  band: d('Header band', 'Bold', 'Your name in white on a dark band across the page.', 'calibri', 'calibri', '20354D', 11, 25, { top: 'band', heads: 'caps' }),
  statement: d('Statement', 'Bold', 'A very large name and one strong colour.', 'franklin', 'franklin', 'D9472B', 10.2, 36, { heads: 'plain', black: true }),
  industrial: d('Industrial', 'Bold', 'White headings on black. Hard to miss.', 'tahoma', 'tahoma', '111111', 9.8, 23, { heads: 'fill' }),
  colorbar: d('Color bar', 'Bold', 'A green bar beside every heading.', 'trebuchet', 'trebuchet', '1E7A55', 9.8, 22, { heads: 'bar' }),
  timeline: d('Timeline', 'Creative', 'A line with a dot for every job shows how you moved up.', 'segoe', 'segoe', '3451A3', 9.8, 22, { heads: 'plain', timeline: true }),
  tech: d('Tech', 'Creative', 'Headings in code letters. For developers, testers and data people.', 'segoe', 'mono', '0B7285', 9.8, 21, { heads: 'code' }),
  soft: d('Soft blocks', 'Creative', 'Headings on a light lilac background.', 'gothic', 'gothic', '6B4FA0', 9.5, 20, { heads: 'tint', line: 1.42 }),
  pop: d('Color pop', 'Creative', 'Orange headings and an orange line on top. For design and marketing.', 'candara', 'candara', 'D4580F', 11, 27, { top: 'stripe', heads: 'big' }),
  elegant: d('Elegant', 'Creative', 'Light letters with a touch of gold.', 'constantia', 'constantia', '8C6A1E', 10.5, 27, { top: 'center', heads: 'airy', light: true }),
  skills: d('Skills first', 'For your situation', 'Your skills in a box at the top. Good for a change of career.', 'calibri', 'calibri', '0E6E6E', 11, 22, { heads: 'caps', first: ['Skills'], boxed: 'Skills' }),
  student: d('First job', 'For your situation', 'School and courses come before work. For students and beginners.', 'verdana', 'verdana', '1F6FB2', 9, 19, { heads: 'under', first: ['Education', 'Certifications', 'Projects'] }),
  sidebar: d('Dark sidebar', 'Two columns', 'Skills and contact on a navy side. Easy on the eye for people.', 'segoe', 'segoe', '1C3557', 9.6, 23, { heads: 'caps', side: 'left', fill: '1C3557', ink: 'FFFFFF' }),
  sidelight: d('Light sidebar', 'Two columns', 'Skills and contact on a pale blue side on the right.', 'calibri', 'calibri', '1B6AA5', 10.6, 24, { heads: 'rule', side: 'right', fill: 'EAF3FA', ink: '1B1B1B' }),
  duo: d('Two-tone', 'Two columns', 'A wide band on top and a slim column below it.', 'corbel', 'corbel', '37474F', 10.6, 26, { top: 'band', heads: 'under', side: 'right', fill: 'F1F4F5', ink: '1B1B1B' }),
  monogram: d('Monogram', 'Two columns', 'Your initials in a circle, serif letters, sage green.', 'georgia', 'georgia', '4C6B54', 9.8, 22, { heads: 'airy', side: 'left', fill: 'EDF2EC', ink: '1B1B1B', initials: true }),
};
const get = key => DESIGNS[key] || DESIGNS.classic;
const SIDE = ['Skills', 'Education', 'Certifications', 'Languages'];

// One list of blocks becomes a top, sections and jobs. Every design shows the same words.
function arrange(blocks, key) {
  const t = get(key), top = {}, sections = []; let now = null, job = null;
  for (const b of blocks) {
    if (['name', 'headline', 'contact'].includes(b.t)) { top[b.t] = b; continue; }
    if (b.t === 'heading') { now = { title: b.text, parts: [] }; job = null; sections.push(now); continue; } if (!now) { now = { title: '', parts: [] }; sections.push(now); }
    if (b.t === 'role') { job = { job: [b] }; now.parts.push(job); } else if (job) job.job.push(b); else now.parts.push(b);
  }
  if (t.first) { const at = sections.findIndex(s => s.title === 'Summary') + 1, up = t.first.map(n => sections.find(s => s.title === n)).filter(Boolean), rest = sections.filter(s => !up.includes(s)); sections.splice(0, sections.length, ...rest.slice(0, at), ...up, ...rest.slice(at)); }
  return { top, main: t.side ? sections.filter(s => !SIDE.includes(s.title)) : sections, side: t.side ? sections.filter(s => SIDE.includes(s.title)) : [] };
}
// The same blocks in the order this design shows them, for the Word file and for reading a file back.
function inOrder(blocks, key) {
  if (!get(key).first) return blocks; const a = arrange(blocks, key), flat = s => [...(s.title ? [{ t: 'heading', text: s.title }] : []), ...s.parts.flatMap(p => p.job || [p])];
  return [a.top.name, a.top.headline, a.top.contact].filter(Boolean).concat(a.main.flatMap(flat));
}

const mix = (hex, part) => '#' + [0, 2, 4].map(i => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * part).toString(16).padStart(2, '0')).join('');
// The rules of one design, for everything inside an element with the class "d-<key>".
function css(key) {
  const t = get(key), s = `.d-${key}`, c = '#' + t.accent, [mv, mh] = t.margin, tight = t.tight, head = `font-family:${t.headStack}`, h = t.size + 1.5, W = '2.35in', R = (sel, body) => `${sel.split(',').map(x => `${s} ${x}`.trim()).join(',')}{${body}}`;
  const heads = {
    rule: `padding-bottom:1pt;border-bottom:.75pt solid ${c}`, caps: `text-transform:uppercase;font-size:${h - 1}pt;letter-spacing:.05em;padding-bottom:2pt;border-bottom:.75pt solid ${c}`, plaincaps: 'text-transform:uppercase', small: `font-variant:small-caps;font-size:${h + 1.5}pt;border-bottom:.6pt solid #555;line-height:1.15`, double: `text-transform:uppercase;font-size:${h - 1}pt;letter-spacing:.06em;text-align:center;border-top:.6pt solid ${c};border-bottom:.6pt solid ${c};padding:2pt 0`,
    plain: `font-size:${h + 0.5}pt`, side: `font-size:${h - 0.5}pt`, topline: `border-top:1.5pt solid ${c};padding-top:4pt`, under: `padding-bottom:3pt;background:linear-gradient(${c},${c}) 0 100%/30pt 1.75pt no-repeat`, fill: `background:${c};color:#fff;padding:2.5pt 7pt;text-transform:uppercase;font-size:${h - 1.5}pt;letter-spacing:.05em`, bar: `border-left:4.5pt solid ${c};padding-left:8pt`, code: `font-size:${h}pt;border-bottom:.75pt dashed ${c};padding-bottom:2pt`, tint: `background:${mix(t.accent, 0.13)};border-radius:4pt;padding:3pt 8pt`, big: `font-size:${h + 3}pt;line-height:1.15`, airy: `text-transform:uppercase;font-weight:400;font-size:${h - 1.5}pt;letter-spacing:.07em;border-bottom:.5pt solid ${c};padding-bottom:3pt`,
  }[t.heads];
  const o = [`${s}{box-sizing:border-box;padding:0 ${mh}in;font:${t.size}pt/${t.line} ${t.stack};color:#1b1b1b;background:#fff;text-align:left}`, `${s} *{box-sizing:border-box}`,
    R('.r-name', `margin:0;${head};font-size:${t.name}pt;line-height:1.12;font-weight:${t.light ? 400 : 700};letter-spacing:0;color:${t.black ? '#111' : c}`), R('.r-headline', `margin:2pt 0 0;font-size:${t.size + 1.5}pt;${t.black ? `color:${c};font-weight:700` : ''}`), R('.r-contact', 'margin:3pt 0 0'), R('.r-contact i', 'font-style:normal;color:#8a8a8a'), R('p', `margin:0 0 ${tight ? 1 : 2}pt`),
    R('.r-sec', `margin-top:${tight ? 8 : 12}pt`), R('.r-h', `margin:0 0 ${tight ? 2 : 4}pt;${head};font-size:${h}pt;line-height:1.3;font-weight:700;letter-spacing:0;color:${c};break-after:avoid;${heads}`), R('.r-job', `margin-top:${tight ? 4 : 7}pt`), R('.r-job:first-child', 'margin-top:0'),
    R('.r-role', 'display:flex;justify-content:space-between;gap:12pt;margin:0;break-after:avoid'), R('.r-role span', 'white-space:nowrap'), R('.r-company', `break-after:avoid;${t.light || t.side || t.heads === 'side' ? 'color:#555' : 'font-style:italic'}`), R('ul', `margin:${tight ? 1 : 2}pt 0 0;padding-left:14pt;list-style:disc`), R('li', `margin:0 0 ${tight ? 1 : 2}pt;break-inside:avoid`), R('.r-photo', 'float:right;width:1in;height:1in;margin:0 0 6pt 12pt;border-radius:6pt;object-fit:cover')];
  if (t.top === 'center') o.push(R('.r-top', 'text-align:center'));
  if (t.top === 'ruled') o.push(R('.r-top', `border-bottom:2.5pt double ${c};padding-bottom:7pt`));
  if (t.top === 'stripe') o.push(R('.r-top', `border-top:7pt solid ${c};padding-top:9pt`));
  if (t.top === 'split') o.push(R('.r-top', 'display:grid;grid-template-columns:minmax(0,1fr) 2.5in;column-gap:16pt'), R('.r-top>*', 'grid-column:1'), R('.r-top .r-contact', 'grid-column:2;grid-row:1/3;text-align:right;margin:2pt 0 0'), R('.r-top .r-contact span', 'display:block'), R('.r-top .r-contact i', 'display:none'), R('.r-top:has(.r-photo)', 'display:block'), R('.r-top:has(.r-photo) .r-contact', 'text-align:left'));
  if (t.top === 'band') o.push(R('.r-top', `background:${c};color:#fff;margin:0 -${mh}in;padding:${mv * 0.75}in ${mh}in 14pt`), R('.r-top .r-name,.r-top .r-headline', 'color:#fff'), R('.r-top .r-contact i', 'color:#ffffff99'));
  if (t.heads === 'side') o.push(R('.r-sec', 'display:grid;grid-template-columns:1.25in minmax(0,1fr);column-gap:14pt;border-top:.75pt solid #111;padding-top:7pt'));
  // Nothing is lifted out of the flow here: a PDF writes lifted parts last, and software would read them last.
  if (t.dates === 'left') o.push(R('.r-job', 'display:grid;grid-template-columns:1.2in minmax(0,1fr);column-gap:.1in'), R('.r-role', 'display:contents'), R('.r-job>*', 'grid-column:2'), R('.r-role b', 'grid-column:2;grid-row:1'), R('.r-role span', 'grid-column:1;grid-row:1/3;white-space:normal'), R('.r-body>p,.r-body>ul', 'margin-left:1.3in'));
  if (t.timeline) o.push(R('.r-job', `margin-top:0;padding:0 0 8pt 17pt;background:radial-gradient(circle at 4.5pt 7.5pt,${c} 4pt,transparent 4.4pt),linear-gradient(${mix(t.accent, 0.4)},${mix(t.accent, 0.4)}) 3.75pt 0/1.5pt 100% no-repeat`), R('.r-job:last-child', 'padding-bottom:0'));
  if (t.boxed) o.push(R(`.r-sec[data-h="${t.boxed}"]`, `background:${mix(t.accent, 0.09)};border-radius:5pt;padding:8pt 10pt`), R(`.r-sec[data-h="${t.boxed}"] .r-h`, 'border:0;padding:0'));
  if (t.side) {
    const left = t.side === 'left', dark = t.ink === 'FFFFFF';
    o.push(`${s}{display:grid;grid-template-columns:${left ? `${W} minmax(0,1fr)` : `minmax(0,1fr) ${W}`};grid-template-rows:auto 1fr;padding:0;background:linear-gradient(90deg,${left ? `#${t.fill} 0 ${W},#fff ${W}` : `#fff 0 calc(100% - ${W}),#${t.fill} calc(100% - ${W})`})}`, R('.r-top', t.top === 'band' ? `grid-column:1/3;margin:0;padding:${mv * 0.75}in .5in 14pt` : `grid-column:${left ? 2 : 1};grid-row:1;padding:0 .5in`), R('.r-main', `grid-column:${left ? 2 : 1};grid-row:2;padding:0 .5in;min-width:0`), R('.r-side', `grid-column:${left ? 1 : 2};grid-row:${t.top === 'band' ? 2 : '1/3'};padding:0 .28in;color:#${t.ink};min-width:0;overflow-wrap:anywhere`), R('.r-side .r-sec:first-child', `margin-top:${t.top === 'band' ? 12 : 0}pt`), R('.r-side .r-contact span,.r-side .r-list span', 'display:block;margin-bottom:2pt'), R('.r-side .r-contact i,.r-side .r-list i', 'display:none'), R('.r-side p>b', 'display:block;margin-top:3pt'));
    o.push(R('.r-side .r-photo', 'float:none;display:block;width:1.35in;height:1.35in;margin:0 auto 14pt;border-radius:50%'));
    if (dark) o.push(R('.r-side .r-h', 'color:#fff;border-color:#ffffff66'));
    if (t.initials) o.push(R('.r-side:not(:has(.r-photo))::before', `content:attr(data-initials);display:grid;place-items:center;width:.95in;height:.95in;margin:0 auto 14pt;border:1.25pt solid ${c};border-radius:50%;font-size:21pt;letter-spacing:.04em;color:${c}`));
  }
  // On the screen the page has its own white border at the top and the bottom.
  o.push(`.sheet>${s}{padding-top:${t.top === 'band' ? 0 : mv}in;padding-bottom:${mv}in}`); return o.join('\n');
}
// The page of the PDF. The page itself carries the colour of a side column, so it reaches every edge.
// Chromium leaves out a page gradient that ends in white, so a left column is drawn from the right.
function page(key) {
  const t = get(key), [mv] = t.margin, W = '2.35in', fill = t.side ? `linear-gradient(${t.side === 'left' ? 270 : 90}deg,#fff 0 calc(100% - ${W}),#${t.fill} calc(100% - ${W}))` : '#fff';
  return `@page{size:Letter;margin:${mv}in 0;background:${fill}}${t.top === 'band' ? '@page:first{margin-top:0}' : ''}body{margin:0}body>.d-${key}{background:none!important}`;
}
// What the screens show about each design.
let all = '';
const allCss = () => (all ||= Object.keys(DESIGNS).map(css).join('\n'));
const menu = () => Object.fromEntries(Object.entries(DESIGNS).map(([k, t]) => [k, { label: t.label, group: t.group, about: t.about, two: !!t.side, beside: !!t.side && t.top !== 'band' }]));
module.exports = { DESIGNS, get, arrange, inOrder, css, allCss, page, menu };
