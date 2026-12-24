-- 또래 may carry a condition (#1384): a form that asks 구분 asks it of 참가자 only, not of a 교사.
-- 이름 and 전화 stay asked of everyone. This only allows more, so every stored row still fits.

ALTER TABLE fields
  DROP CONSTRAINT fields_system_shape,
  ADD CONSTRAINT fields_system_shape CHECK (
    kind = 'CUSTOM'
    OR (answer_type = 'SHORT_TEXT' AND required
        AND (system_key = 'COHORT' OR (show_when IS NULL AND NOT hidden))));
