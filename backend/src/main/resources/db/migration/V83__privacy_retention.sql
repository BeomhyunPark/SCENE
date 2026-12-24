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

-- The consent purpose says 사용해요 instead of 써요 (사용자 2026-12-24). Only the generated sentence,
-- in the question and in what it was generated from, so a later setup change still sees it untouched.
UPDATE fields
SET description = regexp_replace(description, '에만 써요\.$', '에만 사용해요.')
WHERE preset_key = 'CONSENT'
  AND description LIKE '적은 정보는 신청 접수와 행사 운영(%)에만 써요.';
UPDATE fields
SET preset_state = jsonb_set(
      preset_state, '{description}',
      to_jsonb(regexp_replace(preset_state ->> 'description', '에만 써요\.$', '에만 사용해요.')))
WHERE preset_key = 'CONSENT'
  AND preset_state ->> 'description' LIKE '적은 정보는 신청 접수와 행사 운영(%)에만 써요.';
