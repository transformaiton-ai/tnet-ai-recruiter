# M0 report: foundation and checks

Version 0.1.0, 2026-12-23, Windows 11. **Status: built and installed, waiting for Royal's test.** Two of the three connection checks need a step only Royal can do. M1 has not been started, and nothing was pushed or published.

## What was built

- **The app:** window, tray icon with Pause all and Quit, close-to-tray, one copy at a time, optional start with Windows (off).
- **Setup:** `install.ps1` and `install.sh` with the shared runtime, Desktop shortcut and the plan of the assistant that ran setup. Uninstall keeps the user's data.
- **Settings:** plan, model, effort (starts at Max), Test my plan, connection checks, data folder.
- **Ask Alo** on every screen, on the user's plan. It is told what this version can't do yet, and has short built-in answers when no plan is found.
- **Data:** one local database with the full schema from the spec, numbered upgrades, a copy before each upgrade and a daily backup kept for 14 days.
- **Plan meter:** every AI run is logged with its tokens and estimated cost.
- **Practice:** a pretend job board on this computer with six jobs, one of them a pretend scam, a one-page application and a sign-in page.
- **Job sites:** 22 in the list. LinkedIn and Indeed are locked for searching and applying until their warning is accepted. The database refuses too.
- **From Jobs Finder:** search of public company boards, paste-a-link lookup, and Word resume reading. They are in and tested, and get their screens in M1 and M4.
- **Updater:** UPDATE TO LATEST, from Baby Proof 2.1.1.

Screens for later milestones are in the menu, marked "soon".

## What was checked

| Check | Result |
|---|---|
| `npm test` | 43 of 43 pass |
| Installed with `install.ps1 -Ai claude` | Installed and open in 5 seconds, shortcut on the Desktop |
| Close the window, open it again from the shortcut | Stays running, same copy comes back |
| Every screen, tray menu, Pause all, Quit, update button (`scripts/ui-check.cjs`, a test copy) | All pass, no errors |
| Test my plan | Claude: claude-opus-5-6 in 2 seconds. ChatGPT: gpt-6.3-astra in 5 seconds |
| Search of the public company boards | 109 matches for "QA" from 35 boards in 2 seconds |

## The three connection checks

Full results are in [DECISIONS.md](../DECISIONS.md).

1. **Chrome: not finished.** Unattended runs start and see the Chrome tools. The only connected browser is Royal's personal profile, so no page was opened. The app refuses to use any browser until a Recruiter profile exists.
2. **Mail and calendar: not finished.** Connectors do reach unattended runs, but no Gmail or Google Calendar is connected to this Claude account.
3. **Codex: done.** It reports a browser tool, Gmail, Outlook and both calendars. None of them was tried.

## What could not be verified

- Alo opening, reading and clicking a real page in Chrome, with the window open or minimized, and what he does at a sign-in page. This is the biggest open question for M5 and M6.
- Reading 5 email subjects and tomorrow's events.
- macOS and Linux. `install.sh` was only checked for syntax errors.
- A real update from one version to the next, because nothing is published. The update steps are covered by tests with a pretend GitHub.
- Gemini, which is not installed here.

## Test steps for Royal

From the spec's acceptance tests:

1. In Claude Code, run `Setup` with the local repo path (not GitHub yet). The app opens; desktop shortcut exists; tray icon shows.
2. Settings > Test my plan says which plan and model answered.
3. Close the window: app stays in tray. Tray > Quit closes it.
4. Open `docs/DECISIONS.md` and read the three probe results.
5. UPDATE TO LATEST shows the current version (no release exists yet, so it says up to date).

To finish the two open checks:

6. **Chrome.** In Settings > Connections, press **Open Recruiter Chrome**. In that new window, add the Claude extension, sign in to it with the same Claude account, and name the profile "Recruiter". Back in the app, press **Find browsers**, pick the newest one and press **Run Chrome check**. Watch which window opens the practice page: it must be the Recruiter one. Minimize that window and run the check again.
7. **Mail and calendar.** Press **Open claude.ai connectors** and connect Gmail and Google Calendar. Back in the app, press **Look for connectors**, then **Read a sample**. It should show 5 subject lines and tomorrow's events. They are shown once and not saved.

The app shows and saves these results. `npm run probes` writes them into DECISIONS.md.
