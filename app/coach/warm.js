// One Claude process that stays open for the whole interview, so a cue doesn't wait for a start. Other
// plans, and a process that stops, use the normal one-question way.
const { spawnBin, findBin, planEnv, stopTree } = require('../ai');

class Warm {
  constructor({ cwd, model, system, meter = () => {} }) { Object.assign(this, { cwd, model, system, meter }); this.queue = []; this.buf = ''; }
  open() {
    if (this.child) return true; const file = findBin('claude'); if (!file) return false;
    const child = this.child = spawnBin(file, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-chrome', '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--permission-mode', 'dontAsk', '--model', this.model, '--effort', 'low', '--append-system-prompt', this.system], { cwd: this.cwd, env: planEnv(), windowsHide: true });
    child.stdout.setEncoding('utf8'); child.stdout.on('data', d => { const lines = (this.buf + d).split('\n'); this.buf = lines.pop(); for (const l of lines) { let j; try { j = JSON.parse(l); } catch { continue; } if (j.type === 'result') { const q = this.queue.shift(); if (!q) continue; clearTimeout(q.timer); const u = j.usage || {}; this.meter({ kind: 'coach_cue', plan: 'claude', model: this.model, effort: 'low', startedAt: q.at, endedAt: new Date().toISOString(), ok: !j.is_error, inputTokens: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), outputTokens: u.output_tokens || 0 }); if (j.is_error) q.no(new Error(String(j.result || 'The AI stopped.'))); else q.ok(String(j.result || '')); } } });
    child.stdin.on('error', () => {}); const gone = () => { if (this.child === child) this.child = null; for (const q of this.queue.splice(0)) { clearTimeout(q.timer); q.no(new Error('The AI process closed.')); } }; child.on('error', gone); child.on('close', gone); return true;
  }
  ask(text, timeoutMs = 25000) {
    if (!this.open()) return Promise.reject(new Error('Claude Code was not found.'));
    return new Promise((ok, no) => { const q = { ok, no, at: new Date().toISOString() }; q.timer = setTimeout(() => { no(new Error('The cue took too long.')); this.close(); }, timeoutMs); this.queue.push(q); this.child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } }) + '\n'); });
  }
  close() { const c = this.child; this.child = null; if (c) stopTree(c); }
}
module.exports = { Warm };
