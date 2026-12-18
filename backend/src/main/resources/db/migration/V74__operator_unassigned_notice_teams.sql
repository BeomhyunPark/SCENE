-- 팀 미배정 (#1273): with 'teams' on, a newly added or invited operator joins no team until the
-- OWNER places them, and sees almost nothing of the event meanwhile. Additive only: every operator
-- and pending invitation today stays where it is (unassigned false: the 준비팀 or their team).

ALTER TABLE event_users ADD COLUMN unassigned boolean NOT NULL DEFAULT false;
ALTER TABLE event_users ADD CONSTRAINT event_users_unassigned_check
  CHECK (NOT unassigned OR (role = 'STAFF' AND team_id IS NULL));

ALTER TABLE event_invitations ADD COLUMN unassigned boolean NOT NULL DEFAULT false;
ALTER TABLE event_invitations ADD CONSTRAINT event_invitations_unassigned_check
  CHECK (NOT unassigned OR (role = 'STAFF' AND team_id IS NULL));

-- 공지 보이는 팀 (#1273): a team STAFF reads only the notices shared with their team. No row is the
-- 준비팀 only, which is every notice today. The rows go with their notice and with their team.
CREATE TABLE notice_teams (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  notice_id uuid NOT NULL REFERENCES notices (id) ON DELETE CASCADE,
  team_id uuid NOT NULL,
  PRIMARY KEY (notice_id, team_id),
  FOREIGN KEY (space_id, event_id, team_id)
    REFERENCES event_teams (space_id, event_id, id) ON DELETE CASCADE
);
CREATE INDEX notice_teams_event ON notice_teams (event_id, team_id);
