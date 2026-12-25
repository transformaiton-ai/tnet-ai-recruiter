// Reads the text of Word and PDF resumes on this computer. The Word reader comes from TNet Jobs Finder.
const { inflateRawSync } = require('node:zlib');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const MAX = 12 * 1024 * 1024;

// The files inside a .docx (a zip), read on request.
function zip(bytes) {
  const min = Math.max(0, bytes.length - 65557);
  let end = bytes.length - 22;
  while (end >= min && bytes.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < min) throw Error('This file is not a readable DOCX archive.');
  const files = new Map();
  let pos = bytes.readUInt32LE(end + 16);
  while (pos + 46 <= end && bytes.readUInt32LE(pos) === 0x02014b50) {
    const n = bytes.readUInt16LE(pos + 28), extra = bytes.readUInt16LE(pos + 30), comment = bytes.readUInt16LE(pos + 32);
    files.set(bytes.toString('utf8', pos + 46, pos + 46 + n), { method: bytes.readUInt16LE(pos + 10), size: bytes.readUInt32LE(pos + 20), full: bytes.readUInt32LE(pos + 24), at: bytes.readUInt32LE(pos + 42) });
    pos += 46 + n + extra + comment;
  }
  return {
    names: [...files.keys()],
    read(name) {
      const f = files.get(name);
      if (!f || f.at + 30 > bytes.length || bytes.readUInt32LE(f.at) !== 0x04034b50) return null;
      const start = f.at + 30 + bytes.readUInt16LE(f.at + 26) + bytes.readUInt16LE(f.at + 28);
      if (f.full > MAX || start + f.size > bytes.length) throw Error('This document is too large.');
      const data = bytes.subarray(start, start + f.size);
      if (f.method === 0) return data.toString('utf8');
      if (f.method === 8) return inflateRawSync(data, { maxOutputLength: MAX }).toString('utf8');
      return null;
    },
  };
}
function docxXml(bytes) {
  const xml = zip(bytes).read('word/document.xml');
  if (xml == null) throw Error('Could not read the main DOCX document. Paste your résumé text instead.');
  return xml;
}

const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10) || 32)).replace(/&amp;/g, '&');
function xmlText(xml) {
  const out = [];
  for (const [, p] of xml.matchAll(/<w:p[ >]([\s\S]*?)<\/w:p>/g)) {
    let line = '';
    for (const m of p.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>/g)) line += m[2] ? (m[2] === 'tab' ? '\t' : '\n') : unxml(m[1] || '');
    out.push(line.trim());
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function readDocx(bytes) {
  const z = zip(bytes), xml = z.read('word/document.xml');
  if (xml == null) throw Error('Could not read the main DOCX document. Paste your résumé text instead.');
  const extra = z.names.filter(n => /^word\/(header|footer)\d*\.xml$/.test(n)).map(n => xmlText(z.read(n) || '')).filter(Boolean).join('\n');
  const layout = [];
  if (/<w:tbl[ >]/.test(xml)) layout.push('tables');
  if (/<w:txbxContent/.test(xml)) layout.push('text boxes');
  if (/<w:cols [^>]*w:num="[2-9]"/.test(xml)) layout.push('columns');
  if (/<w:drawing|<w:pict/.test(xml)) layout.push('pictures');
  if (/<w:vanish\/>|w:color w:val="FFFFFF"/i.test(xml)) layout.push('hidden text');
  return { text: xmlText(xml), headerText: extra, layout };
}

let pdfjs;
async function loadPdfjs() {
  if (pdfjs) return pdfjs;
  // PDF.js expects a browser's matrix class when it loads. Reading text never draws, so a stub is enough.
  if (!globalThis.DOMMatrix) globalThis.DOMMatrix = class DOMMatrix { constructor(m) { [this.a, this.b, this.c, this.d, this.e, this.f] = m || [1, 0, 0, 1, 0, 0]; } };
  const file = f => pathToFileURL(path.join(__dirname, '..', 'web', 'assets', f)).href;
  const lib = await import(file('pdf.min.mjs'));
  lib.GlobalWorkerOptions.workerSrc = file('pdf.worker.min.mjs');
  return (pdfjs = lib);
}

// Lines in the order the file stores them, which is the order screening software reads them in.
async function readPdf(bytes) {
  const lib = await loadPdfjs();
  const task = lib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: true, disableFontFace: true, verbosity: 0 });
  let doc;
  try { doc = await task.promise; } catch (e) { throw Error(/password/i.test(e.message) ? 'This PDF is locked with a password. Save a copy without one.' : 'This PDF could not be read. Save it as DOCX or paste the text.'); }
  try {
    const lines = [], layout = new Set();
    let sideBySide = 0, rows = 0;
    for (let n = 1; n <= Math.min(doc.numPages, 12); n++) {
      const page = await doc.getPage(n), width = page.view[2] - page.view[0];
      let line = '', y = null, x = 0;
      const byRow = new Map();
      for (const i of (await page.getTextContent()).items) {
        if (typeof i.str !== 'string') continue;
        const ix = i.transform[4], iy = i.transform[5], h = Math.abs(i.transform[3]) || 10;
        if (y != null && Math.abs(iy - y) > h * 0.45) { if (line.trim()) lines.push(line.trim()); line = ''; }
        else if (line && ix - x > h * 0.18 && !/\s$/.test(line)) line += ix - x > h * 2.2 ? '\t' : ' ';
        line += i.str; y = iy; x = ix + i.width;
        if (i.str.trim()) { const k = Math.round(iy / 4); byRow.set(k, [...(byRow.get(k) || []), [ix, ix + i.width, i.str.trim()]]); }
        if (i.hasEOL) { if (line.trim()) lines.push(line.trim()); line = ''; y = null; }
      }
      if (line.trim()) lines.push(line.trim());
      lines.push('');
      // Two columns: many rows with real text on both sides of a clear gap. Dates on the right don't count.
      for (const r of byRow.values()) {
        rows++; r.sort((a, b) => a[0] - b[0]);
        for (let k = 1; k < r.length; k++) {
          const left = r.slice(0, k).map(z => z[2]).join(' '), right = r.slice(k).map(z => z[2]).join(' ');
          if (r[k][0] - r[k - 1][1] > width * 0.03 && left.split(/\s+/).length > 2 && right.split(/\s+/).length > 2 && !/^\W*(?:[A-Z][a-z]{2,8}\.? )?(?:19|20)\d\d/.test(right)) { sideBySide++; break; }
        }
      }
    }
    if (rows && sideBySide / rows > 0.12 && sideBySide > 4) layout.add('columns');
    const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (text.replace(/\s/g, '').length < 80) throw Error('This PDF is a picture of a page, with no text in it. Use the original file, or paste the text.');
    return { text, headerText: '', layout: [...layout], pages: doc.numPages };
  } finally { await task.destroy(); }
}

async function readResume(bytes, name = '') {
  if (bytes.length > 10 * 1024 * 1024) throw Error('That file is over 10 MB.');
  if (/\.pdf$/i.test(name) || bytes.subarray(0, 5).toString() === '%PDF-') return { kind: 'pdf', ...(await readPdf(bytes)) };
  if (/\.docx$/i.test(name) || bytes.readUInt32LE(0) === 0x04034b50) return { kind: 'docx', ...readDocx(bytes) };
  if (/\.(txt|md)$/i.test(name)) return { kind: 'text', text: bytes.toString('utf8'), headerText: '', layout: [] };
  throw Error('Use a Word file (.docx), a PDF with real text, or a plain text file.');
}

module.exports = { zip, docxXml, readDocx, readPdf, readResume };
