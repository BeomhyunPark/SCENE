# I7 기록 확인 기록 (#280)

- 날짜: 2026-12-03, 클라우드 세션
- 브랜치: `claude/i7-event-history`
- 결정: [DEC-094](../../product/PRODUCT_DECISIONS.md), 계약: [api.md 변경 기록](../../../backend/docs/api.md)

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | DEC-094, api.md "변경 기록", 로드맵 5.1 | 작성 |
| 서버 검증 | `./gradlew check` (Testcontainers PostgreSQL 17). 새 `HistoryHttpIT` 4개: 종류·순서·거르기·담지 않는 값, 205줄 50줄씩 페이지(겹침·밀림 없음), 권한(OWNER·MANAGER·GRANT 받은 STAFF 읽음 / STAFF·REVOKE·행사 밖 공간 ADMIN 403), 잘못된 값 400. `ApplicationContextIT` Flyway 버전 31 | 통과 625개, 실패 0, 건너뜀 0 |
| 화면 검증 | `pnpm typecheck`·`lint`·`test`. 새 `EventHistory.test` 5개 | 통과 110파일 858개 |
| 목업 | 목업 핸들러(`mocks/handlers/history.ts`)로 화면 테스트. 체크인·취소는 목업 동작에서, 나머지는 시드 행사의 고정 예시 | 테스트로 확인(캡처는 실제 서버로) |
| 실제 클릭 | 로컬 서버(`local` 프로필, 빈 DB에 V1~V31) + Vite(`VITE_API_MOCK=0`). [flow.cjs](flow.cjs), 기록 [click-log.txt](click-log.txt) | 아래 모두 통과, 콘솔 오류 없음 |
| 인덱스 | 같은 DB에서 `EXPLAIN`: `checkin_logs_event_time`·`audit_logs_event_time` Index Scan Backward | 확인 |
| 운영 서버 | 하지 않았다 | 사용자 확인 필요 |

## 한 흐름

신청 4명(API) → OWNER가 조 배정, MANAGER가 김하늘 1조 조장·박서준 1조→2조·조 공개 → OWNER 공지 발행 → STAFF 김하늘 체크인, MANAGER 이도윤 체크인, OWNER 이도윤 체크인 취소(사유) → 최예린이 같은 전화·6자리로 다시 신청(또래 수정) → OWNER 박서준 신청 취소(사유).

| # | 화면 | 결과 | 캡처 |
|---|---|---|---|
| 1 | OWNER 1440 기록 | 13줄 최신부터, 누가 · 언제 · 무엇을. 참가자 본인 수정은 "본인". 전화·두 사유 모두 화면에 없음 | 01 |
| 2 | 체크인 칩 | 3줄(취소 Local owner, 체크인 Local manager, 체크인 Local staff), 주소 `?category=CHECKIN` | 02 |
| 3 | "이도윤 체크인 취소" 누르기 | 이도윤 신청 상세 → 뒤로 가면 체크인 칩이 눌린 기록 | 03 |
| 4 | 공개 칩 → "조 편성 공개" 누르기 | 조 편성 화면 | — |
| 5 | MANAGER 390 기록 | 같은 13줄, 가로 넘침 0px | 04 |
| 6 | 신청 칩 | 박서준 신청 취소 · 최예린 신청 수정 · 또래(본인) | 05 |
| 7 | 휴대폰 전체 메뉴 | 설정 위에 기록 | 06 |
| 8 | STAFF 390 | "기록을 볼 권한이 없어요. 행사 OWNER에게 요청해 주세요." | 07 |

04는 전체 페이지 캡처라 고정된 하단 막대가 목록 가운데에 찍혔다(실제 화면에서는 아래에 붙어 있다).

## 본 것

- 처음 배정도 사람마다 "조 이동 · 미배정 → 1조" 한 줄씩 남는다. 200명을 처음 배정하면 200줄이다. "조" 칩으로 거르거나 다른 칩으로 피할 수 있다. 사용자 결정(2026-12-03): 그대로 둔다(DEC-094 결정 4).
