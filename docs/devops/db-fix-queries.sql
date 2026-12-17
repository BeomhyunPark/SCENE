-- SCENE 현장 수정 쿼리 (docs/devops/db-watch.md §4)
-- scene_fix 계정, DBeaver "SCENE 고치기" 연결(자동 커밋 꺼짐)에서 쓴다.
--
-- 먼저 앱에서 할 수 있는지 본다 (db-watch.md §4 표). 이 파일은 앱이 멈췄거나 앱에 길이 없을 때만.
--
-- 순서
--   1. 크게 바꾸기 전에는 백업: 내 PC PowerShell에서  ssh <WSL 사용자>@scene-server ~/scene/deploy/home/backup.sh
--   2. 0번으로 참가자 id를 찾는다.
--   3. '여기에_...'를 바꾸고 고칠 쿼리 한 덩어리만 실행한다(커서를 두고 Ctrl+Enter).
--   4. RETURNING으로 나온 줄 수와 값이 맞으면 COMMIT, 아니면 ROLLBACK.
--      DBeaver 위쪽 막대의 Commit/Rollback 버튼을 눌러도 같다. 5분 안에 안 하면 저절로 ROLLBACK된다.
--   5. 9번으로 참가자 휴대폰 화면을 새로 고치게 한다.
--
-- 이 파일 전체를 한 번에 실행하지 않는다. COMMIT은 일부러 주석으로 두었다.
-- DB에서 바꾼 것은 앱의 변경 기록(누가 언제)에 남지 않고, 알림도 가지 않는다.


-- 0. 참가자 찾기 -------------------------------------------------------------
-- 이름 일부로 찾는다. 나온 참가자_id를 아래 쿼리에 넣는다.
SELECT p.id AS 참가자_id, p.name AS 이름, p.phone_last4 AS 전화끝4, e.name AS 행사,
       a.status AS 신청, c.status AS 체크인, d.status AS 귀가, g.name AS 조
FROM participants p
JOIN events e ON e.id = p.event_id
LEFT JOIN applications a ON a.participant_id = p.id AND a.status IN ('SUBMITTED', 'WITHDRAWN')
LEFT JOIN checkins c ON c.participant_id = p.id
LEFT JOIN departures d ON d.participant_id = p.id
LEFT JOIN group_assignments ga ON ga.participant_id = p.id
LEFT JOIN groups g ON g.id = ga.group_id
WHERE p.name LIKE '%여기에_이름%'
  AND e.lifecycle_status IN ('DRAFT', 'ACTIVE');

-- 운영자 id (취소한 사람으로 남길 이름)
SELECT id AS 운영자_id, display_name FROM users ORDER BY last_active_at DESC NULLS LAST LIMIT 10;


-- 1. 체크인 잘못 찍은 것 취소 ----------------------------------------------------
-- 앱: 현장 운영에서 그 사람의 체크인 취소. 앱이 안 될 때만.
BEGIN;
UPDATE checkins
SET status = 'CANCELLED', cancelled_at = now(),
    cancelled_by = '여기에_운영자_id', cancel_reason = 'DB에서 취소'
WHERE participant_id = '여기에_참가자_id' AND status = 'CHECKED_IN'
RETURNING participant_id, status, checked_in_at, cancelled_at;   -- 1줄이어야 한다
-- COMMIT;   -- 또는 ROLLBACK;


-- 2. 귀가 잘못 찍은 것 취소 -----------------------------------------------------
-- 앱: 현장 운영의 귀가에서 취소. 앱이 안 될 때만.
BEGIN;
UPDATE departures
SET status = 'CANCELLED', cancelled_at = now(),
    cancelled_by = '여기에_운영자_id', cancel_reason = 'DB에서 취소'
WHERE participant_id = '여기에_참가자_id' AND status = 'DEPARTED'
RETURNING participant_id, status, departed_at, picked_up_by, cancelled_at;   -- 1줄
-- COMMIT;   -- 또는 ROLLBACK;


-- 3. 조 옮기기 -------------------------------------------------------------
-- 앱: 조 편성에서 옮기고 "공개". DB로 옮겨도 참가자는 공개한 조를 보므로, 뒤에 앱에서 다시 공개해야 한다.
-- 조 이름 확인
SELECT g.id AS 조_id, g.name, count(ga.*) AS 인원
FROM groups g LEFT JOIN group_assignments ga ON ga.group_id = g.id
WHERE g.event_id = (SELECT event_id FROM participants WHERE id = '여기에_참가자_id')
GROUP BY g.id ORDER BY g.sort_order;

BEGIN;
UPDATE group_assignments
SET group_id = '여기에_새_조_id', leader = false, deputy = false,   -- 조장·부조장 표시는 앱에서 다시
    position = (SELECT coalesce(max(position) + 1, 0) FROM group_assignments
                WHERE group_id = '여기에_새_조_id'),                    -- 새 조의 맨 끝
    updated_by = '여기에_운영자_id', updated_at = now()
