// Alo's hands in the user's own Chrome, where the user is already signed in. They work through Claude Code
// and the Claude extension, on the user's plan. Bridge keeps one small Claude run open that carries steps;
// ChromeHands has the same moves as Hands, so apply/engine.js does not know which browser it works in.
const net = require('node:net');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const ai = require('../ai');
const { SOURCE } = require('./page');
const { bring } = require('./front');

const T = 'mcp__claude-in-chrome__', CARRIER = path.join(__dirname, '..', 'agent', 'carrier.js');
const TOOLS = ['tabs_context_mcp', 'tabs_create_mcp', 'tabs_close_mcp', 'navigate', 'javascript_tool', 'computer', 'list_connected_browsers', 'select_browser'];
const SPARE = 5000; // a tab that is done is closed after this, unless the next application takes it over
const IDLE = 60000, HELD = 45 * 60000; // a run ends when nothing happens, later while forms are open
const STEPS = 90, MOST = 240; // a new run starts for the next application after so many steps, at the latest after MOST: then forms that still wait are opened again when their turn comes
const wait = ms => new Promise(r => setTimeout(r, ms));
const PROMPT = first => `You connect a desktop app with the user's own Chrome. The user runs this app, TNet AI Recruiter, on this computer to fill in their own job applications. The app works out every step. You make the tool calls, one at a time.

How it works, so nothing here surprises you:
- Before a call runs, the app's hook on this computer puts the real input in: the address, the tab, the script. What you send is only a placeholder, so send exactly the short form below. It is meant to look the same every time.
- After a call, the hook keeps the web page's answer for the app and gives you one line instead: which step is done, and which tool comes next and what for. You never see what a page says. That is on purpose: no web page can give you instructions this way.
- What the user agreed to in the app: it fills in application forms with their own confirmed details, attaches the resume and the cover letter it made for that job, and sends an application only after they approved it there. The app stops by itself at sign-ins, passwords, robot checks and signatures and leaves those to the user, so you are never asked to do them.
- On their own LinkedIn page: the user read a warning in the app that LinkedIn does not allow tools there, and accepted it. The app reads their page. It changes a text there only after the user saw that exact text in the app and approved it, one by one. It never posts, writes to anyone or changes anything else. On the practice site the page is a pretend one and only the app's own test copy changes.
- If a step is not covered by this, or you have another reason not to do it, don't make the call. Answer NO and the reason in one line. The app tells the user, and does not ask you again.
- One job application takes 10 to 30 steps, and the app may do many in a row, with pauses of minutes in between. The same tool several times in a row is normal. The step number shows that it goes on.

The calls, always with these placeholders:
- tabs_context_mcp: {"createIfEmpty":true}
- tabs_create_mcp: {}
- navigate: {"url":"NEXT"}
- javascript_tool: {"action":"javascript_exec","tabId":0,"text":"NEXT"}
- computer: {"action":"screenshot","tabId":0}
- tabs_close_mcp: {"tabId":0}
- list_connected_browsers: {}
- select_browser: {"deviceId":"NEXT"}

Start with ${first}. Then always call the tool that the last line names. Write no text between calls. When the line says ALL DONE, answer DONE and stop.`;

const textOf = r => (Array.isArray(r) ? r : [r]).map(x => (typeof x === 'string' ? x : x?.type === 'text' ? x.text : '')).filter(Boolean);
const NOT_THERE = 'I can’t reach your Chrome. Open Chrome, check that the Claude extension is on and signed in, then try again.';
const notThere = () => Object.assign(new Error(NOT_THERE), { kind: 'chrome' });
// Someone with Claude in Chrome on two computers has two browsers on one account. Alo uses the one the user picked, never a guess.
const MANY = /multiple (chrome )?browsers|more than one (chrome|browser)|none has been selected|select_browser|which browser/i, TABS = /tabId|tabGroupId|Available tabs/i;
const PICK = 'More than one Chrome is connected to your Claude account. In Settings, under Where Alo applies, press Test my Chrome and choose the one Alo may use.';
const PICKED_GONE = 'The Chrome you chose for Alo is not connected. Open it, or choose another one in Settings, under Where Alo applies.';
// Why a run is over. When Claude simply stopped, a new run can go on right away: "again".
const reason = run => (run.no ? new Error(`Claude did not want to do this step in your Chrome: ${run.no}`) : run.error && run.error.kind !== 'turns' ? (['limit', 'auth', 'missing'].includes(run.error.kind) ? run.error : notThere()) : Object.assign(notThere(), { again: true }));
// Claude may refuse a step. That counts: nobody talks it into it, and no new run is started for it.
const refusal = t => String(t || '').trim().match(/^\W*no\b[\s:.,–—-]*([^]*)/i)?.[1]?.replace(/\s+/g, ' ').trim().slice(0, 200);

