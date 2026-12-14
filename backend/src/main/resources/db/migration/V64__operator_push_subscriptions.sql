-- #1214: web push to operators' phones and PCs, one row per browser. Additive only.
-- A row belongs to the operator (users.id), not to one event: every event notification of theirs is
-- sent to it, after their own topic switches (#1212). Logout deletes this browser's row; the same
-- browser signing in as someone else moves it (endpoint is unique). Gone at the push service (404,
-- 410): deleted.
CREATE TABLE operator_push_subscriptions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  endpoint varchar(1024) NOT NULL,
  p256dh varchar(128) NOT NULL,
  auth varchar(64) NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT operator_push_subscriptions_endpoint UNIQUE (endpoint)
);

CREATE INDEX operator_push_subscriptions_user ON operator_push_subscriptions (user_id);
