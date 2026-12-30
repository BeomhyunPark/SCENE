-- Designs an event keeps besides its name tag (V54): the 집회장 큰 화면 (DEC-186) first. Adds a table
-- only; older server code ignores it.

-- One row per event and kind (hall-screen), written on the first save. document is the JSON its
-- kind checks (EventDesignKind), usually a template of the name-tag editor with uploaded images
-- inline. The server decides which kinds exist, so another one needs no migration. No participant
-- data is stored here. Writes compare the version.
CREATE TABLE event_designs (
  event_id uuid NOT NULL,
  kind varchar(30) NOT NULL CHECK (kind ~ '^[a-z][a-z-]*$'),
  space_id uuid NOT NULL,
  document jsonb NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, kind),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);
