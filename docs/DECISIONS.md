# Decisions

Read this file before every change. A choice written here wins over the default in SPEC.md section 2.

## Chosen by Royal

| Date | Choice |
|---|---|
| 2026-12-23 | **D4, stricter than the spec:** LinkedIn and Indeed stay off for **searching as well as applying** until the user reads and accepts the warning. Accepting only unlocks the switches; both still start off. |
| 2026-12-23 | GitHub work for this project uses the `transformaiton-ai` account. |
| 2026-12-23 | M0 passed. Milestones 1 to 12 are built in one go, so the whole app can be tried before suggestions. |
| 2026-12-24 | **Alo applies in the user's own Chrome**, through the Claude extension and the user's Claude plan, because that is where the user is signed in. This replaces the spec's point on browsers and our own window, which stays as the second choice. |
| 2026-12-24 | **The day starts with a list:** the best jobs, as many as the plan allows. The user takes out what they don't like, the next best moves up, and one yes sends them all. That yes counts as pressing Submit for each of them. |
| 2026-12-24 | **Do not disturb:** Alo works through the whole list and asks every open question at the end, one after the other. Each answer is remembered. |
| 2026-12-24 | **Plans:** 10 applications a day are free, Pro is 20 for $4.99 a month, VIP is 40 for $9.99 a month. Pro and VIP are switched on with a code. |
| 2026-12-25 | **The three plans are Free (10 a day), PRO (20) and HIRED (40).** HIRED is the new name of VIP; the prices stay. |
| 2026-12-25 | **New plans, in place of all earlier ones:** Alo applies to 5 jobs a day for free, 10 for $9.99 a month (PRO), 20 for $19.99 (HIRED), without a limit for $49 (UNLIMITED). When the number is used, the user waits 24 hours or goes to the shop on transformaiton.net, pays, and pastes the code they get. |
| 2026-12-25 | **Only applying by himself and the live teleprompter depend on the plan.** Searching, search criteria, favorites, resumes, replies and interview prep are always on. |
| 2026-12-25 | **Replies:** the user confirms a text for each kind of email, starts with drafts, and can let Alo send by himself. |
| 2026-12-25 | **No open-source license.** All rights reserved. The credits for parts made by others stay. |
| 2026-12-25 | The look: baby blue, white, round buttons, in the style of Apple's website. |
| 2026-12-24 | After a resume is read, the user confirms the page part by part. The career interview and the career routes open only after that. "What you want" has answers to choose from, no free text. |
| 2026-12-24 | "Optimize my resume for each job" is a switch, on at first. The user can add a photo, and Alo can improve the user's LinkedIn page. |
| 2026-12-24 | **"Tick I certify this is true for me"** is a switch, off at first. It covers statements that the user's information is true, and nothing else. This softens D6 of the spec for that one kind of box. |
| 2026-12-25 | The same switch also covers truth boxes that add a warning: false information can cost the application or the job. Other consequences, like fines, court or perjury, still wait for the user. |
| 2026-12-30 | **Inbox, one click:** Send means reply and delete the email, Skip means delete it without a reply. No question, no message, and it is off the list at once; the work goes into a line in the background. Deleted emails sit in a Deleted tab until Empty. |
| 2026-12-30 | **Auto mode in the inbox** writes and sends replies by itself, also those written by the AI. What always waits is in the table of rules below. The user can teach Alo on every sent email, and he uses it the next time. |
| 2026-12-30 | **"You click Submit"** is one click without a question. It is the user's yes for that one application. |
| 2026-12-30 | **Alo closes every page he opened and sent**, keeps a picture of the last page, and lists every open page and what it waits for in the Monitor. |
| 2026-12-30 | **LinkedIn page:** after the user approved a text, Alo opens the edit box, writes it, presses Save and checks that it is there. This replaces the earlier rule that the user presses Save. |
| 2026-12-30 | **A resume score that can reach 100**, with fixes the user applies by one click, and at least ten more popular designs. There are 28 now. |
| 2026-12-31 | **Human voices are made on the user's computer** (Kokoro), not by a voice service, so there is no account, no cost and no text that leaves the computer. They are an extra download that the user starts. Only the large model is offered: the small one is slower and sounds worse. |
| 2026-12-31 | **Everybody can test the teleprompter for free.** The test asks three questions with Alo's voice. It never hears the sound of the computer, saves no interview and no recording, and uses the user's confirmed facts, or an example person when there are none. In a real call the teleprompter still needs a paid plan and both confirmations. |
| 2026-12-31 | **Mailboxes are shown by their email address.** "Look for them" asks each connection for its own address, with reading tools only. |
| 2026-12-31 | **Every screen has a short "How this works"** that can be folded, and each section says in a sentence what it is for. All of it stands in `app/web/help.js`. |

## Built on the spec's default, still open to change

