# A15 행사 기간·장소 수정 확인 기록

- 날짜: 2026-12-03, 클라우드 세션
- 브랜치: `claude/a15-event-period-edit`
- 이슈: [#252](https://github.com/BeomhyunPark/SCENE/issues/252), 결정 DEC-092

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | DEC-092, api.md `PATCH /operator/events/{eventId}`·`EVENT_PERIOD_LOCKED`, 로드맵 A15 줄 | 작성 |
| 서버 검증 | `./gradlew check` (Testcontainers PostgreSQL 17). 새 `EventPeriodPatchHttpIT`·`FormSetupFitTest`, 고친 `EventCommandHttpIT` | 통과 628개, 실패 0 |
| 화면 검증 | `pnpm typecheck`·`lint`·`test` | 통과, 110파일 857개 + 새 `EventSettings.test.tsx` 4개 |
| 저장된 프로토타입(mock) | 목업 `PATCH /operator/events/{eventId}`와 설정 따라오기 | `EventSettings.test.tsx`로 확인 |
| 실제 클릭 | 로컬 실제 서버(`local` 프로필, 빈 DB에서 V1~V30) + Vite(`VITE_API_MOCK=0`). [flow.cjs](flow.cjs), 기록 [click-log.txt](click-log.txt) | 아래 모두 통과 |
| 운영 서버 | 하지 않았다 | 사용자 확인 필요 |

| # | 단계 | 결과 | 캡처 |
|---|---|---|---|
| 1 | 행사 2027-01-22~24 양평, 신청서 설정 저장 | 일정표 식사·집회 자동 항목 8개 | 01 (1440) |
| 2 | 시작일을 2027-02-26으로 고름 | 종료일이 2027. 2. 28로 함께 옮겨짐(3일 유지) | 02 |
| 3 | 장소 "양평 수양관", 저장 | 서버 기간 2027-02-26~28. 설정 `generatedFor` 새 기간, 일차 표 3일 그대로 | 03 |
| 4 | 신청서 설정 화면 | "날짜가 바뀌었어요, 다시 저장" 안내 없이 2월 26일로 보임 | 04 |
| 5 | 일정표 | 2월 26일(금)~28일(일), 항목 8개 모두 같은 itemId | 05 |
| 6 | 행사 열고 신청 1건 뒤, 390폭 행사 설정 | 가로 넘침 없음 | 06 (390) |
| 7 | 종료일 3월 1일로 저장 | "신청이 들어와서 기간을 바꿀 수 없어요.", 서버 기간 그대로 | 07 |
| 8 | 장소만 "양평 수양관 본관"으로 저장 | 저장됨 | 08 |

하지 못한 것: 운영 서버, 실제 휴대폰, 기간을 줄였을 때의 "기간 밖" 일정 표시 화면(서버 테스트로만 확인).
