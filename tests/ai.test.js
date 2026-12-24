const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ai = require('../app/ai');
const { validate } = require('../app/schema');
const { tempDir } = require('./helpers');

// A stand-in for Claude Code: it writes down how it was called and answers from a script, so these tests
// check the real process handling without using anyone's plan.
function fakeClaude(t, answers) {
  const dir = tempDir(t), log = path.join(dir, 'calls.jsonl');
  fs.writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(answers));
  fs.writeFileSync(path.join(dir, 'fake.js'), `const fs=require('fs'),path=require('path');let input='';process.stdin.on('data',d=>input+=d).on('end',()=>{
    const log=path.join(__dirname,'calls.jsonl'),n=fs.existsSync(log)?fs.readFileSync(log,'utf8').trim().split('\\n').length:0;
    fs.appendFileSync(log,JSON.stringify({args:process.argv.slice(2),input,key:process.env.ANTHROPIC_API_KEY||'',wait:process.env.MCP_CONNECTION_NONBLOCKING||''})+'\\n');
    const all=JSON.parse(fs.readFileSync(path.join(__dirname,'answers.json'))),a=all[Math.min(n,all.length-1)];
    console.log(JSON.stringify({type:'system',subtype:'init',model:'claude-opus-5-6',tools:a.tools||[],mcp_servers:[]}));
    if(a.hang)return setInterval(()=>{},1000);
    if(a.error){console.log(JSON.stringify({type:'result',subtype:'error',is_error:true,result:a.error}));process.exit(1);}
    console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:a.text||'',structured_output:a.data,total_cost_usd:0.01,usage:{input_tokens:5,cache_read_input_tokens:95,output_tokens:7},modelUsage:{'claude-haiku-5-5':{},'claude-opus-5-6':{}}}));});`);
  const win = process.platform === 'win32', bin = path.join(dir, win ? 'claude.cmd' : 'claude');
  fs.writeFileSync(bin, win ? `@"${process.execPath}" "%~dp0fake.js" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/fake.js" "$@"\n`, { mode: 0o755 });
  const before = { bin: process.env.RECRUITER_CLAUDE_BIN, key: process.env.ANTHROPIC_API_KEY };
  process.env.RECRUITER_CLAUDE_BIN = bin; process.env.ANTHROPIC_API_KEY = 'must-not-be-used';
  t.after(() => { for (const [k, v] of [['RECRUITER_CLAUDE_BIN', before.bin], ['ANTHROPIC_API_KEY', before.key]]) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  return () => fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l));
}
const after = (args, flag) => args[args.indexOf(flag) + 1];

test('a question uses the plan sign-in, no tools, and reports the real model, tokens and cost', async t => {
  const calls = fakeClaude(t, [{ text: 'READY' }]), runs = [];
  const r = await ai.test('claude', { model: 'best', meter: x => runs.push(x) });
  assert.equal(r.ok, true); assert.equal(r.model, 'claude-opus-5-6'); assert.equal(r.note, '');
  const [c] = calls();
  assert.equal(c.key, ''); assert.equal(after(c.args, '--tools'), ''); assert.ok(c.args.includes('--strict-mcp-config')); assert.equal(after(c.args, '--model'), 'claude-opus-5-6'); assert.equal(after(c.args, '--effort'), 'low');
  assert.match(c.input, /READY/);
  assert.equal(runs.length, 1); assert.equal(runs[0].ok, true); assert.equal(runs[0].inputTokens, 100); assert.equal(runs[0].outputTokens, 7); assert.equal(runs[0].cost, 0.01);
});

