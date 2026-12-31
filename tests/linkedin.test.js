// The LinkedIn helper, the photo, and the daily hunt.
const test = require('node:test');
const assert = require('node:assert/strict');
const li = require('../app/boards/linkedin');
const photo = require('../app/profile/photo');
const { huntDue } = require('../app/scheduler');
const { tempStore } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');

const PAGE = ['@url https://www.linkedin.com/in/sam-rivera-88213377/', '@name Sam Rivera', '@photo no', 'Sam Rivera', 'He/Him', 'QA at Brightpay', 'Irvine, California, United States', '·', 'Contact info', '212 connections', 'Open to', 'Add profile section', 'Analytics', 'Private to you', '34 profile views', 'About', 'I test software.', '…see more', 'Activity', '1,204 followers', 'Sam liked a post', 'Experience',
  'QA Automation Lead', 'Brightpay · Full-time', 'Mar 2021 - Present · 5 yrs 10 mos', 'Irvine, California', 'Responsible for testing.', 'Carewell Health', 'Full-time · 5 yrs 2 mos', 'Senior QA Engineer', 'Jun 2019 - Feb 2021 · 1 yr 9 mos', 'Cut 300 old tests to 90 in five months.', 'QA Engineer', 'Jan 2016 - Jun 2019 · 3 yrs 6 mos', 'Show all 4 experiences', 'Education', 'Cal State Fullerton', 'Skills', 'Selenium', '3 endorsements', 'Testing', 'QA Automation Lead at Brightpay', 'Show all 9 skills', 'People you may know', 'Somebody Else'].join('\n');

test('a LinkedIn page is taken apart the way a person reads it', () => {
  const v = li.split(PAGE), of = t => v.sections.find(s => s.title === t)?.lines; assert.equal(v.name, 'Sam Rivera'); assert.equal(v.headline, 'QA at Brightpay'); assert.equal(v.place, 'Irvine, California, United States'); assert.deepEqual(v.sections.map(s => s.title), ['About', 'Experience', 'Education', 'Skills']); assert.deepEqual(of('About'), ['I test software.']);
  assert.deepEqual(li.jobsOf(of('Experience')).map(j => [j.title, j.company, j.text.join(' ')]), [['QA Automation Lead', 'Brightpay', 'Responsible for testing.'], ['Senior QA Engineer', 'Carewell Health', 'Cut 300 old tests to 90 in five months.'], ['QA Engineer', 'Carewell Health', '']]);
  assert.deepEqual(li.skillsOf(of('Skills')), ['Selenium', 'Testing']);
  assert.equal(li.address('linkedin.com/in/sam-rivera/?x=1'), 'https://www.linkedin.com/in/sam-rivera'); assert.equal(li.address('sam-rivera'), 'https://www.linkedin.com/in/sam-rivera'); assert.throws(() => li.address('https://example.com/sam'), /address of a LinkedIn page/);
});

test('the page is also understood when LinkedIn draws it a little differently', () => {
  const v = li.split(['@marks ', '@url https://www.linkedin.com/in/x/', '@name ', '@photo yes', 'Royal Example', 'They/Them', 'Founder | Builder', 'Irvine, California, United States · Contact info', '500+ connections', 'Open to', 'Enhance profile', 'Resources', 'Suggested for you', 'Private to you', 'Show all 6', 'Activity', 'A post', '… more', 'About', 'I build things.'].join('\n'), 'Someone Else');
  assert.deepEqual([v.name, v.headline, v.place], ['Royal Example', 'Founder | Builder', 'Irvine, California, United States']); assert.deepEqual(v.sections, [{ title: 'About', lines: ['I build things.'] }]);
});
test('jobs that LinkedIn loads late are read from their own page', async t => {
  const store = tempStore(t); samProfile(store); const h = tab(), whole = h.call, bare = PAGE.replace(/\nExperience\n[^]*?(?=\nEducation)/, ''); assert.ok(!/Brightpay · /.test(bare)); h.call = async (n, ...a) => (n === 'member' ? (/details\/experience/.test(h.did.at(-1)) ? PAGE.slice(PAGE.indexOf('Experience\n'), PAGE.indexOf('\nEducation')) : bare) : whole(n, ...a));
  await li.scan({ store, fast: true, practice: true, dir: store.dir, linkedinPage: () => 'http://127.0.0.1:1/in/me/', siteWindow: async () => h }); assert.deepEqual(li.view(store).page.view.jobs.map(j => j.company), ['Brightpay', 'Carewell Health', 'Carewell Health']);
});

