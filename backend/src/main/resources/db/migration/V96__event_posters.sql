-- DEC-174 (#1495): the event's poster. An operator puts one in 주소·QR; it is the picture on the card a
-- messenger makes from the event's address, and it stands on top of the apply page. Additive only: an
-- event without a row keeps the SCENE picture on its card and the plain apply page.
--
-- id is new with every upload and is the picture's public address, so a browser or messenger that kept
-- the old picture asks for the new one. poster is the picture itself (a JPEG no longer than 1600 px,
-- usually 0.2–0.8 MB); card is the 2:1 picture made from it on the operator's device (1200 x 600). In the
-- database so the daily encrypted backup and the event's deletion carry them.
CREATE TABLE event_posters (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  id uuid NOT NULL UNIQUE,
  poster bytea NOT NULL,
  card bytea NOT NULL,
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);
