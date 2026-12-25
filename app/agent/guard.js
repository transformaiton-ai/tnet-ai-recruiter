// Runs before every tool call of an agent that may send mail or change a calendar (Claude Code's
// PreToolUse hook). The app writes down exactly what was approved; a call that differs in any way that
// matters is refused here, in code, whatever the AI or an email says.
const fs = require('node:fs');

const flat = s => String(s ?? '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const strings = (v, key = '') => (v == null ? [] : typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => strings(x, Array.isArray(v) ? key : k)) : [[key, String(v)]]);
const MAILS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

// task: { read: [tool names], write: [tool names], body, subject, to: [addresses], times: [ISO], title }
function judge(task, name, input) {
  if (name === 'ToolSearch') return '';
  if ((task.read || []).includes(name)) return '';
  if (!(task.write || []).includes(name)) return 'This job may not use that tool.';
  const all = strings(input), text = all.map(([, v]) => v);
  if (task.body && !text.some(v => flat(v) === flat(task.body))) return 'The text differs from the one the user approved. Use it word for word.';
  if (task.subject && all.some(([k, v]) => /subject/i.test(k) && flat(v) !== flat(task.subject))) return 'The subject differs from the approved one.';
  if (task.body && text.some(v => v.length > 400 && flat(v) !== flat(task.body))) return 'There is more text than the user approved.';
  const outside = text.filter(v => !task.body || flat(v) !== flat(task.body)).flatMap(v => v.match(MAILS) || []).map(a => a.toLowerCase()), ok = (task.to || []).map(a => a.toLowerCase());
  const wrong = outside.find(a => !ok.includes(a)); if (wrong) return `The address ${wrong} was not approved.`;
  if (task.to?.length && all.some(([k]) => /^(to|recipients?|toRecipients)$/i.test(k)) && !outside.length) return 'The approved address is missing.';
  if (task.times) { const given = all.filter(([, v]) => /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v)).map(([, v]) => v.slice(0, 16)), allowed = task.times.map(t => t.slice(0, 16)); if (!given.length || given.some(g => !allowed.includes(g))) return 'The times differ from the approved ones.'; }
  if (task.title && !text.some(v => flat(v) === flat(task.title))) return 'The title differs from the approved one.';
  return '';
}

function main() {
  let raw = ''; process.stdin.on('data', d => { raw += d; }).on('end', () => {
    let why = 'The guard could not read this call.';
    try { const call = JSON.parse(raw), task = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); why = judge(task, call.tool_name, call.tool_input); } catch {}
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: why ? 'deny' : 'allow', ...(why ? { permissionDecisionReason: why } : {}) } }));
  });
}
if (require.main === module) main();
module.exports = { judge, flat };
