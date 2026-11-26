-- Additive review tables. Apply only to an isolated development database until reviewed.
CREATE TABLE project_reviewers (project_id TEXT NOT NULL REFERENCES projects(id), user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (project_id, user_id));
CREATE TABLE review_comments (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), revision TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, z REAL NOT NULL, arrow INTEGER NOT NULL, text TEXT NOT NULL, author_id TEXT NOT NULL, created_at TEXT NOT NULL, resolved INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1);
CREATE INDEX review_comments_project_idx ON review_comments(project_id, revision, created_at);
CREATE TABLE review_replies (id TEXT PRIMARY KEY, comment_id TEXT NOT NULL REFERENCES review_comments(id), text TEXT NOT NULL, author_id TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX review_replies_comment_idx ON review_replies(comment_id, created_at);
