// Writes a Word file with nothing but headings, paragraphs and real bullet lists: no tables, text boxes,
// columns, pictures or header text, because screening software loses those.
const { deflateRawSync, crc32 } = require('node:zlib');
const { TEMPLATES } = require('./layout');

function zip(files) {
  const parts = [], central = []; let at = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text, 'utf8'), packed = deflateRawSync(raw), n = Buffer.from(name), crc = crc32(raw) >>> 0;
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8); head.writeUInt16LE(0x21, 12); head.writeUInt32LE(crc, 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(head, n, packed); central.push(c, n); at += 30 + n.length + packed.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

const x = v => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const run = (text, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${String(text).split('\t').map(t => `<w:t xml:space="preserve">${x(t)}</w:t>`).join('<w:tab/>')}</w:r>`;
const para = (style, inner, extra = '') => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${extra}</w:pPr>${inner}</w:p>`;

function docx(blocks, template = 'classic', { title = 'Resume', author = '' } = {}) {
  const t = TEMPLATES[template] || TEMPLATES.classic, tight = template === 'compact', half = n => Math.round(n * 2), right = tight ? 10368 : 9936;
  const body = blocks.map(b => {
    if (b.t === 'name') return para('Title', run(b.text));
    if (b.t === 'headline') return para('Subtitle', run(b.text));
    if (b.t === 'contact') return para('Contact', run(b.text));
    if (b.t === 'heading') return para('Heading1', run(b.text));
    if (b.t === 'role') return para('Role', run(b.text, '<w:b/>') + (b.right ? run('\t' + b.right) : ''), `<w:tabs><w:tab w:val="right" w:pos="${right}"/></w:tabs>`);
    if (b.t === 'company') return para('Company', run(b.text));
    if (b.t === 'bullet') return para('ListBullet', run(b.text));
    if (b.t === 'skills') return para('Normal', (b.label ? run(b.label + ': ', '<w:b/>') : '') + run(b.text));
    return para('Normal', run(b.text));
  }).join('');
  const jc = t.center ? '<w:jc w:val="center"/>' : '', margin = tight ? [790, 936] : [1008, 1152];
  const style = (id, name, ppr, rpr, extra = '') => `<w:style w:type="paragraph" ${extra} w:styleId="${id}"><w:name w:val="${name}"/>${id === 'Normal' ? '' : '<w:basedOn w:val="Normal"/>'}<w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', now = new Date().toISOString().slice(0, 19) + 'Z';
  return zip([
    ['[Content_Types].xml', head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'],
    ['_rels/.rels', head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'],
    ['word/_rels/document.xml.rels', head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>'],
    ['word/document.xml', head + `<w:document ${ns}><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="${margin[0]}" w:right="${margin[1]}" w:bottom="${margin[0]}" w:left="${margin[1]}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`],
    ['word/styles.xml', head + `<w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${t.font}" w:hAnsi="${t.font}" w:cs="${t.font}"/><w:sz w:val="${half(t.size)}"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="${tight ? 20 : 40}" w:line="${tight ? 252 : 264}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + style('Normal', 'Normal', '', '', 'w:default="1"') + style('Title', 'Title', `<w:spacing w:after="20"/>${jc}`, `<w:b/><w:color w:val="${t.accent}"/><w:sz w:val="${half(tight ? 17 : 21)}"/>`) + style('Subtitle', 'Subtitle', `<w:spacing w:after="20"/>${jc}`, `<w:sz w:val="${half(t.size + 1.5)}"/>`) + style('Contact', 'Contact', jc, '')
      + style('Heading1', 'heading 1', `<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="${t.accent}"/></w:pBdr><w:spacing w:before="${tight ? 160 : 240}" w:after="${tight ? 40 : 80}"/><w:outlineLvl w:val="0"/>`, `<w:b/><w:color w:val="${t.accent}"/><w:sz w:val="${half(t.size + 1.5)}"/>`)
      + style('Role', 'Role', `<w:keepNext/><w:spacing w:before="${tight ? 80 : 140}" w:after="0"/>`, '') + style('Company', 'Company', '<w:keepNext/>', '<w:i/>') + style('ListBullet', 'List Bullet', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>', '') + '</w:styles>'],
    ['word/numbering.xml', head + `<w:numbering ${ns}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="300" w:hanging="220"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`],
    ['docProps/core.xml', head + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(title)}</dc:title><dc:creator>${x(author)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>`],
  ]);
}
module.exports = { docx, zip };
