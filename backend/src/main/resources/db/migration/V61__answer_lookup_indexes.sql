-- Lookup indexes for answers and task checklist items (#1165).
--
-- answers had only its primary key, so every read scanned the whole table, which holds the answers
-- of every event. The reads that run once per participant name one application and, mostly, one
-- question: the LATERAL reads of the group, room, ride and check-in boards and the applicant
-- list's name (application_id and field_id), and the application detail (application_id). An
-- application id already names one event, so the index starts with it rather than with
-- (space_id, event_id); that keeps it half the size, and with (space_id, event_id) first the
-- planner misjudged the applicant list and read it slower than with no index. The same index is
-- what the foreign key to applications looks up when an application row is deleted. It is not
-- UNIQUE: nothing enforced one answer per question before, and a migration must not fail on old
-- rows.
--
-- The reads of every answer of an event (export and the 참가 현황 table, the date shift, event
-- purge, privacy cleanup) read a whole event's rows once; they keep their plan and get no index
-- of their own.
--
-- task_checklist_items is read by task: one task's items, its counts and next position, and the
-- task list's per-task counts. The same index serves its foreign key to tasks.
--
-- events.space_id and event_users.user_id get none: those tables hold one row per event or per
-- operator of an event, a few dozen rows, and a scan of them costs less than keeping an index.
--
-- Plain CREATE INDEX: Flyway runs this in a transaction, where CONCURRENTLY is not allowed. It
-- blocks writes to these two tables while it builds, which takes well under a second at the
-- current size.

CREATE INDEX answers_application_field ON answers (application_id, field_id);

CREATE INDEX task_checklist_items_task ON task_checklist_items (task_id);
