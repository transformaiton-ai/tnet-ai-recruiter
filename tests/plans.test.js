const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const plans = require('../app/plans');
const { tempStore } = require('./helpers');

const pair = () => { const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'); return { pub: publicKey.export({ type: 'spki', format: 'pem' }), key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }; };

test('5 a day are free, and a code opens 10, 20 or no limit until its last day', t => {
  const store = tempStore(t), { pub, key } = pair(); assert.equal(plans.current(store).perDay, 5);
  const pro = plans.make(key, { plan: 'pro', until: '2027-01-31' }), code = plan => plans.make(key, { plan, until: '2027-01-31' });
  assert.equal(plans.use(store, ' ' + pro.slice(0, 20) + '\n' + pro.slice(20), '2027-01-01', pub).perDay, 10); assert.equal(plans.current(store, '2027-01-31', pub).label, 'PRO');
  const after = plans.current(store, '2027-02-01', pub); assert.equal(after.perDay, 5); assert.equal(after.ended, '2027-01-31'); assert.equal(plans.use(store, code('hired'), '2027-01-01', pub).perDay, 20); assert.equal(plans.use(store, code('unlimited'), '2027-01-01', pub).perDay, Infinity);
  assert.deepEqual(['free', 'pro', 'hired', 'unlimited'].map(x => plans.next(plans.TIERS[x])?.id || null), ['pro', 'hired', 'unlimited', null]); assert.deepEqual(Object.values(plans.TIERS).map(x => x.coach), [false, true, true, true]);
  assert.throws(() => plans.use(store, pro, '2027-02-01', pub), /ended/);
});
test('a changed, foreign or made-up code is refused', () => {
  const a = pair(), b = pair(), code = plans.make(a.key, { plan: 'pro', until: '2027-01-31' }); assert.equal(plans.read(code, a.pub).plan, 'pro');
  const forged = 'TNET-' + Buffer.from(JSON.stringify(['hired', '2099-01-01', 'x'])).toString('base64url') + '.' + code.split('.')[1];
  for (const x of [forged, code.slice(0, -4), 'TNET-abc.def', 'hello', '']) assert.throws(() => plans.read(x, a.pub), /code/); assert.throws(() => plans.read(code, b.pub), /not valid/); assert.throws(() => plans.make(a.key, { plan: 'free', until: '2027-01-31' }), /pro, hired or unlimited/);
});
test('a code from the time HIRED was called VIP still works, and only with a real signature', () => {
  const { pub, key } = pair(), old = (k, plan) => { const b = Buffer.from(JSON.stringify([plan, '2027-01-31', 'x'])).toString('base64url'); return `TNET-${b}.${crypto.sign(null, Buffer.from(b), k).toString('base64url')}`; };
  assert.equal(plans.read(old(key, 'vip'), pub).plan, 'hired'); assert.throws(() => plans.read(old(pair().key, 'vip'), pub), /not valid/); for (const x of ['free', 'constructor', '__proto__', 'gold']) assert.throws(() => plans.read(old(key, x), pub), /not valid/);
  assert.deepEqual(Object.values(plans.TIERS).map(x => [x.label, x.perDay]), [['Free', 5], ['PRO', 10], ['HIRED', 20], ['UNLIMITED', Infinity]]);
});
test('the key in the app is a public key, and the private one is not in the project', () => {
  const k = require('../app/plan-key.json'); assert.deepEqual(Object.keys(k), ['publicKey']); assert.equal(crypto.createPublicKey(k.publicKey).asymmetricKeyType, 'ed25519');
});
