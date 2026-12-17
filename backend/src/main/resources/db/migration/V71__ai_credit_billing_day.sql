-- AI credits fill again on each organization's billing day, not on the 1st (2026-12-17 decision).
-- billing_day is the day of the month (1-31) a space's period starts; a month without that day
-- starts on its last day. There is no payment yet, so a new space takes the day it is created in
-- Seoul; when paid plans start, the payment sets it. A space made before this takes the day of its
-- SPACE_CREATED audit row; one without such a row (the bootstrap space) stays NULL, read as 1.
ALTER TABLE spaces ADD COLUMN billing_day smallint CHECK (billing_day BETWEEN 1 AND 31);

UPDATE spaces s
SET billing_day = extract(day FROM (a.first_at AT TIME ZONE 'Asia/Seoul'))::smallint
FROM (SELECT space_id, min(occurred_at) AS first_at
      FROM audit_logs
      WHERE action = 'SPACE_CREATED' AND space_id IS NOT NULL
      GROUP BY space_id) a
WHERE a.space_id = s.id;

-- After the backfill, so the volatile default does not stamp today on older spaces.
ALTER TABLE spaces
  ALTER COLUMN billing_day SET DEFAULT extract(day FROM (now() AT TIME ZONE 'Asia/Seoul'))::smallint;

-- ai_credit_months.month (and ai_usage.month) now hold the first day of the billing period.
ALTER TABLE ai_credit_months DROP CONSTRAINT ai_credit_months_month_check;
