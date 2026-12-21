-- #1305: 날마다 도착·귀가. A daily event takes one arrival and one departure per person on each
-- event day instead of one for the whole event, for a 성경학교 of several days where children come in
-- the morning and go home in the afternoon. Additive only: checkins, departures and their history
-- tables are untouched. A daily event reuses the same current row on each day, so the one row per
-- participant stays; the day of a record is its checked_in_at / departed_at in the event zone, and
-- checkin_logs / departure_logs keep every day's rows as before.
--
-- Every existing event reads false through the default, which is how every event worked until now
-- (수련회 and events without a type stay as they are). The screen sends true when a 성경학교 is
-- created; the server stores what it is sent and never looks at the type (DEC-003). Existing
-- multi-day 성경학교 events that have no arrival yet take the same default here.
ALTER TABLE events
  ADD COLUMN check_in_daily boolean NOT NULL DEFAULT false;

UPDATE events e
SET check_in_daily = true
WHERE e.event_type = 'BIBLE_SCHOOL'
  AND e.start_date IS NOT NULL AND e.end_date IS NOT NULL AND e.end_date > e.start_date
  AND NOT EXISTS (
    SELECT 1 FROM checkins c WHERE c.space_id = e.space_id AND c.event_id = e.id);
