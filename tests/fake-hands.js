// Plays the practice site's forms without a browser, for the engine tests. The real browser is tested by
// scripts/ui-check.cjs against the same practice site.
const { FORMS, FIELDS, jobs } = require('../app/practice/server');

class FakeHands {
  constructor(site, { job }) { this.site = site; this.job = jobs.find(j => job.apply_url.endsWith('/' + j.id)); this.alive = true; this.at = 'posting'; this.step = 0; this.values = {}; this.errors = {}; this.shots = 0; this.marked = []; this.pressedSubmit = 0; site.opened.push(this); }
  onClosed(fn) { (this.closers ||= []).push(fn); } close() { this.alive = false; for (const fn of (this.closers || []).splice(0)) fn(); } show() { this.shown = true; } async settle() {} async mark(k) { this.marked = k; } async shot() { this.shots++; return Buffer.from('picture'); }
  async open() { this.at = 'posting'; this.step = 0; this.errors = {}; }
  get names() { return FORMS[this.job.form][this.step][1]; }
  async read() {
    const flags = { captcha: false, password: false, closed: false, warning: false }, page = (text, fields = [], buttons = []) => ({ url: `http://practice/${this.job.id}/${this.at}/${this.step}`, title: '', text, fields, buttons: buttons.map(b => ({ k: b, text: b, submit: b !== 'Apply now', link: b === 'Apply now' })), frames: [], flags });
    if (this.site.confirmLost && this.at === 'sent') return page('Loading');
    if (this.at === 'sent') return page(`Application submitted Thank you for applying. Confirmation number: ${this.number}`);
    if (this.job.form === 'closed') { flags.closed = true; return page('This job is no longer accepting applications.'); }
    if (this.at === 'posting') return page(this.job.description, [], ['Apply now']);
    if (this.job.form === 'account' && !this.site.signedIn) { flags.password = true; return page('Sign in', [{ k: 'p', type: 'password', label: 'Password', required: true, value: '' }], ['Create account']); }
    if (this.job.form === 'captcha' && !this.site.human) { flags.captcha = true; return page('Are you a person?', [], ['Continue']); }
    const steps = FORMS[this.job.form], last = this.step === steps.length - 1;
    return page('Apply', this.names.map(n => { const f = FIELDS[n]; return { k: n, type: f.type || 'text', label: f.label, required: !!f.required, options: f.options && f.type !== 'combo' ? f.options : undefined, keys: f.type === 'radio' ? f.options : undefined, value: this.values[n] || '', nearby: '', error: this.errors[n] || '' }; }), last ? ['Back', 'Submit application'] : ['Save and continue']);
  }
  async fill(f, v) { this.values[f.k] = [].concat(v)[0]; this.site.typed.push([f.label, this.values[f.k]]); return true; }
  async fillMany(items) { this.batches = (this.batches || 0) + 1; const out = []; for (const { f, value } of items) out.push(await this.fill(f, value) !== false); return out; }
  async upload(f, file) { this.values[f.k] = file.split(/[\\/]/).pop(); this.site.uploads.push(file); }
  async choices(f) { this.field = f.k; return FIELDS[f.k].options.map(o => ({ k: o, text: o })); }
  async pick(c) { this.values[this.field] = c.text; }
  async press(b) {
    if (b.text === 'Apply now') { this.at = 'form'; return; }
    this.errors = {}; for (const n of this.names) if (FIELDS[n].required && !this.values[n]) this.errors[n] = 'This field is required.';
    if (b.text === 'Submit application') { this.pressedSubmit++; this.site.submits++; if (Object.keys(this.errors).length) return; this.number = 'APP-12AB34'; this.at = 'sent'; this.site.sent.push({ job: this.job.id, values: { ...this.values } }); return; }
    if (!Object.keys(this.errors).length) this.step++;
  }
}
const fakeSite = () => ({ opened: [], typed: [], uploads: [], submits: 0, sent: [], signedIn: false, human: false });
module.exports = { FakeHands, fakeSite };
