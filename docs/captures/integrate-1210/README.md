# 새 기능 6개 통합 연기 시험 (2026-12-10)

**실제 로컬 서버**: Postgres 17(`backend/compose.yaml`) + 백엔드 jar(`local` 프로필, Flyway V1~V52 새로 적용) + 프로덕션 번들 `vite preview :4173`. 목업이 아니다. 행사는 e2e `retreat-flow`가 만든 "E2E 수련회"(참가자 1명).

`node smoke.cjs <eventId>` 순서와 결과는 `smoke-log.txt`.

| 파일 | 화면 | 확인한 것 |
| --- | --- | --- |
| 01-field-arrival-1440 | 현장 운영(도착) | 머리에 "인쇄본"(#975)과 "도착·떠남" 전환(#984)이 함께 있음 |
| 02-field-departure-1440 | 현장 운영(떠남) | 떠남 기록 → `떠남 1`, 떠남 취소 단추 |
| 03-print-1440 | 인쇄본 조별 | 공개본 조 명단 |
| 04-rides-1440, 09-rides-390 | 차량 배정판 | 열림, 오류 없음 |
| 05-event-copy-1440 | 새 행사 만들기 | 지난 행사 고르기 → 조 이름·방 목록 선택 |
| 06-survey-1440 | 설문(행사 종료 뒤) | 열기 → 받는 중, 응답 0/1명 |
| 07-privacy-confirm-1440, 08-privacy-done-1440 | 개인정보 삭제 | 행사 이름 입력 → 삭제 → 설정에 "지웠어요" |

개인정보 삭제 전후 DB(그 행사): `participants 1→0`, `event_survey_responses 1→0`, `departures 1→0`, `departure_logs 1→0`, `ride_assignments 1→0`, `checkins 1→0`; 남김 `event_surveys 1`, `rides 1`. 설문 응답·차량·배정 행은 SQL로 넣었다(그 화면 흐름은 각 원 PR이 확인). 콘솔 오류·페이지 오류·API 5xx 0건.
