// Pay: reads ranges out of postings, keeps a local table of every range seen, and adds official US
// numbers (BLS, Occupational Employment and Wage Statistics) for the routes.
const { words, now } = require('../text');

const NUM = String.raw`\$?\s*(\d{1,3}(?:,\d{3})+(?:\.\d\d)?|\d+(?:\.\d+)?)\s*(k)?`;
const RANGE = new RegExp(NUM + String.raw`\s*(?:USD)?\s*(?:/\s*(?:yr|year|hr|hour))?\s*(?:-|–|—|to|and)\s*` + NUM, 'gi');
const HOURLY = /(per|an|\/|a)\s*(hour|hr)\b|\bhourly\b/i;

function parsePay(text) {
  const t = String(text || '');
  const good = [];
  for (const m of t.matchAll(RANGE)) {
    if (!m[0].includes('$') && !/usd|k\b/i.test(t.slice(Math.max(0, m.index - 5), m.index + m[0].length + 5))) continue;
    let low = Number(m[1].replace(/,/g, '')), high = Number(m[3].replace(/,/g, ''));
    if (m[4] && !m[2] && low < 1000) low *= 1000; else if (m[2]) low *= 1000;
    if (m[4]) high *= 1000;
    const near = t.slice(m.index, m.index + m[0].length + 40), hourly = HOURLY.test(near) || (high < 400 && low >= 10);
    if (/(million|billion|\bM\b|\bB\b)/.test(t.slice(m.index + m[0].length, m.index + m[0].length + 9))) continue;
    if (low > high || (hourly ? low < 8 || high > 1000 : low < 15000 || high > 2000000)) continue;
    good.push({ low: Math.round(low), high: Math.round(high), basis: hourly ? 'hour' : 'year', text: m[0].trim() });
  }
  return good[0] || null;
}

const LEVELS = [['lead', /\b(lead|principal|staff|head|architect)\b/i], ['manager', /\b(manager|director|vp|chief)\b/i], ['senior', /\b(senior|sr\.?)\b/i], ['junior', /\b(junior|jr\.?|entry|intern|associate|graduate)\b/i]];
const levelOf = title => (LEVELS.find(([, r]) => r.test(title)) || ['mid'])[0];
const FAMILIES = [['qa', /\b(qa|quality|test|tester|testing|sdet)\b/i], ['data', /\b(data|analytics|bi)\b/i], ['devops', /\b(devops|sre|reliability|platform|infrastructure|cloud)\b/i], ['security', /\b(security|cyber)\b/i], ['design', /\b(designer|design|ux|ui)\b/i], ['product', /\b(product|program|project) (manager|owner|lead)\b/i], ['software', /\b(software|developer|engineer|programmer|frontend|backend|full.?stack|mobile|ios|android)\b/i], ['sales', /\b(sales|account executive|business development)\b/i], ['marketing', /\b(marketing|growth|content|seo|brand)\b/i], ['support', /\b(support|customer|success|service)\b/i], ['finance', /\b(finance|account(ant|ing)|controller|audit)\b/i], ['people', /\b(recruiter|people|hr|human resources|talent)\b/i]];
const familyOf = title => (FAMILIES.find(([, r]) => r.test(title)) || [words(title).slice(-1)[0] || 'other'])[0];
const regionOf = location => (/remote/i.test(location || '') ? 'Remote' : (String(location || '').match(/\b([A-Z]{2})\b(?!.*\b[A-Z]{2}\b)/) || [])[1] || String(location || '').split(/[·,]/)[0].trim() || 'Unknown');

function remember(store, job) {
  if (!job.salary_min || !job.salary_max) return;
  store.run('INSERT INTO salary_point VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(job_id) DO UPDATE SET low=excluded.low, high=excluded.high, basis=excluded.basis, seen_at=excluded.seen_at', job.id, familyOf(job.title), levelOf(job.title), regionOf(job.location), /remote/i.test((job.remote || '') + (job.location || '')) ? 1 : 0, job.salary_basis || 'year', job.salary_min, job.salary_max, now());
}
const at = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * q)))];
function market(store, title, { basis = 'year', min = 5 } = {}) {
  const family = familyOf(title), level = levelOf(title);
  let rows = store.all('SELECT * FROM salary_point WHERE family=? AND basis=?', family, basis), scope = 'all levels';
  const same = rows.filter(r => r.level === level); if (same.length >= min) { rows = same; scope = level + ' level'; }
  if (rows.length < min) return null;
  const mid = rows.map(r => (r.low + r.high) / 2).sort((a, b) => a - b);
  return { n: rows.length, low: Math.round(at(mid, 0.25)), median: Math.round(at(mid, 0.5)), high: Math.round(at(mid, 0.75)), basis, scope, family };
}

// National wages for one occupation code, for example 15-1253 (software QA analysts and testers).
async function bls(soc, { cache = {}, request = fetch } = {}) {
  if (!/^\d{2}-\d{4}$/.test(soc || '')) return null;
  if (cache[soc] && Date.now() - Date.parse(cache[soc].at) < 60 * 86400e3) return cache[soc];
  const id = t => `OEUN0000000000000${soc.replace('-', '')}${t}`;
  try {
    const res = await request('https://api.bls.gov/publicAPI/v1/timeseries/data/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seriesid: ['12', '13', '14'].map(id) }), signal: AbortSignal.timeout(12000) });
    const got = Object.fromEntries((await res.json()).Results.series.map(s => [s.seriesID.slice(-2), s.data?.[0]]));
    const v = k => Number(got[k]?.value); if (!(v('13') > 1000)) return null;
    return (cache[soc] = { low: v('12') || v('13'), median: v('13'), high: v('14') || v('13'), year: got['13'].year, at: now() });
  } catch { return null; }
}

module.exports = { parsePay, levelOf, familyOf, regionOf, remember, market, bls };
