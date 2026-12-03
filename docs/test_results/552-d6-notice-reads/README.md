# #552 D6 공지 "읽음 M/N" 확인 기록

| 구분 | 무엇 | 결과 |
| --- | --- | --- |
| 문서 작성 | DEC-082 Follow-up (2026-12-03, D6), api.md 운영자 공지 객체 `reads`·읽기 비용 | 작성 |
| 서버 통합 테스트 | `NoticeReadsHttpIT` 2건(상세 열기·목록만 보기·다시 알림·취소자·늦은 신청·쓰기 없음, 초안·보관·운영진 공지 `null`, 참가자 응답에 없음) | 전체 `./gradlew check` 623개 통과 |
| 화면 테스트 | `noticeReads.test.tsx`(목록·상세의 "읽음 1/5", 운영진·초안에 없음, 명단 없음) | `pnpm typecheck && pnpm lint && pnpm test` 110파일 854개 통과 |
| 로컬 실제 서버 클릭 | 아래 | 통과 |
| 운영 서버 확인 | — | 아직(사용자 확인) |

## 로컬 실제 서버 클릭 (2026-12-03)

- 실행: PostgreSQL 17(docker) + `./gradlew bootRun --args='--spring.profiles.active=local'`(V1~V30, 이 작업의 마이그레이션 없음) + `VITE_API_MOCK=0 pnpm exec vite`. 준비(행사·신청 5명·조·방 공개)는 [week4-setup.cjs](../517-i5-event-menu/week4-setup.cjs)가 실제 HTTP API로 한다.
- 스크립트: [d6-click.cjs](d6-click.cjs), 로그 [click-log.txt](click-log.txt). `NODE_PATH=<playwright 위치> node d6-click.cjs .`, deviceScaleFactor 2.

| # | 단계 | 결과 | 캡처 |
| --- | --- | --- | --- |
| 1 | 전체(중요)·조장·운영진 공지 발행 뒤 운영자 목록 1440 | "읽음 0/5", "읽음 0/1", 운영진 공지는 숫자 없음 | 01 |
| 2 | 참가자(390)가 공지 탭만 봄 → 상세를 누름, 두 명 | 탭만 봄 0/5 → 1/5 → 2/5 | 02 |
| 3 | 운영자 상세 1440, 연 채로 한 명 더 읽음 | 메타 "… · 읽음 2/5", 30초 안에 "읽음 3/5"로 바뀜. 가로 넘침 없음 | 03 |
| 4 | 운영자 휴대폰 390 목록·상세 | "읽음 3/5"·"읽음 0/1", 가로 넘침 없음 | 04, 05 |
| 5 | 다시 알림 없이 제목 고침 / 다시 알림으로 고침(API) | 3/5 그대로 / 0/5 | — |
