// The LinkedIn page helper. It reads the user's own page (in Chrome, or as pasted text), suggests better
// wording from confirmed facts only, and after the user approved a text it can put it into LinkedIn's edit
// box. The user presses Save on LinkedIn: that is public and in their name.
const { obj, str, list } = require('../profile/extract');
const { uid, now, clean, long, data, norm, parse } = require('../text');
const P = require('../profile/profile');
const G = require('../resume/guard');
const T = require('../resume/terms');
const sources = require('../discovery/sources');

const PARTS = { headline: 'Headline', about: 'About', experience: 'Experience', skills: 'Skills', other: 'More ideas' }, LIMIT = { headline: 220, about: 2600, experience: 2000, skills: 400, other: 400 };
const PAGE = { headline: 'edit/intro/', about: 'edit/forms/summary/new/' }, BOX = { headline: /headline/i, about: /\babout\b|summary/i }, ROOT = 'https://www.linkedin.com/in/me/';
const root = ctx => ctx.linkedinPage?.() || ROOT;
function allowed(ctx) { if (ctx.practice) return; const s = sources.list(ctx.store).find(x => x.id === 'linkedin'); if (!s || s.locked) throw new Error('Read and accept the LinkedIn warning under Boards first. Or paste the text of your page here instead; that needs no warning.'); }
const page = store => store.setting('linkedinPage', null);

// Opens the user's own page and keeps its text on this computer.
async function scan(ctx) {
  allowed(ctx); const h = await ctx.siteWindow('linkedin'); await h.open(root(ctx)); const p = await h.read();
  if (p.flags.captcha || p.flags.warning) { ctx.siteStop?.('linkedin', 'LinkedIn asked for a check.'); h.show('Check needed'); throw new Error('LinkedIn wants a check that only you can do. Do it there, then try again tomorrow.'); }
  if (p.flags.password || await h.call('signedOut')) { h.show('Sign in'); throw new Error('You are not signed in to LinkedIn there. Sign in, then press Read my page again.'); }
  return paste(ctx, await h.call('article'), 'your page');
}
function paste(ctx, text, from = 'what you pasted') { const t = long(text, 16000); if (t.length < 120) throw new Error('There is too little text to work with. On your LinkedIn page press Ctrl+A, then Ctrl+C, and paste it here.'); ctx.store.saveSetting('linkedinPage', { at: now(), text: t, from }); ctx.changed?.(); return t.length; }

