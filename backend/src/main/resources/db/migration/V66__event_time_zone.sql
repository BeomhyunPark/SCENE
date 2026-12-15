-- #1227 (DEC-131): each event's time zone, an IANA id such as 'Asia/Phnom_Penh'. Additive only.
-- Schedule times, the registration period, event days, meal slots and the participant session end
-- are wall-clock values in this zone. Every existing event gets 'Asia/Seoul' through the default,
-- which is the zone every event used until now, so nothing changes for them. The server checks the
-- id on write; the column does not.
ALTER TABLE events
  ADD COLUMN time_zone varchar(64) NOT NULL DEFAULT 'Asia/Seoul';