WHERE participant_id = '여기에_참가자_id'
RETURNING participant_id, group_id, position;   -- 1줄. 0줄이면 아직 조가 없는 사람(앱에서 넣는다)
-- 조 편성 화면을 열어 둔 운영자가 옛 판으로 덮어쓰지 않게 판 번호를 올린다.
UPDATE group_boards SET version = version + 1, updated_at = now()
WHERE event_id = (SELECT event_id FROM participants WHERE id = '여기에_참가자_id')
RETURNING version;
-- COMMIT;   -- 또는 ROLLBACK;  그다음 앱에서 조 편성 → 공개


-- 4. 방 옮기기 -------------------------------------------------------------
-- 앱: 숙소에서 옮기고 "공개". 3번과 같이 뒤에 앱에서 다시 공개한다. night: 0이면 모든 밤 같은 방.
SELECT r.id AS 방_id, r.name, r.capacity AS 정원, count(ra.*) AS 인원
FROM rooms r LEFT JOIN room_assignments ra ON ra.room_id = r.id
WHERE r.event_id = (SELECT event_id FROM participants WHERE id = '여기에_참가자_id')
GROUP BY r.id ORDER BY r.sort_order;

BEGIN;
UPDATE room_assignments
SET room_id = '여기에_새_방_id', updated_by = '여기에_운영자_id', updated_at = now()
WHERE participant_id = '여기에_참가자_id'
RETURNING participant_id, night, room_id;   -- 밤마다 1줄
UPDATE room_boards SET version = version + 1, updated_at = now()
WHERE event_id = (SELECT event_id FROM participants WHERE id = '여기에_참가자_id')
RETURNING version;
-- COMMIT;   -- 또는 ROLLBACK;  그다음 앱에서 숙소 → 공개


-- 5. 회비 냄으로 표시 ---------------------------------------------------------
-- 앱: 회비 화면에서 냄 표시. 앱이 안 될 때만.
BEGIN;
INSERT INTO event_fee_payments AS f
  (space_id, event_id, participant_id, paid, paid_at, confirmed_by, memo, version, updated_by, updated_at)
SELECT p.space_id, p.event_id, p.id, true, now(), '여기에_운영자_id', '현장 납부', 1, '여기에_운영자_id', now()
FROM participants p WHERE p.id = '여기에_참가자_id'
ON CONFLICT (space_id, event_id, participant_id) DO UPDATE
SET paid = true, paid_at = now(), confirmed_by = EXCLUDED.confirmed_by, memo = EXCLUDED.memo,
    version = f.version + 1, updated_by = EXCLUDED.updated_by, updated_at = now()
RETURNING participant_id, paid, paid_at, memo;   -- 1줄
-- COMMIT;   -- 또는 ROLLBACK;


-- 6. 신청 닫기 / 다시 열기 ------------------------------------------------------
-- 앱: 신청서의 "신청 받기"·"신청 마감". 앱이 안 될 때만.
BEGIN;
UPDATE forms SET accepting_applications = false   -- 다시 열려면 true
WHERE event_id = (SELECT id FROM events WHERE name = '여기에_행사_이름')
RETURNING event_id, accepting_applications, opens_at, closes_at;   -- 1줄
-- COMMIT;   -- 또는 ROLLBACK;


-- 7. AI 크레딧 한도 올리기 (앱에 없음) ---------------------------------------------
-- 이번 달 한도가 다 찼을 때. 조직 이름은 모니터 쿼리 6번에서 본다. 바로 적용된다.
BEGIN;
INSERT INTO ai_credit_limits (space_id, monthly_credits)
SELECT id, 5000 FROM spaces WHERE name = '여기에_조직_이름'     -- 5000을 원하는 한도로
ON CONFLICT (space_id) DO UPDATE SET monthly_credits = EXCLUDED.monthly_credits
RETURNING space_id, monthly_credits;   -- 1줄
-- COMMIT;   -- 또는 ROLLBACK;


-- 8. 고친 결과 다시 보기 --------------------------------------------------------
-- 0번을 다시 실행한다.


-- 9. 참가자 휴대폰 새로 고치게 하기 -------------------------------------------------
-- DB에서 바꾼 것은 휴대폰이 바로 모른다. 이 줄을 커밋하면 다음 새로 고침(약 25초)에 다시 받아 간다.
BEGIN;
UPDATE participant_feed_versions
SET home = home + 1, groups = groups + 1, rooms = rooms + 1, updated_at = now()
WHERE event_id = (SELECT id FROM events WHERE name = '여기에_행사_이름')
RETURNING event_id, home;   -- 1줄
-- COMMIT;
