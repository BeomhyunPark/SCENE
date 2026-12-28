-- DEC-169: someone who edits their application to 자차 leaves the vehicle.
-- Additive only: one more cause in the history. actor_user_id is null when the participant made the
-- edit themselves, as for a withdraw.
ALTER TABLE ride_assignment_logs DROP CONSTRAINT ride_assignment_logs_cause_check;
ALTER TABLE ride_assignment_logs ADD CONSTRAINT ride_assignment_logs_cause_check
  CHECK (cause IN ('MOVE', 'RIDE_DELETED', 'WITHDRAWN', 'ANSWER_CHANGED'));
ALTER TABLE ride_assignment_logs DROP CONSTRAINT ride_assignment_logs_actor;
ALTER TABLE ride_assignment_logs ADD CONSTRAINT ride_assignment_logs_actor
  CHECK (cause IN ('WITHDRAWN', 'ANSWER_CHANGED') OR actor_user_id IS NOT NULL);
