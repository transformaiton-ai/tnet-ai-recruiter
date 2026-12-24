# Decisions

Read this file at the start of every milestone. A choice written here wins over the default in SPEC.md section 2.

## Chosen by Royal

| Date | Choice |
|---|---|
| 2026-12-23 | **D4, stricter than the spec:** LinkedIn and Indeed stay off for **searching as well as applying** until the user reads and accepts the warning. Accepting only unlocks the switches; both still start off. The database itself refuses to switch them on before that. |
| 2026-12-23 | GitHub work for this project uses the `transformaiton-ai` account. |

## Built on the spec's default, still open to change

| Topic | What is built |
|---|---|
| Name | TNet AI Recruiter, `tnet-ai-recruiter`. Royal has used this name but has not formally picked from the list in the spec. |
| D1 | A new project. Jobs Finder is untouched. |
| D2, D3, D5 to D12 | The spec's safe defaults. Nothing in M0 applies, sends or records anything. |
| Effort | Starts at Max. Two exceptions: Test my plan runs at Low, and Ask Alo uses Medium when the setting is Extra high or Max, so an answer takes seconds. |

## Where M0 differs from the spec, and why

- **Baby Proof 2.1.1 is the base, not 2.0.0.** It is the newest version and its updater is safer.
- **There is no `release.json`.** Baby Proof's updater doesn't use one. It checks every downloaded file against the hashes Git keeps for one exact commit, which gives the same protection with nothing to maintain.
- **An unpublished project counts as "up to date".** GitHub answers "not found" until the first release, and the copied updater showed that as an error.
- **Three starter boards were removed:** Plaid, Speechmatics and Safari AI. Their public job lists answered "not found" on 2026-12-23. 35 remain.
- **Uninstalling keeps the user's data.** The copied uninstaller deleted the whole TNet folder when the last tool was removed, which would have taken the saved data with it.

## Proposed for later milestones, needs Royal's yes

1. **How the browser agent reports back (M5, M6).** The spec gives the agent a command line limited to one script. I suggest a small set of fixed actions instead (a local tool server the app starts for the run), with no command line at all. A malicious job posting then has nothing to misuse.
2. **A second check on documents (M2).** The spec's truth guard is code that matches facts. I suggest adding a second AI pass that compares each sentence with the verified facts, because code alone misses a rewording that changes the meaning.

## Check 1: can Alo drive Chrome?

**What is known (2026-12-23, Claude Code 2.1.357, Windows 11):**

- `claude -p --chrome` starts unattended and loads 20 Chrome tools in about 5 seconds, with all command-line and file tools switched off.
- Which browser to use is chosen with two tools, `list_connected_browsers` and `select_browser`. There is no command-line option for it.
- Claude Code's documentation says Chrome runs in a visible window, and that Claude pauses at sign-in pages and CAPTCHAs. It says nothing about minimized windows.

**Window open:**

<!-- probe:chrome -->
**Last run of the check (2026-12-23): not finished, there is no Recruiter profile in Chrome yet**

- The unattended run started, saw the Chrome tools and found a connected browser: the personal profile.
- Nothing was opened in it. The check only runs in a Recruiter profile, which is step 1 under Settings > Connections.
<!-- /probe:chrome -->

**Window minimized:**

<!-- probe:chrome-minimized -->
Not run yet.
<!-- /probe:chrome-minimized -->

## Check 2: can Alo read mail and calendar?

**What is known:**

- Connectors from claude.ai do reach an unattended run, but by default the run starts before they have connected and sees none of them. Setting `MCP_CONNECTION_NONBLOCKING=0` makes it wait, about 6 seconds. The app does this.
- One connector tool (Claude Academy, a harmless search) was called successfully this way.

<!-- probe:mail -->
**Last run of the check (2026-12-23): mail and calendar are not both connected**

- Mail tools an unattended run can use: none
- Calendar tools: none
<!-- /probe:mail -->

## Check 3: what can Codex do?

**What is known (codex-cli 0.180.0, signed in with ChatGPT):** its features `browser_use`, `computer_use` and `apps` are listed as stable and on, and its Chrome extension helper is registered on this computer.

<!-- probe:codex -->
**Last run of the check (2026-12-23): Codex answered**

- Browser tools: mcp__cua_repl.js
- Mail tools: mcp__codex_apps__gmail, mcp__codex_apps__microsoft_outlook_email
- Calendar tools: mcp__codex_apps__google_calendar, mcp__codex_apps__microsoft_outlook_calendar
- These are the names Codex reports. None of them was used.
<!-- /probe:codex -->

**What it means:** Codex may be able to do the browser and mail work too, which the spec left open (D10). That needs a real trial in M5 before anything is built on it. Until then, browser features need the Claude plan.
