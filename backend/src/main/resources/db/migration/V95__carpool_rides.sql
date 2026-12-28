-- DEC-170: riders are put in the car of a participant who offered seats (자차 · 동승자 가능).
-- Additive only. The row is made the first time someone is put in the car and has the driver's
-- participant id as its own id; name, area, seats and note always come from the driver's answers,
-- so nothing about the driver is stored here. Deleting the participant deletes the row.
ALTER TABLE rides ADD COLUMN driver_participant_id uuid;
ALTER TABLE rides ADD CONSTRAINT rides_carpool CHECK (
  driver_participant_id IS NULL
  OR (driver_participant_id = id AND kind = 'VEHICLE' AND leg = 'OUTBOUND'));
ALTER TABLE rides ADD CONSTRAINT rides_driver
  FOREIGN KEY (space_id, event_id, driver_participant_id)
  REFERENCES participants (space_id, event_id, id) ON DELETE CASCADE;
CREATE INDEX rides_driver ON rides (space_id, event_id, driver_participant_id)
  WHERE driver_participant_id IS NOT NULL;
