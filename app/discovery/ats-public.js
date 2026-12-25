// Public job feeds: no login, no browser. Greenhouse, Ashby and Lever come from TNet Jobs Finder
// (model.mjs); SmartRecruiters, Workable, Recruitee, Remote OK and We Work Remotely are new here.
const { createHash } = require('node:crypto');
const boards = require('./boards.json');

const boardKey = b => b.provider + ':' + b.slug;
const clean = (v, max = 240) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function cleanUrl(value) {
  if (!value) return '';
  let u;
  try { u = new URL(value); } catch { throw new Error('Enter a full http or https posting link.'); }
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) throw new Error('Enter a public posting link.');
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^utm_|^gh_src$|^ref$|^source$|^src$|^trk/i.test(k)) u.searchParams.delete(k);
  return u.href;
}

const ENTITY = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', hellip: '…', eacute: 'é' };
const decode = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, parseInt(e.replace(/^#x?/i, ''), /^#x/i.test(e) ? 16 : 10) || 32)) : ENTITY[e.toLowerCase()] ?? m));
const plain = value => decode(decode(String(value || '')).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<li[^>]*>/gi, '\n- ').replace(/<\/(?:p|li|div|h\d|ul)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

function normalize(job) {
  const title = clean(job.title), company = clean(job.company);
  if (!title || !company) throw new Error('Enter both a job title and company.');
  const url = cleanUrl(job.url), location = clean(job.location);
  const key = url || [company, title, location].join('|').toLowerCase();
  return { id: createHash('sha256').update(key).digest('hex').slice(0, 24), title, company, location, url,
    description: String(job.description ?? '').trim().slice(0, 30000), source: clean(job.source || 'Manual', 80), salary: clean(job.salary), date: clean(job.date, 35) };
}

function matchJobs(jobs, query, location) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const locations = location.toLowerCase().split(/\s*,\s*/).filter(Boolean);
  return jobs.filter(j => terms.every(t => (j.title + ' ' + j.company + ' ' + j.description).toLowerCase().includes(t)) && (!locations.length || locations.some(l => j.location.toLowerCase().includes(l))));
}

const list = rows => { if (!Array.isArray(rows)) throw new Error('Unexpected board response'); return rows; };
const tolerant = (rows, make) => rows.flatMap(r => { try { return [normalize(make(r))]; } catch { return []; } });
const PROVIDERS = {
  Greenhouse: { id: 'greenhouse', url: s => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs?content=true` },
  Ashby: { id: 'ashby', url: s => `https://api.ashbyhq.com/posting-api/job-board/${s}?includeCompensation=true` },
  Lever: { id: 'lever', url: s => `https://api.lever.co/v0/postings/${s}?mode=json` },
  SmartRecruiters: { id: 'smartrecruiters', url: (s, q) => `https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=100${q ? '&q=' + encodeURIComponent(q) : ''}`,
    read: (d, b) => tolerant(list(d.content), j => ({ title: j.name, company: j.company?.name || b.name, location: [j.location?.fullLocation || [j.location?.city, j.location?.region, String(j.location?.country || '').toUpperCase()].filter(Boolean).join(', '), j.location?.remote ? 'Remote' : ''].filter(Boolean).join(' · '), url: `https://jobs.smartrecruiters.com/${b.slug}/${j.id}`, date: j.releasedDate, source: 'SmartRecruiters' })) },
  Workable: { id: 'workable', url: s => `https://apply.workable.com/api/v1/widget/accounts/${s}?details=true`,
    read: (d, b) => tolerant(list(d.jobs), j => ({ title: j.title, company: d.name || b.name, location: [[j.city, j.state, j.country].filter(Boolean).join(', '), j.telecommuting ? 'Remote' : ''].filter(Boolean).join(' · '), url: j.url || j.shortlink, description: plain(j.description), date: j.published_on || j.created_at, source: 'Workable' })) },
  Recruitee: { id: 'recruitee', url: s => `https://${s}.recruitee.com/api/offers/`,
    read: (d, b) => tolerant(list(d.offers), j => ({ title: j.title, company: j.company_name || b.name, location: [j.location, j.remote ? 'Remote' : ''].filter(Boolean).join(' · '), url: j.careers_url, description: plain(`${j.description || ''}\n${j.requirements || ''}`), salary: j.salary?.min ? `${j.salary.min} to ${j.salary.max} ${j.salary.currency || ''}` : '', date: String(j.published_at || j.created_at || '').replace(' UTC', 'Z').replace(' ', 'T'), source: 'Recruitee' })) },
};
const providerId = name => PROVIDERS[name]?.id;

async function json(url, request) {
  const res = await request(url, { signal: AbortSignal.timeout(18000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}
async function scanBoard(board, request = fetch, query = '') {
  const p = PROVIDERS[board.provider]; if (!p) throw new Error('Unknown job system.');
  const data = await json(p.url(encodeURIComponent(board.slug), query), request);
  if (p.read) return p.read(data, board);
  return list(Array.isArray(data) ? data : data.jobs).filter(j => j.isListed !== false).map(j => normalize({ title: j.title || j.text, company: board.name,
    location: [j.location?.name || (typeof j.location === 'string' ? j.location : '') || j.categories?.location, j.isRemote || j.workplaceType === 'remote' ? 'Remote' : ''].filter(Boolean).join(' · '),
    url: j.absolute_url || j.jobUrl || j.hostedUrl, description: plain(j.content || (j.descriptionPlain ? [j.descriptionPlain, ...(j.lists || []).map(l => `${l.text}\n${l.content}`), j.additionalPlain].filter(Boolean).join('\n') : j.descriptionHtml)),
    salary: j.compensation?.compensationTierSummary || j.salaryDescriptionPlain || (j.salaryRange?.min ? `$${j.salaryRange.min} to $${j.salaryRange.max} ${j.salaryRange.interval || ''}` : ''), date: j.first_published || j.publishedAt || (j.createdAt ? new Date(j.createdAt).toISOString() : ''), source: board.provider }));
}
// SmartRecruiters lists have no text; it takes one more request per job, so only wanted jobs get one.
async function fill(job, request = fetch) {
  const m = job.url.match(/^https:\/\/jobs\.smartrecruiters\.com\/([\w-]+)\/([\w-]+)/); if (!m || job.description) return job;
  const d = await json(`https://api.smartrecruiters.com/v1/companies/${m[1]}/postings/${m[2]}`, request), s = d.jobAd?.sections || {};
  return { ...job, description: plain(['jobDescription', 'qualifications', 'additionalInformation'].map(k => s[k]?.text || '').join('\n')).slice(0, 30000) };
}

// Feeds that list many companies in one request.
const FEEDS = {
  remoteok: async request => tolerant((await json('https://remoteok.com/api', request)).filter(j => j.position), j => ({ title: j.position, company: j.company, location: [j.location, 'Remote'].filter(Boolean).join(' · '), url: j.url, description: plain(j.description), salary: j.salary_min ? `$${j.salary_min} to $${j.salary_max} a year` : '', date: j.date, source: 'Remote OK' })),
  weworkremotely: async request => {
    const res = await request('https://weworkremotely.com/remote-jobs.rss', { signal: AbortSignal.timeout(20000) }); if (!res.ok) throw new Error('HTTP ' + res.status);
    const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? m[1].replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '') : ''; };
    return tolerant([...(await res.text()).matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]), x => { const [company, ...title] = plain(tag(x, 'title')).split(': '); return { title: title.join(': '), company, location: `${plain(tag(x, 'region'))} · Remote`, url: plain(tag(x, 'link')), description: plain(tag(x, 'description')), date: tag(x, 'pubDate'), source: 'We Work Remotely' }; });
  },
};

// Scans the given boards six at a time. One board failing never hides the others.
async function pool(items, size, fn) { let next = 0; await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (next < items.length) await fn(items[next++]); })); }
async function discover(targets, query, place, request = fetch) {
  if (!targets.length) throw new Error('Select at least one employer under Boards.');
  const results = [], failures = [];
  await pool(targets, 6, async b => { try { results.push(...matchJobs(await scanBoard(b, request), query, place)); } catch (e) { failures.push(`${b.name} (${e.cause?.code || e.message})`); } });
  if (failures.length === targets.length) throw new Error('No boards responded. Check your connection. ' + failures.join(', '));
  const unique = [...new Map(results.map(j => [j.id, j])).values()].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0) || a.title.localeCompare(b.title));
  return { results: unique, failures, checked: targets.length - failures.length, total: targets.length };
}

