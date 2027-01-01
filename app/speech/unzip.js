// Reads a ZIP, or a .tgz as npm makes them, from memory with Node's own zlib.
const { inflateRawSync, gunzipSync } = require('node:zlib');
function zipRead(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('This is not a ZIP file.');
  const out = []; let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n--;) { const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + nl), from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(from, from + size); if (!name.endsWith('/')) out.push({ name, bytes: method === 8 ? inflateRawSync(raw) : Buffer.from(raw) }); p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32); }
  return out;
}
function untar(gz) {
  const buf = gunzipSync(gz, { maxOutputLength: 200e6 }), out = [], text = (from, n) => buf.toString('utf8', from, from + n).replace(/\0.*$/s, '');
  for (let p = 0; p + 512 <= buf.length && buf[p];) { const size = parseInt(text(p + 124, 12).trim() || '0', 8), kind = text(p + 156, 1), before = text(p + 345, 155); if (!Number.isSafeInteger(size) || p + 512 + size > buf.length) throw new Error('This archive is damaged.'); if (kind === '' || kind === '0') out.push({ name: (before ? before + '/' : '') + text(p, 100), bytes: Buffer.from(buf.subarray(p + 512, p + 512 + size)) }); p += 512 + Math.ceil(size / 512) * 512; }
  return out;
}
module.exports = { zipRead, untar };