test('a model the plan does not have falls back, and the user is told', async t => {
  const calls = fakeClaude(t, [{ error: 'The model claude-opus-5-6 is not available on your plan' }, { text: 'hello' }]), runs = [];
  const r = await ai.think('claude', { prompt: 'hi', meter: x => runs.push(x) });
  assert.equal(r.text, 'hello'); assert.match(r.note, /doesn't offer Claude Opus 5\.6/);
  assert.equal(after(calls()[1].args, '--model'), 'opus'); assert.deepEqual(runs.map(x => x.ok), [false, true]);
});

test('an answer in the wrong shape is asked for once more, then refused', async t => {
  const schema = { type: 'object', additionalProperties: false, required: ['score'], properties: { score: { type: 'integer', minimum: 0, maximum: 100 } } };
  const calls = fakeClaude(t, [{ data: { score: 400 } }, { data: { score: 80 } }]);
  assert.deepEqual((await ai.think('claude', { prompt: 'score it', schema })).data, { score: 80 });
  assert.match(calls()[1].input, /at most 100/);
  fakeClaude(t, [{ text: 'no idea' }]);
  await assert.rejects(ai.think('claude', { prompt: 'score it', schema }), { kind: 'format' });
});

test('a sign-in problem and a usage limit stop at once with a plain message', async t => {
  let calls = fakeClaude(t, [{ error: 'Invalid credentials. Please run /login' }]);
  await assert.rejects(ai.think('claude', { prompt: 'hi' }), e => e.kind === 'auth' && /not signed in/.test(e.message)); assert.equal(calls().length, 1);
  calls = fakeClaude(t, [{ error: 'You have hit your usage limit' }]);
  await assert.rejects(ai.think('claude', { prompt: 'hi' }), e => e.kind === 'limit' && /usage limit/.test(e.message)); assert.equal(calls().length, 1);
});

test('a job that hangs is stopped at its time limit', async t => {
  fakeClaude(t, [{ hang: true }]);
  await assert.rejects(ai.think('claude', { prompt: 'hi', timeoutMs: 1500 }), { kind: 'timeout' });
});

test('words inside a job posting never look like a plan problem', () => {
  const out = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Must sign in and handle rate limit errors, quota' }] } });
  assert.equal(ai.classify({ out, err: 'something broke' }), 'other');
});

test('an agent gets only its listed tools: no command line, no files, no waiting for approval', async t => {
  const args = ai.agentArgs({ chrome: true, allowedTools: ['mcp__claude-in-chrome__navigate'], maxTurns: 5 });
  assert.equal(after(args, '--permission-mode'), 'dontAsk'); assert.equal(after(args, '--tools'), ''); assert.equal(after(args, '--max-turns'), '5'); assert.ok(args.includes('--chrome'));
  assert.deepEqual(args.slice(args.indexOf('--allowedTools') + 1), ['mcp__claude-in-chrome__navigate']);
  assert.ok(!args.some(a => /dangerously|bypass|Bash|Write/i.test(a)));
  const calls = fakeClaude(t, [{ text: 'done' }]);
  await ai.runAgent({ prompt: 'x', connectors: true, allowedTools: ['mcp__claude_ai_Gmail__search'] });
  const [c] = calls(); assert.equal(c.wait, '0'); assert.equal(after(c.args, '--tools'), 'ToolSearch'); assert.ok(!c.args.includes('--strict-mcp-config'));
});

test('listing tools stops before the model is asked anything', async t => {
  fakeClaude(t, [{ hang: true, tools: ['mcp__claude_ai_Gmail__search'] }]);
  assert.deepEqual((await ai.listTools({ connectors: true, timeoutMs: 15000 })).tools, ['mcp__claude_ai_Gmail__search']);
});

test('effort names fit each plan, and the fallback order ends at the plan default', () => {
  assert.equal(ai.effortFor('claude', 'max'), 'max'); assert.equal(ai.effortFor('chatgpt', 'max'), 'xhigh'); assert.equal(ai.effortFor('gemini', 'max'), null);
  assert.deepEqual(ai.ladder('claude', 'best', 'max').map(x => x.model), ['claude-opus-5-6', 'opus', '', '']);
  assert.deepEqual(ai.ladder('gemini', 'best', 'max').at(-1), { model: '', effort: null });
});

test('the answer checker finds missing, extra and wrong values', () => {
  const s = { type: 'object', additionalProperties: false, required: ['a'], properties: { a: { type: 'array', minItems: 1, items: { type: 'string', enum: ['x', 'y'] } }, b: { type: ['integer', 'null'] } } };
  assert.equal(validate(s, { a: ['x'], b: null }), '');
  assert.match(validate(s, {}), /a is missing/); assert.match(validate(s, { a: [] }), /at least 1/); assert.match(validate(s, { a: ['z'] }), /one of x, y/); assert.match(validate(s, { a: ['x'], c: 1 }), /c is not expected/); assert.match(validate(s, { a: ['x'], b: 1.5 }), /integer or null/);
  assert.deepEqual(ai.extractJson('Sure!\n```json\n{"a":1}\n```'), { a: 1 }); assert.throws(() => ai.extractJson('nothing here'), /expected format/);
});
