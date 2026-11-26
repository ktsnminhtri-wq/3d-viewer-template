-- Additive: existing projects/jobs/artifact pointers and token hashes remain intact.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_subject TEXT NOT NULL,
  created_at TEXT NOT NULL
);
ALTER TABLE projects ADD COLUMN owner_user_id TEXT REFERENCES users(id);
CREATE INDEX projects_owner_updated_idx ON projects(owner_user_id, updated_at DESC);
