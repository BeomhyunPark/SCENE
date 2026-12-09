-- #857: AI credits. Every AI call of a space (church) draws from one monthly pool; the cost is the
-- call's input and output tokens weighted per model (scene.ai.credits). Months are Korean calendar
-- months, kept as their first day, so a new month starts from zero with no job. Additive.
--
-- V44 leaves V42 (#840) and V43 (#853), open at the time, their numbers.

-- What each space has used in a month. One row per space and month; the charge is one atomic
-- upsert, so calls at the same time never lose each other's credits.
CREATE TABLE ai_credit_months (
  space_id uuid NOT NULL REFERENCES spaces (id),
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  used_credits bigint NOT NULL CHECK (used_credits >= 0),
  PRIMARY KEY (space_id, month)
);

-- A space whose limit is not the default (scene.ai.credits.monthly-limit). No screen sets it yet:
-- a plan or an administrator changes this row later.
CREATE TABLE ai_credit_limits (
  space_id uuid PRIMARY KEY REFERENCES spaces (id),
  monthly_credits integer NOT NULL CHECK (monthly_credits >= 0)
);

-- One row per answered call: which feature, model and tokens, and the credits charged. No text,
-- no user.
CREATE TABLE ai_usage (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  space_id uuid NOT NULL REFERENCES spaces (id),
  event_id uuid,
  feature varchar(32) NOT NULL,
  model varchar(100) NOT NULL,
  input_tokens bigint NOT NULL CHECK (input_tokens >= 0),
  output_tokens bigint NOT NULL CHECK (output_tokens >= 0),
  credits bigint NOT NULL CHECK (credits >= 0),
  month date NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE INDEX ai_usage_space_month ON ai_usage (space_id, month);
