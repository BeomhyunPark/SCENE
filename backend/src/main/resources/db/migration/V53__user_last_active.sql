-- Last activity of an operator account (#955). Operator lists show it as 접속 중 or n분 전. It is
-- written at most about once a minute per user, so it is accurate to that minute, not to the
-- request. Null means the account has never made an authenticated operator request since this
-- column was added.
ALTER TABLE users ADD COLUMN last_active_at timestamptz;
