-- DEC-159 (#1422): 지출, a feature an event turns on in 기능 더하기. The person who keeps the money takes
-- a photo of each receipt as it comes; the model fills in the amount and the shop, and after the
-- event the screen sums it into a 정산표. Additive only: no existing event gets an 'expenses' row.

ALTER TABLE event_features DROP CONSTRAINT event_features_feature_check;
ALTER TABLE event_features ADD CONSTRAINT event_features_feature_check
  CHECK (feature IN ('groups', 'rooms', 'meals', 'rides', 'checkin', 'tasks', 'wrapup', 'fees',
                     'teams', 'questions', 'expenses'));

-- One row per event once an operator saves a budget or another income. incomes is a JSON array of
-- {label, amount} (교회 지원, 후원 …), at most 10. 회비 income is not stored here: it is read from the
-- fee payments.
CREATE TABLE event_expense_settings (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  budget integer CHECK (budget IS NULL OR budget BETWEEN 0 AND 1000000000),
  incomes jsonb NOT NULL DEFAULT '[]'::jsonb,
  version integer NOT NULL CHECK (version >= 1),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

-- One row per receipt (or per expense typed in without one). client_id is made on the phone when
-- the photo is taken, so a retry after a dropped connection finds the same row. payer is null when
-- the event's own money paid, else the name of who paid first and gets it back (repaid once given).
-- needs_check: the model was unsure or could not read it; an operator's save clears it. The row
-- stays when the photo is deleted after the event (DEC-153 retention).
CREATE TABLE event_expenses (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  id uuid NOT NULL,
  client_id uuid NOT NULL,
  spent_on date,
  store varchar(60),
  amount integer CHECK (amount IS NULL OR amount BETWEEN 0 AND 1000000000),
  category varchar(20),
  payer varchar(30),
  repaid boolean NOT NULL DEFAULT false,
  memo varchar(100),
  needs_check boolean NOT NULL DEFAULT true,
  version integer NOT NULL CHECK (version >= 1),
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id, id),
  UNIQUE (space_id, event_id, client_id),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

-- The receipt photo as the phone sent it (a JPEG no longer than 1568 px on its long side, usually
-- 0.2–0.6 MB). In the database so the daily encrypted backup and the event's deletion carry it. A
-- receipt may show a cardholder's name or part of a card number: the photo is deleted with the
-- participants' data when the event's retention ends (DEC-153), the row above is kept.
CREATE TABLE event_expense_photos (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  expense_id uuid NOT NULL,
  media_type varchar(20) NOT NULL CHECK (media_type IN ('image/jpeg', 'image/png', 'image/webp')),
  data bytea NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id, expense_id),
  FOREIGN KEY (space_id, event_id, expense_id) REFERENCES event_expenses (space_id, event_id, id)
);

CREATE INDEX event_expenses_by_day ON event_expenses (space_id, event_id, spent_on);
