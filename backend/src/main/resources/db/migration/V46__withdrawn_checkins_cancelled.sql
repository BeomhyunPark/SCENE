-- #915: an operator withdraw now cancels the arrival check-in in the same transaction. Before it,
-- a withdrawn person who had arrived kept a CHECKED_IN row: hidden from the desk roster, so nobody
-- could cancel it, and back as "도착" after a restore. This cleans those rows the way the new code
-- does, with history: checkins CANCELLED, a checkin_logs CANCELLED row and audit
-- CHECKIN_CANCELLED, the same fixed reason, and a key "migration-915:<checkin id>" that tells the
-- clean-up apart from a withdraw ("withdraw:<uuid>") and a desk cancel.
--
-- Only a person with no SUBMITTED application whose last withdraw was by an operator is touched;
-- that operator is the actor, since a cancel needs one (checkins.cancelled_by,
-- checkin_logs.actor_user_id). A participant cannot withdraw after the check-in (#817), so any
-- other row is left as it is. Data only, no schema change; running it again finds nothing.

WITH targets AS (
  SELECT c.id, c.space_id, c.event_id, c.participant_id, w.actor_user_id
  FROM checkins c
  JOIN LATERAL (
    SELECT l.actor_kind, l.actor_user_id
    FROM application_status_logs l
    WHERE l.space_id = c.space_id AND l.event_id = c.event_id
      AND l.participant_id = c.participant_id AND l.action = 'WITHDRAWN'
    ORDER BY l.seq DESC
    LIMIT 1) w ON true
  WHERE c.status = 'CHECKED_IN'
    AND w.actor_kind = 'OPERATOR'
    AND NOT EXISTS (
      SELECT 1 FROM applications a
      WHERE a.space_id = c.space_id AND a.event_id = c.event_id
        AND a.participant_id = c.participant_id AND a.status = 'SUBMITTED')
),
cancelled AS (
  UPDATE checkins c
  SET status = 'CANCELLED', cancelled_at = now(), cancelled_by = t.actor_user_id,
      cancel_reason = '신청 취소로 함께 취소'
  FROM targets t
  WHERE c.id = t.id AND c.status = 'CHECKED_IN'
  RETURNING c.id, c.space_id, c.event_id, c.participant_id, c.cancelled_by, c.cancelled_at
),
logged AS (
  INSERT INTO checkin_logs (
    id, space_id, event_id, checkin_id, participant_id, action, method, actor_user_id, reason,
    idempotency_key, created_at)
  SELECT gen_random_uuid(), space_id, event_id, id, participant_id, 'CANCELLED', NULL,
         cancelled_by, '신청 취소로 함께 취소', 'migration-915:' || id, cancelled_at
  FROM cancelled
)
INSERT INTO audit_logs (id, space_id, event_id, actor_user_id, action, detail, occurred_at)
SELECT gen_random_uuid(), space_id, event_id, cancelled_by, 'CHECKIN_CANCELLED',
       jsonb_build_object(
         'checkInId', id, 'participantId', participant_id, 'method', NULL,
         'reason', '신청 취소로 함께 취소'),
       cancelled_at
FROM cancelled;
