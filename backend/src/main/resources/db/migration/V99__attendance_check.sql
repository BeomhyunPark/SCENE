-- DEC-180: 참석 확인. About a week before the event an operator asks every applicant once more
-- whether what they applied with still holds. Additive only: an event without an
-- event_attendance_checks row behaves as before.

-- One check per event. closes_on is the last day (event zone) people can answer, and until it an
-- applicant can change or cancel their application even while 신청 수정 받기 is off.
CREATE TABLE event_attendance_checks (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  closes_on date NOT NULL,
  started_at timestamptz NOT NULL,
  started_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  updated_by uuid NOT NULL REFERENCES users (id),
  PRIMARY KEY (space_id, event_id),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

-- What a participant pressed: 변경 없음 (false) or 변경 있음 (true). No row is no answer. Whether they
-- then changed the application is read from the application's revisions, not stored here.
CREATE TABLE attendance_check_answers (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  changed boolean NOT NULL,
  answered_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id, participant_id),
  FOREIGN KEY (space_id, event_id, participant_id)
    REFERENCES participants (space_id, event_id, id) ON DELETE CASCADE
);
