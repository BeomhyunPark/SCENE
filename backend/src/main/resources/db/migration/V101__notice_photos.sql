-- DEC-185 (#1508). Photos under a notice, up to five, in the order they show.
-- Additive only: one new table. Older code never reads it; ON DELETE CASCADE lets it still delete a
-- draft that has photos.

-- The photo as the operator's device sent it (a JPEG no longer than 1568 px on its long side, usually
-- 0.2-0.6 MB, drawn again on a canvas so it has no location data). In the database so the daily
-- encrypted backup and the event's deletion carry it. People may be in the photo: it is deleted with
-- the participants' data when the event's retention ends (DEC-153), the notice is kept.
CREATE TABLE notice_photos (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  notice_id uuid NOT NULL REFERENCES notices (id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 4),
  data bytea NOT NULL,
  created_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

CREATE INDEX notice_photos_notice ON notice_photos (space_id, event_id, notice_id, position);
