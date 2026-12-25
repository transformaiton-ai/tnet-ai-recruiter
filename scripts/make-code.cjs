// Makes plan codes for AI Recruiter. Only for Royal: it needs the private key, which stays outside this
// project in ~/.transformaiton/keys/ and must never be shared or published. Keep a copy somewhere safe:
// without it no new code can be made for copies of the app that are already installed.
//
//   node scripts/make-code.cjs pro 2027-01-31        one PRO code that works until that day
//   node scripts/make-code.cjs hired 2027-01-31 20   20 HIRED codes
//   node scripts/make-code.cjs unlimited 2027-01-31  one UNLIMITED code
//   node scripts/make-code.cjs --new-key             first time only: makes the key pair
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const plans = require('../app/plans');

const file = path.join(os.homedir(), '.transformaiton', 'keys', 'ai-recruiter-plan.pem'), open = path.join(__dirname, '..', 'app', 'plan-key.json');
const [a, until, n = '1'] = process.argv.slice(2);
if (a === '--new-key') {
  if (fs.existsSync(file)) { console.error(`There is a key already: ${file}. Codes made with it stop working if you replace it, so nothing was changed.`); process.exit(1); }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); fs.writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(open, JSON.stringify({ publicKey: publicKey.export({ type: 'spki', format: 'pem' }) }, null, 2) + '\n');
  console.log(`Private key saved in ${file}. Public key written to app/plan-key.json.`);
} else if (!['pro', 'hired', 'unlimited'].includes(a) || !until) { console.error('Use: node scripts/make-code.cjs pro 2027-01-31 [how many]'); process.exit(1); }
else {
  if (!fs.existsSync(file)) { console.error('No key yet. Run: node scripts/make-code.cjs --new-key'); process.exit(1); }
  const key = fs.readFileSync(file, 'utf8'); for (let i = 0; i < Math.min(1000, Number(n) || 1); i++) { const code = plans.make(key, { plan: a, until }); plans.read(code); console.log(code); }
}
