-- #888: an organization admin moves an ended event to the trash. It is hidden from every list,
-- detail and participant path, may be restored, and is deleted for good 30 days later.
ALTER TABLE events
  ADD COLUMN deleted_at timestamptz,
  ADD COLUMN deleted_by uuid REFERENCES users (id);

ALTER TABLE events
  ADD CONSTRAINT events_deleted_by_with_time CHECK ((deleted_at IS NULL) = (deleted_by IS NULL));

CREATE INDEX events_trash ON events (space_id, deleted_at) WHERE deleted_at IS NOT NULL;
