-- Organization notifications (#604). What happened in an organization, for its active OWNERs only.
-- Separate from `notifications`, which is per event and per participant or operator.
-- Rows are not merged: each happening is one row. seq orders the list and "read up to".
CREATE TABLE space_notifications (
  id uuid PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  space_id uuid NOT NULL REFERENCES spaces (id),
  recipient_user_id uuid NOT NULL REFERENCES users (id),
  kind varchar(64) NOT NULL,
  target_type varchar(32) NOT NULL,
  target_id uuid,
  title varchar(80) NOT NULL,
  body varchar(200),
  created_at timestamptz NOT NULL,
  read_at timestamptz
);

CREATE INDEX space_notifications_recipient
  ON space_notifications (space_id, recipient_user_id, seq DESC);
CREATE INDEX space_notifications_unread
  ON space_notifications (space_id, recipient_user_id)
  WHERE read_at IS NULL;
