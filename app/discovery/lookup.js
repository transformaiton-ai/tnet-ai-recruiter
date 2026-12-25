// Paste-a-link capture (from TNet Jobs Finder), and the check that a job is still open before applying.
const { boards, clean, normalize, plain, scanBoard, cleanUrl, boardFromUrl, fill } = require('./ats-public');

async function lookupPosting(value, custom = [], request = fetch) {
  const u = new URL(cleanUrl(value)), parts = u.pathname.split('/').filter(Boolean);
  let b; try { b = boardFromUrl(value); } catch { throw new Error('I can read direct links on Greenhouse, Ashby, Lever, SmartRecruiters, Workable and Recruitee. For other sites, paste the job text instead.'); }
  const id = b.provider === 'Greenhouse' && parts[1] === 'jobs' ? parts[2] : b.provider === 'Workable' ? parts[2] || parts[1] : b.provider === 'Recruitee' ? parts.at(-1) : parts[1];
  if (!/^[-\w%.]{1,140}$/.test(id || '')) throw new Error('That link opens a list of jobs. Open one job and paste its link.');
  const board = [...boards, ...custom].find(x => x.provider === b.provider && x.slug.toLowerCase() === b.slug.toLowerCase()) || b;
  if (['Greenhouse', 'Lever'].includes(b.provider)) {
    const endpoint = b.provider === 'Greenhouse' ? `https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs/${id}` : `https://api.lever.co/v0/postings/${b.slug}/${id}?mode=json`;
    const resp = await request(endpoint, { signal: AbortSignal.timeout(16000), headers: { Accept: 'application/json' } });
    if (resp.status === 404) throw new Error('This role is no longer listed on the employer board.');
    if (!resp.ok) throw new Error(`The employer did not return this posting (HTTP ${resp.status}).`);
    const j = await resp.json();
    return normalize({ title: j.title || j.text, company: clean(j.company_name || board.name), location: j.location?.name || j.categories?.location, url: j.absolute_url || j.hostedUrl || u.href, source: b.provider, description: plain(j.content || j.descriptionPlain || j.descriptionHtml), salary: j.salaryDescriptionPlain, date: j.first_published });
  }
  const j = (await scanBoard(board, request)).find(x => new URL(x.url).pathname.split('/').some(p => p === id || p.split('-')[0] === id.split('-')[0] && b.provider === 'SmartRecruiters'));
  if (!j) throw new Error('This role is no longer listed on the employer board.');
  return fill(j, request);
}

const CLOSED = /(no longer (accepting|available|open|listed)|position (has been|is) (filled|closed)|job (is|has) (closed|expired|been filled)|posting (is|has) (closed|expired)|this job is no longer|not accepting applications)/i;
// true, false, or null when the page can't tell.
async function stillOpen(job, request = fetch) {
  if (!job.apply_url) return null;
  try {
    try { await lookupPosting(job.apply_url, [], request); return true; } catch (e) { if (/no longer listed/.test(e.message)) return false; if (!/I can read direct links|opens a list/.test(e.message)) return null; }
    const res = await request(job.apply_url, { signal: AbortSignal.timeout(15000), headers: { Accept: 'text/html' } });
    if ([404, 410].includes(res.status)) return false;
    return res.ok ? !CLOSED.test(plain((await res.text()).slice(0, 400000))) : null;
  } catch { return null; }
}
module.exports = { lookupPosting, stillOpen };