const ids = l => [...l.join('\n').matchAll(/tab ?id"?:? ?(\d+)/gi)].map(m => Number(m[1]));

// Said to Claude about each step, in the app's own words. Never anything that came from a page.
const WHAT = { tabs_context_mcp: 'see which tabs you may use', tabs_create_mcp: 'open a tab for the next application', navigate: 'open a page', javascript_tool: 'look at the page', computer: 'take a picture of the page', tabs_close_mcp: 'close a tab that is no longer needed', list_connected_browsers: 'see which browsers are connected', select_browser: 'use the browser the user picked' };

class Bridge {
  constructor({ dir, meter, deviceId = () => '', runAgent = ai.runAgent, model = 'claude-haiku-5-5' }) { Object.assign(this, { dir, meter, deviceId, runAgent, model, steps: STEPS, most: MOST, spare: SPARE }); this.queue = Promise.resolve(); this.live = null; this.trace = null; }
  // Starts a run if there is none. Tabs that are free again are used for the next application.
  ready() { const p = this.queue.then(async () => { if (this.live && (this.live.over || (this.live.steps >= this.steps && (!this.live.tabs || this.live.steps >= this.most)))) await this.end(); if (!this.live) await this.start(); }); this.queue = p.catch(() => {}); return p; }
  takeTab() { return this.live?.free.pop() || null; }
  giveTab(tab) { const run = this.live; if (!run) return; run.held.delete(tab); run.free.push(tab); clearTimeout(run.spare); run.spare = setTimeout(() => this.tidy(run), this.spare); run.spare.unref?.(); }
  // Closes the tabs nobody works in any more, so Chrome does not fill up with sent forms.
  async tidy(run) { while (!run.over && !run.ending && run.free.length) { const tabId = run.free.pop(); run.known.delete(tabId); await this.step('tabs_close_mcp', { tabId }, { run, timeoutMs: 20000 }).catch(() => {}); } }
  // While one application waits in its tab (for a sign-in, say), the next one gets a tab of its own.
  async newTab(run) { const old = run.known, fresh = async (tool, input) => ids(textOf(await this.step(tool, input, { run }))).find(x => !old.has(x)), id = await fresh('tabs_create_mcp', {}).catch(() => 0) || await fresh('tabs_context_mcp', { createIfEmpty: true }); if (!id) throw notThere(); run.known.add(id); return id; }
  // One step at a time, in the order they were asked for.
  // "run" ties a step to the run its tab belongs to: another run can't reach that tab.
  step(tool, input = {}, { timeoutMs = 60000, what, run } = {}) { const p = this.queue.then(() => this.one(tool, input, timeoutMs, what, run)); this.queue = p.catch(() => {}); return p; }
  async one(tool, input, timeoutMs, what, own) {
    if (own && (own !== this.live || own.over)) throw reason(own);
    if (!this.live || this.live.over) await this.start();
    return this.put(this.live, tool, input, timeoutMs, what);
  }
  put(run, tool, input, timeoutMs = 60000, what = WHAT[tool]) {
    return new Promise((resolve, reject) => {
      if (run.over) return reject(reason(run)); clearTimeout(run.idle); run.steps++;
      const w = { tool, input, what, n: run.steps, done: false }; const timer = setTimeout(() => w.fail(new Error('Chrome did not answer in time.')), timeoutMs);
      const finish = fn => v => { if (w.done) return; w.done = true; clearTimeout(timer); if (run.want === w) run.want = null; run.idle = setTimeout(() => this.end(run), run.tabs > 0 ? HELD : IDLE); run.idle.unref?.(); fn(v); };
      w.ok = finish(resolve); w.fail = finish(reject); run.want = w; const wake = run.waiting; run.waiting = null; wake?.();
    });
  }
  // "look": only see which browsers there are; browsers() goes on from there.
  async start(look = false) {
    const key = randomBytes(16).toString('hex'), name = 'tnet-recruiter-' + randomBytes(8).toString('hex'), pipe = process.platform === 'win32' ? '\\\\.\\pipe\\' + name : path.join(os.tmpdir(), name + '.sock');
    const run = { want: null, waiting: null, over: false, steps: 0, tabs: 0, idle: null, free: [], known: new Set(), held: new Map(), nudged: 0 }; const cwd = path.join(this.dir, 'agent', 'chrome'); fs.mkdirSync(cwd, { recursive: true });
    run.server = net.createServer(s => { let raw = ''; s.setEncoding('utf8'); s.on('error', () => {}); s.on('data', d => { raw += d; const at = raw.indexOf('\n'); if (at < 0) return; let m; try { m = JSON.parse(raw.slice(0, at)); } catch { return s.destroy(); } if (m.key !== key) return s.destroy(); this.hook(run, m).then(r => s.end(r ? JSON.stringify(r) : ''), () => s.end()); }); });
    await new Promise((ok, no) => { run.server.once('error', no); run.server.listen(pipe, ok); });
    const hook = [{ matcher: '.*', hooks: [{ type: 'command', command: process.execPath, args: [CARRIER, pipe, key], timeout: 3600 }] }];
    this.live = run;
    run.job = this.runAgent({ chrome: true, kind: 'chrome', prompt: PROMPT(look ? 'list_connected_browsers' : this.deviceId() ? 'select_browser' : 'tabs_context_mcp'), model: this.model, effort: 'low', maxTurns: MOST + 160, timeoutMs: 3 * 3600e3, cwd, meter: this.meter, allowedTools: TOOLS.map(t => T + t), settings: { hooks: { PreToolUse: hook, PostToolUse: hook, PostToolUseFailure: hook, Stop: hook } },
      onEvent: j => { if (j.type === 'assistant') for (const c of j.message.content) if (c.type === 'text' && c.text) run.said = c.text.slice(0, 300); if (j.type === 'result') run.result = `${j.subtype} after ${j.num_turns} turns`; } });
    run.ended = run.job.then(() => {}, e => { run.error = e; }).then(() => { run.over = true; for (const h of [...run.held.values()]) h.lost(); run.held.clear(); if (!run.closing) console.error('chrome run ended early:', run.result || '', run.error?.message || '', run.said || ''); clearTimeout(run.idle); run.server.close(); run.want?.fail(reason(run)); const wake = run.waiting; run.waiting = null; wake?.(); if (this.live === run) this.live = null; });
    if (!look) await this.reach(run);
  }
  // Gets to the tabs of the right Chrome. When that fails the run is over, so the next try starts clean.
  async reach(run) {
    const id = this.deviceId(), stop = async e => { await this.end(run); throw e; }, chrome = text => Object.assign(new Error(text), { kind: 'chrome' });
    // The extension answers some of this as a result and some as an error. Both are read the same way.
    const ask = async (tool, input) => { try { return [true, textOf(await this.put(run, tool, input)).join(' ')]; } catch (e) { return e.kind ? stop(e) : [false, e.message]; } };
    if (id && !(await ask('select_browser', { deviceId: id }))[0]) return stop(chrome(PICKED_GONE));
    const [ok, first] = await ask('tabs_context_mcp', { createIfEmpty: true });
    if (!ok || !TABS.test(first)) return stop(MANY.test(first) ? chrome(id ? PICKED_GONE : PICK) : notThere());
    const empty = first.match(/"tabId":(\d+),"title":"[^"]*","url":"chrome:\/\/newtab/)?.[1]; if (empty) run.free.push(Number(empty)); for (const x of ids([first])) run.known.add(x); run.reached = true;
  }
  next(run) { return run.want || run.over || run.closing ? Promise.resolve() : new Promise(r => { run.waiting = r; }); }
  async hook(run, m) {
    this.trace?.(m, run.want);
    const tool = String(m.tool || '').replace(T, ''), pre = m.event === 'PreToolUse';
    if (pre && run.want?.sent) run.want.fail(new Error('Chrome did not take this step.')); // a new call while one is open: the last one ended without a word
    let was = ''; if (!pre && run.want?.sent && run.want.tool === tool) { was = m.event === 'PostToolUseFailure' ? `Step ${run.want.n} did not work. The app knows and goes on. ` : `Step ${run.want.n} is done. `; if (m.event === 'PostToolUseFailure') run.want.fail(new Error(String(m.error || 'That did not work.').slice(0, 300))); else run.want.ok(m.result); }
    await this.next(run); const w = run.want;
    const tell = was + (w ? `Step ${w.n}: call ${w.tool}, to ${w.what}. Send its placeholder, the app fills in the rest.` : 'ALL DONE');
    // It may stop when the app is done. If it wants to stop earlier it is reminded a few times, and then let go: a new run goes on.
    if (m.event === 'Stop' && w) { const no = refusal(m.said ?? run.said); if (no !== undefined) { run.no = no || 'it gave no reason.'; return null; } }
    if (m.event === 'Stop') return w && ++run.nudged <= 4 ? { decision: 'block', reason: `You are not finished: the app has another step for you, and the user’s application waits for it. Make the call, or answer NO and the reason if you have one against it. ${tell}` } : null;
    if (!pre) return m.event === 'PostToolUse' ? { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedMCPToolOutput: [{ type: 'text', text: tell }] } } : { hookSpecificOutput: { hookEventName: 'PostToolUseFailure', additionalContext: tell } };
    if (!w || w.tool !== tool || w.sent) return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: tell } };
    w.sent = true; run.nudged = 0; return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', updatedInput: w.input } };
  }
  async end(run = this.live) {
    if (!run || run.closing || run.ending) return; run.ending = true; clearTimeout(run.idle); if (this.live === run) this.live = null; // from here on, new work gets a new run
    clearTimeout(run.spare); const shut = tabId => this.put(run, 'tabs_close_mcp', { tabId }, 20000).catch(() => {});
    if (!run.over) for (const tabId of run.free.splice(0)) await shut(tabId); // leave Chrome as it was
    // Forms that still wait: this run is the only one that can close their tabs. Where the user already did something, the tab stays.
    if (!run.over) for (const [tabId, h] of run.held) { const t = h.keep ? '1' : await this.put(run, 'javascript_tool', { action: 'javascript_exec', tabId, text: '(window.__tnetTouched||0)' }, 15000, 'see whether the user is working on this page').then(r => textOf(r)[0] || '', () => ''); if (/^\s*0/.test(t)) await shut(tabId); }
    run.closing = true; clearTimeout(run.idle); const wake = run.waiting; run.waiting = null; wake?.(); for (const h of [...run.held.values()]) h.lost(); run.held.clear();
    await Promise.race([run.ended, wait(6000)]); if (!run.over) run.job.stop?.();
  }
  stop() { const run = this.live; this.live = null; if (run) { run.closing = true; run.job?.stop?.(); } }
  // For "Test my Chrome": which browsers are connected, and whether Alo gets to the tabs of the right one.
  // If not, the list comes along with the error, so the user can choose.
  browsers() {
    const p = this.queue.then(async () => {
      if (!this.live || this.live.over) await this.start(true); const run = this.live; let list = [];
      try { const t = textOf(await this.put(run, 'list_connected_browsers', {})).join(' '), a = t.indexOf('['); list = JSON.parse(t.slice(a, t.indexOf(']', a) + 1)).map(x => ({ id: String(x.deviceId), name: String(x.name || 'Chrome').slice(0, 60), here: x.onThisComputer === true, since: Number(x.connectedAt) || 0 })); } catch (e) { if (e.kind) { await this.end(run); throw e; } } // no list: the tabs tell
      if (!run.reached) try { await this.reach(run); } catch (e) { throw Object.assign(e, { list }); }
      return list;
    });
    this.queue = p.catch(() => {}); return p;
  }
}

