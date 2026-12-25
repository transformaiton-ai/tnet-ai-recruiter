// Sam Rivera, a made-up QA lead: the practice profile when the user has not confirmed one of their own.
const P = require('../profile/profile');
const qa = require('../qa/library');

const RESUME = `Sam Rivera
QA Automation Lead
Irvine, CA | sam.rivera@example.com | (949) 555-0142 | linkedin.com/in/sam-rivera-example

SUMMARY
QA lead with 9 years in test automation for payments and healthcare.

EXPERIENCE
QA Automation Lead, Brightpay, Irvine, CA
Mar 2021 - Present
- Led a team of 4 automation engineers testing a payments API used by 1,200 merchants
- Built the Playwright regression suite, 850 tests, and cut the release check from 3 days to 4 hours
- Set up the GitHub Actions pipeline that runs every test on each pull request

Senior QA Engineer, Carewell Health, Santa Ana, CA
Jun 2017 - Feb 2021
- Automated the patient portal tests with Selenium and Java
- Found 60 percent more defects before release by adding API tests in Postman
- Trained 6 manual testers to write automated tests

QA Analyst, Northgate Bank, Los Angeles, CA
Jan 2015 - May 2017
- Tested COBOL batch jobs on the mainframe for the loan system
- Wrote SQL checks for 40 nightly reports

SKILLS
Playwright, Selenium, TypeScript, Java, SQL, Postman, GitHub Actions, API testing, JIRA

EDUCATION
BS Computer Science, Cal State Fullerton, 2014

CERTIFICATIONS
ISTQB Certified Tester`;

function seedProfile(store) {
  P.saveContact(store, { first_name: 'Sam', last_name: 'Rivera', email: 'sam.rivera@example.com', phone: '(949) 555-0142', city: 'Irvine', region: 'CA', country: 'United States', linkedin_url: 'https://www.linkedin.com/in/sam-rivera-example', headline: 'QA Automation Lead', years_experience: 9 }, { confirmed: true });
  const f = (kind, label, x = {}, ref = null) => P.addFact(store, { kind, label, ...x }, { source: 'resume', ref, verified: 1 }).id;
  const jobs = [
    [{ employer: 'Brightpay', title: 'QA Automation Lead', start: 'Mar 2021', end: 'Present', location: 'Irvine, CA' }, ['Led a team of 4 automation engineers testing a payments API used by 1,200 merchants', 'Built the Playwright regression suite, 850 tests, and cut the release check from 3 days to 4 hours', 'Set up the GitHub Actions pipeline that runs every test on each pull request']],
    [{ employer: 'Carewell Health', title: 'Senior QA Engineer', start: 'Jun 2017', end: 'Feb 2021', location: 'Santa Ana, CA' }, ['Automated the patient portal tests with Selenium and Java', 'Found 60 percent more defects before release by adding API tests in Postman', 'Trained 6 manual testers to write automated tests']],
    [{ employer: 'Northgate Bank', title: 'QA Analyst', start: 'Jan 2015', end: 'May 2017', location: 'Los Angeles, CA' }, ['Tested COBOL batch jobs on the mainframe for the loan system', 'Wrote SQL checks for 40 nightly reports']],
  ].map(([e, bullets]) => { const id = P.saveExperience(store, e); bullets.forEach(b => f('achievement', b, {}, id)); return id; });
  for (const [s, years, level] of [['Playwright', 4, 'built with it'], ['Selenium', 6, 'built with it'], ['TypeScript', 4, 'used it'], ['Java', 5, 'used it'], ['SQL', 9, 'used it'], ['Postman', 6, 'used it'], ['GitHub Actions', 4, 'built with it'], ['API testing', 8, 'led'], ['JIRA', 9, 'used it']]) f('skill', s, { years, level });
  f('degree', 'BS Computer Science', { detail: 'Cal State Fullerton, 2014' }); f('cert', 'ISTQB Certified Tester');
  P.saveStory(store, { experience_id: jobs[0], title: 'Release check from 3 days to 4 hours', situation: 'Brightpay released every two weeks and manual checks took 3 days', task: 'Make releases faster without missing defects', action: 'Built a Playwright suite of 850 tests and ran it on GitHub Actions', result: 'The release check dropped to 4 hours', metrics: '3 days to 4 hours, 850 tests', skills: 'Playwright, GitHub Actions' }, { verified: 1 });
  P.saveStory(store, { experience_id: jobs[1], title: 'Taught manual testers to automate', situation: 'Carewell had 6 manual testers and one automation engineer', task: 'Get the whole team writing automated tests', action: 'Ran weekly pairing sessions with Selenium and Java', result: 'All 6 testers were adding automated tests within a year', metrics: '6 testers', skills: 'Selenium, Java' }, { verified: 1 });
  for (const [k, v] of Object.entries({ dream_role: 'QA Automation Lead', next_step: 'More responsibility; Better hours', industries: 'Healthcare; Finance and insurance', company_size: 'No preference', deal_breakers: 'Night shifts; Commission-only pay', work_style: 'Both', zip: '92618', miles: '50 miles', salary_floor: '130000', salary_target: '165000', contract: 'Yes, W2 only', hourly_floor: '65', relocate: 'No', travel_pct: '10', notice: 'Two weeks', work_authorization: 'Yes', sponsorship: 'No' })) P.setPref(store, k, v);
  for (const [canonical, answer, answer_type] of [['What is your desired annual salary?', '165000', 'number'], ['Are you willing to relocate?', 'No', 'yesno'], ['When can you start?', 'Two weeks', 'text'], ['Are you legally authorized to work in this country?', 'Yes', 'yesno'], ['Will you now or in the future require visa sponsorship?', 'No', 'yesno']]) qa.save(store, { canonical, answer, answer_type });
}
module.exports = { RESUME, seedProfile };
