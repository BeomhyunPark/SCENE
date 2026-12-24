-- 낯선 로그인 알림 (DEC-161). The browsers an operator has signed in from. Each holds a random
-- SCENE_DEVICE cookie; only its SHA-256 is kept here. A sign-in from a browser that is not in this
-- list tells the operator on their phone and by mail, and never stops the sign-in.
CREATE TABLE operator_known_devices (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL,
  first_seen_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL
);
-- A shared browser can be known to several operators with the same cookie.
CREATE UNIQUE INDEX operator_known_devices_token ON operator_known_devices (user_id, token_hash);
CREATE INDEX operator_known_devices_user ON operator_known_devices (user_id, last_seen_at);
