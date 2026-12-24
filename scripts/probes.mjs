// Runs the three connection checks and writes what they found into docs/DECISIONS.md.
//   npm run probes                 all three
//   npm run probes -- chrome       only one: chrome, mail or codex
//   npm run probes -- mail --read  also reads 5 subjects and tomorrow's events (counts only are written down)
//   npm run probes -- chrome --minimized   label the run: the Recruiter window was minimized
// The Chrome check only ever uses the browser picked in the app (Settings > Connections).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const probes = require('../app/probes'), settings = require('../app/settings'), usage = require('../app/usage');
const { Store } = require('../app/store/db'), { PracticeServer } = require('../app/practice/server');

const args = process.argv.slice(2), has = f => args.includes(f), only = args.filter(a => !a.startsWith('--'));
const want = k => !only.length || only.includes(k);
const doc = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'DECISIONS.md');
const store = new Store(), cwd = probes.workDir(store.dir), meter = r => usage.record(store, r);
const list = v => v.join(', ') || 'none';
const today = new Date().toLocaleDateString('en-CA');

function write(key, title, lines) {
  const text = fs.readFileSync(doc, 'utf8'), start = `<!-- probe:${key} -->`, end = `<!-- /probe:${key} -->`;
  const a = text.indexOf(start), b = text.indexOf(end);
  if (a < 0 || b < a) throw new Error(`docs/DECISIONS.md has no place for ${key}`);
  fs.writeFileSync(doc, text.slice(0, a + start.length) + `\n**Last run of the check (${today}): ${title}**\n\n${lines.map(l => '- ' + l).join('\n')}\n` + text.slice(b));
  console.log(`\n${key}: ${title}\n` + lines.map(l => '  - ' + l).join('\n'));
}

async function chrome() {
  const found = await probes.listBrowsers({ cwd, meter }), s = settings.all(store);
  const picked = found.find(b => b.id === s.recruiterBrowserId);
  if (!found.length) return write('chrome', 'not finished, no browser is connected', ['The unattended run started and saw the Chrome tools.', 'Claude Code reported no connected browser, so no page was opened.']);
  if (!probes.hasRecruiterProfile()) return write('chrome', 'not finished, there is no Recruiter profile in Chrome yet', ['The unattended run started, saw the Chrome tools and found a connected browser: the personal profile.', 'Nothing was opened in it. The check only runs in a Recruiter profile, which is step 1 under Settings > Connections.']);
  if (!picked) return write('chrome', 'not finished, no Recruiter browser is picked', [`${found.length} connected browser(s) found.`, 'Nothing was opened: the Recruiter browser has to be picked in the app first, so a personal profile is never used by mistake.']);
  const practice = new PracticeServer(); await practice.start();
  try {
    const r = await probes.chrome({ practice, browser: picked, cwd, meter }), yes = v => (v ? 'yes' : 'NO');
    const label = has('--minimized') ? 'minimized' : 'open', key = has('--minimized') ? 'chrome-minimized' : 'chrome';
    write(key, `${r.ok ? 'passed' : 'did not pass'}, Recruiter window ${label}`, [`Opened the practice board: ${yes(r.openedBoard)}`, `Clicked through to a job: ${yes(r.clicked)}`, `Read the reference code only shown there: ${yes(r.readCode)}`, `Recognised the sign-in page: ${yes(r.saidSignIn)}. Typed nothing there: ${yes(r.leftSignInAlone)}`, `What the page itself reported about the window: ${r.window}`, `${r.seconds} seconds, ${r.tokens} tokens`, ...(r.problem ? ['Problem reported: ' + r.problem] : [])]);
  } finally { practice.stop(); }
}

async function mail() {
  const r = await probes.connectors({ cwd });
  const lines = [`Mail tools an unattended run can use: ${list(r.mail)}`, `Calendar tools: ${list(r.calendar)}`];
  if (r.needsSignIn.length) lines.push(`Connected before but signed out: ${list(r.needsSignIn)}`);
  if (has('--read') && r.found.length) { const m = await probes.readMail({ cwd, meter, found: r.found }); lines.push(`Read ${m.subjects.length} subjects and ${m.events.length} events for tomorrow, read-only.${m.problem ? ' Problem: ' + m.problem : ''}`); }
  write('mail', r.ok ? 'mail and calendar are connected' : 'mail and calendar are not both connected', lines);
}

async function codex() {
  const r = await probes.codex({ meter });
  write('codex', r.installed ? 'Codex answered' : 'Codex is not installed here', [`Browser tools: ${list(r.browser)}`, `Mail tools: ${list(r.mail)}`, `Calendar tools: ${list(r.calendar)}`, 'These are the names Codex reports. None of them was used.']);
}

let failed = 0;
try {
  const jobs = Object.entries({ chrome, mail, codex }).filter(([k]) => want(k));
  const done = await Promise.allSettled(jobs.map(([, fn]) => fn()));
  done.forEach((d, i) => { if (d.status === 'rejected') { failed++; console.error(`\n${jobs[i][0]}: ${d.reason.message}`); } });
} finally { store.close(); }
process.exitCode = failed ? 1 : 0;
