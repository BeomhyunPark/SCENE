-- A participant can withdraw their own application (DEC-084 Follow-up 2026-12-08, #817). The
-- withdraw removes the working-copy group assignment in the same transaction and logs it with cause
-- WITHDRAWN; when the participant did it there is no operator, so actor_user_id may be null for that
-- cause only, like room_assignment_logs (V27). Additive only: older code always writes an actor.
ALTER TABLE group_assignment_logs ALTER COLUMN actor_user_id DROP NOT NULL;
ALTER TABLE group_assignment_logs ADD CONSTRAINT group_assignment_logs_actor
  CHECK (cause = 'WITHDRAWN' OR actor_user_id IS NOT NULL);
