-- Deputy leader (부조장) per group (DEC-112, #929). Like the leader mark it is a mark on the
-- assignment row, so a deputy is always a member of that group and moving or unassigning the
-- participant clears it. At most one per group, and never the leader at the same time.
ALTER TABLE group_assignments ADD COLUMN deputy boolean NOT NULL DEFAULT false;
ALTER TABLE group_assignments ADD CONSTRAINT group_assignments_leader_or_deputy
  CHECK (NOT (leader AND deputy));
CREATE UNIQUE INDEX group_assignments_one_deputy
  ON group_assignments (space_id, event_id, group_id) WHERE deputy;

-- History of the deputy mark. Older rows had no deputy, so false is their value.
ALTER TABLE group_assignment_logs ADD COLUMN deputy_before boolean NOT NULL DEFAULT false;
ALTER TABLE group_assignment_logs ADD COLUMN deputy_after boolean NOT NULL DEFAULT false;
ALTER TABLE group_assignment_logs ADD CONSTRAINT group_assignment_logs_deputy_member CHECK (
  (NOT deputy_before OR from_group_id IS NOT NULL) AND (NOT deputy_after OR to_group_id IS NOT NULL));
ALTER TABLE group_assignment_logs DROP CONSTRAINT group_assignment_logs_cause_check;
ALTER TABLE group_assignment_logs ADD CONSTRAINT group_assignment_logs_cause_check
  CHECK (cause IN ('MOVE', 'LEADER', 'DEPUTY', 'GROUP_DELETED', 'WITHDRAWN'));
