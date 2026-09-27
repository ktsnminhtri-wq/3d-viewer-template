CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  edit_token_hash TEXT NOT NULL,
  current_job_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'PROCESSING', 'READY', 'FAILED')),
  error TEXT,
  optimized_key TEXT,
  metadata_key TEXT,
  source_sha TEXT,
  output_sha TEXT,
  source_size INTEGER,
  output_size INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id)
);

CREATE INDEX IF NOT EXISTS jobs_claim_idx ON jobs(status, lease_expires_at, created_at);
CREATE INDEX IF NOT EXISTS jobs_project_idx ON jobs(project_id, created_at DESC);
