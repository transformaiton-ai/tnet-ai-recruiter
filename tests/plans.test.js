const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const plans = require('../app/plans');
const { tempStore } = require('./helpers');

const pair = () => { const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'); return { pub: publicKey.export({ type: 'spki', format: 'pem' }), key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }; };

test('10 a day are free, and a code opens 20 or 40 until its last day', t => {
  const store = tempStore(t), { pub, key } = pair(); assert.equal(plans.current(store).perDay, 10);
  const pro = plans.make(key, { plan: 'pro', until: '2027-01-31' }), hired = plans.make(key, { plan: 'hired', until: '2027-01-31' });
  assert.equal(plans.use(store, ' ' + pro.slice(0, 20) + '\n' + pro.slice(20), '2027-01-01', pub).perDay, 20); assert.equal(plans.current(store, '2027-01-31', pub).label, 'PRO');
  const after = plans.current(store, '2027-02-01', pub); assert.equal(after.perDay, 10); assert.equal(after.ended, '2027-01-31'); assert.equal(plans.use(store, hired, '2027-01-01', pub).perDay, 40);
  assert.throws(() => plans.use(store, pro, '2027-02-01', pub), /ended/);
});
test('a changed, foreign or made-up code is refused', () => {
  const a = pair(), b = pair(), code = plans.make(a.key, { plan: 'pro', until: '2027-01-31' }); assert.equal(plans.read(code, a.pub).plan, 'pro');
  const forged = 'TNET-' + Buffer.from(JSON.stringify(['hired', '2099-01-01', 'x'])).toString('base64url') + '.' + code.split('.')[1];
  for (const x of [forged, code.slice(0, -4), 'TNET-abc.def', 'hello', '']) assert.throws(() => plans.read(x, a.pub), /code/); assert.throws(() => plans.read(code, b.pub), /not valid/); assert.throws(() => plans.make(a.key, { plan: 'free', until: '2027-01-31' }), /pro or hired/);
});
test('a code from the time HIRED was called VIP still works, and only with a real signature', () => {
  const { pub, key } = pair(), old = (k, plan) => { const b = Buffer.from(JSON.stringify([plan, '2027-01-31', 'x'])).toString('base64url'); return `TNET-${b}.${crypto.sign(null, Buffer.from(b), k).toString('base64url')}`; };
  assert.equal(plans.read(old(key, 'vip'), pub).plan, 'hired'); assert.throws(() => plans.read(old(pair().key, 'vip'), pub), /not valid/); for (const x of ['free', 'constructor', '__proto__', 'gold']) assert.throws(() => plans.read(old(key, x), pub), /not valid/);
  assert.deepEqual(Object.values(plans.TIERS).map(x => [x.label, x.perDay]), [['Free', 10], ['PRO', 20], ['HIRED', 40]]);
});
test('the key in the app is a public key, and the private one is not in the project', () => {
  const k = require('../app/plan-key.json'); assert.deepEqual(Object.keys(k), ['publicKey']); assert.equal(crypto.createPublicKey(k.publicKey).asymmetricKeyType, 'ed25519');
});
