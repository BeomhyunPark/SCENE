-- DEC-099 (#598): how many AI calls each event and each space (church) made per Korean calendar
-- day, so a daily limit holds across restarts. Counts only: no text, no user, no tokens. Additive.
CREATE TABLE ai_daily_calls (
  feature varchar(32) NOT NULL,
  scope varchar(8) NOT NULL CHECK (scope IN ('EVENT', 'SPACE')),
  scope_id uuid NOT NULL,
  day date NOT NULL,
  calls integer NOT NULL,
  PRIMARY KEY (feature, scope, scope_id, day)
);
