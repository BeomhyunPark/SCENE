-- #834: a task has at most one primary assignee (주 담당자) and any number of secondary ones
-- (부담당자). One row per (task, operator); is_primary marks the primary. The old single
-- tasks.assignee_user_id is copied here and dropped; its foreign key to event_users goes with it.
-- No ON DELETE, as before: operator removal and leave delete these rows before event_users.
CREATE TABLE task_assignees (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  task_id uuid NOT NULL,
  user_id uuid NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  PRIMARY KEY (task_id, user_id),
  FOREIGN KEY (space_id, event_id, task_id) REFERENCES tasks (space_id, event_id, id),
  FOREIGN KEY (space_id, event_id, user_id) REFERENCES event_users (space_id, event_id, user_id)
);

-- Operator removal, leave and the leave block look up one person's tasks in an event.
CREATE INDEX task_assignees_user ON task_assignees (space_id, event_id, user_id);

-- At most one primary per task.
CREATE UNIQUE INDEX task_assignees_one_primary ON task_assignees (task_id) WHERE is_primary;

-- The old single assignee becomes the primary.
INSERT INTO task_assignees (space_id, event_id, task_id, user_id, is_primary)
SELECT space_id, event_id, id, assignee_user_id, true
FROM tasks
WHERE assignee_user_id IS NOT NULL;

ALTER TABLE tasks DROP COLUMN assignee_user_id;
