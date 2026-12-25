// The AI bridge. AI Recruiter never asks for an API key: it runs the command-line tool of the plan the
// user already pays for (Claude Code, Codex for ChatGPT, or Gemini CLI), signed in with that plan.
//
//   think()     one question, one answer, no tools (writing, scoring, chat)
//   runAgent()  a Claude job that may use a short, named list of tools (mail, calendar)
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validate } = require('./schema');

// model: the strongest model we ask for first. If the user's plan doesn't offer it, we fall back to the
// plan's own default model and tell the user (see think).
const PLANS = {
  claude: { label: 'Claude plan', via: 'Claude Code', bin: 'claude', install: 'irm https://claude.ai/install.ps1 | iex', installMac: 'curl -fsSL https://claude.ai/install.sh | bash', signIn: 'claude',
    model: 'claude-opus-5-6', modelLabel: 'Claude Opus 5.6', fallbackModel: 'opus',
    models: [['claude-opus-5-6', 'Claude Opus 5.6'], ['claude-sonnet-5-6', 'Claude Sonnet 5.6 (lighter on your plan)'], ['claude-haiku-5-5', 'Claude Haiku 5.5 (lightest)']] },
  chatgpt: { label: 'ChatGPT plan', via: 'Codex', bin: 'codex', install: 'npm install -g @openai/codex', installMac: 'npm install -g @openai/codex', signIn: 'codex login',
    model: 'gpt-6.3-astra', modelLabel: 'GPT-6.3 Astra', models: [['gpt-6.3-astra', 'GPT-6.3 Astra']] },
  gemini: { label: 'Gemini (Google account)', via: 'Gemini CLI', bin: 'gemini', install: 'npm install -g @google/gemini-cli', installMac: 'npm install -g @google/gemini-cli', signIn: 'gemini',
    model: '', modelLabel: 'Gemini (your plan\'s default)', models: [] },
};

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
// Codex calls its top level xhigh; Claude Code has a separate max.
const effortFor = (plan, effort) => {
  if (!EFFORTS.includes(effort)) return null;
  if (plan === 'claude') return effort;
  if (plan === 'chatgpt') return effort === 'max' ? 'xhigh' : effort;
  return null; // Gemini CLI has no effort setting
};

// ---------- finding and running the tools ----------
function candidates(bin) {
  const home = os.homedir();
  const list = [];
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    list.push(path.join(home, '.local', 'bin', `${bin}.exe`), path.join(local, 'Microsoft', 'WinGet', 'Links', `${bin}.exe`),
      path.join(appData, 'npm', `${bin}.cmd`), path.join(appData, 'npm', `${bin}.exe`));
  } else {
    list.push(path.join(home, '.local', 'bin', bin), '/opt/homebrew/bin/' + bin, '/usr/local/bin/' + bin, '/usr/bin/' + bin, path.join(home, '.npm-global', 'bin', bin));
  }
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    if (process.platform === 'win32') for (const ext of ['.exe', '.cmd']) list.push(path.join(dir, bin + ext));
    else list.push(path.join(dir, bin));
  }
  return list;
}

function findBin(plan) {
  const bin = PLANS[plan] && PLANS[plan].bin;
  if (!bin) return null;
  const env = process.env[`RECRUITER_${bin.toUpperCase()}_BIN`];
  if (env && fs.existsSync(env)) return env;
  for (const c of candidates(bin)) { try { if (fs.statSync(c).isFile()) return c; } catch {} }
  return null;
}

// Windows .cmd shims can't be spawned directly; run them through cmd.exe with careful quoting.
function spawnBin(file, args, opts) {
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(file)) {
    const q = s => (s === '' ? '""' : /[\s"&|<>^()%!]/.test(s) ? '"' + String(s).replace(/"/g, '""') + '"' : s);
    const line = [q(file), ...args.map(q)].join(' ');
    return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], { ...opts, windowsVerbatimArguments: true });
  }
  return spawn(file, args, opts);
}

