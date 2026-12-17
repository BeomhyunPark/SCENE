-- SCENE 운영 DB 감시 쿼리 (docs/devops/db-watch.md)
-- scene_ro 계정으로 실행한다. 시각은 모두 한국 시간이다(scene_ro의 기본 시간대).
-- DBeaver: 이 파일을 SQL 편집기로 열고, 볼 쿼리에 커서를 두고 Ctrl+Enter.


-- 1. 행사별 한눈에 ------------------------------------------------------------
-- 진행 중인 행사의 신청 수, 오늘·최근 24시간 신청, 취소, 체크인, 귀가.
SELECT e.name                                                          AS 행사,
       e.start_date                                                    AS 시작,
       count(*) FILTER (WHERE a.status = 'SUBMITTED')                  AS 신청,
       count(*) FILTER (WHERE a.status = 'SUBMITTED' AND a.revision = 1
                          AND a.submitted_at >= current_date)          AS 오늘_새_신청,
       count(*) FILTER (WHERE a.revision = 1
                          AND a.submitted_at >= now() - interval '24 hours') AS 최근24시간,
       count(*) FILTER (WHERE a.status = 'WITHDRAWN')                  AS 취소,
       (SELECT count(*) FROM checkins c
         WHERE c.event_id = e.id AND c.status = 'CHECKED_IN')          AS 체크인,
       (SELECT count(*) FROM departures d
         WHERE d.event_id = e.id AND d.status = 'DEPARTED')            AS 귀가
FROM events e
LEFT JOIN applications a ON a.event_id = e.id
WHERE e.lifecycle_status IN ('DRAFT', 'ACTIVE')
GROUP BY e.id
ORDER BY e.start_date NULLS LAST;


-- 2. 오늘 시간대별 신청 -------------------------------------------------------
-- 신청을 열거나 공지를 보낸 뒤 실제로 들어오는지. 수정(revision 2 이상)은 따로 센다.
SELECT date_trunc('hour', a.submitted_at)            AS 시각,
       e.name                                        AS 행사,
       count(*) FILTER (WHERE a.revision = 1)        AS 새_신청,
       count(*) FILTER (WHERE a.revision > 1)        AS 수정
FROM applications a
JOIN events e ON e.id = a.event_id
WHERE a.submitted_at >= current_date
GROUP BY 1, 2
ORDER BY 1 DESC, 2;


-- 3. 최근 신청·수정·취소 30건 --------------------------------------------------
SELECT a.submitted_at  AS 시각,
       e.name          AS 행사,
       p.name          AS 이름,
       p.phone_last4   AS 전화끝4,
       CASE WHEN a.status = 'WITHDRAWN' THEN '취소'
            WHEN a.revision = 1 THEN '새 신청'
            ELSE '수정 (' || coalesce(a.revised_by, '?') || ')' END AS 종류
FROM applications a
JOIN events e ON e.id = a.event_id
JOIN participants p ON p.id = a.participant_id
ORDER BY a.submitted_at DESC
LIMIT 30;


-- 4. 같은 이름이 두 번 신청했는지 -------------------------------------------------
-- 전화번호를 다르게 적어 따로 들어온 경우. 같은 사람이면 운영자 화면에서 하나를 정리한다.
SELECT e.name AS 행사, p.name AS 이름, count(*) AS 건수,
       string_agg(p.phone_last4, ', ') AS 전화끝4
FROM applications a
JOIN participants p ON p.id = a.participant_id
JOIN events e ON e.id = a.event_id
WHERE a.status = 'SUBMITTED' AND e.lifecycle_status IN ('DRAFT', 'ACTIVE')
GROUP BY e.name, p.name
HAVING count(*) > 1
ORDER BY 1, 2;


-- 5. 회비 ------------------------------------------------------------------
-- 회비를 받는 행사에서 신청자 중 낸 사람·안 낸 사람.
SELECT e.name AS 행사, s.amount AS 회비, s.due_date AS 마감,
       count(*) FILTER (WHERE f.paid)                AS 냄,
       count(*) FILTER (WHERE f.paid IS NOT TRUE)    AS 안냄