const TIPS = obj({ tips: { type: 'array', maxItems: 12, items: obj({ part: { type: 'string', enum: Object.keys(PARTS) }, where: str, current: str, sentences: list(obj({ text: str, refs: list(str) })), why: str }) } });
async function suggest(ctx) {
  const { store } = ctx, mine = page(store), p = P.verified(store); if (!mine) throw new Error('Let Alo read your page first, or paste its text.'); if (!P.contactReady(store) || !p.experience.length) throw new Error('Confirm your contact details and at least one job under Career profile first.');
  const short = P.shortBrief(p), b = G.basis(p);
  const r = await ctx.brain.careful('linkedin', `You improve a job seeker's LinkedIn page so recruiters find them and want to write. Compare the page with the confirmed facts and return the changes that matter most, best first.
- part: headline, about, experience (one tip for each job that needs it, "where" is the job title and company as the page shows them), skills, or other.
- current: what the page says now, copied word for word and shortened to 300 characters, or "" when it is missing.
- sentences: the complete new text, sentence by sentence, each with the ids of the facts behind it. headline: one line under 200 characters with the job title recruiters search for and two real strengths. about: 5 to 8 short sentences in the first person, the best result first. experience: 2 to 4 result lines. skills: one sentence per skill, only the skill's name, and only skills the page does not list yet.
- other: advice in one or two sentences about something the page lacks, with no facts in it. Leave refs empty.
- why: one plain sentence to the person ("you") on why the change helps.
Never write anything the facts do not say. Leave a part out when it is good already.

${data('CONFIRMED FACTS', short.text)}
${data('GOAL', p.prefs.dream_role || p.contact.headline || '')}
${data('THE PAGE NOW', mine.text, 14000)}`, TIPS);
  const out = [], dropped = []; for (const x of r.tips) {
    const good = x.sentences.map(s => ({ text: clean(s.text, 600), refs: s.refs.map(k => short.id(k)).filter(Boolean) })).filter(s => s.text && (x.part === 'other' || (x.part === 'skills' ? T.has(b.pad, s.text) || p.facts.some(f => norm(f.label) === norm(s.text)) : !G.check(s.text, s.refs, b, { loose: true }).length))); if (good.length < x.sentences.length) dropped.push(x.part);
    const text = good.map(s => s.text).join(x.part === 'skills' ? ', ' : x.part === 'experience' ? '\n' : ' ').slice(0, LIMIT[x.part]); if (text) out.push({ part: x.part, current: [['experience', 'other'].includes(x.part) ? clean(x.where, 160) : '', clean(x.current, 600)].filter(Boolean).join('\n'), better: text, why: clean(x.why, 300) });
  }
  if (!out.length) throw new Error('No suggestion passed the truth check. Add more facts to your profile and try again.');
  store.tx(() => { store.run("DELETE FROM linkedin_tip WHERE state IN ('new','dropped')"); for (const t of out) store.run("INSERT INTO linkedin_tip (id,part,current,better,why,state,at) VALUES (?,?,?,?,?,'new',?)", uid('tip'), t.part, t.current, t.better, t.why, now()); }); ctx.changed?.(); return { made: out.length, dropped };
}
const row = (store, id) => { const t = store.get('SELECT * FROM linkedin_tip WHERE id=?', id); if (!t) throw new Error('That suggestion is gone.'); return t; };
// Approving keeps the user's own wording, but a claim that is not in the profile is still held back.
function approve(store, id, text) { const t = row(store, id), v = long(text ?? t.better, LIMIT[t.part]); if (!v) throw new Error('The text is empty.'); const bad = ['other', 'skills'].includes(t.part) ? [] : G.check(v, [], G.basis(P.verified(store)), { loose: true }); if (bad.length) throw new Error(`${bad[0].why} Change it, or add it to your profile first.`); store.run("UPDATE linkedin_tip SET better=?, state='approved', at=? WHERE id=?", v, now(), id); return v; }
const drop = (store, id) => store.run("UPDATE linkedin_tip SET state='dropped', at=? WHERE id=?", now(), id);
// Puts an approved text into the edit box. When no box fits, the caller copies the text for the user.
async function fill(ctx, id) {
  allowed(ctx); const { store } = ctx, t = row(store, id); if (!['approved', 'filled'].includes(t.state)) throw new Error('Approve the text first.'); const h = await ctx.siteWindow('linkedin'); let done = false;
  if (PAGE[t.part]) { await h.open(root(ctx) + PAGE[t.part]); const p = await h.read(); if (p.flags.password) { h.show('Sign in'); throw new Error('Sign in to LinkedIn there first, then press this again.'); } const f = p.fields.find(x => ['text', 'textarea'].includes(x.type) && BOX[t.part].test(x.label)); if (f) done = !!(await h.fill(f, t.better)); } else await h.open(root(ctx));
  h.show(done ? 'Press Save' : 'Your turn'); if (done) store.run("UPDATE linkedin_tip SET state='filled', at=? WHERE id=?", now(), id); ctx.changed?.(); return { done, part: PARTS[t.part], text: t.better };
}
const ORDER = Object.keys(PARTS);
function view(store) { const p = page(store); return { page: p && { at: p.at, from: p.from, length: p.text.length }, tips: store.all("SELECT * FROM linkedin_tip WHERE state<>'dropped'").sort((a, b) => ORDER.indexOf(a.part) - ORDER.indexOf(b.part)).map(t => ({ ...t, label: PARTS[t.part], limit: LIMIT[t.part], canFill: !!PAGE[t.part] })), locked: sources.list(store).find(x => x.id === 'linkedin')?.locked !== false }; }
module.exports = { PARTS, scan, paste, suggest, approve, drop, fill, view, parse };