| Topic | What is built |
|---|---|
| Name | TNet AI Recruiter, `tnet-ai-recruiter`. Not formally picked from the list in the spec. |
| D1 | A new project. Jobs Finder is untouched. Its saved jobs, notes, documents and profile can be imported; its data is only read. |
| D2 Auto mode (called Autopilot until 0.10) | Off at first. Turned on under Job hunt, it sends by itself after one yes. Turned on under Applications, "Who presses Submit" decides, with "You press Submit on every one" as the default. |
| 24 hours | The day's number opens with the first application (rounded down to the full hour) and opens again 24 hours later. Only what Alo got ready or sent counts, not what the user sends alone. |
| Favorites | They come first in the list the user approves. Auto mode never sends them, because the user kept them for later. |
| Agreeing to a time | Alo sends "yes, that time works" by himself only if the text is confirmed, a calendar is connected, the time is free and the email names a time zone. Otherwise it is a draft. |
| Emptying Deleted | The mail connectors can't delete for good. Empty clears the tab in the app and opens the trash of the mailbox, where one click finishes it. |
| Resume designs | 28, after what these pages name as popular in 2026: resumegenius.com, enhancv.com, resume.io, novoresume.com, recruitment.com and graphicdesignjunction.com. Those with two columns are marked, because some screening software reads them in the wrong order; the Word file always has one column. Only letters every Windows and Mac computer has. |
| D3 Coach | Live notes are the default. The interviewer is only heard after both confirmations for that one session. |
| D5 to D12 | The spec's safe defaults. |
| Effort | Starts at Max for the main resume, letters, routes and prep packs. The resume for one job is capped at High: 15 seconds in place of 2 to 3 minutes, with the same checks, and a list of 40 would otherwise take a day. Quick work (scores, mail, chat) is capped at Medium. |
| Saved answers | "Use my saved answers for legal and personal questions" is off at first. When it is on, work permission, visa and voluntary questions are answered from what the user saved, or with "I don't wish to answer". |
| Accounts on new sites | Alo opens the page and fills in name and email. The user chooses the password, accepts the terms and presses the button. |
| Photo | Never in a resume that goes into a form. It is a separate PDF the user saves. |

## Where the app differs from the spec, and why

1. **In Chrome, Claude carries the steps and the app decides them.** The spec let Claude read pages and fill forms itself. In the app, `app/browser/chrome.js` starts one small Claude run with the Chrome extension. The app's code works out each step (open this page, fill these fields, press this button) and a hook puts it into Claude's tool call. The page's answer goes to the app, and Claude only gets "step 7 is done, call this tool next". So the rules (never sign, never type a password, never send unasked) stay code, a malicious posting has no AI to talk to, and one form costs about as much of the plan as a short chat message. A step takes about 11 seconds, a four-page form 2 to 3 minutes.
2. **Alo's own window is still there** for people without a Claude plan or without Chrome, and always for Indeed. A site may treat it like a new device and ask for a check, which only the user can do.
3. **Documents are checked twice.** First by code: every sentence must cite confirmed facts, and numbers, names and skills must match them. Then the AI compares each sentence with the facts it cites, because code alone misses a rewording that changes the meaning. Can be switched off under Settings.
4. **Mail and calendar go through the user's own AI plan** and its connectors, with a hook that refuses every sending or changing call that isn't the exact approved one. Connectors that can't send get a saved draft instead.
5. **Interview audio is not kept.** It is turned into text on the computer and thrown away. The transcript stays.
6. **Speech needs a download** (148 MB or more), only after the user presses Download. Everything else works without it.
7. **Three starter boards were removed:** Plaid, Speechmatics and Safari AI answered "not found" on 2026-12-23. With the ones added since, there are 52.
8. **Uninstalling keeps the user's data.**
9. **An unpublished project counts as "up to date"** in the updater, and there is no `release.json`: every downloaded file is checked against the hashes Git keeps for one exact commit.

## Rules that are enforced in code

