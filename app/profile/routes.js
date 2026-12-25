// Career routes (SPEC 6.1): 3 to 5 next steps, ranked by pay and fit. The AI picks the routes and cites
// facts by id. Code checks the ids and puts in the pay numbers, so a range always has a real source.
const P = require('./profile');
const { wishes } = require('./interview');
const { obj, str, list } = require('./extract');
const { data, uid, now, clean, parse } = require('../text');
const salary = require('../discovery/salary');

const SCHEMA = obj({ routes: { type: 'array', minItems: 3, maxItems: 5, items: obj({ title: str, why: str, fact_ids: { type: 'array', minItems: 1, items: str }, soc: str, est_low: { type: 'integer' }, est_high: { type: 'integer' }, gaps: list(str), search_titles: { type: 'array', minItems: 2, maxItems: 6, items: str } }) } });

async function build(store, brain, { cache = {}, request } = {}) {
  const p = P.verified(store);
  if (!p.experience.length || p.facts.length < 3) throw new Error('Confirm at least one job and a few skills first. Routes are built only from confirmed facts.');
  const short = P.shortBrief(p);
  const r = await brain.careful('routes', `You are a career advisor. Suggest 3 to 5 realistic next career routes for this person, best paying realistic route first. Mix the natural next step, a better-paid specialty their facts support, and one stretch.
- why: two short sentences to the person ("you"), quoting their own facts.
- fact_ids: the ids in [brackets] behind the reasons. Use only ids from the profile.
- soc: the closest US SOC occupation code as NN-NNNN.
- est_low and est_high: your honest yearly US dollar estimate.
- gaps: up to 3 things that would help, each with how to close it.
- search_titles: job titles to search for.
Never suggest a route that needs something the profile says they do not have.

${data('CONFIRMED PROFILE', short.text)}
${data('WHAT THEY WANT', wishes(p.prefs))}`, SCHEMA);
  const ids = new Set([...p.facts, ...p.experience, ...p.stories].map(x => x.id));
  const routes = [];
  for (const x of r.routes) {
    const refs = x.fact_ids.map(i => short.id(i) || i).filter(i => ids.has(i)); if (!refs.length) continue;
    const market = salary.market(store, x.title), official = await salary.bls(x.soc, { cache, ...(request ? { request } : {}) });
    const sources = [];
    if (market) sources.push(`${market.n} postings you collected (${market.scope}): $${market.low.toLocaleString('en-US')} to $${market.high.toLocaleString('en-US')}`);
    if (official) sources.push(`US Bureau of Labor Statistics ${official.year}, whole country, occupation ${x.soc}: $${official.low.toLocaleString('en-US')} to $${official.high.toLocaleString('en-US')}, middle $${official.median.toLocaleString('en-US')}`);
    const pay = market || official || { low: x.est_low, high: x.est_high };
    if (!sources.length) sources.push('Alo’s estimate. No postings or official numbers yet.');
    routes.push({ id: uid('route'), title: clean(x.title, 120), why: clean(x.why, 500), refs, low: pay.low, high: pay.high, note: market ? 'from postings' : official ? 'official US wages, no postings yet' : 'estimate, no postings yet', sources, gaps: x.gaps.slice(0, 3), titles: x.search_titles.map(t => clean(t, 80)) });
  }
  if (!routes.length) throw new Error('Alo could not tie any route to your confirmed facts. Confirm more facts and try again.');
  const kept = new Set(store.all('SELECT title FROM career_route WHERE chosen=1').map(x => x.title));
  store.tx(() => {
    store.run('DELETE FROM career_route');
    for (const x of routes) store.run('INSERT INTO career_route (id,title,why,pay_low,pay_high,pay_basis,pay_sources,gaps,chosen,created_at,search_titles,pay_note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', x.id, x.title, JSON.stringify({ text: x.why, refs: x.refs }), x.low, x.high, 'year', JSON.stringify(x.sources), JSON.stringify(x.gaps), kept.has(x.title) ? 1 : 0, now(), JSON.stringify(x.titles), x.note);
  });
  return all(store);
}
function all(store) {
  const p = P.read(store), label = Object.fromEntries([...p.facts.map(f => [f.id, f.label]), ...p.experience.map(e => [e.id, `${e.title} at ${e.employer}`]), ...p.stories.map(s => [s.id, s.title])]);
  return store.all('SELECT * FROM career_route ORDER BY pay_high DESC').map(r => { const w = parse(r.why, { text: '', refs: [] }); return { ...r, why: w.text, facts: w.refs.map(i => label[i]).filter(Boolean), pay_sources: parse(r.pay_sources, []), gaps: parse(r.gaps, []), search_titles: parse(r.search_titles, []) }; });
}
const choose = (store, id, on) => store.run('UPDATE career_route SET chosen=? WHERE id=?', on ? 1 : 0, id);

module.exports = { build, all, choose };
