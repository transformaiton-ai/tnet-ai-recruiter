// The user's rules for replies (Royal, 2026-12-25). For each kind of mail: no reply, a draft to approve, or a
// reply that goes out by itself. By itself only works for the five plain kinds below, and only with a text the
// user read and confirmed: then exactly that text goes out, with the name, role and time filled in. Changing
// the text takes the confirmation back.
const { clean, long, secrets } = require('../text');

const NAMED = { name: 'their first name', me: 'your name', role: 'the job', company: 'the company', times: 'three free times from your calendar', time: 'the agreed time' };
const KINDS = {
  confirm: { label: 'They name a time for an interview', hint: 'Alo checks your calendar. If you are free, he agrees and books it. If not, he offers other times.', must: 'time', text: 'Hi {name},\n\nThank you for the invitation. {time} works for me. I look forward to talking with you about the {role} role.\n\nBest,\n{me}' },
  scheduling: { label: 'They ask when you have time', hint: 'Alo offers three times that are free in your calendar.', must: 'times', text: 'Hi {name},\n\nThank you for getting back to me. I would be glad to talk about the {role} role. These times work for me:\n{times}\n\nIf none of them suits you, please suggest another.\n\nBest,\n{me}' },
  send_resume: { label: 'They ask for your resume', hint: 'Your resume for that job goes with it.', text: 'Hi {name},\n\nThank you for your message about the {role} role. My resume is attached. I would be glad to tell you more.\n\nBest,\n{me}' },
  follow_up: { label: 'No answer for a week', hint: 'A friendly question to the person you know there.', text: 'Hi {name},\n\nI applied for the {role} role at {company} and wanted to ask if you need anything else from me. I am still very interested and happy to talk.\n\nBest,\n{me}' },
  thank_you: { label: 'The day after an interview', hint: 'A short thank-you note.', text: 'Hi {name},\n\nThank you for your time and the good conversation about the {role} role at {company}. I would be glad to go on to the next step.\n\nBest,\n{me}' },
  answers: { label: 'They ask you questions', hint: 'Alo writes it from your saved answers.', ai: true },
  offer: { label: 'They make you an offer', hint: 'Alo thanks them. He never accepts or declines.', ai: true },
  reply: { label: 'Everything else about a job', hint: 'For example a recruiter who offers a role.', ai: true },
};
const HOW = ['off', 'draft', 'send'], home = ctx => ctx.live || ctx.store;
const PAY = /\$\s?\d|\b\d{2,3}k\b|\b(salary|compensation|hourly rate|pay)\b/i;

function of(ctx, kind) {
  const k = KINDS[kind], saved = home(ctx).setting('mailRules', {})[kind] || {}, text = saved.text || k.text || '';
  return { kind, how: HOW.includes(saved.how) && (saved.how !== 'send' || (!k.ai && saved.ok)) ? saved.how : 'draft', text, ok: !!saved.ok && !k.ai, own: !!saved.text };
}
const all = ctx => ({ note: home(ctx).setting('mailNote', ''), named: NAMED, rules: Object.entries(KINDS).map(([id, k]) => ({ ...of(ctx, id), id, label: k.label, hint: k.hint, ai: !!k.ai, standard: k.text || '', sent: sentAsWritten(ctx.store, id) })) });
// How many replies of this kind the user sent without changing a word: that is what trust is built on.
const sentAsWritten = (store, kind) => store.all("SELECT info_json FROM draft WHERE category=? AND state='sent' AND auto_send_allowed=0", kind).filter(d => !/"edited":true/.test(d.info_json || '')).length;

function save(ctx, kind, { how, text, ok } = {}) {
  const k = KINDS[kind], store = home(ctx); if (!k) throw new Error('Unknown kind of mail.'); const now = of(ctx, kind), next = { how: now.how, text: now.own ? now.text : '', ok: now.ok };
  if (text !== undefined && !k.ai) {
    const t = long(text, 2000).trim(), unknown = [...t.matchAll(/\{([^{}]*)\}/g)].map(m => m[1]).filter(x => !Object.hasOwn(NAMED, x)); if (t.length < 20) throw new Error('The text is too short.');
    if (unknown.length) throw new Error(`I don’t know {${clean(unknown[0], 30)}}. You can use ${Object.keys(NAMED).map(x => `{${x}}`).join(', ')}.`); if (k.must && !t.includes(`{${k.must}}`)) throw new Error(`Keep {${k.must}} in the text. Alo puts ${NAMED[k.must]} there.`);
    const wrong = ['time', 'times'].filter(x => x !== k.must && t.includes(`{${x}}`)); if (wrong.length) throw new Error(`{${wrong[0]}} does not work in this reply.`);
    if (secrets(t).length) throw new Error('Leave ID and card numbers out. AI Recruiter never sends those.'); if (t !== now.text) { next.text = t === k.text ? '' : t; next.ok = false; if (next.how === 'send') next.how = 'draft'; }
  }
  if (ok !== undefined) next.ok = !k.ai && ok === true; if (!next.ok && next.how === 'send') next.how = 'draft';
  if (how !== undefined) {
    if (!HOW.includes(how)) throw new Error('Unknown choice.');
    if (how === 'send') { if (k.ai) throw new Error('Replies of this kind always wait for you.'); if (!next.ok) throw new Error('Read the text and confirm it first. Then Alo can send it by himself.'); if (PAY.test(next.text || k.text)) throw new Error('A reply that talks about pay always waits for you. Take that out of the text first.'); }
    next.how = how;
  }
  store.saveSetting('mailRules', { ...store.setting('mailRules', {}), [kind]: next }); return of(ctx, kind);
}
const saveNote = (ctx, text) => home(ctx).saveSetting('mailNote', long(text, 1000).trim());
const fill = (text, v) => text.replace(/\{(\w+)\}/g, (_, x) => ({ name: v.name || 'there', me: v.me, role: v.role || 'open', company: v.company || 'your company', times: (v.times || []).join('\n'), time: v.time || '' })[x] ?? '');
module.exports = { KINDS, PAY, of, all, save, saveNote, fill };
