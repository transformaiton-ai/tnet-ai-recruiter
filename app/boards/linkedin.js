// The LinkedIn page helper. It reads the user's own page (in Chrome, or as pasted text) into parts the screen
// can show, scores it, and suggests better wording from confirmed facts only. Once the user approved a text,
// it opens the edit box on LinkedIn, writes exactly that text, presses Save, and reads the page again to see
// that it is there. Nothing is ever changed there without that approval.
const { obj, str, list } = require('../profile/extract');
const { uid, now, clean, long, data, norm, parse, words } = require('../text');
const P = require('../profile/profile');
const G = require('../resume/guard');
const T = require('../resume/terms');
const S = require('../resume/score');
const sources = require('../discovery/sources');

const PARTS = { headline: 'Headline', about: 'About', experience: 'Experience', skills: 'Skills', other: 'More ideas' }, LIMIT = { headline: 220, about: 2600, experience: 2000, skills: 400, other: 400 }, ORDER = Object.keys(PARTS);
const TONES = { plain: ['Clear and factual', 'Plain and factual.'], warm: ['Friendly', 'Warm and personal, the way one speaks to a colleague.'], bold: ['Confident', 'Confident and direct, the strongest result first.'] };
const ROOT = 'https://www.linkedin.com/in/me/', rest = (ctx, ms) => (ctx.fast ? null : new Promise(r => setTimeout(r, ms + Math.random() * ms)));
const page = store => store.setting('linkedinPage', null);

