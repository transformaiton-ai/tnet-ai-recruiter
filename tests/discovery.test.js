// Ported from TNet Jobs Finder, so version 2 keeps the behaviour of version 1.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { boards, scanBoard, discover, normalize, cleanUrl, matchJobs } = require('../app/discovery/ats-public');
const { lookupPosting } = require('../app/discovery/lookup');
const { docxXml } = require('../app/profile/import');

test('links that differ only by tracking are the same job; unsafe links are refused', () => {
  const j = { company: 'Example', title: 'QA Lead' };
  assert.equal(normalize({ ...j, url: 'https://jobs.example.com/a?ref=news&team=1#role' }).id, normalize({ ...j, url: 'https://jobs.example.com/a?team=1' }).id);
  assert.throws(() => cleanUrl('javascript:void(0)')); assert.throws(() => cleanUrl('https://user:pw@example.com')); assert.throws(() => normalize({ title: '', company: 'A' }));
});

test('Greenhouse, Ashby and Lever answers become the same kind of job', async () => {
  for (const [provider, body] of [
    ['Greenhouse', { jobs: [{ title: 'QA Engineer', location: { name: 'Remote' }, absolute_url: 'https://example.com/g', content: '&lt;p&gt;SQL&lt;/p&gt;' }] }],
    ['Ashby', { jobs: [{ title: 'QA Engineer', location: 'US', isRemote: true, jobUrl: 'https://example.com/a', descriptionPlain: 'SQL', isListed: true }, { isListed: false }] }],
    ['Lever', [{ text: 'QA Engineer', categories: { location: 'Remote' }, hostedUrl: 'https://example.com/l', descriptionPlain: 'SQL' }]],
  ]) {
    const list = await scanBoard({ name: 'Test Co', slug: 'test', provider }, async () => ({ ok: true, json: async () => body }));
    assert.equal(list.length, 1); assert.equal(list[0].description, 'SQL'); assert.match(list[0].location, /Remote/i); assert.equal(list[0].source, provider);
  }
});

test('one failing board is reported, and all failing is an error, not "no jobs"', async () => {
  const two = [boards.find(b => b.provider === 'Greenhouse'), boards.find(b => b.provider === 'Ashby')];
  const r = await discover(two, 'QA', '', async url => (url.includes('greenhouse') ? { ok: false, status: 429 } : { ok: true, json: async () => ({ jobs: [] }) }));
  assert.equal(r.checked, 1); assert.equal(r.failures.length, 1); assert.match(r.failures[0], /429/); assert.deepEqual(r.results, []);
  await assert.rejects(discover(two, 'QA', '', async () => { throw new Error('offline'); }), /No boards responded/);
  await assert.rejects(discover([], 'QA', ''), /Select at least one/);
});

test('search needs every word and any one of the places', () => {
  const jobs = [{ title: 'QA Lead', company: 'A', description: 'Playwright', location: 'Remote' }, { title: 'QA Lead', company: 'B', description: 'Cypress', location: 'Boston' }];
  assert.equal(matchJobs(jobs, 'qa playwright', '').length, 1); assert.equal(matchJobs(jobs, 'qa', 'boston, remote').length, 2); assert.equal(matchJobs(jobs, 'qa', 'paris').length, 0);
});

test('a pasted posting link uses the official endpoint and notices closed roles', async () => {
  const post = await lookupPosting('https://job-boards.greenhouse.io/anthropic/jobs/123', [], async url => { assert.equal(url, 'https://boards-api.greenhouse.io/v1/boards/anthropic/jobs/123'); return { ok: true, json: async () => ({ title: 'Test', absolute_url: 'https://job-boards.greenhouse.io/anthropic/jobs/123', content: '<p>SQL</p>' }) }; });
  assert.equal(post.company, 'Anthropic'); assert.equal(post.description, 'SQL');
  await assert.rejects(lookupPosting('https://example.com/123'), /direct links on Greenhouse/);
  await assert.rejects(lookupPosting('https://jobs.ashbyhq.com/linear/missing', [], async () => ({ ok: true, json: async () => ({ jobs: [] }) })), /no longer listed/);
});

test('every starter board is complete and listed once', () => {
  assert.ok(boards.length >= 30);
  assert.equal(new Set(boards.map(b => b.provider + b.slug)).size, boards.length);
  for (const b of boards) assert.ok(b.name && /^[-\w.]+$/.test(b.slug) && ['Greenhouse', 'Ashby', 'Lever', 'SmartRecruiters', 'Workable', 'Recruitee'].includes(b.provider), JSON.stringify(b));
});

test('the text of a Word file is read, and other files are refused', () => {
  const xml = Buffer.from('<w:document>Playwright</w:document>'), data = zlib.deflateRawSync(xml), name = Buffer.from('word/document.xml');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(xml.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(xml.length, 24); central.writeUInt16LE(name.length, 28);
  const start = local.length + name.length + data.length, end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(start, 16);
  assert.match(String(docxXml(Buffer.concat([local, name, data, central, name, end]))), /Playwright/);
  assert.throws(() => docxXml(Buffer.from('not a word file')));
});
