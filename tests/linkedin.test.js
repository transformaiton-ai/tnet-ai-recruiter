// The LinkedIn helper, the photo, and the daily hunt.
const test = require('node:test');
const assert = require('node:assert/strict');
const li = require('../app/boards/linkedin');
const photo = require('../app/profile/photo');
const { huntDue } = require('../app/scheduler');
const { tempStore } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');

test('LinkedIn suggestions say only confirmed things, and LinkedIn stays closed until the warning is accepted', async t => {
  const store = tempStore(t); samProfile(store); const fact = store.get("SELECT id FROM fact WHERE label LIKE '%850%'").id; let prompt = '', opened = 0;
  const tip = (part, text, refs) => ({ part, where: '', current: 'QA', sentences: text.map(x => ({ text: x, refs })), why: 'Recruiters search for it.' });
  const brain = fakeBrain({ linkedin: o => { prompt = o.prompt; const id = o.prompt.split('\n').find(l => /850/.test(l) && /\[\w+\]/.test(l)).match(/\[(\w+)\]/)[1]; return { tips: [tip('headline', ['QA Automation Lead, 850 tests on every pull request'], [id]), tip('about', ['I built a Playwright suite of 850 tests that runs on every pull request.', 'I led 90 engineers at Google.'], [id]), tip('skills', ['Playwright', 'Brain surgery'], [id])] }; } });
  const ctx = { store, brain, siteWindow: async () => { opened++; throw new Error('must not open'); } }; void fact;
  await assert.rejects(li.scan(ctx), /warning/); await assert.rejects(li.suggest(ctx), /paste its text/); assert.throws(() => li.paste(ctx, 'QA'), /too little/); li.paste(ctx, 'Sam Rivera. QA at Brightpay. '.repeat(8)); assert.equal(opened, 0);
  await li.suggest(ctx); const { tips } = li.view(store); assert.deepEqual(tips.map(x => x.part), ['headline', 'about', 'skills']); assert.ok(!tips.some(x => /90|Google|surgery/.test(x.better))); assert.ok(!/92618/.test(prompt), 'no zip code');
  assert.throws(() => li.approve(store, tips[1].id, 'I led 90 engineers.'), /profile/); await assert.rejects(li.fill(ctx, tips[0].id), /warning/); li.approve(store, tips[0].id); assert.equal(li.view(store).tips[0].state, 'approved'); li.drop(store, tips[2].id); assert.equal(li.view(store).tips.length, 2);
});
test('a photo from a phone is turned upright', () => {
  const px = Buffer.from([1, 2, 3, 4, 5, 6].flatMap(n => [n, n, n, 255])), row = r => [...Array(r.w * r.h)].map((_, i) => r.px[i * 4]); // 3 wide, 2 high
  assert.deepEqual(row(photo.turn(px, 3, 2, 6)), [4, 1, 5, 2, 6, 3]); assert.deepEqual(row(photo.turn(px, 3, 2, 8)), [3, 6, 2, 5, 1, 4]); assert.deepEqual(row(photo.turn(px, 3, 2, 3)), [6, 5, 4, 3, 2, 1]);
  const exif = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 34]), Buffer.from('Exif\0\0II*\0', 'latin1'), Buffer.from([8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]), Buffer.from([0xff, 0xda, 0, 0, 0, 0])]); assert.equal(photo.turned(exif), 6); assert.equal(photo.turned(Buffer.from('not a picture')), 1); assert.equal(photo.turned(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 9, 69, 120])), 1);
});
test('new jobs are looked for once every morning', () => {
  const at = (d, h) => new Date(2026, 11, d, h); assert.equal(huntDue('', 24, at(24, 9)), true); assert.equal(huntDue(at(24, 20).toISOString(), 24, at(25, 7)), true, 'also when the last one was late in the evening'); assert.equal(huntDue(at(25, 7).toISOString(), 24, at(25, 20)), false); assert.equal(huntDue(at(25, 7).toISOString(), 3, at(25, 9)), false); assert.equal(huntDue(at(25, 7).toISOString(), 3, at(25, 11)), true);
});
