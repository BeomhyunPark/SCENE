-- DEC-119 (#1003, #1004): the features each event uses. A row means the feature is on; turning it
-- off deletes the row and keeps the feature's own data. The base menus (home, participation,
-- notices, schedule, operators, settings) are not features and have no row.

CREATE TABLE event_features (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  feature varchar(16) NOT NULL
    CHECK (feature IN ('groups', 'rooms', 'meals', 'rides', 'checkin', 'tasks', 'wrapup')),
  -- Null for rows this migration fills in.
  enabled_by uuid REFERENCES users (id),
  enabled_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id, feature),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

-- #1004: every event that exists now (the January 2027 retreat included) keeps every menu it shows
-- today, so nothing changes on the day this ships. Operators turn off what they do not use.
INSERT INTO event_features (space_id, event_id, feature, enabled_by, enabled_at)
SELECT e.space_id, e.id, f.feature, NULL, now()
FROM events e
CROSS JOIN (
  VALUES ('groups'), ('rooms'), ('meals'), ('rides'), ('checkin'), ('tasks'), ('wrapup')
) AS f (feature);
