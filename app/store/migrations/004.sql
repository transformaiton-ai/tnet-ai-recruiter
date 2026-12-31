-- 0.12.0: one-click mail with a queue, what was sent and deleted, what the user taught, scores and LinkedIn.

-- SEND and SKIP are done for the user at once. The mailbox follows one by one, also after a restart.
CREATE TABLE mail_job (id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('send','trash','restore')), thread_id TEXT NOT NULL,
  draft_id TEXT, ids TEXT,                                             -- the exact emails, fixed when the button was pressed
  auto INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','running','done','failed')),
  tries INTEGER NOT NULL DEFAULT 0, error TEXT, created_at TEXT NOT NULL, next_at TEXT, done_at TEXT);
CREATE INDEX mail_job_state ON mail_job(state, kind);
ALTER TABLE thread ADD COLUMN removed_at TEXT;                         -- out of the inbox of this app
ALTER TABLE thread ADD COLUMN trashed_at TEXT;                         -- in the trash of the mailbox
ALTER TABLE thread ADD COLUMN purged_at TEXT;                          -- the user pressed Empty
UPDATE thread SET removed_at=last_message_at WHERE state='handled';
CREATE TABLE lesson (id TEXT PRIMARY KEY, kind TEXT, draft_id TEXT, text TEXT, better TEXT, at TEXT NOT NULL);

-- The last look at a resume: what would make it stronger, and every score it had.
ALTER TABLE resume ADD COLUMN rank_json TEXT;

-- LinkedIn changes can now be saved by Alo after the user approved them.
CREATE TABLE linkedin_tip2 (id TEXT PRIMARY KEY, part TEXT NOT NULL, spot TEXT, current TEXT, better TEXT NOT NULL, why TEXT, state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new','approved','filled','saved','dropped')), problem TEXT, at TEXT NOT NULL);
INSERT INTO linkedin_tip2 (id,part,current,better,why,state,at) SELECT id,part,current,better,why,state,at FROM linkedin_tip;
DROP TABLE linkedin_tip;
ALTER TABLE linkedin_tip2 RENAME TO linkedin_tip;
