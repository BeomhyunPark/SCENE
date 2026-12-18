-- 팀 미배정 (#1273): with 'teams' on, a newly added or invited operator joins no team until the
-- OWNER places them, and sees almost nothing of the event meanwhile. Additive only: every operator
-- and pending invitation today stays where it is (unassigned false: the 준비팀 or their team).

ALTER TABLE event_users ADD COLUMN unassigned boolean NOT NULL DEFAULT false;
ALTER TABLE event_users ADD CONSTRAINT event_users_unassigned_check
  CHECK (NOT unassigned OR (role = 'STAFF' AND team_id IS NULL));

ALTER TABLE event_invitations ADD COLUMN unassigned boolean NOT NULL DEFAULT false;
ALTER TABLE event_invitations ADD CONSTRAINT event_invitations_unassigned_check
  CHECK (NOT unassigned OR (role = 'STAFF' AND team_id IS NULL));
