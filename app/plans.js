// What the user's version of AI Recruiter allows (Royal's prices, 2026-12-25): Alo applies to 5 jobs a day for
// free, more needs a code, and so does the live coach. Everything else is always on. A code is a signed note
// that says which plan and until when. It is checked on this computer with the public key in plan-key.json;
// only Royal's private key can write one (scripts/make-code.cjs, or the shop on transformaiton.net).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const TIERS = {
  free: { id: 'free', label: 'Free', perDay: 5, price: '', coach: false },
  pro: { id: 'pro', label: 'PRO', perDay: 10, price: '$9.99 a month', coach: true },
  hired: { id: 'hired', label: 'HIRED', perDay: 20, price: '$19.99 a month', coach: true },
  unlimited: { id: 'unlimited', label: 'UNLIMITED', perDay: Infinity, price: '$49 a month', coach: true },
};
const SHOP = 'https://www.transformaiton.net/shop/ai-recruiter';
const OLD = { vip: 'hired' }; // HIRED was called VIP until 0.10.2; a code made with that name still works
const publicKey = () => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'plan-key.json'), 'utf8')).publicKey; } catch { return ''; } };
const b64 = b => Buffer.from(b).toString('base64url');

function make(privateKey, { plan, until, id = b64(crypto.randomBytes(6)) }) {
  if (!TIERS[plan] || plan === 'free') throw new Error('Pick pro, hired or unlimited.'); if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('Give the last day as YYYY-MM-DD.');
  const body = b64(JSON.stringify([plan, until, id])); return `TNET-${body}.${b64(crypto.sign(null, Buffer.from(body), privateKey))}`;
}
function read(code, key = publicKey()) {
  const m = String(code || '').replace(/\s+/g, '').match(/^TNET-([\w-]+)\.([\w-]+)$/); if (!m) throw new Error('That is not a plan code. It starts with TNET- and comes in one piece.');
  let ok = false; try { ok = !!key && crypto.verify(null, Buffer.from(m[1]), key, Buffer.from(m[2], 'base64url')); } catch { /* not a signature at all */ }
  let v; try { v = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch { ok = false; }
  if (ok && OLD[v[0]]) v[0] = OLD[v[0]];
  if (!ok || !Object.hasOwn(TIERS, v[0]) || v[0] === 'free' || !/^\d{4}-\d{2}-\d{2}$/.test(v[1])) throw new Error('This code is not valid. Copy it again, all of it.');
  return { plan: v[0], until: v[1], id: String(v[2] || '') };
}
// The plan that counts today. A code that ran out falls back to Free by itself.
function current(store, day = new Date().toLocaleDateString('en-CA'), key) {
  const code = store.setting('planCode', ''); if (!code) return { ...TIERS.free, until: '' };
  try { const c = read(code, key); return c.until >= day ? { ...TIERS[c.plan], until: c.until } : { ...TIERS.free, until: '', ended: c.until, was: TIERS[c.plan].label }; } catch { return { ...TIERS.free, until: '' }; }
}
function use(store, code, day = new Date().toLocaleDateString('en-CA'), key) {
  const c = read(code, key); if (c.until < day) throw new Error(`This code ended on ${c.until}. You need a new one.`);
  store.saveSetting('planCode', String(code).replace(/\s+/g, '')); return current(store, day, key);
}
// The next bigger plan, or null for the biggest.
const next = tier => { const all = Object.values(TIERS); return all[all.findIndex(t => t.id === tier.id) + 1] || null; };
// An error the page answers with the way to a bigger plan, not with a red line.
const needsPlan = (text, kind) => Object.assign(new Error(text), { kind });
module.exports = { TIERS, SHOP, make, read, current, use, next, needsPlan };
