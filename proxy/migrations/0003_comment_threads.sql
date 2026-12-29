ALTER TABLE comments ADD COLUMN parent_id INTEGER REFERENCES comments(id) ON DELETE SET NULL;
CREATE INDEX idx_comments_parent ON comments(parent_id);

CREATE TABLE comment_likes (
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  github_id INTEGER NOT NULL,
  PRIMARY KEY (comment_id, github_id)
) WITHOUT ROWID;
