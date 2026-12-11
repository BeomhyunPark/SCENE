-- DEC-126 (#1134, #1136): the options of group auto assignment, one row per event, so every operator sees
-- the values the last run used. Saved when auto assignment runs with options. No person here.
--   gender: MIX (조마다 남녀를 고르게) or SEPARATE (조장과 같은 성별만).
--   leader_age: OFF, YOUNGER (조장보다 어린 사람만) or UP_TO (조장보다 leader_age_years살 많은 것까지).
--   age_span_years: null when off, else the widest 또래 gap allowed inside one group.

CREATE TABLE group_auto_options (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  gender varchar(10) NOT NULL CHECK (gender IN ('MIX', 'SEPARATE')),
  leader_age varchar(10) NOT NULL CHECK (leader_age IN ('OFF', 'YOUNGER', 'UP_TO')),
  leader_age_years integer CHECK (leader_age_years BETWEEN 0 AND 20),
  age_span_years integer CHECK (age_span_years BETWEEN 0 AND 30),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id),
  CONSTRAINT group_auto_options_years CHECK ((leader_age = 'UP_TO') = (leader_age_years IS NOT NULL)),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);
