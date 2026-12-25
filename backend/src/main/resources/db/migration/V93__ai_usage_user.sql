-- AI 사용 내역 (#1462, DEC-164). Who pressed the button, so operators can see their own AI calls and
-- the organization's OWNER everyone's. Rows from before this stay NULL: nobody recorded it. Still
-- no text. An account that is deleted keeps its users row under "삭제된 계정", so the row stays valid.
ALTER TABLE ai_usage ADD COLUMN user_id uuid REFERENCES users (id);

-- The list of one person's calls, newest first.
CREATE INDEX ai_usage_user_seq ON ai_usage (user_id, seq);