// ---------- whose page ----------
function address(text) {
  const t = clean(text, 300); if (!t) return ''; const m = t.match(/linkedin\.com\/in\/([^/?#\s]+)/i) || t.match(/^@?([\p{L}\p{N}-]{3,100})$/u); if (!m) throw new Error('That is not the address of a LinkedIn page. It looks like linkedin.com/in/your-name.');
  let name = m[1]; try { name = decodeURIComponent(name); } catch { /* it is used as it is */ } return `https://www.linkedin.com/in/${encodeURIComponent(name)}`;
}
const mine = store => { try { return address(store.setting('linkedinAddress', '') || P.contact(store).linkedin_url); } catch { return ''; } };
function setAddress(store, text) { const a = address(text); store.saveSetting('linkedinAddress', a); if (a && !P.contact(store).linkedin_url) P.saveContact(store, { linkedin_url: a }); return a; }
// Where Alo goes: the practice page, the page he read last, the address the user gave, or "me".
function home(ctx) { if (ctx.practice) return ctx.linkedinPage(); const read = page(ctx.store)?.url, own = mine(ctx.store); for (const u of [own, read]) { try { if (u) return address(u) + '/'; } catch { /* an old link of another kind */ } } return ROOT; }
function allowed(ctx) { if (ctx.practice) return; const s = sources.list(ctx.store).find(x => x.id === 'linkedin'); if (!s || s.locked) throw new Error('Read and accept the LinkedIn warning under Boards first. Or paste the text of your page here instead; that needs no warning.'); }

// ---------- what he is doing there, for the screen ----------
const live = new WeakMap(), stateOf = store => { if (!live.has(store)) live.set(store, { log: [], tip: null, now: '' }); return live.get(store); };
function say(ctx, text, tip) { const s = stateOf(ctx.store); s.now = text; if (tip !== undefined) s.tip = tip; if (text) { s.log.unshift({ at: now(), text }); s.log.length = Math.min(s.log.length, 14); } ctx.changed?.(); }

// ---------- the page in parts ----------
const SHOWN = ['About', 'Services', 'Experience', 'Education', 'Licenses & certifications', 'Licenses and certifications', 'Projects', 'Skills', 'Recommendations', 'Courses', 'Honors & awards', 'Honors and awards', 'Languages', 'Publications', 'Patents', 'Test scores', 'Organizations', 'Volunteering', 'Volunteer experience', 'Causes'];
const SKIPPED = ['Featured', 'Activity', 'Interests', 'Analytics', 'Suggested for you', 'Resources', 'People you may know', 'People also viewed', 'More profiles for you', 'You might like', 'Explore Premium profiles', 'Who your viewers also viewed', 'Profile language', 'Public profile & URL'];
const TITLE = new Map([...SHOWN.map(t => [t.toLowerCase(), t]), ...SKIPPED.map(t => [t.toLowerCase(), null])]);
const NOISE = /^(show (all|credential|project|more|\d).*|(…|\.\.\.)? ?(see )?more|edit( (about|intro|profile|section))?|add( (profile )?section| a .{2,30})?|enhance (your )?profile|open to|resources|contact info|message|follow(ing)?|.{0,2}(1st|2nd|3rd)( degree connection)?|(he|she|they)\/\w+|verif(y|ied).*|add verification badge|\d[\d,.]*\+? (connections?|followers?).*|private to you|save|·|✎|tell people about yourself\.?|get started|passed linkedin skill assessment|\d+ endorsements?|endorsed by .*)$/i;
const DATES = /\b((19|20)\d\d)\b.{0,12}(-|–|—|\bto\b).{0,14}(\b(19|20)\d\d\b|present)/i, STINT = /\b\d+ (yrs?|mos?)\b/i;
function split(text, who = '') {
  const tag = k => clean((text.match(new RegExp(`^@${k} (.*)$`, 'm')) || [])[1] || ''), lines = text.split('\n').map(l => clean(l, 3000)).filter(l => l && !/^@(url|name|photo|marks)( |$)/.test(l));
  // The user's own name first, then the page's title, then the first line, as the page starts with the name.
  const name = lines.find(l => who && norm(l) === norm(who)) || tag('name') || (lines[0]?.length < 60 && !TITLE.has(lines[0].toLowerCase()) && /^(he|she|they)\/|^· ?(1st|you)|verif/i.test(lines[1] || '') ? lines[0] : ''), from = Math.max(0, name ? lines.findIndex(l => norm(l) === norm(name)) : 0), sections = []; let intro = [], cur = null, skip = false;
  for (const l of lines.slice(from)) { if (TITLE.has(l.toLowerCase())) { const t = TITLE.get(l.toLowerCase()); skip = !t; cur = null; if (t) { cur = sections.find(s => s.title === t); if (!cur) sections.push(cur = { title: t, lines: [] }); } continue; } if (skip) continue; if (cur) { if (!NOISE.test(l)) cur.lines.push(l); } else if (!sections.length) intro.push(l); }
  const info = intro.findIndex(l => /(^|· ?)contact info$/i.test(l)), beside = clean((intro[info] || '').replace(/ ?·? ?contact info$/i, '')), rest2 = intro.filter(l => !NOISE.test(l) && !/contact info$/i.test(l) && norm(l) !== norm(name)), before = beside || (info > 0) ? beside || intro.slice(0, info).filter(l => !NOISE.test(l)).pop() : '', headline = rest2[0] === before && rest2.length < 2 ? '' : rest2[0] || '';
  return { url: tag('url'), name, photo: tag('photo'), headline: clean(headline, 300), place: before && before !== headline ? before : rest2.slice(1).find(l => /^[^.|]{3,60}, [^.|]{3,60}$/.test(l)) || '', sections: sections.filter(s => s.lines.length) };
}
const part = (v, title) => v?.sections.find(s => s.title === title)?.lines || [];
// The jobs of the Experience part. A job starts one or two lines above its dates.
function jobsOf(lines) {
  const at = lines.map((l, i) => (DATES.test(l) ? i : -1)).filter(i => i > 0), out = []; let group = '', end = 0;
  for (const i of at) {
    let from = i - 2, title = lines[i - 2], company = lines[i - 1]; const up2 = lines[i - 2] || '';
    if (from < end || (STINT.test(up2) && !DATES.test(up2)) || (group && !/ · /.test(lines[i - 1]) && !/^(full|part)-time$/i.test(up2) && out.at(-1)?.grouped)) { if (STINT.test(up2) && !DATES.test(up2)) { group = lines[i - 3] || ''; from = i - 3; } else from = i - 1; title = lines[i - 1]; company = group; } else group = '';
    if (out.length) out.at(-1).text = lines.slice(end, Math.max(end, from)); out.push({ title: title || '', company: clean(String(company || '').split(' · ')[0]), dates: lines[i], text: [], grouped: !!group }); end = i + 1;
  }
  if (out.length) out.at(-1).text = lines.slice(end); for (const j of out) j.text = j.text.filter((l, n) => !(n === 0 && /^[^.]{3,60}, [^.]{3,60}$/.test(l)) && l !== group); return out;
}
const skillsOf = lines => [...new Set(lines.filter(l => l.length < 70 && !/(endorse|assessment|experiences? (at|across)| at |industry knowledge|tools & technologies|interpersonal skills|other skills|^all$)/i.test(l)))];

// ---------- reading ----------
// Leaves the page open for the user, and the Monitor lists it under what waits for them.
async function yours(h, title, text) { h.tell?.('WAITING FOR YOU: ' + text); await h.show(title); return Object.assign(new Error(text), { shown: true }); }
// Opens a page and returns its words. A page that is still moving on is asked once more.
async function words2(ctx, h, url) {
  await h.open(url); const read = () => h.call('member', ctx.fast ? 40 : 280); let t; try { t = await read(); } catch (e) { if (!h.alive) throw e; await h.settle(); t = await read(); }
  const marks = ((t.match(/^@marks (.*)$/m) || [])[1] || '').split(',');
  if (marks.includes('robot') || marks.includes('warning')) { ctx.siteStop?.('linkedin', 'LinkedIn asked for a check.'); throw await yours(h, 'Check needed', 'LinkedIn wants a check that only you can do. Do it there, then try again tomorrow.'); }
  if (marks.includes('login') || marks.includes('out')) throw await yours(h, 'Sign in', 'You are not signed in to LinkedIn there. Sign in on the page I opened, then press the button here again.');
  return t;
}
async function look(ctx, h, { full = true } = {}) {
  const who = `${P.contact(ctx.store).first_name || ''} ${P.contact(ctx.store).last_name || ''}`.trim(), text = await words2(ctx, h, home(ctx)), v = split(text, who), url = v.url ? v.url.replace(/\/?$/, '/') : home(ctx);
  let shot = page(ctx.store)?.shot || ''; try { const fs = require('node:fs'), path = require('node:path'), dir = path.join(ctx.dir || ctx.store.dir, 'linkedin'), f = path.join(dir, 'page.jpg'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, await h.shot()); shot = f; } catch { /* the words are enough */ }
  if (full) for (const [title, path2, what] of [['Experience', 'details/experience/', 'jobs'], ['Skills', 'details/skills/', 'skills']]) {
    // The main page shows only some of them, or none when LinkedIn loads that part late.
    const old = part(v, title), short = title === 'Skills' ? !skillsOf(old).length : !jobsOf(old).length; if (!short && !new RegExp(`show all \\d+ ${title === 'Skills' ? 'skills' : 'experiences'}`, 'i').test(text)) continue; say(ctx, `Reading all your ${what}`); await rest(ctx, 1200);
    try { const all = part(split(await words2(ctx, h, url + path2), who), title), s = v.sections.find(x => x.title === title); if (!s && all.length) v.sections.push({ title, lines: all }); else if (s && all.length >= s.lines.length) s.lines = all; } catch (e) { if (!h.alive) throw e; }
  }
  return keep(ctx, v, { from: 'your page', shot, url, text });
}
const asText = v => [v.name, v.headline, v.place, ...v.sections.flatMap(s => ['', s.title, ...s.lines])].join('\n');
function keep(ctx, v, more) { const t = v.sections.length ? asText(v) : more.text; const p = { at: now(), from: more.from, url: more.url || '', shot: more.shot || '', text: long(t, 24000), view: v }; ctx.store.saveSetting('linkedinPage', p); ctx.changed?.(); return p; }
// Opens the user's own page and keeps a copy of its words on this computer.
async function scan(ctx) {
  allowed(ctx); ctx.siteFresh?.('linkedin'); const h = await ctx.siteWindow('linkedin'); say(ctx, 'Opening your LinkedIn page', null);
  try { const p = await look(ctx, h); if (p.text.length < 60) throw new Error('I found almost no text there. Is this your own page?'); say(ctx, 'Done. The copy is below.'); h.close(); return p.text.length; } catch (e) { say(ctx, e.message); throw e; } finally { stateOf(ctx.store).now = ''; ctx.changed?.(); }
}
function paste(ctx, text) {
  const t = long(text, 24000); if (t.length < 120) throw new Error('There is too little text to work with. On your LinkedIn page press Ctrl+A, then Ctrl+C, and paste it here.');
  const c = P.contact(ctx.store), rows = String(text).split('\n').map(l => clean(l, 3000)).filter((l, i, a) => l && l !== a[i - 1]).join('\n'); keep(ctx, split(rows, `${c.first_name || ''} ${c.last_name || ''}`), { from: 'what you pasted', text: t }); return t.length;
}

// ---------- how strong the page is ----------
const GROUPS = { find: 'Recruiters find you', trust: 'People believe it', work: 'Your work is clear' };
function score(store, v) {
  if (!v?.sections.length) return null; const p = P.verified(store), jobs = jobsOf(part(v, 'Experience')), skills = skillsOf(part(v, 'Skills')), about = part(v, 'About').join(' '), parts = [], pad = G.basis(p).pad, want = S.wanted(store, pad), whole = T.pad(asText(v));
  const add = (id, group, label, of, rate, fix, to) => { const got = rate >= 0.999 ? of : Math.min(of - 1, Math.max(0, Math.round(of * rate))); parts.push({ id, group, label, got, of, fix: got < of ? fix : '', to }); };
  const target = [...new Set(words(p.prefs.dream_role || p.contact.headline || ''))], head = new Set(words(v.headline)), hit = target.length ? target.filter(w => head.has(w)).length / target.length : v.headline ? 1 : 0, told = jobs.filter(j => j.text.join(' ').length >= 60), missing = want.filter(t => !T.mentions(whole, t));
  add('title', 'find', 'The job title you want is in your headline', 15, hit, target.length ? `Recruiters search for “${p.prefs.dream_role || p.contact.headline}”. Put it in your headline.` : 'Put your job title in your headline.', 'headline');
  add('skills', 'find', 'Ten skills or more', 10, skills.length / 10, `Your page shows ${skills.length}. Recruiters filter by skills.`, 'skills');
  add('words', 'find', 'Words your best jobs ask for', 5, want.length ? 1 - missing.length / want.length : 1, `You have these, and the page does not say so: ${missing.slice(0, 6).join(', ')}.`, 'skills');
  add('address', 'find', 'A short address', 5, !v.url || !/\d{4,}\/?$/.test(v.url) ? 1 : 0, 'Your address ends in numbers. On LinkedIn, press “Public profile & URL” and shorten it to your name.', 'you');
  add('photo', 'trust', 'A photo of you', 10, v.photo === 'no' ? 0 : 1, 'Add a clear photo of your face. There is one ready below if you added it here.', 'you');
  add('about', 'trust', 'An About text of a few sentences', 15, about.length / 300, about ? 'Your About text is short. Five to eight sentences are right.' : 'Your page has no About text.', 'about');
  add('result', 'trust', 'A result with a number in About', 5, S.hasNumber(about) ? 1 : 0, 'Name one result with a number.', 'about');
  add('praise', 'trust', 'A recommendation', 5, part(v, 'Recommendations').length ? 1 : 0, 'Ask one colleague you worked with for a recommendation.', 'you');
  add('more', 'work', 'Your headline says more than a title', 5, v.headline.length / 45, 'Add one or two strengths to your headline.', 'headline');
  add('jobs', 'work', 'Every job says what you did', 15, jobs.length ? told.length / jobs.length : 0, jobs.length ? `Nothing or very little about: ${jobs.filter(j => !told.includes(j)).map(j => j.company || j.title).slice(0, 4).join(', ')}.` : 'There are no jobs on your page.', 'experience');
  add('numbers', 'work', 'Results with numbers in your jobs', 10, jobs.length ? jobs.filter(j => S.hasNumber(j.text.join(' '))).length / Math.min(3, jobs.length) : 0, 'Say how many, how much or how fast in your last three jobs.', 'experience');
  const total = parts.reduce((n, x) => n + x.got, 0), sum = (l, k) => l.reduce((n, x) => n + x[k], 0);
  return { score: total, label: total >= 90 ? 'Excellent' : total >= 75 ? 'Good' : total >= 55 ? 'Needs work' : 'Weak', parts, groups: Object.entries(GROUPS).map(([id, label]) => { const l = parts.filter(x => x.group === id); return { id, label, got: sum(l, 'got'), of: sum(l, 'of') }; }), fixes: parts.filter(x => x.fix).sort((a, b) => b.of - b.got - (a.of - a.got)) };
}

// ---------- suggestions ----------
const TIPS = obj({ tips: { type: 'array', maxItems: 14, items: obj({ part: { type: 'string', enum: ORDER }, title: str, company: str, current: str, sentences: list(obj({ text: str, refs: list(str) })), why: str }) } });
const ASK = {
  headline: 'headline: three different ones, each as its own change. One line of 60 to 200 characters with the job title recruiters search for and two real strengths.', about: 'about: 5 to 8 short sentences in the first person, the best result first.',
  experience: 'experience: one change for each job that says too little. title and company exactly as the page shows them. 2 to 4 result lines, the strongest first.', skills: 'skills: one change with one sentence per skill, only the skill\'s name, and only skills the page does not list yet, at most 12.', other: 'other: advice in one or two sentences about something the page lacks, with no facts in it. Leave refs empty. At most two.',
};
async function suggest(ctx, { part: only = '', tone = 'plain', not = '' } = {}) {
  const { store } = ctx, mineNow = page(store), p = P.verified(store); if (!mineNow) throw new Error('Let Alo read your page first, or paste its text.'); if (!P.contactReady(store) || !p.experience.length) throw new Error('Confirm your contact details and at least one job under Career profile first.');
  if (only && !ASK[only]) throw new Error('Unknown part.'); const short = P.shortBrief(p), b = G.basis(p), s = score(store, mineNow.view);
  const r = await ctx.brain.careful('linkedin', `You improve a job seeker's LinkedIn page so recruiters find them and want to write. Compare the page with the confirmed facts and return the changes that matter most, best first.${only ? ` Write only about this part: ${only}.` : ''}
Each change has a part, and
- current: what the page says now, copied word for word and shortened to 300 characters, or "" when it is missing.
- title and company: only for experience. Otherwise "".
- sentences: the complete new text, sentence by sentence, each with the ids of the facts behind it.
- why: one plain sentence to the person ("you") on why the change helps.
The parts:
${(only ? [only] : ORDER).map(k => '- ' + ASK[k]).join('\n')}
Tone: ${(TONES[tone] || TONES.plain)[1]}
Never write anything the facts do not say. ${only ? '' : 'Leave a part out when it is good already.'}${not ? '\nThe person did not like this version, so write it differently:\n' + data('NOT THIS', not, 1500) : ''}

${data('CONFIRMED FACTS', short.text)}
${data('GOAL', p.prefs.dream_role || p.contact.headline || '')}
${data('WHAT IS WEAK', (s?.fixes || []).map(f => `${f.label}: ${f.fix}`).join('\n'), 1500)}
${data('THE PAGE NOW', mineNow.text, 14000)}`, TIPS);
  const out = [], dropped = [], jobs = jobsOf(part(mineNow.view, 'Experience')); // What the page says now comes from the page itself where it can.
  const real = mineNow.view?.sections.length ? { headline: mineNow.view.headline, about: part(mineNow.view, 'About').join(' '), skills: skillsOf(part(mineNow.view, 'Skills')).join(', ') } : {};
  for (const x of r.tips) {
    if (only && x.part !== only) continue; const good = x.sentences.map(z => ({ text: clean(z.text, 600), refs: z.refs.map(k => short.id(k)).filter(Boolean) })).filter(z => z.text && (x.part === 'other' || (x.part === 'skills' ? T.has(b.pad, z.text) || p.facts.some(f => norm(f.label) === norm(z.text)) : !G.check(z.text, z.refs, b, { loose: true }).length))); if (good.length < x.sentences.length) dropped.push(x.part);
    const text = good.map(z => z.text).join(x.part === 'skills' ? ', ' : x.part === 'experience' ? '\n' : ' ').slice(0, LIMIT[x.part]); if (!text) continue; if (x.part === 'headline' && good.length < x.sentences.length) continue;
    const job = x.part === 'experience' ? jobs.find(j => norm(j.title) === norm(x.title) && (!x.company || norm(j.company).includes(norm(x.company)) || norm(x.company).includes(norm(j.company)))) : null, spot = x.part === 'experience' ? JSON.stringify([clean(job?.title || x.title, 160), clean(job?.company || x.company, 160)].filter(Boolean)) : '';
    out.push({ part: x.part, spot, current: clean(real[x.part] ?? x.current, 600), better: text, why: clean(x.why, 300) });
  }
  if (!out.length) throw new Error('No suggestion passed the truth check. Add more facts to your profile and try again.');
  store.tx(() => { store.run(`DELETE FROM linkedin_tip WHERE state IN ('new','dropped')${only ? ' AND part=?' : ''}`, ...(only ? [only] : [])); for (const t of out) store.run("INSERT INTO linkedin_tip (id,part,spot,current,better,why,state,at) VALUES (?,?,?,?,?,?,'new',?)", uid('tip'), t.part, t.spot, t.current, t.better, t.why, now()); }); ctx.changed?.(); return { made: out.length, dropped };
}
const row = (store, id) => { const t = store.get('SELECT * FROM linkedin_tip WHERE id=?', id); if (!t) throw new Error('That suggestion is gone.'); return t; };
// Another version of one suggestion, because the user did not like this one.
async function again(ctx, id, tone) { const t = row(ctx.store, id); return suggest(ctx, { part: t.part, tone, not: t.better }); }
// Approving keeps the user's own wording, but a claim that is not in the profile is still held back.
function approve(store, id, text) {
  const t = row(store, id), v = long(text ?? t.better, LIMIT[t.part]); if (!v) throw new Error('The text is empty.'); const b = G.basis(P.verified(store)), facts = P.verified(store).facts;
  const lie = t.part === 'skills' ? v.split(/\s*[,\n]\s*/).filter(Boolean).find(s => !T.has(b.pad, s) && !facts.some(f => norm(f.label) === norm(s))) : ''; if (lie) throw new Error(`“${lie}” is not in your profile. Take it out, or add it to your profile first.`);
  const bad = ['other', 'skills'].includes(t.part) ? [] : G.check(v, [], b, { loose: true }); if (bad.length) throw new Error(`${bad[0].why} Change it, or add it to your profile first.`);
  store.tx(() => { store.run("UPDATE linkedin_tip SET better=?, state='approved', problem=NULL, at=? WHERE id=?", v, now(), id); if (t.part === 'headline') store.run("UPDATE linkedin_tip SET state='dropped' WHERE part='headline' AND state='new' AND id<>?", id); }); return v;
}
const drop = (store, id) => store.run("UPDATE linkedin_tip SET state='dropped', at=? WHERE id=?", now(), id);
// The user did this one by hand.
const done = (store, id) => finish(store, row(store, id));
// It is on the page now, and takes the place of what was saved there before.
function finish(store, t) { store.run("UPDATE linkedin_tip SET state='saved', problem=NULL, at=? WHERE id=?", now(), t.id); if (t.part !== 'skills') store.run("UPDATE linkedin_tip SET state='dropped' WHERE state='saved' AND part=? AND COALESCE(spot,'')=? AND id<>?", t.part, t.spot || '', t.id); }

// ---------- putting it on the page ----------
const DIRECT = { headline: 'edit/intro/', about: 'edit/forms/summary/new/', skill: 'details/skills/edit/forms/new/' };
const WHY = {
  no_box: p => `I could not find the box for ${p}. Press the pencil next to it on the page, paste the text and press Save.`, cut: p => `LinkedIn did not take the whole text for ${p}. It may be too long.`, no_save: () => 'I wrote the text, but found no Save button. Look at the page and press Save there.',
  stuck: () => 'I pressed Save, but the window stayed open. Look at it there.', refused: (_p, said) => `LinkedIn said: “${clean(said, 200)}”`, unseen: p => `I pressed Save, but I don’t see the new text under ${p} yet. Look at the page.`,
};
const stop = (at, name, said) => Object.assign(new Error(WHY[at](name, said)), { at });
let count = 0;
const has = (text, kind, value) => (kind === 'skill' ? text.split('\n').some(l => norm(l) === norm(value)) : norm(text).includes(norm(value).slice(0, 160)));
// Every step in the user's Chrome takes seconds. So a page that was just read is not opened again.
async function visit(ctx, h, where, again = false) { if (again || h.last?.where !== where) h.last = { where, text: await words2(ctx, h, where) }; return h.last.text; }
// Opens one edit box, writes the approved text and presses Save.
async function edit(ctx, h, where, kind, value, names, name) {
  const n = `li-${process.pid}-${++count}`, lost = e => { if (!h.alive) throw e; return 'moved'; }; say(ctx, `Opening the edit box: ${name}`);
  // The page may still be loading after the last save. Asked again with the same number, it never presses twice.
  const tap = async x => { const go = () => h.call('tap', n + x, kind, names).catch(lost), o = await go(); if (o !== 'moved') return o; await h.settle(); await rest(ctx, 900); return go(); };
  let open = await tap('a'); if (open === 'none' && !h.last) { await visit(ctx, h, where, true); open = await tap('b'); } h.last = null; if (open === 'moved') await h.settle();
  if (['none', 'closed'].includes(open) && DIRECT[kind]) { say(ctx, `Trying the direct way to ${name}`); await h.open((ctx.practice ? home(ctx) : page(ctx.store)?.url || home(ctx)) + DIRECT[kind]); }
  if (open === 'none' && !DIRECT[kind]) throw stop('no_box', name); say(ctx, `Writing the new text: ${name}`); await rest(ctx, 500);
  const r = await h.call('put', n + 'p', kind, value).catch(e => { if (!h.alive) throw e; return { at: 'moved' }; }); if (WHY[r.at]) throw stop(r.at, name, r.said); if (r.at === 'moved') await h.settle();
}
async function one(ctx, h, where, kind, value, names, name) {
  await visit(ctx, h, where); await edit(ctx, h, where, kind, value, names, name); say(ctx, `Saved. Checking that it is on your page: ${name}`); await rest(ctx, 900); if (!has(await visit(ctx, h, where, true), kind, value)) throw stop('unseen', name);
}
async function put(ctx, t, h) {
  const base = home(ctx), name = PARTS[t.part];
  if (t.part === 'headline' || t.part === 'about') return one(ctx, h, base, t.part, t.better, [], name);
  if (t.part === 'experience') { const names = parse(t.spot, []); return one(ctx, h, base + 'details/experience/', 'job', t.better, names, names.join(', ') || name); }
  // Skills go in one after the other. Afterwards one look tells which of them are there.
  const where = base + 'details/skills/', all = t.better.split(/\s*[,\n]\s*/).filter(Boolean), old = await visit(ctx, h, where);
  for (const s of all.filter(x => !has(old, 'skill', x))) { try { await edit(ctx, h, where, 'skill', s, [], s); } catch (e) { if (!e.at) throw e; say(ctx, e.message); await visit(ctx, h, where, true); } await rest(ctx, 700); }
  say(ctx, 'Checking that the skills are on your page'); const after = await visit(ctx, h, where, true), missed = all.filter(x => !has(after, 'skill', x)); if (missed.length) throw Object.assign(new Error(`These skills did not go in: ${missed.join(', ')}. Add them on the page yourself, or try again.`), { at: 'skills' });
}
// Puts every approved text on the page, one after the other. New ones that are approved meanwhile join in.
async function save(ctx, id = '') {
  allowed(ctx); const { store } = ctx, next = () => store.all("SELECT * FROM linkedin_tip WHERE state='approved' AND part<>'other' AND problem IS NULL").sort((a, b) => ORDER.indexOf(a.part) - ORDER.indexOf(b.part) || (a.at < b.at ? -1 : 1))[0]; let good = 0, bad = 0, h = null;
  if (id) { const t = row(store, id); if (t.state !== 'approved') throw new Error('Approve the text first.'); store.run('UPDATE linkedin_tip SET problem=NULL WHERE id=?', id); }
  if (next()) ctx.siteFresh?.('linkedin');
  try {
    for (let t; (t = next());) {
      h = await ctx.siteWindow('linkedin'); say(ctx, `Starting with ${PARTS[t.part]}`, t.id);
      try { await put(ctx, t, h); finish(store, t); good++; say(ctx, `${PARTS[t.part]}: it is on your page`); await rest(ctx, 1200); } catch (e) { store.run('UPDATE linkedin_tip SET problem=? WHERE id=?', clean(e.message, 400), t.id); bad++; say(ctx, e.message); if (h?.alive && !e.shown) await yours(h, 'LinkedIn needs you', e.message); ctx.notify?.('linkedin', { text: e.message }); ctx.siteDone?.('linkedin'); h = null; if (!e.at || bad > 1) break; }
    }
    if (h?.alive && good) { say(ctx, 'Reading your page again', null); await look(ctx, h).catch(() => {}); } if (h?.alive && !bad) h.close(); say(ctx, bad ? `${good} saved, ${bad} ${bad === 1 ? 'needs' : 'need'} you.` : 'Everything you approved is on your page.', null);
  } finally { Object.assign(stateOf(store), { now: '', tip: null }); ctx.changed?.(); }
  return { good, bad };
}

// ---------- the screen ----------
function view(store) {
  const p = page(store), s = stateOf(store), v = p?.view && { ...p.view, jobs: jobsOf(part(p.view, 'Experience')), skills: skillsOf(part(p.view, 'Skills')) }, c = P.contact(store);
  return { address: mine(store), page: p && { at: p.at, from: p.from, length: p.text.length, url: p.url || '', picture: !!p.shot, view: v, text: v?.sections.length ? '' : p.text, other: !!(v?.name && c.last_name && !norm(v.name).includes(norm(c.last_name))) }, score: v ? score(store, v) : null, doing: { now: s.now, tip: s.tip, log: s.log }, tones: Object.entries(TONES).map(([k, t]) => [k, t[0]]), parts: ORDER.filter(k => k !== 'other').map(k => [k, PARTS[k]]),
    tips: store.all("SELECT * FROM linkedin_tip WHERE state<>'dropped'").sort((a, b) => ORDER.indexOf(a.part) - ORDER.indexOf(b.part) || (a.at < b.at ? -1 : 1)).map(t => ({ ...t, label: t.part === 'experience' ? parse(t.spot, []).join(', ') || PARTS[t.part] : PARTS[t.part], limit: LIMIT[t.part] })), locked: sources.list(store).find(x => x.id === 'linkedin')?.locked !== false };
}
module.exports = { PARTS, address, setAddress, split, jobsOf, skillsOf, score, scan, paste, suggest, again, approve, drop, done, save, view, picture: store => page(store)?.shot || '' };
