// Offers side by side (SPEC 6.12). The math is shown, the decision and any acceptance stay the user's.
const { uid, now, clean, long, parse, data } = require('../text');
const P = require('../profile/profile');
const G = require('../resume/guard');
const salary = require('../discovery/salary');
const { obj, str } = require('../profile/extract');

const num = (v, name, max = 1e8) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(/[$,\s]/g, '')); if (!Number.isFinite(n) || n < 0 || n > max) throw new Error(`${name} must be a number.`); return n; };
function save(store, o) {
  const company = clean(o.company, 160), base = num(o.base, 'The pay'); if (!company) throw new Error('Type the company.'); if (!base) throw new Error('Type the pay.'); const basis = o.basis === 'hour' ? 'hour' : 'year';
  const v = [o.applicationId || null, company, clean(o.title, 160), basis, base, num(o.bonus, 'The bonus') || 0, num(o.equity, 'Equity') || 0, num(o.hours, 'Hours per year', 4000) || (basis === 'hour' ? 1880 : null), long(o.benefits, 1000), long(o.notes, 2000), clean(o.deadline, 40)], was = o.id && store.get('SELECT id FROM offer WHERE id=?', o.id);
  if (was) { store.run('UPDATE offer SET application_id=?,company=?,title=?,basis=?,base=?,bonus=?,equity=?,hours=?,benefits=?,notes=?,deadline=? WHERE id=?', ...v, o.id); return o.id; }
  const id = uid('offer'); store.run('INSERT INTO offer (application_id,company,title,basis,base,bonus,equity,hours,benefits,notes,deadline,id,state,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ...v, id, 'open', now()); return id;
}
const yearly = o => Math.round((o.basis === 'hour' ? o.base * (o.hours || 1880) : o.base) + (o.bonus || 0) + (o.equity || 0));
function all(store) { const floor = Number(String(P.pref(store, 'salary_floor')).replace(/\D/g, '')) || 0; return store.all('SELECT * FROM offer ORDER BY created_at DESC').map(o => { const m = salary.market(store, o.title || '', { basis: o.basis }); return { ...o, yearly: yearly(o), market: m, belowFloor: floor > 0 && o.basis === 'year' && o.base < floor, benefits: o.benefits || '', notes: o.notes || '' }; }).sort((a, b) => b.yearly - a.yearly); }
const state = (store, id, s) => { if (!['open', 'accepted', 'declined'].includes(s)) throw new Error('Unknown state.'); store.run('UPDATE offer SET state=? WHERE id=?', s, id); };
const remove = (store, id) => store.run('DELETE FROM offer WHERE id=?', id);
async function negotiate(ctx, id, ask) {
  const { store } = ctx, o = store.get('SELECT * FROM offer WHERE id=?', id); if (!o) throw new Error('That offer is gone.'); const want = num(ask, 'Your number'); if (!want) throw new Error('Type the number you want to ask for.'); const p = P.verified(store), m = salary.market(store, o.title || '', { basis: o.basis }), short = P.shortBrief(p, { max: 7000 }), per = o.basis === 'hour' ? 'an hour' : 'a year', money = n => '$' + Number(n).toLocaleString('en-US');
  const r = await ctx.brain.quick('offer_email', `Write a short, warm and confident email that asks for better pay, in first person, under 150 words. Thank them, name one or two real strengths from the facts, ask for ${money(want)} ${per}, and stay open to talk. Do not accept, decline, threaten, or mention other offers. ${m ? `You may say that similar openings pay ${money(m.low)} to ${money(m.high)}.` : ''} Start with "Hi," and end with "Best," and "${p.contact.first_name} ${p.contact.last_name}".\n\n${data('OFFER', `${o.title} at ${o.company}, ${money(o.base)} ${per}`)}\n${data('FACTS', short.text.replace(/\[\w\d+\] ?/g, ''))}`, obj({ body: str }));
  const body = long(r.body, 3000); return { body, problems: G.check(body, [], G.basis(p), { loose: true, allow: `${o.title} ${o.company} ${want} ${money(want)} ${o.base} ${m ? `${money(m.low)} ${money(m.high)}` : ''}` }).map(x => x.why) };
}
module.exports = { save, all, state, remove, negotiate, yearly, parse };
