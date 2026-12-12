-- Daily jobs: postings read straight from company career boards (Greenhouse, Lever, Ashby, SmartRecruiters).
-- One shared pool for everyone; each person's matches live in settings ('job_matches').
CREATE TABLE IF NOT EXISTS job_pool (
  id TEXT PRIMARY KEY,
  board TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  remote INTEGER NOT NULL DEFAULT 0,
  url TEXT NOT NULL DEFAULT '',
  apply_url TEXT NOT NULL DEFAULT '',
  posted_at TEXT NOT NULL,
  text TEXT,
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS job_pool_posted ON job_pool (posted_at DESC);
CREATE TABLE IF NOT EXISTS job_boards (
  key TEXT PRIMARY KEY,
  company TEXT NOT NULL DEFAULT '',
  fetched_at TEXT,
  ok INTEGER NOT NULL DEFAULT 1,
  n INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  added_by INTEGER
);
