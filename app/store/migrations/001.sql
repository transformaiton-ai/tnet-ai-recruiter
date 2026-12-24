-- Schema v1 (SPEC.md section 5.1). Additions to the spec are marked "added".

-- people and facts
CREATE TABLE profile (id INTEGER PRIMARY KEY CHECK (id=1), first_name TEXT, last_name TEXT, email TEXT, phone TEXT,
  city TEXT, region TEXT, country TEXT, linkedin_url TEXT, portfolio_url TEXT, headline TEXT, summary TEXT,
  years_experience REAL, updated_at TEXT);
CREATE TABLE fact (id TEXT PRIMARY KEY, kind TEXT NOT NULL,           -- skill|tool|cert|degree|achievement|role|project|language|preference
  label TEXT NOT NULL, detail TEXT, years REAL, last_used TEXT, level TEXT,
  source TEXT NOT NULL,                                              -- resume|interview|qa|user_edit
  source_ref TEXT, verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1)),  -- only verified=1 may appear in documents
  created_at TEXT, updated_at TEXT);
CREATE TABLE experience (id TEXT PRIMARY KEY, employer TEXT, title TEXT, start TEXT, "end" TEXT, location TEXT,
  remote INTEGER, summary TEXT, verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1)), sort INTEGER);
CREATE TABLE story (id TEXT PRIMARY KEY, experience_id TEXT, title TEXT, situation TEXT, task TEXT, action TEXT,
  result TEXT, metrics TEXT, skills TEXT, verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1)));
CREATE TABLE preference (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE career_route (id TEXT PRIMARY KEY, title TEXT, why TEXT, pay_low INTEGER, pay_high INTEGER, pay_basis TEXT,
  pay_sources TEXT, gaps TEXT, chosen INTEGER DEFAULT 0, created_at TEXT);

-- resumes
CREATE TABLE resume (id TEXT PRIMARY KEY, kind TEXT,                 -- master|tailored
  parent_id TEXT, job_id TEXT, template TEXT, creativity TEXT, content_json TEXT,
  docx_path TEXT, pdf_path TEXT, parse_score INTEGER, keyword_score INTEGER, truth_check TEXT, created_at TEXT);

-- jobs
CREATE TABLE source (id TEXT PRIMARY KEY, name TEXT, kind TEXT,       -- ats_api|board_browser|rss|manual
  enabled_search INTEGER NOT NULL DEFAULT 0, enabled_apply INTEGER NOT NULL DEFAULT 0, daily_cap INTEGER,
  account_status TEXT, profile_status TEXT, resume_uploaded_at TEXT, last_ok TEXT, last_warning TEXT,
  gate TEXT,                                                         -- added: why this site needs a warning first (NULL = none)
  gate_accepted_at TEXT,                                             -- added: when the user accepted that warning
  user_submits INTEGER NOT NULL DEFAULT 0,                           -- added: the user always presses the final Submit (USAJOBS)
  sort INTEGER NOT NULL DEFAULT 0,                                   -- added
  -- added: a gated site can't be on, for searching or applying, until the user accepts the warning
  CHECK (gate IS NULL OR gate_accepted_at IS NOT NULL OR (enabled_search=0 AND enabled_apply=0)));
CREATE TABLE job (id TEXT PRIMARY KEY, canonical_key TEXT, title TEXT, company TEXT, location TEXT, remote TEXT,
  employment_type TEXT, salary_min INTEGER, salary_max INTEGER, salary_basis TEXT, posted_at TEXT, first_seen TEXT,
  description_md TEXT, apply_url TEXT, apply_kind TEXT,               -- easy_apply|ats_greenhouse|ats_workday|email|external
  fit_score INTEGER, fit_reasons TEXT, knockouts TEXT, scam_score INTEGER, scam_reasons TEXT, ghost_score INTEGER,
  status TEXT, do_not_apply_reason TEXT);
CREATE TABLE job_listing (job_id TEXT, source_id TEXT, url TEXT, seen_at TEXT, PRIMARY KEY (job_id, source_id));
CREATE TABLE application (id TEXT PRIMARY KEY, job_id TEXT UNIQUE, resume_id TEXT, cover_letter TEXT, state TEXT,
  mode TEXT, source_id TEXT, submitted_at TEXT, confirmation TEXT, evidence_path TEXT, cost_tokens INTEGER,
  waiting_since TEXT, waiting_for TEXT, notes TEXT, updated_at TEXT);
CREATE TABLE application_event (id INTEGER PRIMARY KEY, application_id TEXT, at TEXT, kind TEXT, detail TEXT);

-- questions and answers
CREATE TABLE qa (id TEXT PRIMARY KEY, canonical TEXT NOT NULL, variants TEXT, answer_type TEXT,  -- text|number|yesno|choice|date
  answer TEXT, context_rule TEXT,
  sensitivity TEXT NOT NULL DEFAULT 'normal' CHECK (sensitivity IN ('normal','personal','attestation','eeo','never_auto')),
  times_used INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE pending_question (id TEXT PRIMARY KEY, application_id TEXT, question TEXT, field_type TEXT, options TEXT,
  asked_at TEXT, answered_at TEXT, qa_id TEXT, timeout_action TEXT);

-- inbox and calendar
CREATE TABLE thread (id TEXT PRIMARY KEY, mailbox TEXT, provider_thread_id TEXT, application_id TEXT, contact_id TEXT,
  category TEXT, subject TEXT, last_message_at TEXT, state TEXT, scam_score INTEGER);
CREATE TABLE message (id TEXT PRIMARY KEY, thread_id TEXT, direction TEXT, sent_at TEXT, from_addr TEXT, body_md TEXT);
CREATE TABLE draft (id TEXT PRIMARY KEY, thread_id TEXT, category TEXT, body_md TEXT, attachments TEXT,
  state TEXT,                                                          -- pending|approved|sent|discarded
  auto_send_allowed INTEGER, created_at TEXT, sent_at TEXT);
CREATE TABLE contact (id TEXT PRIMARY KEY, name TEXT, email TEXT, company TEXT, role TEXT, linkedin TEXT, notes TEXT);
CREATE TABLE interview (id TEXT PRIMARY KEY, application_id TEXT, round TEXT, starts_at TEXT, ends_at TEXT, tz TEXT,
  location_or_link TEXT, interviewers TEXT, calendar_event_id TEXT, prep_event_id TEXT, prep_pack_md TEXT,
  outcome TEXT, transcript_path TEXT, coach_mode TEXT, consent_confirmed_at TEXT);

-- system
CREATE TABLE ai_run (id TEXT PRIMARY KEY, kind TEXT, plan TEXT, model TEXT, effort TEXT, started_at TEXT, ended_at TEXT,
  input_tokens INTEGER, output_tokens INTEGER, cost_estimate REAL, ok INTEGER, error_kind TEXT, ref TEXT);
CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT);

CREATE INDEX job_canonical ON job(canonical_key);
CREATE INDEX job_status ON job(status);
CREATE INDEX application_state ON application(state);
CREATE INDEX qa_canonical ON qa(canonical);
CREATE INDEX thread_application ON thread(application_id);
CREATE INDEX ai_run_kind ON ai_run(kind, started_at);
