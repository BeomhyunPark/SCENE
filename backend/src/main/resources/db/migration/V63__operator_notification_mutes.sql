-- #1212: an operator turns kinds of their own event notifications off. One row per topic that is off;
-- no row means on, so every operator keeps getting everything until they choose. Removal and leaving
-- delete the event_users row and these rows with it.
CREATE TABLE operator_notification_mutes (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  user_id uuid NOT NULL,
  topic varchar(32) NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, user_id, topic),
  FOREIGN KEY (space_id, event_id, user_id)
    REFERENCES event_users (space_id, event_id, user_id) ON DELETE CASCADE
);
