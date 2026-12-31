// Draws every resume design as a real PDF, reads it back the way screening software does, and makes one
// picture of all of them. Uses no plan and no network.
//   <runtime>/electron.exe scripts/design-check.cjs <empty folder>
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), path = require('node:path');
const D = require('../app/resume/designs'), L = require('../app/resume/layout'), { docx } = require('../app/resume/docx'), { parseCheck } = require('../app/resume/parse-check'), { pdf } = require('../app/windows');
const out = path.resolve(process.argv[2] || ''); if (!process.argv[2]) { console.error('Give an empty folder.'); process.exit(2); } fs.mkdirSync(out, { recursive: true }); app.setPath('userData', path.join(out, 'data')); app.on('window-all-closed', () => {});

const job = (title, right, company, lines) => [{ t: 'role', text: title, right }, { t: 'company', text: company }, ...lines.map((text, i) => ({ t: 'bullet', text, at: 'x' + i }))];
const blocks = [{ t: 'name', text: 'Sam Rivera' }, { t: 'headline', text: 'QA Automation Lead' }, { t: 'contact', text: 'Irvine, CA | (949) 555-0142 | sam.rivera@example.com | linkedin.com/in/sam-rivera-example' }, { t: 'heading', text: 'Summary' }, { t: 'para', text: 'QA automation lead with 9 years of experience in payments and healthcare software. Built a Playwright suite of 850 tests that runs on every pull request and cut the release check from 3 days to 4 hours.' },
  { t: 'heading', text: 'Skills' }, { t: 'skills', label: 'Test automation', text: 'Playwright, Selenium, Postman, JUnit' }, { t: 'skills', label: 'Languages', text: 'TypeScript, JavaScript, Python, SQL' }, { t: 'skills', label: 'Delivery', text: 'GitHub Actions, Docker, Jira' }, { t: 'heading', text: 'Experience' },
  ...job('QA Automation Lead', 'Mar 2021 to Present', 'Brightpay, Irvine, CA', ['Built a Playwright suite of 850 tests that runs on every pull request', 'Led a team of 4 automation engineers testing a payments API used by 1,200 merchants', 'Cut the release check from 3 days to 4 hours by running tests side by side', 'Set up nightly checks of 60 reports with SQL and Python']), ...job('Senior QA Engineer', 'Jun 2017 to Feb 2021', 'Carewell Health, Santa Ana, CA', ['Trained 6 manual testers to write automated tests', 'Moved 300 old Selenium tests to a faster setup in 5 months', 'Found 40 billing errors before the 2019 release']), ...job('QA Analyst', 'Jan 2015 to May 2017', 'Northgate Bank, Los Angeles, CA', ['Tested the online banking pages of 12 branches', 'Wrote 200 test cases that the team still uses']),
  { t: 'heading', text: 'Education' }, { t: 'para', text: 'BS Computer Science, Cal State Fullerton, 2014' }, { t: 'heading', text: 'Certifications' }, { t: 'para', text: 'ISTQB Certified Tester' }, { t: 'heading', text: 'Languages' }, { t: 'para', text: 'English; Spanish' }];
app.whenReady().then(async () => {
  const bad = [], keys = Object.keys(D.DESIGNS);
  for (const k of keys) {
    const file = path.join(out, k + '.pdf'); fs.writeFileSync(file, await pdf(L.html(blocks, k))); const order = D.inOrder(blocks, k), a = await parseCheck(fs.readFileSync(file), file, order), b = await parseCheck(docx(blocks, k), 'x.docx', order), two = !!D.get(k).side;
    console.log(k.padEnd(11), 'PDF', String(a.score).padStart(3), 'Word', b.score, 'pages', a.pages, two ? '(two columns)' : '', a.fixes.join(' ').slice(0, 160)); if (b.score < 100 || (!two && a.score < 100) || a.pages > 2) bad.push(k);
  }
  const body = keys.map(k => { const h = L.html(blocks, k), inner = h.slice(h.indexOf('<body>') + 6, h.indexOf('</body>')); return `<figure><div class="sheet">${inner}</div><figcaption>${D.get(k).label}</figcaption></figure>`; }).join(''), css = keys.map(D.css).join('\n');
  fs.writeFileSync(path.join(out, 'all.html'), `<!doctype html><meta charset="utf-8"><style>${css} body{margin:14px;background:#cfd8df;display:grid;grid-template-columns:repeat(4,294px);gap:14px;font:16px sans-serif}figure{margin:0}.sheet{width:816px;height:1056px;zoom:.36;overflow:hidden;background:#fff}</style>${body}`);
  const win = new BrowserWindow({ show: false, width: 1760, height: 1180, webPreferences: { offscreen: true } }); await win.loadFile(path.join(out, 'all.html')); const rows = Math.ceil(keys.length / 4);
  for (let i = 0; i < Math.ceil(rows / 2); i++) { await win.webContents.executeJavaScript(`window.scrollTo(0, ${i * 2 * (380 + 32)})`); await new Promise(r => setTimeout(r, 500)); fs.writeFileSync(path.join(out, `all-${i + 1}.png`), (await win.webContents.capturePage()).toPNG()); }
  console.log(bad.length ? 'PROBLEMS: ' + bad.join(', ') : 'ALL GOOD'); app.exit(bad.length ? 1 : 0);
}).catch(e => { console.error(e); app.exit(1); });
