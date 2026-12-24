-- 개인정보 처리 기록. 개인정보의 안전성 확보조치 기준 제8조: which operator worked on whose data, when,
-- from where, and what they did. 제5조 ③: the record of granted, changed and removed access is
-- kept at least three years.

-- One row per operator API request (reads gathered per ten minutes), and one per file download.
-- No foreign key to participants or events: a row outlives the people and events it names.
-- subject_ids holds the people the request named or the file held (participant, application or
-- operator account ids), never a name, a phone number or an answer.
CREATE TABLE personal_data_logs (
  id uuid PRIMARY KEY,
  actor_user_id uuid NOT NULL,
  space_id uuid,
  event_id uuid,
  action varchar(16) NOT NULL CHECK (action IN ('READ', 'WRITE', 'DOWNLOAD')),
  -- The method and the matched route pattern, such as GET /api/v1/operator/events/{eventId}/applications.
  route varchar(200) NOT NULL,
  status smallint NOT NULL,
  subject_ids uuid[] NOT NULL DEFAULT '{}',
  subject_count integer NOT NULL DEFAULT 0,
  -- Why a file was downloaded (DOWNLOAD only), as the operator chose it.
  purpose varchar(100),
  ip varchar(45),
  user_agent varchar(200),
  occurred_at timestamptz NOT NULL
);
CREATE INDEX personal_data_logs_at ON personal_data_logs (occurred_at);
CREATE INDEX personal_data_logs_actor ON personal_data_logs (actor_user_id, occurred_at);
CREATE INDEX personal_data_logs_event ON personal_data_logs (event_id, occurred_at);
CREATE INDEX personal_data_logs_subjects ON personal_data_logs USING gin (subject_ids);

-- 제8조 ③: a record is never changed, and is deleted only once its two years are over.
CREATE FUNCTION personal_data_logs_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'personal_data_logs rows cannot be changed';
  END IF;
  IF OLD.occurred_at > now() - interval '2 years' THEN
    RAISE EXCEPTION 'personal_data_logs rows are kept two years';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER personal_data_logs_guard
  BEFORE UPDATE OR DELETE ON personal_data_logs
  FOR EACH ROW EXECUTE FUNCTION personal_data_logs_guard();

-- audit_logs holds every grant, change and removal of access (EVENT_USER_ROLE_CHANGED,
-- EVENT_USER_PERMISSIONS_REPLACED, EVENT_ACCESS_REVOKED, SPACE_MEMBER_* ...). Nothing in the app
-- changes or deletes a row; from now on the database refuses it for three years.
CREATE FUNCTION audit_logs_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'audit_logs rows cannot be changed';
  END IF;
  IF OLD.occurred_at > now() - interval '3 years' THEN
    RAISE EXCEPTION 'audit_logs rows are kept three years';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER audit_logs_guard
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_guard();

-- TRUNCATE skips row triggers, so it is refused for both.
CREATE FUNCTION kept_logs_no_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% cannot be truncated', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER personal_data_logs_no_truncate
  BEFORE TRUNCATE ON personal_data_logs
  FOR EACH STATEMENT EXECUTE FUNCTION kept_logs_no_truncate();

CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION kept_logs_no_truncate();
