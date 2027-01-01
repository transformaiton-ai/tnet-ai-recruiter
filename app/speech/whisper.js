// Speech to text on this computer (whisper.cpp). The engine and one model are downloaded once, only after
// the user presses Download, and checked against the numbers below. Audio never leaves the computer.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { zipRead } = require('./unzip');
const { getFile } = require('./download');

const ENGINE = 'https://github.com/OpenWhispr/whisper.cpp/releases/download/0.0.12/', MODEL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/';
const ENGINES = { 'win32-x64': ['whisper-server-win32-x64-cpu.zip', 1298810, '843aab59ddcdcbda25f3e3b737f113c8bda4f20857644af37d6207ce087d75c3'], 'darwin-arm64': ['whisper-server-darwin-arm64.zip', 1316946, '1bdd96ee22869f6ee431caab8443ae1b2dc01a44fa0f3507fe44df263a9b77f7'], 'darwin-x64': ['whisper-server-darwin-x64.zip', 1320103, 'b1efa625e8a367588b69044c01f539b990c409c8d7ed7ff4f7bfa4163af12f69'], 'linux-x64': ['whisper-server-linux-x64-cpu.zip', 1297403, '3bf03c3b20ec2768e6f2a99b425f2041413f22bc873156a42cddea3053820c65'] };
const MODELS = { base: { label: 'Fast', megabytes: 148, about: 'Answers right away. Good when you speak clearly in a quiet room.', file: ['ggml-base.bin', 147951465, '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe'] }, small: { label: 'More exact', megabytes: 488, about: 'Takes about four times as long. Better with accents, names, numbers and background noise.', file: ['ggml-small.bin', 487601967, '1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b'] } };
const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

class Whisper {
  constructor({ dir, model = () => 'base', request = fetch, own = process.env.RECRUITER_WHISPER ? JSON.parse(process.env.RECRUITER_WHISPER) : null }) {
    // The engine can't open a path with letters outside the system's own alphabet, so such a home folder uses the shared one.
    this.dir = /^[\x20-\x7e]*$/.test(dir) ? dir : path.join(process.env.ProgramData || '/tmp', 'Transformaiton', 'speech'); this.model = model; this.request = request; this.own = own; this.progress = null; this.proc = null;
  }
  get key() { return `${process.platform}-${process.arch}`; }
  get engineFile() { if (this.own) return this.own.engine; const d = path.join(this.dir, 'engine-0.0.12'); try { const f = fs.readdirSync(d).find(x => /^whisper-server/.test(x) && !/\.(zip|dll|part)$/i.test(x)); return f ? path.join(d, f) : null; } catch { return null; } }
  modelFile(m = this.model()) { const f = this.own ? this.own.model : path.join(this.dir, MODELS[m].file[0]); return fs.existsSync(f) ? f : null; }
  status() { return { ready: !!(this.engineFile && this.modelFile()), supported: !!ENGINES[this.key], model: this.model(), models: Object.fromEntries(Object.entries(MODELS).map(([k, v]) => [k, { label: v.label, size: v.megabytes, about: v.about, here: !!this.modelFile(k) }])), progress: this.progress, megabytes: Math.round(((this.engineFile ? 0 : ENGINES[this.key]?.[1] || 0) + (this.modelFile() ? 0 : MODELS[this.model()].file[1])) / 1e6), problem: this.problem || '' }; }

  get(url, [name, size, sum], to, tell) { return getFile(this.request, url + name, { size, sum }, to, tell); }
  async download(tell = () => {}) {
    if (this.progress) throw new Error('The download is already running.'); const engine = ENGINES[this.key]; if (!engine) throw new Error('There is no speech engine for this kind of computer yet. You can type your answers.');
    const m = MODELS[this.model()], total = (this.engineFile ? 0 : engine[1]) + (this.modelFile() ? 0 : m.file[1]); let base = 0; const show = got => { const p = Math.floor((base + got) / total * 100); if (p !== this.progress) { this.progress = p; tell(p); } }; this.progress = 0; this.problem = '';
    try {
      if (!this.engineFile) { const d = path.join(this.dir, 'engine-0.0.12'), zip = path.join(d, engine[0]); await this.get(ENGINE, engine, zip, show); for (const f of zipRead(fs.readFileSync(zip))) { const name = path.basename(f.name); if (name) { fs.writeFileSync(path.join(d, name), f.bytes); if (process.platform !== 'win32') fs.chmodSync(path.join(d, name), 0o755); } } fs.rmSync(zip, { force: true }); base += engine[1]; }
      if (!this.modelFile()) await this.get(MODEL, m.file, path.join(this.dir, m.file[0]), show);
    } catch (e) { this.problem = e.message; throw e; } finally { this.progress = null; tell(null); }
    return this.status();
  }