const tip = (part, text, refs, more = {}) => ({ part, title: '', company: '', current: 'QA', sentences: text.map(x => ({ text: x, refs })), why: 'Recruiters search for it.', ...more });
const refOf = (prompt, re) => prompt.split('\n').find(l => re.test(l) && /\[\w+\]/.test(l)).match(/\[(\w+)\]/)[1];
test('LinkedIn suggestions say only confirmed things, and LinkedIn stays closed until the warning is accepted', async t => {
  const store = tempStore(t); samProfile(store); let prompt = '', opened = 0;
  const brain = fakeBrain({ linkedin: o => { prompt = o.prompt; const id = refOf(o.prompt, /850/); return { tips: [tip('headline', ['QA Automation Lead, 850 tests on every pull request'], [id]), tip('headline', ['QA Lead at Google'], [id]), tip('about', ['I built a Playwright suite of 850 tests that runs on every pull request.', 'I led 90 engineers at Google.'], [id]), tip('skills', ['Playwright', 'Brain surgery'], [])] }; } });
  const ctx = { store, brain, siteWindow: async () => { opened++; throw new Error('must not open'); } };
  await assert.rejects(li.scan(ctx), /warning/); await assert.rejects(li.suggest(ctx), /paste its text/); assert.throws(() => li.paste(ctx, 'QA'), /too little/); li.paste(ctx, PAGE.replace(/^@.*\n/gm, '')); assert.equal(li.view(store).page.view.headline, 'QA at Brightpay');
  await li.suggest(ctx); const { tips } = li.view(store); assert.deepEqual(tips.map(x => x.part), ['headline', 'about', 'skills']); assert.deepEqual(tips.map(x => x.current), ['QA at Brightpay', 'I test software.', 'Selenium, Testing']); assert.ok(!tips.some(x => /90|Google|surgery/.test(x.better))); assert.ok(!/92618/.test(prompt), 'no zip code');
  assert.throws(() => li.approve(store, tips[1].id, 'I led 90 engineers.'), /profile/); assert.throws(() => li.approve(store, tips[2].id, 'Playwright, Brain surgery'), /not in your profile/); li.approve(store, tips[0].id); assert.equal(li.view(store).tips[0].state, 'approved'); await assert.rejects(li.save(ctx), /warning/); assert.equal(opened, 0); li.drop(store, tips[2].id); assert.equal(li.view(store).tips.length, 2);
});
// A pretend tab: it holds the page's words and takes a text only through an open box.
function tab(over = {}) {
  const page = { about: 'I test software.' }, h = { alive: true, did: [], shown: '', open: async u => { h.did.push('open ' + u); }, settle: async () => {}, shot: async () => Buffer.from('x'), tell: () => {}, show: async w => { h.shown = w; }, close: () => { h.alive = false; h.did.push('close'); } };
  h.call = async (name, ...a) => { if (name === 'member') return (over.out ? '@marks out\n' : '@marks \n') + PAGE.replace('I test software.', page.about); if (name === 'tap') { h.did.push('tap ' + a[1]); return over.tap || 'open'; } if (name === 'put') { h.did.push('put ' + a[1]); if (over.put) return over.put; if (!over.lost) page.about = a[2]; return { at: 'closed' }; } return true; }; return h;
}
test('an approved text goes on the page once, is checked there, and trouble is told instead of hidden', async t => {
  const store = tempStore(t); samProfile(store); const brain = fakeBrain({ linkedin: o => ({ tips: [tip('about', ['I built a Playwright suite of 850 tests that runs on every pull request.'], [refOf(o.prompt, /850/)])] }) }); let h;
  const told = [], ctx = { store, brain, fast: true, practice: true, dir: store.dir, linkedinPage: () => 'http://127.0.0.1:1/in/me/', siteWindow: async () => h, siteDone: () => { told.push('left open'); }, notify: (k, x) => told.push(k + ': ' + x.text), siteStop: () => told.push('stopped') };
  h = tab(); await li.scan(ctx); assert.ok(!h.alive, 'the tab is closed after reading'); await li.suggest(ctx); const id = li.view(store).tips[0].id;
  h = tab(); assert.deepEqual(await li.save(ctx), { good: 0, bad: 0 }); assert.deepEqual(h.did, [], 'nothing is touched before the yes'); li.approve(store, id);
  for (const [over, why] of [[{ put: { at: 'no_box' } }, /could not find the box/], [{ put: { at: 'refused', said: 'Too long' } }, /LinkedIn said: “Too long”/], [{ lost: true }, /don’t see the new text/]]) { h = tab(over); assert.deepEqual(await li.save(ctx, id), { good: 0, bad: 1 }); const x = li.view(store).tips[0]; assert.match(x.problem, why); assert.equal(x.state, 'approved'); assert.ok(h.alive && h.shown, 'the page stays open for the user'); }
  assert.equal(told.filter(x => x.startsWith('linkedin:')).length, 3); h = tab({ out: true }); await li.save(ctx, id); assert.match(li.view(store).tips[0].problem, /not signed in/); assert.ok(!h.did.some(x => /^(tap|put)/.test(x)));
  h = tab(); assert.deepEqual(await li.save(ctx, id), { good: 1, bad: 0 }); const v = li.view(store); assert.equal(v.tips[0].state, 'saved'); assert.equal(v.tips[0].problem, null); assert.match(v.page.view.sections[0].lines[0], /850 tests/); assert.ok(!h.alive); assert.equal(h.did.filter(x => x === 'put about').length, 1); assert.deepEqual(await li.save(ctx), { good: 0, bad: 0 });
});
test('the page score counts what recruiters look for', t => {
  const store = tempStore(t); samProfile(store); const s = li.score(store, li.split(PAGE)); assert.equal(s.parts.reduce((n, p) => n + p.of, 0), 100); assert.ok(s.score > 10 && s.score < 60, String(s.score)); const of = id => s.parts.find(p => p.id === id); assert.equal(of('photo').got, 0); assert.equal(of('address').got, 0); assert.match(of('jobs').fix, /Brightpay/);
});
test('a photo from a phone is turned upright', () => {
  const px = Buffer.from([1, 2, 3, 4, 5, 6].flatMap(n => [n, n, n, 255])), row = r => [...Array(r.w * r.h)].map((_, i) => r.px[i * 4]); // 3 wide, 2 high
  assert.deepEqual(row(photo.turn(px, 3, 2, 6)), [4, 1, 5, 2, 6, 3]); assert.deepEqual(row(photo.turn(px, 3, 2, 8)), [3, 6, 2, 5, 1, 4]); assert.deepEqual(row(photo.turn(px, 3, 2, 3)), [6, 5, 4, 3, 2, 1]);
  const exif = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 34]), Buffer.from('Exif\0\0II*\0', 'latin1'), Buffer.from([8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]), Buffer.from([0xff, 0xda, 0, 0, 0, 0])]); assert.equal(photo.turned(exif), 6); assert.equal(photo.turned(Buffer.from('not a picture')), 1); assert.equal(photo.turned(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 9, 69, 120])), 1);
});
test('new jobs are looked for once every morning', () => {
  const at = (d, h) => new Date(2026, 11, d, h); assert.equal(huntDue('', 24, at(24, 9)), true); assert.equal(huntDue(at(24, 20).toISOString(), 24, at(25, 7)), true, 'also when the last one was late in the evening'); assert.equal(huntDue(at(25, 7).toISOString(), 24, at(25, 20)), false); assert.equal(huntDue(at(25, 7).toISOString(), 3, at(25, 9)), false); assert.equal(huntDue(at(25, 7).toISOString(), 3, at(25, 11)), true);
});
