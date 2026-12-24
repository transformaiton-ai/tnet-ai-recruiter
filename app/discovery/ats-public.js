// Public job feeds of Greenhouse, Ashby and Lever: no login, no browser. From TNet Jobs Finder (model.mjs).
const { createHash } = require('node:crypto');
const boards = require('./boards.json');

const boardKey = b => b.provider + ':' + b.slug;
const clean = (v, max = 240) => String(v ?? '').trim().slice(0, max);

function cleanUrl(value) {
  if (!value) return '';
  let u;
  try { u = new URL(value); } catch { throw new Error('Enter a full http or https posting link.'); }
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) throw new Error('Enter a public posting link.');
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^utm_|^gh_src$|^ref$/i.test(k)) u.searchParams.delete(k);
  return u.href;
}

const plain = value => String(value || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<\/(?:p|li|div)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, ' ').trim();

function normalize(job) {
  const title = clean(job.title), company = clean(job.company);
  if (!title || !company) throw new Error('Enter both a job title and company.');
  const url = cleanUrl(job.url), location = clean(job.location);
  const key = url || [company, title, location].join('|').toLowerCase();
  return { id: createHash('sha256').update(key).digest('hex').slice(0, 24), title, company, location, url,
    description: clean(job.description, 30000), source: clean(job.source || 'Manual', 80), salary: clean(job.salary), date: clean(job.date, 35) };
}

function matchJobs(jobs, query, location) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const locations = location.toLowerCase().split(/\s*,\s*/).filter(Boolean);
  return jobs.filter(j => terms.every(t => (j.title + ' ' + j.company + ' ' + j.description).toLowerCase().includes(t)) && (!locations.length || locations.some(l => j.location.toLowerCase().includes(l))));
}

async function scanBoard(board, request = fetch) {
  const slug = encodeURIComponent(board.slug);
  const urls = { Greenhouse: `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`, Ashby: `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`, Lever: `https://api.lever.co/v0/postings/${slug}?mode=json` };
  const res = await request(urls[board.provider], { signal: AbortSignal.timeout(18000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json(), rows = Array.isArray(data) ? data : data.jobs;
  if (!Array.isArray(rows)) throw new Error('Unexpected board response');
  return rows.filter(j => j.isListed !== false).map(j => normalize({ title: j.title || j.text, company: board.name,
    location: [j.location?.name || (typeof j.location === 'string' ? j.location : '') || j.categories?.location, j.isRemote || j.workplaceType === 'remote' ? 'Remote' : ''].filter(Boolean).join(' · '),
    url: j.absolute_url || j.jobUrl || j.hostedUrl, description: plain(j.content || j.descriptionPlain || j.descriptionHtml),
    salary: j.compensation?.compensationTierSummary || j.salaryDescriptionPlain || '', date: j.first_published || j.publishedAt || (j.createdAt ? new Date(j.createdAt).toISOString() : ''), source: board.provider }));
}

// Scans the given boards six at a time. One board failing never hides the others.
async function discover(targets, query, place, request = fetch) {
  if (!targets.length) throw new Error('Select at least one employer under Boards.');
  const results = [], failures = [];
  let next = 0;
  const worker = async () => { while (next < targets.length) { const b = targets[next++]; try { results.push(...matchJobs(await scanBoard(b, request), query, place)); } catch (e) { failures.push(`${b.name} (${e.cause?.code || e.message})`); } } };
  await Promise.all(Array.from({ length: Math.min(6, targets.length) }, worker));
  if (failures.length === targets.length) throw new Error('No boards responded. Check your connection. ' + failures.join(', '));
  const unique = [...new Map(results.map(j => [j.id, j])).values()].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0) || a.title.localeCompare(b.title));
  return { results: unique, failures, checked: targets.length - failures.length, total: targets.length };
}

module.exports = { boards, boardKey, clean, cleanUrl, plain, normalize, matchJobs, scanBoard, discover };
