-- Event history (I7 #280, DEC-092). The history screen reads the logs that already exist, newest
-- first, one event at a time. These indexes let each source read only the rows of one page by
-- (event, time, id). Additive only: dropping them restores the previous state.

CREATE INDEX IF NOT EXISTS checkin_logs_event_time
  ON checkin_logs (space_id, event_id, created_at, id);

CREATE INDEX IF NOT EXISTS group_assignment_logs_event_time
  ON group_assignment_logs (space_id, event_id, created_at, id);

CREATE INDEX IF NOT EXISTS room_assignment_logs_event_time
  ON room_assignment_logs (space_id, event_id, created_at, id);

CREATE INDEX IF NOT EXISTS application_status_logs_event_time
  ON application_status_logs (space_id, event_id, created_at, id);

-- Only revisions somebody made after the first submit, and participants an operator added.
CREATE INDEX IF NOT EXISTS applications_event_revised_time
  ON applications (space_id, event_id, submitted_at, id)
  WHERE revised_by IS NOT NULL;

-- audit_logs had no index. Rows without an event (space invitations) are left out.
CREATE INDEX IF NOT EXISTS audit_logs_event_time
  ON audit_logs (event_id, occurred_at, id)
  WHERE event_id IS NOT NULL;
