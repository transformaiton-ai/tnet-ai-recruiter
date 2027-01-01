// Gets one file from the internet and keeps it only if it is exactly the expected one.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// sum: the expected number, made with the method `how`. `size` is the exact size, or 0 when only a limit is known.
async function getFile(request, url, { size = 0, limit = size, sum, how = 'sha256', as = 'hex' }, to, tell = () => {}) {
  fs.mkdirSync(path.dirname(to), { recursive: true }); const part = to + '.part', res = await request(url, { redirect: 'follow' }); if (!res.ok || !res.body) throw new Error(`The download did not start (${res.status}). Check your internet connection and try again.`);
  const hash = createHash(how), out = fs.openSync(part, 'w'); let got = 0;
  try { for await (const chunk of res.body) { got += chunk.length; if (got > limit) break; hash.update(chunk); fs.writeSync(out, chunk); tell(got); } } finally { fs.closeSync(out); }
  if ((size && got !== size) || got > limit || hash.digest(as) !== sum) { fs.rmSync(part, { force: true }); throw new Error('The downloaded file is not the one I expected, so I deleted it. Try again later.'); }
  fs.renameSync(part, to); return got;
}
module.exports = { getFile };
