-- 데려간 사람 (#1229, DEC-133): who took the child home at the departure (보호자 인계), free text
-- such as "엄마" or "할머니 김영희". Optional for every event (DEC-003); the screen asks for it on
-- 성경학교·캠프. Additive: existing rows stay null and every existing read is unchanged.
-- The current row keeps the value on cancel, as it keeps method and departed_at; recording again
-- replaces it. A history row carries it only on DEPARTED. Erased with the rest of the rows by the
-- event privacy cleanup (DEC-113, PrivacyCleanupTables) and never copied into audit_logs.

ALTER TABLE departures ADD COLUMN picked_up_by varchar(50);
ALTER TABLE departures ADD CONSTRAINT departures_picked_up_by_not_blank
  CHECK (picked_up_by IS NULL OR btrim(picked_up_by) <> '');

ALTER TABLE departure_logs ADD COLUMN picked_up_by varchar(50);
ALTER TABLE departure_logs ADD CONSTRAINT departure_logs_picked_up_by_shape
  CHECK (picked_up_by IS NULL OR (action = 'DEPARTED' AND btrim(picked_up_by) <> ''));