  async start() {
    const model = this.modelFile(); if (!this.engineFile || !model) throw Object.assign(new Error('Speech is not set up yet. Press Download under Settings, Talking to Alo.'), { kind: 'setup' });
    if (this.proc && this.proc.model === model) return this.proc.ready; this.stop();
    const port = await freePort(), child = spawn(this.engineFile, ['--model', model, '--host', '127.0.0.1', '--port', String(port), '--threads', String(Math.max(2, Math.min(8, os.cpus().length - 2))), '--language', 'en', '--max-len', '4096'], { cwd: path.dirname(this.engineFile), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const proc = this.proc = { child, model, port, log: '' }; for (const s of [child.stdout, child.stderr]) s.on('data', d => { proc.log = (proc.log + d).slice(-3000); });
    child.on('error', e => { proc.dead = e.message; }); child.on('exit', code => { proc.dead = `stopped (${code})`; if (this.proc === proc) this.proc = null; });
    proc.ready = (async () => {
      for (let i = 0; i < 300; i++) { if (proc.dead) throw new Error(/dll|0xc0000135|3221225781/i.test(proc.log + proc.dead) ? 'The speech engine needs the Microsoft Visual C++ runtime. Install it from Microsoft, then try again.' : `The speech engine did not start: ${proc.dead}.`); try { await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1000) }); return proc; } catch { await new Promise(r => setTimeout(r, 200)); } }
      this.stop(); throw new Error('The speech engine took too long to start.');
    })(); proc.ready.catch(() => {}); return proc.ready;
  }
  async transcribe(wav) {
    const buf = Buffer.from(wav); if (buf.length < 44 || buf.toString('latin1', 0, 4) !== 'RIFF') throw new Error('That is not a sound recording.'); if (buf.length > 60e6) throw new Error('This recording is too long.');
    const { port } = await this.start(), form = new FormData(); form.append('file', new Blob([buf], { type: 'audio/wav' }), 'a.wav'); form.append('response_format', 'json'); form.append('temperature', '0');
    const res = await fetch(`http://127.0.0.1:${port}/inference`, { method: 'POST', body: form, signal: AbortSignal.timeout(120000) }); if (!res.ok) throw new Error('The speech engine could not read the recording.');
    // Whisper writes notes such as [BLANK_AUDIO] or (music) for silence and noise.
    const t = String((await res.json()).text || '').replace(/\[[^\]]*\]|\([^)]*(music|noise|silence|applause|laughter|inaudible)[^)]*\)/gi, ' ').replace(/\s+/g, ' ').trim(); return /^(thank you\.?|you|bye\.?|\.+)$/i.test(t) ? '' : t;
  }
  // The same recording, read by each model that is on this computer: so the user sees what the difference is.
  async compare(wav) {
    const out = []; for (const m of Object.keys(MODELS)) { if (!this.modelFile(m)) continue; const mine = m === this.model(), w = mine ? this : new Whisper({ dir: this.dir, model: () => m, request: this.request, own: this.own }); try { await w.start(); const t = Date.now(), text = await w.transcribe(wav); out.push({ model: m, label: MODELS[m].label, text, seconds: Math.max(0.1, Math.round((Date.now() - t) / 100) / 10) }); } finally { if (!mine) w.stop(); } }
    if (!out.length) throw new Error('Speech is not set up yet. Press Download under Settings, Talking to Alo.'); return out;
  }
  stop() { const p = this.proc; this.proc = null; try { p?.child.kill(); } catch {} }
}
module.exports = { Whisper, MODELS, ENGINES };
