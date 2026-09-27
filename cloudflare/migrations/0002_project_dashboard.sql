ALTER TABLE projects ADD COLUMN name TEXT NOT NULL DEFAULT 'Untitled Project';
ALTER TABLE projects ADD COLUMN updated_at TEXT;
ALTER TABLE projects ADD COLUMN current_status TEXT;
ALTER TABLE projects ADD COLUMN source_filename TEXT;

UPDATE projects
SET updated_at = COALESCE(updated_at, created_at),
    current_status = COALESCE(
      current_status,
      (SELECT status FROM jobs WHERE jobs.project_id = projects.id ORDER BY created_at DESC LIMIT 1)
    );

CREATE INDEX IF NOT EXISTS projects_updated_idx ON projects(updated_at DESC);
