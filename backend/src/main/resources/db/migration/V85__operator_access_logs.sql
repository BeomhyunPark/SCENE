-- 운영자 접속 기록 (#1396). 개인정보의 안전성 확보조치 기준 제8조: who signed in or out, when,
-- from where. Health answers (민감정보) are processed, so rows are kept two years.

CREATE TABLE operator_access_logs (
  id uuid PRIMARY KEY,
  -- NULL when the sign-in failed before an account was known. No foreign key: a deleted account keeps
  -- its users row, and these rows must outlive anything else that is deleted.
  user_id uuid,
  action varchar(32) NOT NULL CHECK (action IN ('SIGN_IN', 'SIGN_IN_FAILED', 'SIGN_OUT')),
  -- Why a sign-in failed: GOOGLE_ERROR or EMAIL_UNVERIFIED. NULL otherwise.
  reason varchar(32),
  ip varchar(45),
  user_agent varchar(200),
  occurred_at timestamptz NOT NULL
);
CREATE INDEX operator_access_logs_at ON operator_access_logs (occurred_at);
CREATE INDEX operator_access_logs_user ON operator_access_logs (user_id, occurred_at);

-- Where a privacy action (연락처 보기, 명단 내려받기 …) came from. Older rows stay NULL.
ALTER TABLE audit_logs ADD COLUMN ip varchar(45);

-- 제8조 ③: a record is never changed, and is deleted only once its two years are over.
CREATE FUNCTION operator_access_logs_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'operator_access_logs rows cannot be changed';
  END IF;
  IF OLD.occurred_at > now() - interval '2 years' THEN
    RAISE EXCEPTION 'operator_access_logs rows are kept two years';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER operator_access_logs_guard
  BEFORE UPDATE OR DELETE ON operator_access_logs
  FOR EACH ROW EXECUTE FUNCTION operator_access_logs_guard();

-- TRUNCATE skips row triggers, so it is refused too.
CREATE FUNCTION operator_access_logs_no_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'operator_access_logs cannot be truncated';
END;
$$;

CREATE TRIGGER operator_access_logs_no_truncate
  BEFORE TRUNCATE ON operator_access_logs
  FOR EACH STATEMENT EXECUTE FUNCTION operator_access_logs_no_truncate();
