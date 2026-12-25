-- 0.10: the daily list, runs over an approved list, and what an application waits for.
ALTER TABLE application ADD COLUMN approved INTEGER NOT NULL DEFAULT 0;  -- from the daily list. 1: the user said Alo may press Submit. 2: the user presses it
ALTER TABLE application ADD COLUMN needs TEXT;                           -- sign_in|robot|steps|look, set while state is needs_you
ALTER TABLE job ADD COLUMN brought INTEGER NOT NULL DEFAULT 0;           -- 1: the user added it, so only the user knows how they heard about it
CREATE TABLE daily_pick (day TEXT NOT NULL, job_id TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'listed' CHECK (state IN ('listed','removed','approved')), at TEXT NOT NULL, PRIMARY KEY (day, job_id));
CREATE TABLE linkedin_tip (id TEXT PRIMARY KEY, part TEXT NOT NULL, current TEXT, better TEXT NOT NULL, why TEXT, state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new','approved','filled','dropped')), at TEXT NOT NULL);
-- Every company on these boards is a site of its own, so they don't share one small limit.
UPDATE source SET daily_cap=40 WHERE kind='ats_api' AND daily_cap=10;
