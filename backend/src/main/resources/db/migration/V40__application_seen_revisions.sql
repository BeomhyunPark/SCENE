-- 참가 현황 '수정됨' per operator (#844, #841 decision 2026-12-08). The highest revision of a
-- participant's application that the operator has opened on the detail. The table hides '수정됨'
-- for that operator while the current revision is not above it and shows it again after the next
-- edit. A read marker of one operator, not event data: it is written on every detail read, also
-- after the event has ended or been archived, is not audited and is never exported.
-- Additive only: older code does not read it.
CREATE TABLE application_seen_revisions (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users (id),
  revision integer NOT NULL CHECK (revision >= 1),
  seen_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id, user_id, participant_id),
  FOREIGN KEY (space_id, event_id, participant_id)
    REFERENCES participants (space_id, event_id, id)
);
