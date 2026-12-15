-- DEC-132 (#1228): 회비, a feature an event turns on in 기능 더하기. Additive only: no existing event
-- gets a 'fees' row, so every menu and participant home stays as it is until the OWNER turns it on.

-- The feature key joins the seven of DEC-120 (V55). Same constraint name, one more value.
ALTER TABLE event_features DROP CONSTRAINT event_features_feature_check;
ALTER TABLE event_features ADD CONSTRAINT event_features_feature_check
  CHECK (feature IN ('groups', 'rooms', 'meals', 'rides', 'checkin', 'tasks', 'wrapup', 'fees'));

-- One row per event once an operator saves the fee: amount in won (KRW integer), the 입금 안내 text
-- (bank, account, holder) and an optional deadline. No row means nothing was set.
CREATE TABLE event_fee_settings (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  amount integer CHECK (amount IS NULL OR amount BETWEEN 0 AND 100000000),
  guide varchar(300),
  due_date date,
  version integer NOT NULL CHECK (version >= 1),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

-- One row per participant once an operator touches their fee; no row is 확인 전 at the event amount.
-- custom_amount replaces the event amount for this person (discount, sibling, staff). memo is a
-- short operator note, never shown to the participant. paid_at and confirmed_by are set exactly
-- while paid is true.
CREATE TABLE event_fee_payments (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  paid boolean NOT NULL DEFAULT false,
  custom_amount integer CHECK (custom_amount IS NULL OR custom_amount BETWEEN 0 AND 100000000),
  paid_at timestamptz,
  confirmed_by uuid REFERENCES users (id),
  memo varchar(100),
  version integer NOT NULL CHECK (version >= 1),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id, participant_id),
  CONSTRAINT event_fee_payments_paid CHECK (
    (paid AND paid_at IS NOT NULL AND confirmed_by IS NOT NULL)
    OR (NOT paid AND paid_at IS NULL AND confirmed_by IS NULL)),
  FOREIGN KEY (space_id, event_id, participant_id) REFERENCES participants (space_id, event_id, id)
);