// The tools must use the plan sign-in: no API keys, and nothing inherited from an assistant session
// that happened to start the app.
function planEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(ANTHROPIC_(API_KEY|AUTH_TOKEN)|OPENAI_API_KEY|CODEX_API_KEY|GEMINI_API_KEY|GOOGLE_API_KEY|CLAUDECODE|CLAUDE_CODE_(OAUTH_TOKEN.*|ENTRYPOINT|SESSION.*|CHILD_SESSION|SSE_PORT))$/i.test(k)) continue;
    env[k] = v;
  }
  return { ...env, ...extra };
}

const running = new Set();
function stopTree(child) {
  if (child.exitCode != null || child.signalCode) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
  else child.kill();
}
function stopAll() { for (const c of running) stopTree(c); }

function run(file, args, { input, cwd, timeoutMs = 300000, env = planEnv(), onLine } = {}) {
  let child;
  const done = new Promise((resolve, reject) => {
    child = spawnBin(file, args, { cwd, env, windowsHide: true });
    running.add(child);
    let out = '', err = '', partial = '', expired = false;
    const timer = setTimeout(() => { expired = true; stopTree(child); }, timeoutMs);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', d => {
      out += d;
      if (!onLine) return;
      const lines = (partial + d).split('\n');
      partial = lines.pop();
      for (const l of lines) onLine(l);
    });
    child.stderr.on('data', d => { err = (err + d).slice(-20000); });
    child.on('error', e => { clearTimeout(timer); running.delete(child); reject(e); });
    child.on('close', code => {
      clearTimeout(timer); running.delete(child);
      if (onLine && partial) onLine(partial);
      if (expired) { const e = new Error(`The AI took too long (over ${Math.max(1, Math.round(timeoutMs / 60000))} min). Try again, or lower the effort in Settings.`); e.kind = 'timeout'; return reject(e); }
      resolve({ code, out, err });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
  done.stop = () => stopTree(child);
  return done;
}

// ---------- reading what the tools print ----------
const jsonLines = out => out.split('\n').map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(j => j && typeof j === 'object');

// Claude's stream-json: the setup line, every tool call, and the final result with tokens and cost.
function readClaude(out) {
  const r = { result: null, structured: null, isError: false, model: '', tools: [], servers: [], calls: [], denied: [], usage: {} };
  for (const j of jsonLines(out)) {
    if (j.type === 'system' && j.subtype === 'init') { r.model = j.model || ''; r.tools = j.tools || []; r.servers = j.mcp_servers || []; }
    if (j.type === 'assistant') for (const c of (j.message && j.message.content) || []) if (c.type === 'tool_use') r.calls.push(c.name);
    if (j.type === 'result') {
      r.result = typeof j.result === 'string' ? j.result : null;
      r.structured = j.structured_output ?? null;
      r.isError = !!j.is_error || (j.subtype && j.subtype !== 'success');
      r.stopped = j.subtype;
      r.denied = (j.permission_denials || []).map(d => d.tool_name);
      const u = j.usage || {};
      r.usage = { inputTokens: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), outputTokens: u.output_tokens || 0, cost: j.total_cost_usd ?? null };
      // Claude Code may also use a small helper model; report the one that was asked for when it was used.
      const used = Object.keys(j.modelUsage || {});
      if (used.length && !used.includes(r.model)) r.model = used[0];
    }
  }
  return r;
}

function readCodex(out) {
  const usage = {};
  for (const j of jsonLines(out)) if (j.type === 'turn.completed' && j.usage) {
    usage.inputTokens = (usage.inputTokens || 0) + (j.usage.input_tokens || 0);
    usage.outputTokens = (usage.outputTokens || 0) + (j.usage.output_tokens || 0);
  }
  return { usage };
}

// Only what the tool said about the failure, never the whole transcript: a job posting that mentions
// "rate limit" or "sign in" must not look like a plan problem.
function errorText(res) {
  const lines = [];
  for (const l of (res.out || '').split('\n')) {
    let j; try { j = JSON.parse(l); } catch { lines.push(l); continue; }
    if (!j || typeof j !== 'object') continue;
    if (j.type === 'result' && j.is_error) lines.push(String(j.result || (j.errors || []).join(' ') || j.subtype || ''));
    if (j.type === 'error') lines.push(String(j.message || ''));
    if (j.type === 'turn.failed' && j.error) lines.push(String(j.error.message || ''));
  }
  return (res.err || '') + '\n' + lines.join('\n');
}

function classify(res) {
  const text = errorText(res).toLowerCase();
  if (/rate limit|usage limit|quota|too many requests|limit reached|hit your (session |weekly |usage )?limit/.test(text)) return 'limit';
  if (/(model|effort|reasoning)/.test(text) && /(not (found|supported|available|allowed)|invalid|unknown|unsupported|does not exist|no access|isn't available|is not available|not recognized|unrecognized)/.test(text)) return 'unsupported';
  if (/log ?in|sign ?in|not authenticated|unauthori[sz]ed|auth|credential|\/login/.test(text)) return 'auth';
  return 'other';
}

function failure(plan, res) {
  const p = PLANS[plan], kind = classify(res);
  let message;
  if (kind === 'auth') message = `Your ${p.label} is not signed in on this computer. Open a terminal, type ${p.signIn} and sign in, then try again.`;
  else if (kind === 'limit') message = `Your ${p.label} hit its usage limit for now. Try again later, or lower the effort in Settings.`;
  else message = `The ${p.label} tool stopped with an error: ${errorText(res).trim().split('\n').slice(-3).join(' ').slice(0, 300) || 'no details'}`;
  const e = new Error(message);
  e.kind = kind;
  return e;
}

function extractJson(text) {
  const t = String(text || '').replace(/```(?:json)?/g, '');
  const start = t.indexOf('{'), end = t.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The AI did not answer in the expected format.');
  return JSON.parse(t.slice(start, end + 1));
}

const missingTool = plan => Object.assign(new Error(`I can't find ${PLANS[plan].via} (the ${PLANS[plan].label} tool) on this computer. Open Settings for the setup steps.`), { kind: 'missing' });

// ---------- think jobs ----------
async function ask(plan, { prompt, schema, model, effort, timeoutMs }) {
  const file = findBin(plan);
  if (!file) throw missingTool(plan);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recruiter-'));
  const eff = effortFor(plan, effort);
  try {
    if (plan === 'claude') {
      const msg = JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: prompt }] } }) + '\n';
      const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--tools', '', '--strict-mcp-config', '--setting-sources', ''];
      if (model) args.push('--model', model);
      if (eff) args.push('--effort', eff);
      if (schema) args.push('--json-schema', JSON.stringify(schema));
      const res = await run(file, args, { input: msg, cwd: dir, timeoutMs });
      const r = readClaude(res.out);
      if (r.isError || (r.result == null && r.structured == null)) throw Object.assign(failure(plan, res), { usage: r.usage });
      return { text: r.result ?? '', data: r.structured, usage: r.usage, model: r.model };
    }
    if (plan === 'chatgpt') {
      const outFile = path.join(dir, 'answer.txt');
      const args = ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '--color', 'never', '--ephemeral', '--json', '-C', dir, '-o', outFile];
      if (model) args.push('-m', model);
      if (eff) args.push('--effort', eff);
      if (schema) { const f = path.join(dir, 'schema.json'); fs.writeFileSync(f, JSON.stringify(schema)); args.push('--output-schema', f); }
      args.push('-');
      const res = await run(file, args, { input: prompt, cwd: dir, timeoutMs });
      const { usage } = readCodex(res.out);
      let text = '';
      try { text = fs.readFileSync(outFile, 'utf8'); } catch {}
      if (!text.trim()) throw Object.assign(failure(plan, res), { usage });
      return { text, usage, model: model || '' };
    }
    if (plan === 'gemini') {
      fs.writeFileSync(path.join(dir, 'instructions.md'), prompt + (schema ? '\n\nAnswer with ONLY a JSON object that matches this JSON Schema:\n' + JSON.stringify(schema) : ''));
      const args = ['-p', 'Follow @instructions.md exactly.', '-o', 'json', '--approval-mode', 'plan', '--skip-trust'];
      if (model) args.push('-m', model);
      const res = await run(file, args, { cwd: dir, timeoutMs });
      let text = res.out;
      try { const j = JSON.parse(res.out); if (j && typeof j.response === 'string') text = j.response; } catch {}
      if (!text.trim() || (res.code !== 0 && !/\{/.test(text))) throw failure(plan, res);
      return { text, usage: {}, model: model || '' };
    }
    throw new Error('Unknown AI plan.');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// The models and efforts to try, strongest first. Only "this plan doesn't offer that" moves down the list.
function ladder(plan, model, effort) {
  const p = PLANS[plan], tries = [];
  const add = (m, e) => { if (!tries.some(t => t.model === m && t.effort === e)) tries.push({ model: m, effort: e }); };
  add(model && model !== 'best' ? model : p.model || '', effort);
  if (p.fallbackModel) add(p.fallbackModel, effort);
  add('', effort);
  add('', null);
  return tries;
}

// Ask with the chosen model and effort, and report what was really used. With a schema, the answer is
// checked here too and asked again once with the problem spelled out.
async function think(plan, { prompt, schema, model = 'best', effort = 'max', timeoutMs = 300000, kind = 'think', ref, meter = () => {} }) {
  if (!PLANS[plan]) throw new Error('Unknown AI plan.');
  const p = PLANS[plan], tries = ladder(plan, model, effort);
  let last, question = prompt, retried = false;
  for (let i = 0; i < tries.length; i++) {
    const t = tries[i], startedAt = new Date().toISOString();
    const log = extra => meter({ kind, plan, model: t.model || 'default', effort: t.effort || 'default', startedAt, endedAt: new Date().toISOString(), ref, ...extra });
    let r;
    try { r = await ask(plan, { prompt: question, schema, model: t.model, effort: t.effort, timeoutMs }); }
    catch (e) {
      log({ ok: false, errorKind: e.kind || 'other', ...(e.usage || {}) });
      last = e;
      if (e.kind !== 'unsupported') throw e;
      continue;
    }
    let data = null;
    if (schema) {
      try { data = r.data ?? extractJson(r.text); const wrong = validate(schema, data); if (wrong) throw new Error(wrong); }
      catch (e) {
        log({ ok: false, errorKind: 'format', ...r.usage, model: r.model || t.model || 'default' });
        if (retried) throw Object.assign(new Error('The AI did not answer in the expected format, twice. Try again. (' + e.message.slice(0, 160) + ')'), { kind: 'format' });
        retried = true;
        question = prompt + `\n\nYour last answer was not accepted: ${e.message.slice(0, 300)}. Answer again and match the required format exactly.`;
        i--;
        continue;
      }
    }
    log({ ok: true, ...r.usage, model: r.model || t.model || 'default' });
    let note = '';
    if (t.model !== tries[0].model) note = `Your ${p.label} doesn't offer ${(p.models.find(m => m[0] === tries[0].model) || [0, tries[0].model])[1]}, so I used ${t.model === 'opus' ? 'the newest Opus it has' : 'its default model'}.`;
    if (t.effort !== effort) note += (note ? ' ' : '') + `It also didn't take the ${effort} effort setting, so I used its normal effort.`;
    return { text: r.text, data, usage: r.usage, used: { model: r.model || t.model || 'default', effort: t.effort || 'default' }, note };
  }
  throw last;
}

async function test(plan, { model, meter } = {}) {
  const t = Date.now();
  const r = await think(plan, { prompt: 'Reply with exactly the word READY and nothing else.', model, effort: 'low', kind: 'plan_test', timeoutMs: 120000, meter });
  if (!/ready/i.test(r.text)) throw new Error(`The ${PLANS[plan].label} answered, but not as expected: ${r.text.slice(0, 120)}`);
  return { ok: true, seconds: Math.max(1, Math.round((Date.now() - t) / 1000)), note: r.note, model: r.used.model, label: PLANS[plan].label };
}

// ---------- agent jobs (Claude installs) ----------
// The agent gets no command line and no file access: --tools '' removes every built-in tool, and
// dontAsk refuses anything that isn't on the allowed list instead of waiting for an answer.
function agentArgs({ chrome = false, connectors = false, allowedTools = [], maxTurns = 20, model, effort, rulesFile, settings }) {
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'dontAsk', '--setting-sources', '', '--max-turns', String(maxTurns)];
  args.push(chrome ? '--chrome' : '--no-chrome');
  // Mail and calendar tools come from the user's claude.ai account and are loaded through ToolSearch.
  if (connectors) args.push('--tools', 'ToolSearch'); else args.push('--tools', '', '--strict-mcp-config');
  const allow = [...(connectors ? ['ToolSearch'] : []), ...allowedTools];
  if (allow.length) args.push('--allowedTools', ...allow);
  if (model) args.push('--model', model);
  if (effort) args.push('--effort', effort);
  if (rulesFile) args.push('--append-system-prompt-file', rulesFile);
  if (settings) args.push('--settings', JSON.stringify(settings)); // the guard that checks every call of a job that may send or change something
  return args;
}

function runAgent({ prompt, cwd, kind = 'agent', model, effort = 'medium', timeoutMs = 10 * 60000, ref, meter = () => {}, onEvent, ...opts }) {
  const file = findBin('claude');
  if (!file) return Promise.reject(missingTool('claude'));
  const startedAt = new Date().toISOString();
  // Without this, an unattended run starts before the mail and calendar connectors have connected.
  const env = planEnv({ ...(opts.connectors ? { MCP_CONNECTION_NONBLOCKING: '0' } : {}), ...(opts.settings ? { ELECTRON_RUN_AS_NODE: '1' } : {}) }); // the guard runs on the app's own runtime
  const job = run(file, agentArgs({ ...opts, model, effort }), { input: prompt, cwd, env, timeoutMs,
    onLine: onEvent && (l => { let j; try { j = JSON.parse(l); } catch { return; } onEvent(j, () => job.stop()); }) });
  const log = extra => meter({ kind, plan: 'claude', model: model || 'default', effort, startedAt, endedAt: new Date().toISOString(), ref, ...extra });
  const done = job.then(res => {
    const r = readClaude(res.out);
    if (r.result == null || r.isError) {
      const e = r.stopped === 'error_max_turns' ? Object.assign(new Error('The job took more steps than allowed, so I stopped it.'), { kind: 'turns' }) : failure('claude', res);
      log({ ok: false, errorKind: e.kind, ...r.usage, model: r.model || model });
      throw Object.assign(e, { agent: r });
    }
    log({ ok: true, ...r.usage, model: r.model || model });
    return r;
  }, e => { log({ ok: false, errorKind: e.kind || 'other' }); throw e; });
  done.stop = () => job.stop();
  return done;
}

// The tools an unattended Claude run can see, read from its first line. The run is stopped right there,
// before it asks the model anything, so this uses next to nothing from the plan.
function listTools({ chrome = false, connectors = false, cwd, timeoutMs = 60000 } = {}) {
  const file = findBin('claude');
  if (!file) return Promise.reject(missingTool('claude'));
  return new Promise((resolve, reject) => {
    let found = null;
    const job = run(file, agentArgs({ chrome, connectors, maxTurns: 1, model: 'claude-haiku-5-5', effort: 'low' }), {
      input: 'Reply with OK.', cwd, timeoutMs, env: planEnv(connectors ? { MCP_CONNECTION_NONBLOCKING: '0' } : {}),
      onLine: l => { if (found) return; let j; try { j = JSON.parse(l); } catch { return; } if (j.type === 'system' && j.subtype === 'init') { found = { tools: j.tools || [], servers: j.mcp_servers || [] }; job.stop(); } },
    });
    job.then(res => (found ? resolve(found) : reject(failure('claude', res))), e => (found ? resolve(found) : reject(e)));
  });
}

module.exports = { spawnBin, stopTree, PLANS, EFFORTS, effortFor, findBin, planEnv, classify, extractJson, readClaude, readCodex, ladder, think, test, agentArgs, runAgent, listTools, run, stopAll };
