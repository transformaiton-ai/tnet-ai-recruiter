// One desk = one database with everything that works on it. The app has two: the live one, and a practice
// one with pretend jobs and mail. They share settings, the plan meter and the voice, and nothing else.
const fs = require('node:fs');
const path = require('node:path');
const { Store } = require('./store/db');
const { Brain } = require('./brain');
const settings = require('./settings');
const sources = require('./discovery/sources');
const boards = require('./boards/setup');
const hunt = require('./discovery/hunt');
const { Applier } = require('./apply/engine');
const { Autopilot, siteStop } = require('./apply/autopilot');
const { Coach } = require('./coach/coach');
const { Monitor } = require('./monitor');
const { Connector } = require('./mail/connect');
const mailQueue = require('./mail/queue');
const inbox = require('./mail/inbox');
const { PracticeMail } = require('./practice/mailbox');
const { seedProfile } = require('./practice/sample');
const P = require('./profile/profile');
const A = require('./discovery/ats-public');

class Desk {
  // host: what the desktop app lends the desk (windows, PDF, alerts). Tests lend simple stand-ins.
  constructor({ store, practice = false, live = store, host }) {
    this.store = store; this.practice = practice; this.live = live; this.host = host; this.progress = {}; this.windows = new Map();
    const cfg = () => settings.all(live), meter = host.meter; this.monitor = new Monitor({ store, changed: () => host.changed(this) });
    this.ctx = { store, live, dir: store.dir, settings: cfg, brain: host.brain || new Brain({ settings: cfg, meter }), fast: practice, pdf: host.pdf,
      changed: () => host.changed(this), notify: (kind, x) => host.notify(this, kind, x), show: (kind, x) => host.coach(this, kind, x), progress: t => { this.progress.hunt = t; host.changed(this); }, stopped: () => !!this.stopHunt,
      practiceJobs: async () => host.practice().list().map(A.normalize), openHands: async ({ id, job }) => this.monitor.track(await host.hands({ practice, title: `${job.title} at ${job.company}` }), { kind: 'apply', appId: id, title: `${job.title} at ${job.company}` }),
      // Indeed's job links only work with their search details, which Chrome's tool does not hand out.
      siteWindow: async (id, make = true) => { let h = this.windows.get(id); if (!h?.alive && make) { const name = boards.SITES[id] ? sources.list(store).find(s => s.id === id).name : id; h = this.monitor.track(host.hands({ practice, window: id === 'indeed', title: name }), { kind: 'site', title: name, site: id }); this.windows.set(id, h); } return h; },
      // A page left open for the user stays until the next try, which starts with a new one.
      siteDone: id => { this.windows.delete(id); }, siteFresh: id => { for (const e of [...this.monitor.pages.values()]) if (!e.appId && e.site === id && /^WAITING FOR YOU: /.test(e.doing)) e.h.close(); if (!this.windows.get(id)?.alive) this.windows.delete(id); }, siteStop: (id, why) => { siteStop(this.ctx, id, why); sources.warn(store, id, why); }, arrived: (id, at) => this.applier.arrived(id, at), mail: () => this.mailbox(), calendar: () => this.calendarOf(), kickMail: () => host.kickMail?.(this), mailAddress: a => { if (!practice && a && a !== cfg().mailAddress) settings.set(live, 'mailAddress', a); } };
    if (!practice) this.ctx.searchBoard = async (src, titles) => { try { return await boards.search(this.ctx, src, titles); } finally { this.windows.get(src.id)?.close(); this.windows.delete(src.id); } };
    if (practice) { this.ctx.stillOpen = async () => true; this.ctx.practice = true; this.ctx.linkedinPage = () => host.practice().url + '/in/me/'; }
    this.applier = new Applier(this.ctx); this.autopilot = new Autopilot(this.ctx, this.applier); this.coach = new Coach(this.ctx);
    inbox.repair(store); mailQueue.recover(this.ctx);
  }
  connector() { const s = this.ctx.settings(), found = settings.internal(this.live, 'probes').mail?.found || []; return new Connector({ dir: this.store.dir, meter: this.ctx.brain.meter, server: s.mailServer, calServer: s.calServer, found }); }
  async mailbox() { if (this.practice) return new PracticeMail(this.store, () => P.contact(this.store).first_name || 'Sam'); const c = this.connector(); if (!c.mail) throw new Error('Pick your mailbox under Settings, Mail and calendar first. Until then you can paste an email.'); return c; }
  async calendarOf() { if (this.practice) return new PracticeMail(this.store); const c = this.connector(); return c.cal ? c : null; }
  close() { this.applier.closeAll(); for (const h of this.windows.values()) try { h.close(); } catch {} this.coach.stop(); this.store.close(); }
}

// The practice database: the user's own confirmed profile if there is one, or Sam Rivera's.
function practiceStore(live) {
  const dir = path.join(live.dir, 'practice'), fresh = !fs.existsSync(path.join(dir, 'recruiter.sqlite')), store = new Store(dir); sources.seedPractice(store); if (!fresh) return store;
  if (P.contactReady(live) && P.counts(live).roles) store.tx(() => { for (const t of ['profile', 'fact', 'experience', 'story', 'preference', 'career_route', 'qa']) for (const r of live.all(`SELECT * FROM ${t}`)) { const k = Object.keys(r); store.run(`INSERT OR REPLACE INTO ${t} (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`, ...Object.values(r)); } });
  else seedProfile(store);
  return store;
}
function resetPractice(live) { fs.rmSync(path.join(live.dir, 'practice'), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
module.exports = { Desk, practiceStore, resetPractice, hunt };
