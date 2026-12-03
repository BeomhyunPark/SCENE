-- One short code per event for its one participant address /e/{code} (#555).
-- The code opens the apply form while applications are open and the participant sign-in otherwise.
-- It is made the first time an operator opens the address, so events never shared have no row.
-- Letters that read alike (0, O, 1, I, L) are left out so a code can be typed from a poster.
CREATE TABLE event_entry_codes (
  event_id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  code varchar(6) NOT NULL CHECK (code ~ '^[2-9A-HJKMNP-Z]{6}$'),
  created_at timestamptz NOT NULL,
  CONSTRAINT event_entry_codes_code UNIQUE (code),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);
