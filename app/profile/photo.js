// The user's photo. It stays in the data folder and goes only where the user puts it: a PDF they save, or
// their LinkedIn page. It is never in the resume Alo sends, because screening software and many US employers
// don't want one there.
const fs = require('node:fs');
const path = require('node:path');
const studio = require('../resume/studio');
const L = require('../resume/layout');
const P = require('./profile');

const file = d => path.join(d.store.dir, 'photo.jpg');
const url = d => { try { return 'data:image/jpeg;base64,' + fs.readFileSync(file(d)).toString('base64'); } catch { return null; } };
// Phones save a picture lying on its side and note how to turn it. 1 is upright, 3 upside down, 6 and 8 on a side.
function turned(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  for (let i = 2; i + 4 < b.length && b[i] === 0xff && b[i + 1] !== 0xda; i += 2 + b.readUInt16BE(i + 2)) {
    if (b[i + 1] !== 0xe1 || b.toString('latin1', i + 4, i + 8) !== 'Exif') continue; const t = i + 10, le = b.toString('latin1', t, t + 2) === 'II', n16 = o => (o + 2 > b.length ? 0 : le ? b.readUInt16LE(o) : b.readUInt16BE(o)), at = t + (t + 8 > b.length ? 8 : le ? b.readUInt32LE(t + 4) : b.readUInt32BE(t + 4));
    for (let k = 0, n = n16(at); k < n; k++) if (n16(at + 2 + k * 12) === 0x0112) return n16(at + 2 + k * 12 + 8) || 1;
  }
  return 1;
}
function turn(px, w, h, how) {
  const [W, H] = [6, 8].includes(how) ? [h, w] : [w, h], out = Buffer.alloc(px.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [X, Y] = how === 3 ? [w - 1 - x, h - 1 - y] : how === 6 ? [h - 1 - y, x] : how === 8 ? [y, w - 1 - x] : [x, y]; px.copy(out, (Y * W + X) * 4, (y * w + x) * 4, (y * w + x) * 4 + 4); }
  return { px: out, w: W, h: H };
}
// Keeps a square from the middle of the picture, a little above the center, where faces are.
function save(d, picture, nativeImage) {
  let img = nativeImage.createFromPath(picture); if (img.isEmpty()) throw new Error('I can’t read that picture. Use a JPG or PNG file.');
  let { width: w, height: h } = img.getSize(); if (Math.min(w, h) < 200) throw new Error('That picture is too small. Use one of at least 400 by 400 pixels.');
  if (Math.min(w, h) > 800) { img = img.resize(w < h ? { width: 800, quality: 'best' } : { height: 800, quality: 'best' }); ({ width: w, height: h } = img.getSize()); }
  if (/\.png$/i.test(picture)) { const px = img.toBitmap(); for (let i = 0; i < px.length; i += 4) { const a = px[i + 3]; if (a < 255) { for (let c = 0; c < 3; c++) px[i + c] = Math.min(255, px[i + c] + 255 - a); px[i + 3] = 255; } } img = nativeImage.createFromBitmap(px, { width: w, height: h }); } // see-through parts become white, not black
  const how = turned(fs.readFileSync(picture)); if ([3, 6, 8].includes(how)) { const t = turn(img.toBitmap(), w, h, how); img = nativeImage.createFromBitmap(t.px, { width: t.w, height: t.h }); w = t.w; h = t.h; }
  const n = Math.min(w, h); fs.writeFileSync(file(d), img.crop({ x: Math.round((w - n) / 2), y: Math.round((h - n) * 0.35), width: n, height: n }).toJPEG(88));
}
const remove = d => fs.rmSync(file(d), { force: true });
async function resume(d, id) {
  const src = url(d); if (!src) throw new Error('Add your photo under Career profile first.'); const r = studio.get(d.store, id); if (r.issues.length) throw new Error('Fix the marked sentences first.'); if (!d.ctx.pdf) throw new Error('PDF files need the desktop app.');
  return { name: studio.fileName(P.verified(d.store), r.content.headline + ' with photo') + '.pdf', pdf: await d.ctx.pdf(L.html(r.blocks, r.template, { title: r.content.headline, photo: src })) };
}
module.exports = { file, url, save, remove, resume, turned, turn };
