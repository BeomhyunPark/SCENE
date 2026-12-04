# #515 D5 공지 "공유 문구 복사" 확인 기록


## 2026-12-03 사용자 피드백 뒤 버튼 정리(목업 클릭)

사용자: "공유 문구 복사 / 고치기 / 고정 버튼이 구별도 안 되고 디자인도 맘에 안 든다". 공지 관리(고치기, ⋯ 메뉴의 고정·보관·지우기)는 제목 오른쪽에, 다음에 할 일 하나(공유 문구 복사·발행·보관 해제)는 아래 주 버튼으로 나눴다. 조장 공지에도 복사 버튼을 두는 것은 사용자 확인(2026-12-03).

- 스크립트: [d5-buttons-click.cjs](d5-buttons-click.cjs), [buttons-click-log.txt](buttons-click-log.txt)
- 캡처: 04(1440·390 상세), 05(⋯ 메뉴 열림). 메뉴에서 고정 → "고정했어요.", 복사 동작은 같음, 가로 넘침 없음
- 화면 테스트: 109파일 853개 통과

## 2026-12-03 다시 확인: 최신 main(I5 #546 포함)을 합친 뒤 목업 클릭

- 검증 종류: 저장된 프로토타입(MSW 목업, `VITE_API_MOCK=1`) 실제 클릭. 실제 서버·운영 서버 확인은 아니다.
- 브랜치: `claude/nifty-darwin-m7n5g5`, `origin/main` 071e798을 merge 커밋으로 합친 뒤
- 스크립트: [d5-mock-click.cjs](d5-mock-click.cjs)(준비는 [mock-setup.cjs](../348-i6-applicant-detail/mock-setup.cjs): 화면 안 이동만, 새로고침 없음), [click-log.txt](click-log.txt)
- 캡처 01·02·03은 이 확인으로 바꿨다.

| # | 단계 | 결과 | 캡처 |
|---|---|---|---|
| 1 | 1440: 공지 쓰기 → 발행 → 공유 문구 복사 | "공유 문구를 복사했어요." 클립보드 = 제목 / 빈 줄 / 본문 / 빈 줄 / `…/participate/{eventId}`, 가로 넘침 없음 | 01 |
| 2 | 390: 같은 흐름 | 같음, 가로 넘침 없음 | 02 |
| 3 | 초안·운영진 공지 상세 | 버튼 0개 | 03 |

사용자 결정: 문구 모양(머리말 없이 제목 / 본문 / 주소)이 괜찮은지, 조장 공지에도 버튼을 둘지.

## 2026-11-28 확인(실제 API)

- 날짜: 2026-11-28 00:10~00:40 KST, 클라우드 세션
- 브랜치: `claude/nifty-darwin-m7n5g5` (`origin/main` 745ee57 위, 푸시 전)
- 실행: `backend/compose.yaml` PostgreSQL 17 + `./gradlew bootRun --args='--spring.profiles.active=local'`(V1~V30) + `VITE_API_MOCK=0 pnpm exec vite`. 준비(행사·신청 5명·조·방 공개)는 [week4-setup.cjs](../517-i5-event-menu/week4-setup.cjs)가 실제 HTTP API로 한다. 실행: `NODE_PATH=<playwright 위치> node <스크립트> .`, deviceScaleFactor 2

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | notice-contract "공유 문구 복사"에 만든 모양(제목 / 본문 / 참가자 주소, ALL·LEADERS 발행 공지만) | 작성 |
| 서버 통합 테스트 | 서버 변경 없음(화면이 만든다) | 해당 없음. 전체 `./gradlew check` 614개 통과 |
| 화면 테스트 | `EventNotices.test` 2건(복사 글, 초안·운영진 공지에 없음·읽기만 하는 운영자에게 있음) | 전체 107파일 820개 통과 |
| 로컬 실제 클릭 | [d5-click.cjs](d5-click.cjs), [click-log.txt](click-log.txt) | 아래 |
| 운영 서버 확인 전 | 실제 카카오톡 붙여 넣기 포함 | 사용자 확인 필요 |

| # | 단계 | 결과 | 캡처 |
|---|---|---|---|
| 1 | 1440: 공지 쓰기 → 발행 → 공유 문구 복사 | "공유 문구를 복사했어요." 클립보드 = 제목 / 빈 줄 / 본문 / 빈 줄 / `…/participate/{eventId}` | 01 |
| 2 | 390: 같은 흐름 | 같음, 가로 넘침 없음 | 02 |
| 3 | 운영진 공지·초안 상세 | 버튼 0개 | 03 |
