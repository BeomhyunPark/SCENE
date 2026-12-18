-- 팀 (#1273): an event starts with its 준비팀, the operators it has today (team_id NULL), and gets
-- teams such as 방송팀 or 찬양팀 only once the OWNER turns on 'teams' in 기능 더하기. Additive only: no
-- existing event gets a 'teams' row, a team, or a team on any operator, invitation or task, so every
-- screen and every permission stays as it is until the OWNER makes a team.

ALTER TABLE event_features DROP CONSTRAINT event_features_feature_check;
ALTER TABLE event_features ADD CONSTRAINT event_features_feature_check
  CHECK (feature IN ('groups', 'rooms', 'meals', 'rides', 'checkin', 'tasks', 'wrapup', 'fees',
                     'teams'));

CREATE TABLE event_teams (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  name varchar(30) NOT NULL CHECK (btrim(name) <> ''),
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id),
  UNIQUE (space_id, event_id, id),
  UNIQUE (event_id, name)
);

-- A STAFF in a team sees that team's tasks only. NULL is the 준비팀. Deleting a team is refused
-- while anyone is in it, so there is no ON DELETE here.
ALTER TABLE event_users ADD COLUMN team_id uuid;
ALTER TABLE event_users ADD CONSTRAINT event_users_team_fk
  FOREIGN KEY (space_id, event_id, team_id) REFERENCES event_teams (space_id, event_id, id);

-- The team the invited person joins on accepting. Deleting the team revokes the pending ones first.
ALTER TABLE event_invitations ADD COLUMN team_id uuid;
ALTER TABLE event_invitations ADD CONSTRAINT event_invitations_team_fk
  FOREIGN KEY (space_id, event_id, team_id) REFERENCES event_teams (space_id, event_id, id);

-- The team a task belongs to. NULL is a 준비팀 task. Deleting a team moves its tasks to the 준비팀.
ALTER TABLE tasks ADD COLUMN team_id uuid;
ALTER TABLE tasks ADD CONSTRAINT tasks_team_fk
  FOREIGN KEY (space_id, event_id, team_id) REFERENCES event_teams (space_id, event_id, id);
CREATE INDEX tasks_team ON tasks (event_id, team_id);

-- The teams that see a schedule item (#1273): a team STAFF reads the title, time and place of the
-- items shared with their team, and nothing else of the schedule. No row is the 준비팀 only. The
-- rows go with their item and with their team.
CREATE TABLE schedule_item_teams (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  item_id uuid NOT NULL REFERENCES schedule_items (id) ON DELETE CASCADE,
  team_id uuid NOT NULL,
  PRIMARY KEY (item_id, team_id),
  FOREIGN KEY (space_id, event_id, team_id)
    REFERENCES event_teams (space_id, event_id, id) ON DELETE CASCADE
);
CREATE INDEX schedule_item_teams_event ON schedule_item_teams (event_id, team_id);
