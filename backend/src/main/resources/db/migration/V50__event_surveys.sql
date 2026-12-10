-- Post-event participant survey (DEC-116). One survey per event; the question list is one JSON
-- array with the same per-question shape as form_fields (answer type, config, showWhen), so the
-- form question rules and the answer evaluator are reused. Responses are personal data: one row
-- per participant, removed with the participant (DEC-116 §6).
CREATE TABLE event_surveys (
  event_id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  status varchar(8) NOT NULL CHECK (status IN ('DRAFT', 'OPEN', 'CLOSED')),
  questions jsonb NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  opened_at timestamptz,
  closed_at timestamptz,
  notified_at timestamptz,
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

CREATE TABLE event_survey_responses (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL REFERENCES event_surveys (event_id) ON DELETE CASCADE,
  participant_id uuid NOT NULL,
  answers jsonb NOT NULL,
  submitted_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT event_survey_responses_one UNIQUE (event_id, participant_id),
  FOREIGN KEY (space_id, event_id, participant_id)
    REFERENCES participants (space_id, event_id, id) ON DELETE CASCADE
);
