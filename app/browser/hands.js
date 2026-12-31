// Alo's browser: one visible window of this app where forms are read and filled. It has its own sign-ins,
// apart from every other browser on the computer. Only this file touches pages; apply/engine.js decides.
const { BrowserWindow, session } = require('electron');
const { SOURCE } = require('./page');

const WORLD = 1007;
const wait = ms => new Promise(r => setTimeout(r, ms));
const limit = (p, ms, why) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(why)), ms); })]).finally(() => clearTimeout(t)); };

class Hands {
  constructor({ practice = false, title = '', icon, hidden = false } = {}) {
    const partition = practice ? 'practice-browser' : 'persist:recruiter', ses = session.fromPartition(partition);
    ses.setPermissionRequestHandler((_wc, _p, done) => done(false)); ses.setPermissionCheckHandler(() => false);
    if (!ses.tnetNoDownloads) { ses.tnetNoDownloads = true; ses.on('will-download', e => e.preventDefault()); }
    this.practice = practice; this.label = title; this.hidden = hidden; this.steps = 0;
    this.win = new BrowserWindow({ width: 1180, height: 900, show: false, icon, title: `Alo’s browser: ${title}`, backgroundColor: '#ffffff', paintWhenInitiallyHidden: true, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false } });
    this.win.setMenuBarVisibility(false);
    this.win.on('page-title-updated', e => e.preventDefault());
    const wc = this.win.webContents, ok = url => { try { const u = new URL(url); return u.protocol === 'https:' || url === 'about:blank' || (practice && u.protocol === 'http:' && u.hostname === '127.0.0.1'); } catch { return false; } };
    this.allowed = ok;
    wc.setWindowOpenHandler(({ url }) => { if (ok(url)) wc.loadURL(url).catch(() => {}); return { action: 'deny' }; });
    wc.on('will-navigate', (e, url) => { if (!ok(url)) e.preventDefault(); });
    wc.on('will-redirect', (e, url) => { if (!ok(url)) e.preventDefault(); });
    wc.on('will-prevent-unload', e => e.preventDefault()); // "Leave this page?" must not hold up the queue
    if (!hidden) this.win.showInactive();
  }
  get alive() { return !this.win.isDestroyed(); }
  get url() { return this.alive ? this.win.webContents.getURL() : ''; }
  // Tells the Monitor what is going on here.
  tell(text) { this.steps++; this.onStep?.(text); }
  get host() { try { const h = new URL(this.url).hostname; return h === '127.0.0.1' ? 'the practice site' : h; } catch { return ''; } }
  show() { if (!this.alive) return false; this.keep = true; if (this.hidden) return true; if (this.win.isMinimized()) this.win.restore(); this.win.show(); this.win.focus(); return true; }
  close() { if (this.alive) this.win.destroy(); }
  onClosed(fn) { this.win.once('closed', fn); }

  async js(code) {
    if (!this.alive) throw new Error('Alo’s browser window was closed.');
    return limit(this.win.webContents.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `window.__tnetKit=window.__tnetKit||${SOURCE};${code}` }]), 20000, 'The page stopped answering.');
  }
  async call(name, ...args) { if (name === 'member') return (await this.js(`window.__tnetKit.member(${Number(args[0]) || 280})`)).join(''); return this.js(`window.__tnetKit.${name}(${args.map(a => JSON.stringify(a ?? null)).join(',')})`); }

  async open(url) {
    if (!this.allowed(url)) throw new Error('Only secure web pages (https) can be opened.'); this.tell('Opening the page');
    await limit(this.win.webContents.loadURL(url), 45000, 'The page took too long to open.').catch(e => { if (!/ERR_ABORTED|\(-3\)/.test(e.message)) throw new Error(/took too long/.test(e.message) ? e.message : 'The page did not open. Check the internet connection.'); });
    await this.settle();
  }
  // Waits until the page has stopped loading and changing.
  async settle(max = 12000) {
    const end = Date.now() + max; let last = '', same = 0;
    while (Date.now() < end) {
      await wait(this.practice ? 120 : 350);
      let q = ''; try { q = await this.call('quiet'); } catch (e) { if (!this.alive) throw e; }
      if (q && q === last && q.includes('|complete|') && !this.win.webContents.isLoadingMainFrame()) { if (++same >= 2) return; } else same = 0;
      last = q;
    }
  }
  read() { this.tell('Reading the page'); return this.call('read'); }
  // Looks without touching anything, while the user works on the page.
  peek() { return this.call('read'); }
  async thanks(re) { await this.call('thanks', re).catch(() => {}); await wait(this.practice ? 60 : 400); }
  flag() {}
  async busy() { return !!this.keep || !!(await this.call('touched').catch(() => false)); }
  async fill(f, value) {
    if (['radio', 'checks'].includes(f.type) && f.keys) { for (const v of [].concat(value)) { const i = f.options.indexOf(v); if (i < 0) return false; await this.call('set', f.keys[i], 'click'); } return true; }
    if (f.type === 'checkbox') return this.call('set', f.k, 'click');
    if (f.type === 'select') return this.call('set', f.k, 'select', value);
    return this.call('set', f.k, 'text', String(value));
  }
  // Opens a list made of page elements and returns what it offers.
  async choices(f, typed = '') {
    await this.call('set', f.k, 'open'); await wait(250); let list = await this.call('choices');
    if (typed && (!list.length || list.length > 60)) { await this.call('set', f.k, 'keys', typed); await wait(this.practice ? 250 : 900); list = await this.call('choices'); }
    return list;
  }
  async pick(choice) { await this.call('pick', choice.k); await wait(200); return true; }
  // Many fields in one go. In this window each one is still set by itself.
  async fillMany(items) {
    const out = []; this.tell(`Filling in ${items.length} field${items.length === 1 ? '' : 's'}`);
    for (const { f, value, typed } of items) {
      if (f.type !== 'combo') { out.push(await this.fill(f, value) !== false); continue; }
      const c = (await this.choices(f, typed)).find(x => x.text === value); if (c) await this.pick(c); out.push(!!c);
    }
    return out;
  }
  press(b, { send = false } = {}) { this.tell(send ? 'Pressing Submit' : 'Going on to the next page'); return this.call('press', b.k); }
  mark(keys) { return this.call('mark', keys).catch(() => {}); }

  async cdp(fn) {
    const d = this.win.webContents.debugger, mine = !d.isAttached(); if (mine) d.attach('1.3');
    try { return await fn((m, p) => limit(d.sendCommand(m, p), 8000, 'The page stopped answering.')); } finally { if (mine && this.alive && d.isAttached()) d.detach(); }
  }
  async upload(f, file) {
    this.tell('Attaching a file'); await this.cdp(async send => { const find = `(()=>{const l=[document];for(let i=0;i<l.length;i++){const hit=l[i].querySelector('input[type=file][data-tnet-k="${Number(f.k)}"]');if(hit)return hit;for(const e of l[i].querySelectorAll('*'))if(e.shadowRoot)l.push(e.shadowRoot)}return null})()`, { result } = await send('Runtime.evaluate', { expression: find }); if (!result?.objectId) throw new Error('The upload field is not on the page any more.'); await send('DOM.setFileInputFiles', { objectId: result.objectId, files: [file] }); });
    await wait(this.practice ? 150 : 2500); await this.settle(8000); return true;
  }
  // A picture of the whole page, as proof of what was filled in.
  async shot() {
    // A hidden window may not paint for a long time, and then this call never answers. So it is asked to paint, and asked again.
    const plain = async (n = 0) => { this.win.webContents.invalidate(); try { return (await limit(this.win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }), 4000, 'No picture.')).toJPEG(75); } catch (e) { if (n || !this.alive) throw e; return plain(1); } };
    if (!this.win.isVisible() || this.win.isMinimized()) return plain(); // a hidden window never answers the full-page call
    try {
      return await this.cdp(async send => { const { cssContentSize: s } = await send('Page.getLayoutMetrics'); const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72, captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.min(1400, s.width), height: Math.min(6000, s.height), scale: 1 } }); return Buffer.from(r.data, 'base64'); });
    } catch { return plain(); }
  }
}
module.exports = { Hands };