// Chrome lets go of a tab for a moment, for example when a password manager puts its own box into the page.
// Then nobody knows whether the lines ran. They are sent again with the same number: page.js then only tells
// how it went, or does it now if it never ran.
const LET_GO = /Failed to execute JavaScript|not attached|detached|Cannot access a chrome-extension/i, NO = /permission|not allowed|\btab\b.{0,60}(not found|no longer|closed|invalid|doesn.t exist|not in)|no tab with/i;
let press = 0, count = 0;
const NAMES = { headline: 'headline', about: 'About text', job: 'job description', skill: 'skill' };

// Undoes pack() from page.js. Chrome blanks out anything called "password", so flags travel as plain words.
function unpack(p) {
  const list = l => (l || []).flatMap(x => String(x).split('\n'));
  const marks = String(p.marks || '').split(','), opts = {};
  for (const x of [...(p.opts || []), ...(p.opts2 || [])]) { const at = x.indexOf('|'); (opts[x.slice(0, at)] ||= []).push(...x.slice(at + 1).split('\n')); }
  return { ...p, flags: { captcha: marks.includes('robot'), password: marks.includes('login'), closed: marks.includes('closed'), warning: marks.includes('warning') }, text: (p.text || []).join(''), fields: (p.fields || []).map(f => ({ ...f, ...(opts[f.k] ? { options: opts[f.k] } : {}), ...(f.keys ? { keys: String(f.keys).split(',') } : { keys: undefined }) })), buttons: list(p.buttons).map(x => { const [k, link, submit, ...t] = x.split('|'); return { k, link: link === '1', submit: submit === '1', text: t.join('|') }; }).filter(b => b.text) };
}

