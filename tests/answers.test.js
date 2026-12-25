const test = require('node:test');
const assert = require('node:assert/strict');
const qa = require('../app/qa/library');
const { secrets } = require('../app/text');
const { tempStore } = require('./helpers');
const { fakeBrain, samProfile } = require('./fake');

test('sensitive questions are recognised in many wordings', () => {
  const is = (cls, list) => list.forEach(q => assert.equal(qa.classify(q), cls, q));
  is('never_auto', ['Social Security Number', 'Have you ever been convicted of a felony?', 'Date of birth', 'Any arrests in the last 7 years?', 'Passport number']);
  is('eeo', ['Gender', 'What is your race or ethnicity?', 'Are you a protected veteran?', 'Do you have a disability?', 'Preferred pronouns']);
  is('attestation', ['Are you legally authorized to work in the United States?', 'Will you require visa sponsorship?', 'I certify that the information is true', 'I agree to the terms and conditions', 'Do you consent to a background check?', 'Type your name as your electronic signature', 'Are you a US citizen?']);
  is('normal', ['Years of experience with Playwright', 'Desired salary', 'Why do you want to work here?', 'Describe a hard bug you found']);
  assert.equal(qa.classify('Yes', 'I certify that everything above is true'), 'attestation');
});

test('the same question in other words is answered once, and look-alikes are never mixed up', async t => {
  const s = tempStore(t); samProfile(s); let judged = 0;
  const brain = fakeBrain({ answer_match: () => { judged++; return { match: 1, sure: true }; } });
  qa.save(s, { canonical: 'Do you have experience leading a remote team?', answer: 'Yes', answer_type: 'yesno' });
  assert.equal((await qa.resolve(s, brain, { label: 'Do you have experience leading a remote team? *' })).value, 'Yes'); assert.equal(judged, 0);
  assert.equal((await qa.resolve(s, brain, { label: 'Have you led a team that works remotely?' })).value, 'Yes'); assert.equal(judged, 1);
  assert.equal((await qa.resolve(s, brain, { label: 'Have you led a team that works remotely?' })).value, 'Yes'); assert.equal(judged, 1, 'remembered as a variant');
  qa.save(s, { canonical: 'How many years of experience do you have with Java?', answer: '5', answer_type: 'number' });
  assert.equal((await qa.resolve(s, null, { label: 'How many years of experience do you have with JavaScript?' })).status, 'ask');
});

test('years and contact details come from confirmed facts; unknown skills are asked', async t => {
  const s = tempStore(t); samProfile(s);
  const v = async label => { const r = await qa.resolve(s, null, { label }); return r.value ?? r.status; };
  assert.equal(await v('Years of experience with Playwright'), '4'); assert.equal(await v('How many years of experience do you have with SQL?'), '9'); assert.equal(await v('Email address'), 'sam.rivera@example.com'); assert.equal(await v('First name'), 'Sam'); assert.equal(await v('Full name'), 'Sam Rivera');
  assert.equal(await v('Years of experience with Kafka'), 'ask'); assert.equal(await v('What is your desired annual salary?'), '165000');
});

test('sensitive questions always wait for the user, even when an answer is saved', async t => {
  const s = tempStore(t); samProfile(s);
  const r = await qa.resolve(s, null, { label: 'Are you legally authorized to work in this country?' }); assert.equal(r.status, 'user_only'); assert.equal(r.suggestion, 'Yes');
  qa.save(s, { canonical: 'Gender', answer: 'Decline to answer' }); assert.equal((await qa.resolve(s, null, { label: 'Gender' })).status, 'user_only');
  assert.equal((await qa.resolve(s, null, { label: 'Social Security Number' })).status, 'user_only');
  assert.throws(() => qa.save(s, { canonical: 'Social Security Number', answer: '1' }), /not saved/); assert.throws(() => qa.save(s, { canonical: 'Anything else?', answer: 'my ssn is 123-45-6789' }), /never stores/);
});

test('an answer can belong to one kind of job, and the library can be moved', async t => {
  const s = tempStore(t), other = tempStore(t);
  qa.save(s, { canonical: 'Desired pay', answer: '165000' }); qa.save(s, { canonical: 'Desired pay', answer: '80 an hour', context: { employment_type: 'contract' } });
  assert.equal((await qa.resolve(s, null, { label: 'Desired pay' }, { employment_type: 'contract' })).value, '80 an hour'); assert.equal((await qa.resolve(s, null, { label: 'Desired pay' }, { employment_type: 'full-time' })).value, '165000');
  assert.deepEqual(qa.importAll(other, qa.exportAll(s)), { added: 2, skipped: 0 }); assert.equal(qa.rows(other).length, 2); assert.throws(() => qa.importAll(other, '{}'), /not an answers file/);
});

test('secrets are spotted and ordinary numbers are not', () => {
  assert.ok(secrets('123-45-6789').length && secrets('4111 1111 1111 1111').length && secrets('password: hunter2').length);
  assert.deepEqual(secrets('Call (949) 555-0142. Cut 3 days to 4 hours for 1,200 merchants, 2019-2024.'), []);
});

test('agreements belong to the user, however they are worded on real forms', async t => {
  for (const q of ['Agreement to Arbitrate', 'Please read the arbitration agreement below', 'AI Policy for Application', 'Do you agree and confirm with the above mentioned terms (contract duration, hybrid way of working)?', 'Can you confirm that everything in this application is true and your own, including your answers?', 'I have read and accept the', 'I acknowledge that I have opened, read, and understood the Arbitration Agreement.'])
    assert.equal(qa.classify(q), 'attestation', q);
  for (const q of ['Are you willing to relocate?', 'What is your desired salary?', 'How many years of Playwright?', 'Have you previously worked at bunq?']) assert.notEqual(qa.classify(q), 'attestation', q);
  const s = tempStore(t); samProfile(s); const ask = async q => (await qa.resolve(s, fakeBrain({ answer_match: { match: 0, sure: false } }), { label: q, nearby: '' }, null));
  assert.equal((await ask('What is your full name?')).value, 'Sam Rivera'); assert.equal((await ask('Where are you currently located?')).value, 'Irvine, CA'); assert.match((await ask('What country do you currently live in?')).value, /United States/);
  for (const q of ['Emergency contact phone number', 'Email of the person who referred you', 'Your current manager’s name and email']) assert.notEqual((await ask(q)).from, 'profile', q);
});
