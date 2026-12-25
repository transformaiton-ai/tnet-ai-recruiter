// One place that decides how hard the AI thinks. "careful" work (resumes, prep packs, routes) uses the
// user's effort setting. "quick" work (scoring, sorting, chat) is capped at Medium and may use a lighter
// model, because it runs many times a day.
const ai = require('./ai');

class Brain {
  constructor({ settings, meter = () => {}, think = (...a) => ai.think(...a) }) { this.settings = settings; this.meter = meter; this.run = think; }
  async careful(kind, prompt, schema, o = {}) {
    const s = this.settings();
    return (await this.run(s.plan, { kind, prompt, schema, model: s.model, effort: s.effort, meter: this.meter, timeoutMs: 12 * 60000, ...o }))[schema ? 'data' : 'text'];
  }
  async quick(kind, prompt, schema, o = {}) {
    const s = this.settings(), effort = ['high', 'xhigh', 'max'].includes(s.effort) ? 'medium' : s.effort;
    return (await this.run(s.plan, { kind, prompt, schema, model: s.lightModel === 'same' ? s.model : s.lightModel, effort, meter: this.meter, timeoutMs: 4 * 60000, ...o }))[schema ? 'data' : 'text'];
  }
}
module.exports = { Brain };
