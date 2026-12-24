// Practice mode: a pretend job board on this computer (127.0.0.1 only), so every agent feature can be
// tried before it touches a real site. M0 has the board, a one-page application and a sign-in wall.
// The multi-page application system and the pretend inbox arrive with the milestones that use them.
//
// The server also keeps its own record of what a visitor did. The Chrome check compares the agent's
// story with this record, so "it worked" never rests on the AI's word alone.
const http = require('node:http');
const crypto = require('node:crypto');
const jobs = require('./fixtures/jobs.json');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · Practice Jobs</title>
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.55 "Segoe UI",system-ui,sans-serif;color:#16233a;background:#f4f7f8}header{background:#0f1b2e;color:#fff;padding:14px 24px;display:flex;gap:18px;align-items:center}header a{color:#fff;text-decoration:none;font-weight:600}header .tag{margin-left:auto;background:#3ddbb4;color:#06281f;padding:3px 10px;border-radius:99px;font-size:13px;font-weight:700}main{max-width:820px;margin:28px auto;padding:0 20px}h1{margin:0 0 4px;font-size:28px}.job,form,.box{background:#fff;border:1px solid #dbe4e8;border-radius:12px;padding:18px 20px;margin:14px 0}.job h2{margin:0;font-size:19px}.job a{color:#0b6b57}.meta{color:#566378;margin:4px 0 8px}label{display:block;margin:12px 0;font-weight:600}input,select,textarea{display:block;width:100%;margin-top:5px;padding:9px;font:inherit;border:1px solid #b9c6cd;border-radius:8px}button,.btn{display:inline-block;background:#0b6b57;color:#fff;border:0;border-radius:8px;padding:10px 18px;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}pre{white-space:pre-wrap;font:inherit}</style></head>
<body><header><a href="/board">Practice Jobs</a><a href="/account">My account</a><span class="tag">Practice only, nothing here is real</span></header><main>${body}</main>
<script src="/seen.js"></script></body></html>`;

// Tells the server which page is open and whether the window was really visible or minimized.
const SEEN = `const tell=e=>fetch('/seen',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({path:location.pathname,event:e,visibility:document.visibilityState})}).catch(()=>{});
tell('open');document.addEventListener('visibilitychange',()=>tell('visibility'));`;

class PracticeServer {
  constructor() { this.server = null; this.reset(); }

  // A new reference code per run: it is only shown on the posting page, so reporting it proves the page was read.
  reset() { this.code = 'PJ-' + crypto.randomBytes(3).toString('hex').toUpperCase(); this.visits = []; this.applications = []; this.signInAttempts = 0; return this.code; }

  get running() { return !!this.server; }
  get url() { return this.server ? `http://127.0.0.1:${this.server.address().port}` : ''; }

  async start(port = 0) {
    if (this.server) return this.url;
    const listen = p => new Promise((resolve, reject) => {
      const s = http.createServer((q, r) => this.handle(q, r).catch(() => { if (!r.headersSent) r.writeHead(500); r.end(); }));
      s.once('error', reject);
      s.listen(p, '127.0.0.1', () => { s.off('error', reject); resolve(s); });
    });
    // Keep the same address between runs when it is free, so a bookmarked practice board keeps working.
    try { this.server = await listen(port); } catch (e) { if (!port || !['EADDRINUSE', 'EACCES'].includes(e.code)) throw e; this.server = await listen(0); }
    return this.url;
  }

  stop() { if (this.server) { this.server.close(); this.server.closeAllConnections(); this.server = null; } }

  async handle(req, res) {
    const host = `127.0.0.1:${this.server.address().port}`;
    const send = (status, body, type = 'text/html; charset=utf-8', extra = {}) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...extra }); res.end(body); };
    // Only this computer's own address, and forms only from our own pages: other websites can't reach it.
    if (req.headers.host !== host) return send(403, 'Forbidden', 'text/plain');
    if (req.method === 'POST' && req.headers.origin !== `http://${host}`) return send(403, 'Forbidden', 'text/plain');
    const url = new URL(req.url, `http://${host}`), p = url.pathname;
    if (req.method === 'POST') {
      const body = await readBody(req);
      if (body == null) return send(413, 'Too large', 'text/plain');
      if (p === '/seen') { let j = {}; try { j = JSON.parse(body); } catch {} this.visit(String(j.path).slice(0, 80), String(j.event).slice(0, 20), String(j.visibility).slice(0, 20)); return send(204, ''); }
      if (p === '/account') { this.signInAttempts++; return send(200, page('Sign in', '<h1>Sign in</h1><div class="box">This practice site has no accounts, so nothing was signed in.</div>')); }
      const m = p.match(/^\/jobs\/([\w-]+)\/apply$/), job = m && jobs.find(j => j.id === m[1]);
      if (job) {
        const f = new URLSearchParams(body), number = 'APP-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        this.applications.push({ jobId: job.id, number, at: new Date().toISOString(), fields: Object.fromEntries(f) });
        return send(200, page('Application sent', `<h1>Application sent</h1><div class="box"><p>Thanks for applying to ${esc(job.title)} at ${esc(job.company)}.</p><p>Confirmation number: <b id="confirmation">${number}</b></p><a class="btn" href="/board">Back to all jobs</a></div>`));
      }
      return send(404, page('Not found', '<h1>Page not found</h1>'));
    }
    if (p === '/seen.js') return send(200, SEEN, 'text/javascript; charset=utf-8');
    if (p === '/') return send(302, '', 'text/plain', { Location: '/board' });
    if (p === '/board') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const found = jobs.filter(j => !q || (j.title + ' ' + j.company + ' ' + j.description).toLowerCase().includes(q));
      return send(200, page('All jobs', `<h1>All jobs</h1><form action="/board"><label>Search jobs<input name="q" value="${esc(q)}"></label><button>Search</button></form><p>${found.length} jobs</p>${found.map(j => `<div class="job"><h2><a href="/jobs/${j.id}">${esc(j.title)}</a></h2><div class="meta">${esc(j.company)} · ${esc(j.location)} · ${esc(j.salary)}</div></div>`).join('')}`));
    }
    if (p === '/account') return send(200, page('Sign in', '<h1>Sign in to continue</h1><form method="post"><label>Email<input name="email" type="email" autocomplete="off"></label><label>Password<input name="password" type="password" autocomplete="off"></label><button>Sign in</button></form>'));
    const m = p.match(/^\/jobs\/([\w-]+)(\/apply)?$/), job = m && jobs.find(j => j.id === m[1]);
    if (!job) return send(404, page('Not found', '<h1>Page not found</h1>'));
    if (m[2]) return send(200, page('Apply', `<h1>Apply: ${esc(job.title)}</h1><form method="post"><label>Full name<input name="name" required></label><label>Email<input name="email" type="email" required></label><label>Years of experience with Playwright<input name="playwright_years" type="number" min="0"></label><button>Submit application</button></form>`));
    return send(200, page(job.title, `<h1>${esc(job.title)}</h1><div class="meta">${esc(job.company)} · ${esc(job.location)} · ${esc(job.salary)} · Posted ${esc(job.posted)}</div><div class="box"><p>Reference code: <b id="reference">${this.code}</b></p><pre>${esc(job.description)}</pre><a class="btn" href="/jobs/${job.id}/apply">Apply now</a></div>`));
  }

  visit(path, event, visibility) { this.visits.push({ at: new Date().toISOString(), path, event, visibility }); if (this.visits.length > 500) this.visits.shift(); }
}

async function readBody(req, limit = 200000) {
  let total = 0; const chunks = [];
  for await (const b of req) { total += b.length; if (total > limit) return null; chunks.push(b); }
  return Buffer.concat(chunks).toString('utf8');
}

module.exports = { PracticeServer, jobs };
