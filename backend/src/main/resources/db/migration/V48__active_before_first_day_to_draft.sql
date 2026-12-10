-- #917 / #919 (DEC-111 §9): ACTIVE now means the on-site days have begun, and applications open in
-- DRAFT too. Events made ACTIVE only to open applications (start date still ahead, or no start
-- date) go back to DRAFT. Their form switches and registration period stay exactly as they are
-- (user decision 3), so applicants keep applying, editing, signing in and seeing their QR.
--
-- Target: lifecycle_status ACTIVE, start_date missing or after today in Asia/Seoul, and no checkins
-- row at all (trashed events included). An event with any check-in row (a rehearsal) stays ACTIVE;
-- its id is logged as a NOTICE and check-in itself keeps refusing it before the first day
-- (CheckInDay, DEC-111 §6).
--
-- Each event moved gets lifecycle_version + 1 (an open screen re-reads on its next command) and one
-- audit_logs row EVENT_RETURNED_TO_DRAFT {"cause":"MIGRATION_917","from":"ACTIVE","to":"DRAFT"}.
-- The actor is whoever ran the last ACTIVATE (else REOPEN) transition, else a current event OWNER;
-- an event with neither is left ACTIVE and logged, since audit_logs needs an actor. No row goes to
-- event_lifecycle_transitions (a data correction, not a command) and no participant feed version
-- moves. Data only; running it again finds nothing.

DO $$
DECLARE
  today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  skipped record;
  moved integer;
BEGIN
  FOR skipped IN
    SELECT e.id
    FROM events e
    WHERE e.lifecycle_status = 'ACTIVE'
      AND (e.start_date IS NULL OR e.start_date > today)
      AND EXISTS (SELECT 1 FROM checkins c WHERE c.event_id = e.id)
    ORDER BY e.id
  LOOP
    RAISE NOTICE 'V48 #917: event % stays ACTIVE (has check-in rows)', skipped.id;
  END LOOP;

  CREATE TEMPORARY TABLE v48_targets ON COMMIT DROP AS
  SELECT e.id, e.space_id,
         COALESCE(
           (SELECT t.actor_user_id FROM event_lifecycle_transitions t
            WHERE t.event_id = e.id AND t.command = 'ACTIVATE'
            ORDER BY t.occurred_at DESC, t.id DESC LIMIT 1),
           (SELECT t.actor_user_id FROM event_lifecycle_transitions t
            WHERE t.event_id = e.id AND t.command = 'REOPEN'
            ORDER BY t.occurred_at DESC, t.id DESC LIMIT 1),
           (SELECT u.user_id FROM event_users u
            WHERE u.event_id = e.id AND u.role = 'OWNER'
            ORDER BY u.user_id LIMIT 1)) AS actor_user_id
  FROM events e
  WHERE e.lifecycle_status = 'ACTIVE'
    AND (e.start_date IS NULL OR e.start_date > today)
    AND NOT EXISTS (SELECT 1 FROM checkins c WHERE c.event_id = e.id);

  FOR skipped IN SELECT id FROM v48_targets WHERE actor_user_id IS NULL ORDER BY id LOOP
    RAISE NOTICE 'V48 #917: event % stays ACTIVE (no actor for the audit row)', skipped.id;
  END LOOP;
  DELETE FROM v48_targets WHERE actor_user_id IS NULL;

  UPDATE events e
  SET lifecycle_status = 'DRAFT', lifecycle_version = e.lifecycle_version + 1
  FROM v48_targets t
  WHERE e.id = t.id AND e.lifecycle_status = 'ACTIVE';
  GET DIAGNOSTICS moved = ROW_COUNT;

  INSERT INTO audit_logs (id, space_id, event_id, actor_user_id, action, detail, occurred_at)
  SELECT gen_random_uuid(), t.space_id, t.id, t.actor_user_id, 'EVENT_RETURNED_TO_DRAFT',
         jsonb_build_object('cause', 'MIGRATION_917', 'from', 'ACTIVE', 'to', 'DRAFT'), now()
  FROM v48_targets t;

  RAISE NOTICE 'V48 #917: % event(s) returned to DRAFT', moved;
END $$;
