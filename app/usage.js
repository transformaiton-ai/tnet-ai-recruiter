// The plan meter: one row per AI run, so the app can say what each kind of work really costs.
// "cost" is the estimate Claude Code reports. It is a yardstick for plan use, not a bill.
const crypto = require('node:crypto');

function record(store, r) {
  const id = 'run_' + crypto.randomBytes(8).toString('hex');
  store.run('INSERT INTO ai_run VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id, r.kind || 'other', r.plan || null, r.model || null, r.effort || null,
    r.startedAt || null, r.endedAt || null, r.inputTokens ?? null, r.outputTokens ?? null, r.cost ?? null, r.ok ? 1 : 0, r.errorKind || null, r.ref || null);
  return id;
}

function summary(store, { last = 20, now = Date.now() } = {}) {
  const kinds = store.all('SELECT DISTINCT kind FROM ai_run ORDER BY kind').map(({ kind }) => {
    const rows = store.all('SELECT input_tokens i, output_tokens o, cost_estimate c FROM ai_run WHERE kind=? AND ok=1 ORDER BY started_at DESC LIMIT ?', kind, last);
    const avg = key => { const v = rows.map(r => r[key]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    return { kind, runs: store.get('SELECT COUNT(*) n FROM ai_run WHERE kind=?', kind).n, avgIn: avg('i'), avgOut: avg('o'), avgCost: avg('c') };
  });
  const since = ms => store.get('SELECT COUNT(*) runs, COALESCE(SUM(input_tokens),0) i, COALESCE(SUM(output_tokens),0) o, COALESCE(SUM(cost_estimate),0) cost FROM ai_run WHERE started_at>=?', new Date(now - ms).toISOString());
  return { kinds, window5h: since(5 * 3600e3), week: since(7 * 86400e3) };
}

module.exports = { record, summary };
