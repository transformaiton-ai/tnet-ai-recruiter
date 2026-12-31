// The practice mailbox and calendar: the same functions as mail/connect.js, on pretend data. The recruiter
// writes back after a reply: first to confirm a time, later to move it.
const { messages, reschedule, confirmed, busy } = require('./fixtures/inbox');

class PracticeMail {
  constructor(store, name = () => 'Sam') { this.store = store; this.name = name; }
  get state() { return this.store.setting('practiceMail', { sent: [], extra: [], events: {}, step: 0 }); }
  set state(v) { this.store.saveSetting('practiceMail', v); }
  get canSend() { return true; }
  get canTrash() { return true; }
  address = 'you@practice.example';
  async who() { return this.address; }
  async trash({ messages, back = false }) { const s = this.state; s.trash = back ? (s.trash || []).filter(x => !messages.includes(x)) : [...new Set([...(s.trash || []), ...messages])]; this.state = s; return true; }
  async fetch() {
    const s = this.state;
    if (s.step === 2 && s.start) { const d = new Date(s.start); do d.setDate(d.getDate() + 1); while ([0, 6].includes(d.getDay())); s.extra.push(reschedule(this.name(), d.toISOString())); s.step = 3; this.state = s; }
    else if (s.step === 1) { s.step = 2; s.extra.push(confirmed(this.name(), s.start)); this.state = s; }
    return [...messages(this.name()), ...s.extra].map(m => ({ ...m, thread: m.thread || m.id, at: new Date(m.at).toISOString() }));
  }
  async send(x) { const s = this.state; s.sent.push({ to: x.to, subject: x.subject, body: x.body, attachments: (x.attachments || []).map(f => f.split(/[\\/]/).pop()), at: new Date().toISOString() }); if (x.threadId === 'p-schedule' && !s.step && x.slots?.length) { s.step = 1; s.start = x.slots[0].start; } this.state = s; return { sent: true, attached: true }; }
  async busy() { return busy(); }
  async event(action, e) { const s = this.state, id = e.id || 'practice-' + (Object.keys(s.events).length + 1); if (action === 'delete') delete s.events[id]; else s.events[id] = { title: e.title, start: e.start, end: e.end }; this.state = s; return id; }
}
module.exports = { PracticeMail };
