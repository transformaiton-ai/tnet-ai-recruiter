-- M1 to M12. Everything here is an addition to SPEC.md section 5.1.
CREATE TABLE interview_turn (id INTEGER PRIMARY KEY, asked_at TEXT, phase TEXT NOT NULL, ref TEXT, question TEXT NOT NULL, why TEXT,
  expects TEXT, choices TEXT, answer TEXT, answered_at TEXT, skipped INTEGER NOT NULL DEFAULT 0);
ALTER TABLE career_route ADD COLUMN search_titles TEXT;
ALTER TABLE career_route ADD COLUMN pay_note TEXT;
ALTER TABLE resume ADD COLUMN name TEXT;
ALTER TABLE resume ADD COLUMN updated_at TEXT;
ALTER TABLE job ADD COLUMN extract_json TEXT;
ALTER TABLE job ADD COLUMN risk TEXT;
ALTER TABLE job ADD COLUMN scored_by TEXT;                -- rules|ai
ALTER TABLE job ADD COLUMN last_seen TEXT;
ALTER TABLE job ADD COLUMN salary_text TEXT;
ALTER TABLE application ADD COLUMN created_at TEXT;
ALTER TABLE application ADD COLUMN creativity TEXT;
ALTER TABLE application ADD COLUMN answers_json TEXT;     -- what was filled in, field by field
ALTER TABLE application ADD COLUMN left_json TEXT;        -- fields only the user may fill
ALTER TABLE application ADD COLUMN progress TEXT;
CREATE TABLE salary_point (job_id TEXT PRIMARY KEY, family TEXT, level TEXT, region TEXT, remote INTEGER, basis TEXT, low INTEGER, high INTEGER, seen_at TEXT);
CREATE TABLE do_not_apply (company TEXT PRIMARY KEY, reason TEXT, created_at TEXT);
CREATE TABLE board_profile (source_id TEXT PRIMARY KEY, content_json TEXT, approved_at TEXT, filled_at TEXT, evidence_path TEXT, note TEXT);
CREATE TABLE run_log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, ref TEXT);
CREATE TABLE reminder (id TEXT PRIMARY KEY, kind TEXT, ref TEXT, due_at TEXT, text TEXT, done_at TEXT);
CREATE TABLE mock_session (id TEXT PRIMARY KEY, job_id TEXT, interview_id TEXT, mode TEXT, started_at TEXT, ended_at TEXT, summary_json TEXT);
CREATE TABLE mock_answer (id INTEGER PRIMARY KEY, session_id TEXT, n INTEGER, kind TEXT, question TEXT, hint TEXT, answer TEXT, feedback_json TEXT, score INTEGER, answered_at TEXT);
CREATE TABLE offer (id TEXT PRIMARY KEY, application_id TEXT, company TEXT, title TEXT, basis TEXT, base REAL, bonus REAL, equity REAL, hours REAL, benefits TEXT, notes TEXT, deadline TEXT, state TEXT, created_at TEXT);
CREATE TABLE report (id TEXT PRIMARY KEY, week TEXT UNIQUE, body TEXT, created_at TEXT);
ALTER TABLE thread ADD COLUMN from_name TEXT;
ALTER TABLE thread ADD COLUMN from_addr TEXT;
ALTER TABLE thread ADD COLUMN company TEXT;
ALTER TABLE thread ADD COLUMN role TEXT;
ALTER TABLE thread ADD COLUMN info_json TEXT;             -- what they ask for, the deadline, why it looks like a scam
ALTER TABLE message ADD COLUMN provider_id TEXT;
ALTER TABLE draft ADD COLUMN subject TEXT;
ALTER TABLE draft ADD COLUMN info_json TEXT;              -- unknown questions, proposed times, answers used
ALTER TABLE interview ADD COLUMN company TEXT;
ALTER TABLE interview ADD COLUMN role TEXT;
ALTER TABLE interview ADD COLUMN status TEXT;             -- booked|moved|cancelled|done
ALTER TABLE interview ADD COLUMN analysis_json TEXT;
ALTER TABLE interview ADD COLUMN sync_note TEXT;
CREATE INDEX run_log_at ON run_log(at);
CREATE INDEX message_thread ON message(thread_id);
CREATE INDEX reminder_due ON reminder(done_at, due_at);