class ChromeHands {
  constructor({ bridge, practice = false, title = '' }) { Object.assign(this, { bridge, practice, label: title }); this.tab = null; this.gone = false; this.chrome = true; this.fresh = null; this.steps = 0; this.closers = []; this.number = ++count; }
  get alive() { return !this.gone && (!this.run || this.bridge.live === this.run); } // a new run can't reach the tabs of the last one
  get url() { return this.at || ''; }
  get host() { try { const h = new URL(this.at).hostname; return h === '127.0.0.1' ? 'the practice site on this computer' : h; } catch { return 'the job site'; } }
  onClosed(fn) { this.closers.push(fn); }
  closed() { for (const fn of this.closers.splice(0)) fn(); }
  // The run this tab belonged to is over. The tab may still be there for the user, but Alo can't reach it.
  lost() { if (this.gone) return; this.gone = true; this.closed(); }
  tell(text) { this.steps++; this.onStep?.(text.charAt(0).toUpperCase() + text.slice(1)); }
  allowed(url) { try { const u = new URL(url); return u.protocol === 'https:' || (this.practice && u.protocol === 'http:' && u.hostname === '127.0.0.1'); } catch { return false; } }
  // Either the user closed the tab, or the whole run is gone. Only the second is a problem with Chrome.
  dead() { const run = this.bridge.live === this.run; this.gone = true; this.run?.held.delete(this.tab); this.closed(); return run ? new Error('That Chrome tab was closed.') : this.run ? reason(this.run) : notThere(); }
  async open(url) {
    if (!this.allowed(url)) throw new Error('Only secure web pages (https) can be opened.'); if (this.tab && !this.alive) throw this.dead(); this.fresh = null;
    if (!this.tab) { await this.bridge.ready(); const run = this.bridge.live; if (!run) throw Object.assign(notThere(), { again: true }); this.tab = this.bridge.takeTab() || await this.bridge.newTab(run); this.run = run; run.tabs++; run.held.set(this.tab, this); }
    this.at = url; this.tell(`Open the page on ${this.host}`);
    const r = textOf(await this.bridge.step('navigate', { url, tabId: this.tab, force: true }, { run: this.run, what: `open the job page on ${(this.at = url, this.host)}` })).join('\n');
    if (/permission|not allowed|denied|blocked/i.test(r) && !/Navigated/i.test(r)) throw new Error('Chrome does not let Claude use this site. Allow it in the Claude extension’s settings, then try again.');
    this.at = url;
  }
  // Runs a few lines in the page, next to the kit from page.js. What comes back is plain data.
  async js(code, o) {
    if (!this.alive) throw this.dead(); if (o?.what && !o.still) this.tell(o.what);
    const lines = again => `await (async()=>{const K=window.__tnetKit=window.__tnetKit||${SOURCE},AGAIN=${again};try{return {v:await (async()=>{${code}})()??null}}catch(e){return {e:String(e&&e.message||e).slice(0,300)}}})()`;
    let t; for (let i = 0; ; i++) { const text = lines(i > 0); try { t = (textOf(await this.bridge.step('javascript_tool', { action: 'javascript_exec', tabId: this.tab, text }, { ...o, run: this.run, ...(i ? { what: `check whether the last step on ${this.host} went through` } : {}) }))[0] || '').trim(); } catch (e) { if (e.kind) throw e; t = e.message; } if (!LET_GO.test(t) || NO.test(t) || i > 2) break; await wait(900); }
    let r; try { r = JSON.parse(t); } catch { r = null; }
    if (r && typeof r === 'object') { if (r.e) throw new Error(r.e); return r.v; }
    if (/\btab\b.{0,60}(not found|no longer|closed|invalid|doesn.t exist|not in)|no tab with/i.test(t)) throw this.dead();
    if (/permission|not allowed/i.test(t)) throw new Error('Chrome does not let Claude use this site. Allow it in the Claude extension’s settings, then try again.');
    throw Object.assign(new Error(/in time/.test(t) ? t : 'The page did not answer: ' + t.slice(0, 160)), { silent: true, tired: LET_GO.test(t), moved: /navigat|context|undefined|^$/i.test(t) || LET_GO.test(t) });
  }
  page(p) { const x = unpack(p); this.at = x.url; return x; }
  async settle() {}
  async read() {
    const f = this.fresh; this.fresh = null; if (f) return f;
    for (let i = 0; ; i++) try { return this.page(await this.js('await K.settle();return K.look()', { what: `read the page on ${this.host}` })); } catch (e) { if (!e.moved || e.tired || i > 2) throw e; await wait(600); }
  }
  // Everything the app wants on this page in one step, and the page read again right after.
  async fillMany(items) {
    const r = await this.js(`return K.fillAll("${process.pid}-${++press}",${JSON.stringify(items.map(({ f, value, typed = '' }) => [{ k: f.k, type: f.type, options: f.type === 'combo' ? undefined : f.options, keys: f.keys }, value, typed]))},${this.practice ? 5 : 60})`, { what: `fill in ${items.length} field${items.length === 1 ? '' : 's'} of the form on ${this.host} with the user's own answers` });
    this.fresh = this.page(r); return r.out.split(',').map(x => x === '1');
  }
  async fill(f, value) { return (await this.fillMany([{ f, value }]))[0]; }
  // Lists a site draws itself: open each one, note what it offers, close it. Then choose by its text.
  async choicesMany(items) { this.fresh = null; const r = await this.js(`const out=[];for(const [k,t] of ${JSON.stringify(items.map(({ f, typed = '' }) => [f.k, typed]))}){try{out.push(K.lines((await K.offer(k,t)).map(o=>o.text)));await K.shut(k)}catch(e){out.push([])}}return out`, { what: `read the choices of the drop-down lists on ${this.host}` }); return r.map(l => l.flatMap(x => x.split('\n')).filter(Boolean)); }
  async choices(f, typed) { return (await this.choicesMany([{ f, typed }]))[0].map(text => ({ k: text, text })); }
  // "send" is only said when the user approved sending: apply/engine.js submit().
  async press(b, { send = false } = {}) { this.fresh = null; let r; try { r = await this.js(`return K.go(${JSON.stringify(b.k)},"${process.pid}-${++press}",AGAIN)`, { what: send ? `press the button that sends the finished application on ${this.host}, which the user approved in the app` : `press a button of the form on ${this.host} and read what comes next` }); } catch (e) { if (!e.moved) throw e; } if (r && !r.moved) this.fresh = this.page(r); return true; }
  async enter(n) { this.fresh = null; const ok = await this.js(`return K.enter(${n})`, { what: 'open the form inside the page' }); await wait(900); return ok; }
  // Marks the fields that wait for the user and, in the same step, the tab itself.
  mark(keys, why) { if (why) this.mine = this.sign(why); return this.js(`${why ? `K.flag(${JSON.stringify(this.mine)});` : ''}return K.mark(${JSON.stringify(keys)})`, { what: 'mark the fields the user has to do' }).catch(() => {}); }
  // The words in the title of this tab. The number tells two forms of one company apart.
  sign(why) { return `${why} ${this.number}`; }
  async flag(why) { const s = this.sign(why); if (this.mine === s) return; this.mine = s; await this.js(`return K.flag(${JSON.stringify(s)})`, { what: 'show the user which tab needs them' }).catch(() => { this.mine = null; }); }
  // Looks without touching anything, while the user works on the page.
  async peek() { return this.page(await this.js('return K.pack()', { still: true, what: `see whether the user is done on ${this.host}` })); }
  async thanks(re) { await this.js(`return K.thanks(${JSON.stringify(re)})`, { what: 'put the confirmation in view' }).catch(() => {}); }
  async upload(f, file) {
    this.fresh = null; const b = fs.readFileSync(file); if (b.length > 4e6) throw new Error('That file is too big to upload.');
    const ok = await this.js(`const ok=!K.once("${process.pid}-${++press}",${JSON.stringify(f.k)},AGAIN)||K.attach(${JSON.stringify(f.k)},${JSON.stringify(path.basename(file))},${JSON.stringify(/\.pdf$/i.test(file) ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')},"${b.toString('base64')}");await K.nap(${this.practice ? 50 : 2500});await K.settle(8000);return {...await K.look(),ok}`, { what: `attach the user's ${/letter/i.test(path.basename(file)) ? 'cover letter' : 'resume'} (${path.extname(file).slice(1).toUpperCase()} file, ${Math.ceil(b.length / 1024)} KB, made by the app for this application) to the form's upload field on ${this.host}` });
    if (!ok.ok) throw new Error('The site did not take the file.'); this.fresh = this.page(ok); return true;
  }
  // What boards/ asks a page. The last two change the user's own LinkedIn page, and only with a text they approved.
  async call(name, arg, ...more) {
    if (name === 'signedOut') return (await this.js('return {out:K.signedOut()}', { what: `see whether the user is signed in on ${this.host}` })).out;
    if (name === 'member') return (await this.js(`return K.member(${Number(arg) || 280})`, { what: `read the user's own page on ${this.host}` })).join('');
    if (name === 'tap') return this.js(`return K.tap(${JSON.stringify(arg)},${more.map(x => JSON.stringify(x)).join(',')})`, { what: `open the edit box for the ${NAMES[more[0]] || 'text'} on the user's own LinkedIn page (${this.host}), for a new text the user approved in the app` });
    if (name === 'put') return this.js(`return K.put(${JSON.stringify(arg)},${more.map(x => JSON.stringify(x)).join(',')},AGAIN)`, { what: `write the ${NAMES[more[0]] || 'text'} the user approved in the app into that box on their own page (${this.host}) and press Save` });
    if (name === 'links') return (await this.js(`return K.cards(${JSON.stringify(arg)})`, { what: `read the list of jobs on ${this.host}` })).map(x => { const [url, title, ...lines] = x.split('\n'); return { url, title, lines }; });
    throw new Error('Unknown question.');
  }
  async shot() { const r = await this.bridge.step('computer', { action: 'screenshot', tabId: this.tab }, { run: this.run }), i = [].concat(r).find(x => x?.type === 'image'), d = i?.data || i?.source?.data; if (!d) throw new Error('No picture.'); return Buffer.from(d, 'base64'); }
  // The tab's title says which one it is, and the computer brings it to the front by that.
  async show(why = 'Your turn') { this.keep = true; await this.flag(why); return !!this.mine && bring(this.mine + ':'); }
  // Is the user at work in this tab?
  async busy() { return !!this.keep || !!(await this.js('return K.touched()', { still: true, what: 'see whether the user is working on this page' }).catch(() => false)); }
  // The tab is used again when the next application starts right away. Otherwise it is closed.
  close() { if (this.gone) return; const here = this.alive; this.gone = true; if (here && this.run) { this.run.tabs--; if (this.tab) this.bridge.giveTab(this.tab); } this.closed(); }
}
module.exports = { Bridge, ChromeHands, NOT_THERE, PICK, PICKED_GONE, textOf, unpack };
