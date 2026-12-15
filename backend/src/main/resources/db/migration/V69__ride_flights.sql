-- DEC-134 (#1230): flights on the ride board. Additive only: every existing ride and assignment
-- becomes kind 'VEHICLE' by the column default, so the February retreat's board, publication and
-- participant card read exactly as before.
--
-- A board lane is (leg, kind): 갈 때 차량, 갈 때 항공편, 올 때 항공편, 올 때 차량. A participant has
-- at most one ride per lane, so the same person can take the church bus to the airport and the
-- flight in the same direction. For a flight, name is the flight number (KE689), meeting_point the
-- departure airport, and arrival_* the arrival airport, event day and local time. Times are the
-- wall-clock local time written on the ticket in each airport's own zone; nothing is converted.

ALTER TABLE rides
  ADD COLUMN kind varchar(8) NOT NULL DEFAULT 'VEHICLE'
    CONSTRAINT rides_kind CHECK (kind IN ('VEHICLE', 'FLIGHT')),
  ADD COLUMN arrival_point varchar(100),
  ADD COLUMN arrival_day smallint
    CONSTRAINT rides_arrival_day CHECK (arrival_day IS NULL OR arrival_day BETWEEN 1 AND 366),
  ADD COLUMN arrival_time time;

-- A group booking can hold more than 100 seats; vehicles keep 1–100.
ALTER TABLE rides DROP CONSTRAINT rides_capacity_check;
ALTER TABLE rides ADD CONSTRAINT rides_capacity CHECK (
  capacity IS NULL
  OR capacity BETWEEN 1 AND 100
  OR (kind = 'FLIGHT' AND capacity BETWEEN 1 AND 500));

ALTER TABLE rides ADD CONSTRAINT rides_event_lane UNIQUE (space_id, event_id, id, leg, kind);

-- One ride per person and lane (was: per person and leg).
ALTER TABLE ride_assignments
  ADD COLUMN kind varchar(8) NOT NULL DEFAULT 'VEHICLE'
    CONSTRAINT ride_assignments_kind CHECK (kind IN ('VEHICLE', 'FLIGHT'));
ALTER TABLE ride_assignments
  DROP CONSTRAINT ride_assignments_space_id_event_id_ride_id_leg_fkey;
ALTER TABLE ride_assignments DROP CONSTRAINT ride_assignments_pkey;
ALTER TABLE ride_assignments
  ADD PRIMARY KEY (space_id, event_id, participant_id, leg, kind);
ALTER TABLE ride_assignments
  ADD CONSTRAINT ride_assignments_ride_lane
    FOREIGN KEY (space_id, event_id, ride_id, leg, kind)
    REFERENCES rides (space_id, event_id, id, leg, kind);

ALTER TABLE ride_assignment_logs ADD COLUMN kind varchar(8) NOT NULL DEFAULT 'VEHICLE';

-- Publication snapshot rides gain kind, arrivalPoint, arrivalDay and arrivalTime (HH:mm). A
-- snapshot written before this migration has none of them and reads as a VEHICLE.
