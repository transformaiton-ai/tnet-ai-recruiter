// All structured data: one SQLite file in the data folder, never in the install folder.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ID = 'tnet-ai-recruiter';
const MIGRATIONS = path.join(__dirname, 'migrations');
const KEEP_BACKUPS = 14;

const dataDir = () => process.env.TNET_RECRUITER_DATA || path.join(os.homedir(), '.transformaiton', 'data', ID);

function migrationFiles() {
  return fs.readdirSync(MIGRATIONS).filter(f => /^\d{3}\.sql$/.test(f)).sort();
}

class Store {
  constructor(dir = dataDir()) {
    this.dir = dir;
    for (const d of ['', 'resumes', 'jobs', 'interviews', 'agent', 'exports', 'backups']) fs.mkdirSync(path.join(dir, d), { recursive: true, mode: 0o700 });
    this.file = path.join(dir, 'recruiter.sqlite');
    this.db = new DatabaseSync(this.file);
    try {
      this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
      this.migrate();
    } catch (e) { this.db.close(); throw e; }
  }

  get version() { return this.db.prepare('PRAGMA user_version').get().user_version; }

  migrate() {
    const files = migrationFiles();
    const latest = Number(files.at(-1).slice(0, 3));
    const from = this.version;
    if (from > latest) throw new Error('Your data was saved by a newer version of AI Recruiter. Press UPDATE TO LATEST or run setup again.');
    if (from === latest) return;
    if (from > 0) this.backup(`before-v${latest}`); // a copy of the old data before any change to its shape
    for (const f of files) {
      const n = Number(f.slice(0, 3));
      if (n <= from) continue;
      this.tx(() => {
        this.db.exec(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8'));
        this.db.exec(`PRAGMA user_version=${n}`);
      });
    }
  }

  // Inside a transaction already? Then this work simply joins it.
  tx(fn) {
    if (this.inTx) return fn();
    this.db.exec('BEGIN IMMEDIATE'); this.inTx = true;
    try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; } finally { this.inTx = false; }
  }

  all(sql, ...args) { return this.db.prepare(sql).all(...args).map(r => ({ ...r })); }
  get(sql, ...args) { const r = this.db.prepare(sql).get(...args); return r && { ...r }; }
  run(sql, ...args) { return this.db.prepare(sql).run(...args); }

  setting(key, fallback = null) {
    const r = this.get('SELECT value FROM setting WHERE key=?', key);
    if (!r) return fallback;
    try { return JSON.parse(r.value); } catch { return fallback; }
  }
  saveSetting(key, value) {
    this.run('INSERT INTO setting VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));
  }

  // A full, consistent copy of the database. Safe while the app is running.
  backup(label) {
    const out = path.join(this.dir, 'backups', `recruiter-${label}.sqlite`);
    if (fs.existsSync(out)) return out;
    const tmp = out + '.tmp';
    fs.rmSync(tmp, { force: true });
    this.db.prepare('VACUUM INTO ?').run(tmp);
    fs.renameSync(tmp, out);
    return out;
  }

  dailyBackup(now = new Date()) {
    const out = this.backup(now.toLocaleDateString('en-CA'));
    const dir = path.join(this.dir, 'backups');
    // Only the dated daily copies are rotated; the copies made before an upgrade are kept.
    const daily = fs.readdirSync(dir).filter(f => /^recruiter-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f)).sort();
    for (const f of daily.slice(0, -KEEP_BACKUPS)) fs.rmSync(path.join(dir, f), { force: true });
    return out;
  }

  close() { this.db.close(); }
}

module.exports = { Store, dataDir, ID };
