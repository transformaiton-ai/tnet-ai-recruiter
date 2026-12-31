// Sits between Claude and the user's Chrome (Claude Code's tool hooks). Claude only says "next"; the app
// puts the exact step in here, and takes the page's answer out again before Claude sees it. So nothing a
// web page says ever reaches the AI, and the AI can't do anything in Chrome that the app didn't ask for.
const net = require('node:net');

function main() {
  let raw = ''; process.stdin.on('data', d => { raw += d; }).on('end', () => {
    const refuse = why => { process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why } })); };
    let call; try { call = JSON.parse(raw); } catch { return refuse('The app could not read this call.'); }
    let back = ''; const s = net.connect(process.argv[2]);
    s.on('connect', () => s.write(JSON.stringify({ key: process.argv[3], event: call.hook_event_name, tool: call.tool_name, result: call.tool_response, error: call.error, said: call.last_assistant_message }) + '\n'));
    s.on('data', d => { back += d; }); s.on('end', () => process.stdout.write(back)); s.on('error', () => (call.hook_event_name === 'PreToolUse' ? refuse('ALL DONE') : undefined));
  });
}
if (require.main === module) main();
