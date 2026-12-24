-- DEC-157: 질문, a feature an event turns on in 기능 더하기. A participant asks in the app, an operator
-- answers, and only the two of them see it. An operator may also put a question and its answer, in
-- their own words and without a name, on the event's 자주 묻는 질문 that every participant reads.
-- Additive only: no existing event gets a 'questions' row, so nothing changes until the OWNER turns
-- it on.

ALTER TABLE event_features DROP CONSTRAINT event_features_feature_check;
ALTER TABLE event_features ADD CONSTRAINT event_features_feature_check
  CHECK (feature IN ('groups', 'rooms', 'meals', 'rides', 'checkin', 'tasks', 'wrapup', 'fees',
                     'teams', 'questions'));

-- 자주 묻는 질문: operator text only, never a participant's name, so it stays when the people who
-- asked are deleted.
CREATE TABLE event_faqs (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  question varchar(200) NOT NULL CHECK (btrim(question) <> ''),
  answer varchar(1000) NOT NULL CHECK (btrim(answer) <> ''),
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id),
  UNIQUE (space_id, event_id, id)
);
CREATE INDEX event_faqs_event ON event_faqs (event_id, created_at);

-- One question of one participant and the answer to it. A question may hold health or family
-- details, so it goes with the person (참가자 삭제, 개인정보 삭제 and the retention job). faq_id is the
-- 자주 묻는 질문 made from it; deleting that entry leaves the question as it is.
CREATE TABLE participant_questions (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  body varchar(1000) NOT NULL CHECK (btrim(body) <> ''),
  answer varchar(1000) CHECK (answer IS NULL OR btrim(answer) <> ''),
  answered_by uuid REFERENCES users (id),
  answered_at timestamptz,
  faq_id uuid REFERENCES event_faqs (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT participant_questions_answered CHECK (
    (answer IS NULL AND answered_by IS NULL AND answered_at IS NULL)
    OR (answer IS NOT NULL AND answered_by IS NOT NULL AND answered_at IS NOT NULL)),
  FOREIGN KEY (space_id, event_id, participant_id) REFERENCES participants (space_id, event_id, id)
);
CREATE INDEX participant_questions_event ON participant_questions (event_id, created_at);
CREATE INDEX participant_questions_participant ON participant_questions (participant_id);
