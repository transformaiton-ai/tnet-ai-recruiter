/* The instructions. Everything that explains a screen or a section stands in this one file, in plain words.
   HOW: what a screen is for (empty when the line under its name says it already) and what to do there. TIPS: one or two sentences under the title of a section. */
const HOW = {
  profile: ['', 'Add your resume. Alo reads it and fills in this page.', 'Check each part and press <b>Yes, this is right</b>.', 'Do the <b>Career interview</b>, then press <b>Suggest routes</b> and choose one or more. Those are the jobs Alo looks for.'],
  resume: ['', 'Press <b>Write my main resume</b>.', 'Click any sentence to change it. Look at the <b>Resume score</b> for what would make it better.', 'Pick a <b>design</b> and save it as Word or PDF.'],
  linkedin: ['', 'Type the address of your page and press <b>Read my page</b>.', 'Press <b>Suggest changes</b> and read each one. Change the words if you like.', 'Press <b>Approve and save it on LinkedIn</b> for the good ones. Alo puts only those on your page.'],
  boards: ['', 'Tick <b>Search</b> for each site he should look at.', 'Tick <b>Apply</b> only where he may send applications.', 'Some sites need your own account. Press <b>Set up</b> and sign in there once.'],
  hunt: ['This is where new jobs arrive, each with a score for how well it fits you.', 'Press <b>Find jobs now</b>, or wait: Alo also looks by himself.', 'Go through the list. Take out what you don’t like.', 'Press <b>Approve and apply</b>. Alo applies to the ones that are ticked.'],
  job: ['One job, and everything Alo knows about it.', 'Read the posting and <b>Why this score</b>.', 'Press <b>Prepare application</b>, and Alo writes the resume and fills in the form. Or add it to your favorites for later.'],
  monitor: ['', '<b>Working on now</b> shows what he does at this moment, step by step.', '<b>Waiting for you</b>: a sign-in, a robot check or a question. Do that step and he goes on.', '<b>In line</b> is what comes next.'],
  applications: ['', 'Choose who presses <b>Submit</b>: you or Alo.', 'Open the ones that <b>need you</b> and answer what is missing.', 'When a company answers, Alo moves the application on by himself.'],
  application: ['One application from start to end.', 'Check <b>What is on the form</b> and answer what is missing.', 'Press <b>Submit</b> when it is right. Nothing goes out before that, unless you let Alo submit by himself.'],
  log: ['', 'Choose a time at the top.', 'Press a picture to see it in full size.', '<b>Save as a table</b> gives you a list for your records.'],
  answers: ['', 'Answer what is waiting at the top.', 'Change any saved answer with <b>Edit</b>. From then on Alo uses the new one.'],
  inbox: ['', 'Read the email and the reply Alo wrote. Change it if you like.', '<b>SEND</b> sends the reply. <b>SKIP</b> does not. Both take the email out of your inbox.', 'Under <b>Reply rules</b> you decide what Alo may answer by himself.'],
  rules: ['For each kind of email you decide how much Alo may do.', '<b>No reply</b>: he leaves it alone. <b>Draft for me</b>: he writes, you send. <b>Send by himself</b>: he sends the text you confirmed.', 'Start with drafts. Change to sending when you trust him.'],
  calendar: ['', 'When a recruiter confirms a time by email, Alo books it here.', 'Booked one on the phone? Press <b>Add an interview</b>.', 'Press <b>Prepare</b> to get likely questions and your best answers.'],
  prep: ['Three ways to get ready for an interview.', '<b>Before:</b> make a prep pack with likely questions and your best proof.', '<b>Practice:</b> Alo asks, you answer out loud, and he tells you what to do better.', '<b>During:</b> the teleprompter shows you what to say. Press <b>TEST</b> to see how it works.'],
  pack: ['Read this before the interview.', 'Open each likely question and say the answer out loud.', 'Write down two of the questions under <b>Ask them</b>.', 'Press <b>Practice these</b> to try it with Alo.'],
  mock: ['A practice interview. Nobody else hears it.', 'Listen to the question, press <b>Speak</b> and answer as you would in real life.', 'Press <b>Stop</b>, then <b>Done with this answer</b>. Alo tells you what worked.'],
  transcript: ['What was said in one interview, as text. The sound itself is never kept.', 'Press <b>Review it</b>. Alo tells you what went well and what to work on.', 'Done with it? Press <b>Delete the transcript</b>.'],
  dashboard: ['', 'Look at how many applications led to a reply.', '<b>What works for you</b> shows which sites and resumes get answers.', 'Put offers in at the bottom to compare them.'],
  settings: ['You can leave almost everything as it is. Three things are worth doing:', 'Press <b>Test my Chrome</b>, so Alo can apply where you are signed in.', 'Press <b>Look for them</b> under Mail and calendar, so he sees the answers.', 'Get a <b>human voice</b> under Alo’s voice, and try the <b>teleprompter</b>.'],
};
const TIPS = {
  // home
  'Your setup': 'Do these once, from top to bottom. A check mark means done.', 'Waiting for you': 'Alo stopped here because only you can do the next step.', 'Best matches': 'The newest jobs with the highest score.', Today: 'What Alo did today.',
  // career profile
  'Contact details': 'This goes on top of your resume and into every form.', 'Your jobs': 'Your work so far, newest first. Add results with numbers: they make the biggest difference.', 'Your skills': 'Forms and resume scanners look for these. Add the years if you know them.', 'Education and certificates': 'Schools, degrees and certificates. They go on your resume as they stand here.', 'Languages and more': 'Anything else that can go on your resume.',
  'What you want': 'This decides which jobs Alo shows you.', 'Career routes': 'Kinds of jobs that fit your experience, with what they pay. Alo looks for the ones you choose.', 'Your stories': 'Short true stories from your work. Alo uses them for interviews and for long questions on forms.',
  // resume studio
  'Resume score': 'How well recruiters and resume scanners can read this resume. 75 is good, 90 is excellent.', 'This resume': 'The one you see on the left. Save it as Word for forms, or as PDF to send it.', Design: 'The look. The words stay the same.', 'All resumes': 'Your main resume, and each version Alo made for a job.', 'Your resume, before and after': 'The score of your old resume next to the new one.',
  // linkedin
  'What Alo would change': 'Each suggestion shows the old and the new text. Nothing changes on LinkedIn before you approve it.', 'The copy of your page': 'What Alo read from your page. You see it here the way he sees it.', 'Your photo there': 'Profiles with a clear photo get looked at far more often.',
  // boards
  'Companies Alo checks': 'He looks at the jobs page of each company directly. Often jobs are there before they are on the big sites.',
  // job hunt and applying
  'What Alo looks for': 'Your job titles, places and pay. Press Change if the results don’t fit you.', 'Why this score': '100 is a perfect fit. Alo compares the posting with your confirmed facts.', Pay: 'What the posting says, next to what similar jobs pay.', 'Your resume for it': 'The version made for this job, with the words the posting uses.', 'Seen on': 'The sites where Alo found this job.',
  'Your last list': 'How the last list you approved went.', 'Only you can answer these': 'Legal, personal and signing questions. Alo never guesses them.', 'What is on the form': 'What Alo filled in, and where each answer comes from.', 'Where it stands': 'Alo changes this when a company writes. You can change it too.', 'Resume check': 'Every sentence is compared with your confirmed facts before it goes out.', 'Cover letter': 'Alo writes one when the form asks for it.', 'Notes and history': 'Everything that happened with this application, and your own notes.', 'The resume': 'The one that goes out with this application.',
  'Waiting for your answer': 'Answer once. Alo fills it in and remembers it for next time.',
  // monitor
  'Working on now': 'The form Alo is filling in at this moment.', 'Pages he closed': 'Done. Press a title to open the application.',
  // mail
  'What you taught Alo': 'When you change a reply, Alo remembers how you like it. Remove what he should forget.', 'Your rules for every reply': 'Tell Alo in your own words how he should write for you.',
  // interviews
  'Your interviews': 'A prep pack holds likely questions, your best proof and facts about the company. It takes a minute or two.', Reviews: 'What went well in past interviews and what to practice.', 'Coming up': 'Your next interviews.', Earlier: 'Tell Alo how it went, and he writes a thank-you note.', 'What they need, and your proof': 'Each thing they ask for, and what you can say about it.', 'Likely questions': 'Press a question to see what to say.', 'Ask them': 'Good questions to ask at the end.', 'Be careful about': 'Things in the posting that are worth a question.',
  // dashboard
  'From application to offer': 'How many applications got one step further.', 'Applications a week': 'One bar for each week.', 'What works for you': 'The sites and resumes that get the most replies.', 'Follow up': 'Companies that have been silent for a week. A friendly reminder often helps.', 'Weekly report': 'A short summary with tips, every Sunday evening.', Offers: 'Put each offer in, and compare what they are really worth in a year.', 'What it costs of your plan': 'How much of your AI plan one application uses.',
  // settings
  'AI plan': 'Alo thinks with the AI plan you already have. Here you choose which plan and which model. Best and Max give the best results; a smaller model uses less of your plan.', 'Resumes and job hunt': 'How freely Alo may reword your resume, how it looks, and how often he searches for new jobs.', Practice: 'A safe place to try everything.', App: 'How the app starts and when it tells you something.', 'Data and privacy': 'Where your information is, and who gets to see it.', 'Plan use': 'How much of your AI plan each kind of work used.',
};
// Folded or open, remembered for each screen. At first they are open.
const folded = id => { try { return localStorage.getItem('how.' + id) === 'shut'; } catch { return false; } };
const how = id => { const h = HOW[id]; return h ? `<details class="how" data-id="how.${id}" data-how="${id}" ${folded(id) ? '' : 'open'}><summary>How this works</summary>${h[0] ? `<p>${h[0]}</p>` : ''}<ol>${h.slice(1).map(x => `<li>${x}</li>`).join('')}</ol></details>` : ''; };
const tipOf = title => (Object.hasOwn(TIPS, title) ? `<p class="why">${TIPS[title]}</p>` : '');
document.addEventListener('toggle', e => { const id = e.target.dataset?.how; if (id) try { localStorage.setItem('how.' + id, e.target.open ? 'open' : 'shut'); } catch { /* not kept */ } }, true);
