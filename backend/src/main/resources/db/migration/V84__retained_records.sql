-- 탈퇴·삭제 뒤 법으로 남겨야 하는 기록만 따로 두는 곳 (#1394). Additive only.
--
-- When an account or an organization is deleted, everything else about it goes at once. Records a
-- law says to keep (전자상거래법 시행령 제6조: 계약·청약철회 5년, 대금결제·공급 5년, 불만·분쟁 3년) are
-- copied here first and deleted from where they were. Nothing in the app reads this table; only the
-- purge job does, and it deletes a row once delete_after has passed. No foreign keys: the account
-- or organization the row came from is gone, or no longer names a person.
CREATE TABLE retained_records (
  id uuid PRIMARY KEY,
  kind varchar(16) NOT NULL CHECK (kind IN ('CONTRACT', 'PAYMENT', 'DISPUTE')),
  -- Where the row came from, such as 'terms_agreements'.
  source varchar(64) NOT NULL,
  record jsonb NOT NULL,
  retained_at timestamptz NOT NULL,
  delete_after timestamptz NOT NULL CHECK (delete_after > retained_at)
);
CREATE INDEX retained_records_due ON retained_records (delete_after);