| Rule | Where |
|---|---|
| LinkedIn and Indeed: no search, no form, no sign-in check before the warning is accepted | `app/discovery/sources.js`, `app/apply/engine.js`, `app/boards/setup.js`, and a CHECK in the database |
| Signatures, agreements, ID numbers and passwords are never filled in | `app/apply/fields.js` |
| A box is ticked for the user only if they turned on `truthBoxes` (off at first), every word of it is about their information being true or warns that false information can cost the application or the job, and the page shows no legal words next to it. Never where the user submits, like USAJOBS | `app/apply/truth.js`, `mayTickTruth` in `app/apply/engine.js` |
| Work permission, sponsorship and equal-opportunity answers are only suggested, and confirmed by the user on every form, unless the user turned on "Use my saved answers" (off at first) | `app/qa/library.js`, `app/apply/fields.js`, `app/apply/engine.js` |
| Nothing is sent without a yes: Submit pressed by the user, the job approved on the daily list, or auto mode on and set to send by itself. With auto mode off, a prepared job waits, whatever the setting says | `app/apply/engine.js`, `app/apply/daily.js` |
| Claude in Chrome can only make the call the app prepared, and never sees what a page says | `app/browser/chrome.js`, `app/agent/carrier.js` |
| Claude in Chrome is told truthfully what the user agreed to. When it refuses a step, that counts: no pushing, no new run for it, and the user reads the reason | `PROMPT` and `refusal` in `app/browser/chrome.js` |
| When several Chromes are connected to the user's Claude account, Alo uses only the one the user chose, never a guess | `reach` in `app/browser/chrome.js` |
| After Submit was pressed, an application never goes back in line by itself. If it is unclear whether it went through, the user is asked to look | `submit` in `app/apply/engine.js` |
| A button in the user's Chrome is pressed once per press, also when Chrome's answer got lost | `once` in `app/browser/page.js` |
| Not more applications in 24 hours than the plan allows | `app/plans.js`, `app/apply/allowance.js`, `app/apply/engine.js` |
| The live teleprompter needs a paid plan, and both confirmations every time | `app/coach/coach.js` |
| With auto mode off, a reply goes out by itself only with a text the user confirmed; changing the text takes the confirmation back. In auto mode AI texts go out too, but these always wait: offers, tests, pay, a question Alo can't answer, a claim he can't back, a time he can't check, suspicious emails, and addresses that read no replies | `waits` in `app/mail/queue.js`, `app/mail/rules.js`, `app/mail/inbox.js` |
| An email is sent once and deleted only after its reply went out, and only the exact emails the user or auto mode chose | `app/mail/queue.js`, `app/agent/guard.js` |
| The interview and the routes wait until every part of the resume is confirmed | `app/profile/review.js` |
| The LinkedIn helper opens LinkedIn only after the warning is accepted, writes and saves only text the user approved, once per approval, turns "Notify network" off, and presses no other button than Save. If the text can't be seen on the page afterwards, it says so | `app/boards/linkedin.js`, `put` in `app/browser/page.js` |
| The score comes from code, not from the AI, and a fix only uses confirmed facts | `app/resume/score.js`, `app/resume/ranker.js` |
| The home zip code never leaves the computer. Distances come from a table in the app | `app/discovery/distance.js`, `app/profile/interview.js` |
| Government applications are always submitted by the user | `app/apply/engine.js` |
| A resume, letter, answer or profile may only state confirmed facts | `app/resume/guard.js` |
| A robot check or a warning about automated activity stops that site for the day | `app/apply/engine.js` |
| Mail goes out only with the approved text to the approved address | `app/mail/inbox.js`, `app/agent/guard.js` |
| Card, bank and government ID numbers are refused in saved answers and in mail | `app/qa/library.js`, `app/mail/inbox.js` |
| Practice never touches live data, mail or sites | `app/desk.js` |
| The test interview never hears the computer's sound and leaves no interview, transcript or recording behind | `windows.sound` in `app/main.js`, `test` in `app/coach/coach.js` |
| Voices and speech files are downloaded only after the user presses the button, and kept only if they match a fixed fingerprint | `app/speech/download.js`, `app/speech/voices.js`, `app/speech/whisper.js` |
| Asking a mailbox for its address uses reading tools only | `addresses` in `app/mail/connect.js` |

## Plans and codes

- A code is a signed note with the plan, the last day and a number. `scripts/make-code.cjs` makes them with a private key that is only on Royal's computer, outside this project. The app holds the public half (`app/plan-key.json`) and checks codes without the internet.
- The app's files are on the user's computer and can be read, so somebody who can program can remove the limit. The license forbids it, but nothing stops them. That is the price of having no server.
- **The app sells itself, never AI.** Anthropic's terms for Claude Code (read on 2026-12-24) don't allow another company to resell Claude, to offer Claude sign-in in its own product, or to send work through people's plans for them. A person who runs Claude Code on their own computer with their own plan is fine, and that is what the app does. Limits on plans assume ordinary use by one person. **Ask Anthropic to confirm before selling any plan, UNLIMITED above all.** Don't use Claude's name or logo in the name or logo of this product.

## What is known about connections

- **Chrome.** Needs Chrome, the Claude extension signed in with the same account, and a Claude plan. Tested on 2026-12-24 with the practice site only. Claude's documents say it stops at sign-in pages and robot checks. They say nothing on long runs without a person.
- **LinkedIn and Indeed** forbid automation and can restrict an account. The warning stays.
- **Mail and calendar (Claude plan).** Connectors from claude.ai reach the app's runs, but only with `MCP_CONNECTION_NONBLOCKING=0`; otherwise the run starts before they connect. No Gmail or Google Calendar was connected on 2026-12-23, so real mail is untested.
- **Codex** reports Gmail, Outlook and calendar tools. None of them was tried.
