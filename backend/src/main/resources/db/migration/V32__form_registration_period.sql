-- Registration period (DEC-095, #574). Both empty means the "신청 받기" switch alone decides, as
-- before. Openness is computed on each request from the switch and these two times; nothing is
-- scheduled. Add-only: existing forms keep null and behave as they did.
ALTER TABLE forms ADD COLUMN opens_at timestamptz;
ALTER TABLE forms ADD COLUMN closes_at timestamptz;
ALTER TABLE forms ADD CONSTRAINT forms_period_order
  CHECK (opens_at IS NULL OR closes_at IS NULL OR opens_at < closes_at);
