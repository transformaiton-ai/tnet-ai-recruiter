// Alo's natural voices (Kokoro, made on this computer by sherpa-onnx). Like the speech engine: downloaded once,
// only after the user presses Download, each file checked against the numbers in voice-files.json. The text Alo
// says never leaves the computer. The voice runs in a process of its own, which ends when it is not needed.
const { fork } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { getFile } = require('./download');
const { untar } = require('./unzip');
const FILES = require('./voice-files.json');

// Plain first names for the maker's voices (af_heart is Hannah), and who they sound like. `n` is the place in the file.
const VOICES = Object.fromEntries([
  ['am_michael', 'Michael', 'man', 'American', 16], ['am_fenrir', 'Frank', 'man', 'American', 14], ['am_puck', 'Peter', 'man', 'American', 18], ['bm_george', 'George', 'man', 'British', 26], ['bm_fable', 'Felix', 'man', 'British', 25],
  ['af_heart', 'Hannah', 'woman', 'American', 3], ['af_bella', 'Bella', 'woman', 'American', 2], ['af_nicole', 'Nicole', 'woman', 'American', 6], ['af_sarah', 'Sarah', 'woman', 'American', 9], ['af_kore', 'Clara', 'woman', 'American', 5], ['af_aoede', 'Amy', 'woman', 'American', 1], ['af_nova', 'Nora', 'woman', 'American', 7], ['bf_emma', 'Emma', 'woman', 'British', 21], ['bf_isabella', 'Isabella', 'woman', 'British', 22],
].map(([id, name, who, from, n]) => [id, { id, name, who, from, n }]));
const DEFAULT = 'am_michael', IDLE = 4 * 60000;

class Voices {
  constructor({ dir, request = fetch, own = process.env.RECRUITER_VOICES || null, idle = IDLE }) { this.dir = /^[\x20-\x7e]*$/.test(dir) ? dir : path.join(process.env.ProgramData || '/tmp', 'Transformaiton', 'speech'); this.request = request; this.own = own; this.idle = idle; this.progress = null; this.child = null; this.waits = new Map(); this.count = 0; }
  get key() { return `${process.platform}-${process.arch}`; }
  get home() { return this.own || path.join(this.dir, FILES.folder); }
  get missing() { const m = FILES.model.filter(f => !fs.existsSync(path.join(this.home, f.to))), e = FILES.engines[this.key]; return { files: m, engine: !e || fs.existsSync(path.join(this.home, 'engine', 'sherpa-onnx.node')) ? null : e }; }
  status() { const m = this.missing, here = !!FILES.engines[this.key]; return { supported: here, ready: here && !m.engine && !m.files.length, progress: this.progress, problem: this.problem || '', megabytes: Math.round(((m.engine ? m.engine.about : 0) + m.files.reduce((n, f) => n + f.size, 0)) / 1e6), list: Object.values(VOICES).map(({ id, name, who, from }) => ({ id, name, who, from })), standard: DEFAULT }; }

  async download(tell = () => {}) {
    if (this.progress !== null) throw new Error('The download is already running.'); const { files, engine } = this.missing; if (!FILES.engines[this.key]) throw new Error('There are no natural voices for this kind of computer yet.');
    const total = (engine ? engine.about : 0) + files.reduce((n, f) => n + f.size, 0); let base = 0; this.progress = 0; this.problem = ''; const show = got => { const p = Math.min(99, Math.floor((base + got) / total * 100)); if (p !== this.progress) { this.progress = p; tell(p); } };
    try {
      if (engine) {
        const d = path.join(this.home, 'engine'), file = path.join(this.home, 'engine.tgz'); await getFile(this.request, engine.url, { limit: engine.limit, sum: engine.sha512, how: 'sha512', as: 'base64' }, file, show);
        // The engine file itself comes last: as long as it is missing, the download counts as not done.
        fs.mkdirSync(d, { recursive: true }); const all = untar(fs.readFileSync(file)).map(f => ({ name: path.basename(f.name), bytes: f.bytes })).filter(f => /\.(node|dll|dylib|so[\d.]*)$/.test(f.name)).sort((a, b) => /\.node$/.test(a.name) - /\.node$/.test(b.name)); for (const f of all) fs.writeFileSync(path.join(d, f.name), f.bytes); fs.rmSync(file, { force: true }); base += engine.about;
      }
      for (const f of files) { await getFile(this.request, f.url, { size: f.size, sum: f.sha256 }, path.join(this.home, f.to), show); base += f.size; }
    } catch (e) { this.problem = e.message; throw e; } finally { this.progress = null; tell(null); }
    return this.status();
  }

  open() {
    if (this.child) return this.child; const lib = path.join(this.home, 'engine');
    const child = this.child = fork(path.join(__dirname, 'voice-worker.cjs'), [this.home, String(Math.max(2, Math.min(6, Math.floor(os.cpus().length / 2))))], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', DYLD_LIBRARY_PATH: lib, LD_LIBRARY_PATH: lib }, serialization: 'advanced', windowsHide: true, execArgv: [], stdio: ['ignore', 'ignore', 'pipe', 'ipc'] }); let log = ''; child.stderr.on('data', d => { log = (log + d).slice(-2000); });
    const gone = why => { if (this.child === child) this.child = null; for (const [id, w] of this.waits) if (w.child === child) { this.waits.delete(id); w.no(new Error(/vcruntime|msvcp|specified module/i.test(log) ? 'The voice needs the Microsoft Visual C++ runtime. Install it from Microsoft, then try again.' : why)); } };
    child.on('message', m => { const w = this.waits.get(m.id); if (!w) return; this.waits.delete(m.id); if (m.error) { if (/vcruntime|msvcp|specified module/i.test(m.error)) log = m.error; w.no(new Error(m.error)); } else w.ok({ rate: m.rate, samples: m.samples }); }); child.on('error', () => gone('The voice did not start.')); child.on('exit', () => gone('The voice stopped. Try again.')); return child;
  }
  // One sentence or two in, sound out: { rate, samples } with samples between -1 and 1.
  say(text, voice = DEFAULT) {
    if (!this.status().ready) return Promise.reject(Object.assign(new Error('Download the natural voices first. They are under Settings, Alo’s voice.'), { kind: 'setup' })); const v = Object.hasOwn(VOICES, voice) ? VOICES[voice] : VOICES[DEFAULT], t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 600); if (!t) return Promise.reject(new Error('There is nothing to say.'));
    clearTimeout(this.sleep); this.sleep = setTimeout(() => this.stop(), this.idle); this.sleep.unref?.(); const child = this.open(), id = ++this.count;
    return new Promise((ok, no) => { this.waits.set(id, { ok, no, child }); child.send({ id, text: t, voice: v.n, british: v.from === 'British' }, e => { if (e && this.waits.delete(id)) no(new Error('The voice did not start.')); }); });
  }
  stop() { clearTimeout(this.sleep); const c = this.child; this.child = null; try { c?.kill(); } catch { /* already gone */ } }
}
module.exports = { Voices, VOICES, DEFAULT };
