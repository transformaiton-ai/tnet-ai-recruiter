# M1 to M12 report and test guide

Version 0.9.0, 2026-12-24, Windows 11. **Status: built and installed, waiting for Royal's test.** Nothing was pushed or published. All my tests ran in Practice or on made-up people. No real application, email or account was made.

## Before you start

Three things need you once. Everything in Practice works without them.

| What | Where | Needed for |
|---|---|---|
| Connect Gmail and Google Calendar | Settings, **Open claude.ai connectors**. Then press **Look for connectors** in the app | Inbox and Calendar in Live |
| Download speech to text (148 MB or more) | Settings, Voice and speech | Answering by voice, live notes, the coach |
| Sign in to each job site | Boards, **Set up**, **Open the site** | Searching and applying on that site |

**How long things take.** The effort setting starts at Max, as the spec says. At Max, career routes, the main resume and the resume for one job took about 2 to 3 minutes each, and a prep pack about 3. At High one job resume took 15 seconds, and it passed the same checks. If waiting bothers you, set Settings, AI plan, effort to High. You can keep using the app while Alo works.

## Test 1: the whole journey in Practice (about 30 minutes)

Press **Practice** at the top. You become Sam Rivera, a made-up QA lead.

1. **Career profile, Start the interview.** Answer two or three questions. New facts wait for your OK before anything uses them.
2. **Suggest routes**, then **Choose this** on one. Each route shows pay and where the number comes from.
3. **Resume Studio, Write my main resume**, then **Make the files**. Open the Word file and the PDF.
4. Click a sentence in the resume and change it to "Led a team of 90 engineers". The app must mark it and refuse to make files until you fix it.
5. **Job hunt, Find jobs now.** The same job from two places shows once. The pretend scam is under Suspicious.
6. Open **QA Automation Lead, Northstar Labs** and press **Prepare application**. Alo asks about Kafka with a sound, his voice and a small window.
7. When it is ready, open it. Work permission, gender, veteran status and disability wait for you, with nothing sent yet. Press **Confirm and fill these in**.
8. Press **Submit application**. Alo opens the form because the "I certify" box is yours. Tick it there and press Submit again. You see a confirmation number and a picture of it.
9. **Inbox, Check mail now.** Seven pretend emails get sorted and one is a scam. Open the one from Northstar Labs, read the reply and press **Approve and send**.
10. Press **Check mail now** again. The recruiter confirms a time, and it appears in **Calendar** with preparation time before it.
11. **Interview prep, Make a prep pack.** Then **Start** a practice interview and answer a question. You get a score and a stronger version made only from Sam's facts.
12. **Applications, Autopilot settings.** Under **Who presses Submit** choose "Alo submits by himself", set **Applications a day** to 2 and the hours to include now. Then press **Turn on Autopilot**. He still stops at the steps that are yours.
13. **Dashboard, Add an offer** twice and compare them.

**Start practice over** in Settings puts everything back.

## Test 2: your own data in Live (about 1 hour)

1. Press **Live**. In Career profile press **Choose a file** and pick your resume, or **Copy from TNet Jobs Finder**. Fix what is wrong and confirm it. Save your contact details.
2. Do 10 minutes of the career interview, by voice if you downloaded speech.
3. Suggest routes, choose one, and write your main resume.
4. **Job hunt, Find jobs now.** It searches 52 company boards and the remote job lists without any sign-in.
5. Pick a job you really want, on a company board (Greenhouse, Lever, Ashby, Workable, SmartRecruiters or Recruitee). Press **Prepare application**, then **Show me the form**. **Check every field before you submit.** This is a real application.
6. Boards, **Dice** or another site: **Open the site**, sign in there, then **Check sign-in**.
7. After connecting Gmail: Inbox, **Check mail now**. Replies are saved in your Gmail drafts and you send them there.

## Test 3: the live coach

Book a test interview in Calendar and press **Live notes or coach**. Without both confirmations you only get your own notes. To test the coach, play a recorded mock interview through the speakers. It should notice at least 8 of 10 questions.

## What was built

| Milestone | What it does now |
|---|---|
| M1, M1.5 | Resume import, career interview by typing or voice, facts you confirm, career routes with public pay statistics, copy from Jobs Finder |
| M2 | Main resume and one per job, three designs, Word and PDF, read-back check, keyword list, truth check that blocks files |
| M3 | Answers library, question window with sound and voice, quiet hours, sensitive questions always yours |
| M4 | 22 sources, doubles merged, fit scores with reasons, scam check, deal breakers |
| M5 | Setup steps per site, sign-in check, profile text to copy or fill in after your OK |
| M6 | Fills forms in Alo's own window, stops before sending, keeps a picture and the confirmation |
| M7 | Autopilot with a daily number, hours, pauses, limits per site and three levels of freedom |
| M8 | Mail sorted into kinds, reply drafts, scam warnings, times that fit your calendar |
| M9 | Interview calendar, Google Calendar, reminders, .ics files. No interview is proposed on a US holiday |
| M10 | Prep packs, practice interviews by voice or typing, feedback and three things to practice |
| M11 | Live notes, and a coach only after both confirmations |
| M12 | Dashboard, follow-ups on day 7, weekly report, comparing offers |

Where this differs from the spec, and why, is in [DECISIONS.md](../DECISIONS.md). The biggest difference: Alo applies in his own browser window inside the app, not in Chrome.

## What was checked

| Check | Result |
|---|---|
| `npm test` | 108 of 108 pass |
| The real app, whole journey in Practice with scripted AI answers | 106 of 106 checks pass |
| Self-check of the app (`--smoke-test`) | Pass |
| Real AI on a made-up resume: import, scoring, mail, main resume, one job resume | All good, nothing invented |
| The same journey with the real AI (Claude), from the career interview to a sent practice application, mail, a booked interview, prep and an offer | Works. It showed four mistakes the scripted answers had hidden, and all are fixed: a normal word in an email taken for a made-up name, replies that could not be sent while Alo was still reading mail, "Playwright or Selenium" counted as missing, and an interview proposed on December 25 |
| All 52 company boards | 50 have open jobs, 2 are empty now (Spotify, Ada), none failed |
| Reading one real form on each of the six systems, without typing anything | All six are read. Names, mail, phone and resume are matched, legal and equal-opportunity questions are left to the user |

## What could not be verified

- **Filling in and sending a real form.** I only read real forms. Drop-down lists on real sites are the most likely thing to need fixing.
- **Job sites with a sign-in** (Dice, ZipRecruiter, Monster, LinkedIn, Indeed and others): searching, the sign-in check and filling in a profile.
- **Real Gmail and Google Calendar**, because they are not connected yet.
- **Speech**: your voice, the download, and the live coach in a real call.
- **A long unattended day** with Autopilot, and what happens after sleep.
- **macOS and Linux**, and a real update, because nothing is published.

## Left until after your suggestions

The website page, the demo video, the release checklist and version 1.0.0.
