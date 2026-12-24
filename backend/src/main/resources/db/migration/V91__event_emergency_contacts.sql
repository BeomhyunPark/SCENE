-- DEC-160: 비상 연락. The lines an operator types for the participant home card: who or what to call
-- (담당자, 숙소, 가까운 병원, 현지 긴급 번호), a phone and an optional address. Additive only: no event
-- gets a row, so every participant home stays as it is until an operator saves a line.
CREATE TABLE event_emergency_contacts (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 19),
  name varchar(60) NOT NULL CHECK (btrim(name) <> ''),
  phone varchar(30),
  address varchar(200),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id, position),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id),
  CHECK (phone IS NOT NULL OR address IS NOT NULL)
);