FROM event_fee_settings s
JOIN events e ON e.id = s.event_id
JOIN applications a ON a.event_id = e.id AND a.status = 'SUBMITTED'
LEFT JOIN event_fee_payments f ON f.event_id = e.id AND f.participant_id = a.participant_id
WHERE e.lifecycle_status IN ('DRAFT', 'ACTIVE')
GROUP BY e.id, s.amount, s.due_date;


-- 6. AI 크레딧: 이번 달 조직별 사용량 -------------------------------------------
-- 한도는 조직별 값(ai_credit_limits)이 없으면 서버 기본값(SCENE_AI_CREDITS_MONTHLYLIMIT, 3000).
SELECT sp.name                                     AS 조직,
       m.month                                     AS 달,
       m.used_credits                              AS 사용,
       coalesce(l.monthly_credits, 3000)           AS 한도,
       round(100.0 * m.used_credits / nullif(coalesce(l.monthly_credits, 3000), 0)) AS 퍼센트
FROM ai_credit_months m
JOIN spaces sp ON sp.id = m.space_id
LEFT JOIN ai_credit_limits l ON l.space_id = m.space_id
WHERE m.month = (SELECT max(month) FROM ai_credit_months x WHERE x.space_id = m.space_id)
ORDER BY m.used_credits DESC;


-- 7. AI 기능별 사용량 (최근 7일) -------------------------------------------------
-- 어느 기능이 크레딧·토큰을 많이 쓰는지, 모델이 의도대로 쓰이는지.
SELECT u.created_at::date      AS 날짜,
       u.feature               AS 기능,
       u.model                 AS 모델,
       count(*)                AS 호출,
       sum(u.credits)          AS 크레딧,
       sum(u.input_tokens)     AS 입력토큰,
       sum(u.output_tokens)    AS 출력토큰
FROM ai_usage u
WHERE u.created_at >= current_date - 6
GROUP BY 1, 2, 3
ORDER BY 1 DESC, 5 DESC;


-- 8. 운영자 활동 ------------------------------------------------------------
-- 8a. 최근 24시간 안에 앱을 쓴 운영자
SELECT display_name AS 운영자, last_active_at AS 마지막_활동
FROM users
WHERE last_active_at >= now() - interval '24 hours'
ORDER BY last_active_at DESC;

-- 8b. 최근 운영자 기록 50건 (무엇을 바꿨는지)
SELECT l.occurred_at AS 시각, u.display_name AS 운영자, e.name AS 행사, l.action AS 동작, l.detail
FROM audit_logs l
LEFT JOIN users u ON u.id = l.actor_user_id
LEFT JOIN events e ON e.id = l.event_id
ORDER BY l.occurred_at DESC
LIMIT 50;


-- 9. DB 상태 ---------------------------------------------------------------
-- 9a. 접속 수 (앱은 보통 10개 안팎. 크게 늘면 무언가 접속을 놓지 않는 것)
SELECT usename AS 계정, state AS 상태, count(*) AS 접속
FROM pg_stat_activity
WHERE datname = 'scene'
GROUP BY 1, 2
ORDER BY 1, 2;

-- 9b. 5초 넘게 돌고 있는 쿼리와 잠금을 기다리는 쿼리
SELECT pid, usename AS 계정, now() - query_start AS 걸린_시간,
       wait_event_type AS 기다림, left(query, 200) AS 쿼리
FROM pg_stat_activity
WHERE datname = 'scene' AND state <> 'idle'
  AND (now() - query_start > interval '5 seconds' OR wait_event_type = 'Lock')
  AND pid <> pg_backend_pid()
ORDER BY query_start;

-- 9c. DB와 큰 표 크기
SELECT pg_size_pretty(pg_database_size('scene')) AS 전체;

SELECT relname AS 표, pg_size_pretty(pg_total_relation_size(relid)) AS 크기, n_live_tup AS 대략_행수
FROM pg_stat_user_tables
ORDER BY pg_total_relation_size(relid) DESC
LIMIT 10;


-- 10. 마지막 DB 변경(Flyway) ----------------------------------------------------
-- 배포 뒤 새 마이그레이션이 성공했는지. success가 false면 바로 확인.
SELECT installed_rank, version, description, installed_on, success
FROM flyway_schema_history
ORDER BY installed_rank DESC
LIMIT 5;
