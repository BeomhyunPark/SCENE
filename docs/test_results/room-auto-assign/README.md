# 숙소 "자동 배정" 캡처 (DEC-105, #634)

- 날짜: 2026-12-04, 클라우드 세션, 브랜치 `feat/room-auto-assign`
- 실행: `VITE_API_MOCK=1 pnpm exec vite --port 5199` + `NODE_PATH=<playwright 위치> node shots.mjs http://localhost:5199 .`, deviceScaleFactor 2
- 목업: 1조(94 김하늘·97 윤가은, 여) 공개, 방 4개(301·303호 남 2명, 302·304호 여 2명). 숙박하는 남 4·여 4, 성별 답 없는 1명(95 한지우), 집회만 1명(97 이수아)

| 구분 | 무엇 | 결과 |
|---|---|---|
| 서버 단위 시험 | `RoomAutoPlanTest` 10건(한 방에 모으기, 정원·나뉘는 수 최소, 남는 자리 채우기, 성별 구분·구분 없는 방 한 성별, 모든 방 동성, 성별 답 없음 제외, 이미 찬 자리·섞일 방·정원 없는 방, 큰 조각 먼저로 섞이는 조 줄이기, 조 없는 사람 마지막, 결정성) | 통과 |
| 서버 HTTP 시험 | `RoomHttpIT.autoAssignKeepsGroupsTogetherWithinCapacityAndGender`(숙박 제외·기존 배정 유지·정원 없는 방 제외·성별 답 없음 `noGender`·`409`·`403`·다시 눌러도 그대로) + 숙소 기존 시험 | `RoomHttpIT` 15건, `RoomDeskHttpIT` 2건 통과, `./gradlew check` 통과 |
| 화면 테스트 | `EventRooms.test` "자동 배정 keeps a published group together…" + 기존 | 통과 |
| 목업 화면 캡처 | 아래 4장 | 아래 |
| 실제 서버·실제 기기 클릭 | 없음 | 사용자 확인 필요 |

| 화면 | 누르기 전 | 누른 뒤 |
|---|---|---|
| 1440 | [1440-1-before](1440-1-before.png) | [1440-2-after](1440-2-after.png) |
| 390 | [390-1-before](390-1-before.png) | [390-2-after](390-2-after.png) |

누른 뒤: 1조 두 사람이 302호에 함께, 남 4명이 301·303호, 나머지 여 2명이 304호. 한지우는 성별 답이 없어 자동 배정하지 않고 "1명은 성별이 없어 직접 배정해요", 집회만 참석인 이수아(97)는 넣지 않는다. 공개는 하지 않아 머리 줄이 "아직 공개하지 않은 변경이 있어요"다.
