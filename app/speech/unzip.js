// Reads a ZIP from memory with Node's own zlib.
const { inflateRawSync } = require('node:zlib');
function zipRead(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('This is not a ZIP file.');
  const out = []; let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n--;) { const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + nl), from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(from, from + size); if (!name.endsWith('/')) out.push({ name, bytes: method === 8 ? inflateRawSync(raw) : Buffer.from(raw) }); p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32); }
  return out;
}
module.exports = { zipRead };
