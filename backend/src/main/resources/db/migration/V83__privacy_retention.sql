-- 참가자 개인정보 보관 기간 (#1395, DEC-153). Additive only.

-- How long after the event's last day its participants are kept: 12 months unless the OWNER chose
-- 1, 3 or 6. The day it runs is end_date + this, never before privacy_delete_not_before.
ALTER TABLE events
  ADD COLUMN privacy_retention_months smallint NOT NULL DEFAULT 12,
  ADD CONSTRAINT events_privacy_retention_months CHECK (privacy_retention_months IN (1, 3, 6, 12));

-- The earliest day the automatic delete may run. Every event that exists now gets 30 days from this
-- migration, so an event that ended long ago is not deleted the hour this ships; its OWNERs hear 7
-- days before. Shortening the period later moves it to 7 days from that day at the earliest.
ALTER TABLE events ADD COLUMN privacy_delete_not_before date;
UPDATE events SET privacy_delete_not_before = (now() AT TIME ZONE 'Asia/Seoul')::date + 30;

-- When the OWNERs were told the delete is 7 days away, so they are told once.
ALTER TABLE events ADD COLUMN privacy_warned_at timestamptz;

-- An automatic run has no person behind it: executed_by is NULL then.
ALTER TABLE event_privacy_cleanups ALTER COLUMN executed_by DROP NOT NULL;
