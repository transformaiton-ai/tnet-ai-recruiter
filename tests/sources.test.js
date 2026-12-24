const test = require('node:test');
const assert = require('node:assert/strict');
const sources = require('../app/discovery/sources');
const { tempStore } = require('./helpers');

test('LinkedIn and Indeed are locked for searching and applying until the warning is accepted', t => {
  const s = tempStore(t); sources.seed(s);
  assert.deepEqual(sources.list(s).filter(x => x.locked).map(x => x.id), ['linkedin', 'indeed']);
  for (const id of ['linkedin', 'indeed']) for (const action of ['search', 'apply']) {
    assert.equal(sources.canUse(s, id, action).ok, false);
    assert.throws(() => sources.setEnabled(s, id, action, true), /warning first/);
  }
  // Even code that skips the module can't switch them on: the database itself refuses.
  assert.throws(() => s.run("UPDATE source SET enabled_search=1 WHERE id='linkedin'"), /CHECK/);
  assert.throws(() => s.run("UPDATE source SET enabled_apply=1 WHERE id='indeed'"), /CHECK/);
});

test('accepting one warning unlocks only that site, and switches nothing on', t => {
  const s = tempStore(t); sources.seed(s);
  sources.acceptGate(s, 'linkedin');
  assert.equal(sources.canUse(s, 'linkedin', 'search').ok, false);
  sources.setEnabled(s, 'linkedin', 'search', true);
  assert.equal(sources.canUse(s, 'linkedin', 'search').ok, true);
  assert.equal(sources.canUse(s, 'linkedin', 'apply').ok, false);
  assert.throws(() => sources.setEnabled(s, 'indeed', 'search', true), /warning first/);
  sources.withdrawGate(s, 'linkedin');
  assert.equal(sources.canUse(s, 'linkedin', 'search').ok, false);
  assert.throws(() => sources.acceptGate(s, 'dice'), /no warning/);
});

test('seeding again after an update keeps the choices already made', t => {
  const s = tempStore(t); sources.seed(s);
  sources.setEnabled(s, 'greenhouse', 'search', false); sources.setEnabled(s, 'dice', 'apply', true); sources.acceptGate(s, 'indeed', '2026-12-23T00:00:00Z');
  sources.seed(s);
  const by = Object.fromEntries(sources.list(s).map(x => [x.id, x]));
  assert.equal(by.greenhouse.enabled_search, 0); assert.equal(by.dice.enabled_apply, 1); assert.equal(by.indeed.gate_accepted_at, '2026-12-23T00:00:00Z');
});

test('nothing applies from the start, and government applications are always submitted by the user', t => {
  const s = tempStore(t); sources.seed(s);
  assert.equal(sources.list(s).filter(x => x.enabled_apply).length, 0);
  assert.equal(sources.list(s).find(x => x.id === 'usajobs').user_submits, 1);
  assert.throws(() => sources.canUse(s, 'dice', 'enabled_search'), /Unknown action/);
  assert.throws(() => sources.canUse(s, 'nowhere', 'search'), /Unknown job site/);
});