// The careers page of a company that uses one of the six systems, from any link on it.
function boardFromUrl(value) {
  const u = new URL(cleanUrl(value)), parts = u.pathname.split('/').filter(Boolean), h = u.hostname;
  const hit = ['job-boards.greenhouse.io', 'boards.greenhouse.io', 'job-boards.eu.greenhouse.io'].includes(h) ? ['Greenhouse', u.searchParams.get('for') || parts[0]] : h === 'jobs.ashbyhq.com' ? ['Ashby', decodeURIComponent(parts[0] || '')] : h === 'jobs.lever.co' ? ['Lever', parts[0]] : /^(jobs|careers)\.smartrecruiters\.com$/.test(h) ? ['SmartRecruiters', parts[0]] : h === 'apply.workable.com' ? ['Workable', parts[0]] : h.endsWith('.recruitee.com') ? ['Recruitee', h.split('.')[0]] : null;
  if (!hit || !/^[-\w. ]{1,90}$/.test(hit[1] || '')) throw new Error('Paste a careers page link on Greenhouse, Lever, Ashby, SmartRecruiters, Workable or Recruitee.');
  return { provider: hit[0], slug: hit[1], name: hit[1].replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) };
}

module.exports = { boards, boardKey, clean, cleanUrl, plain, normalize, matchJobs, scanBoard, discover, fill, pool, boardFromUrl, providerId, PROVIDERS, FEEDS };
