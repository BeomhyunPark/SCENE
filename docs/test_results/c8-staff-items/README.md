# C8 운영진 전용 일정 항목 확인 기록 (#551)

- 날짜: 2026-12-03, 클라우드 세션. 브랜치 `claude/c8-schedule-operator-items`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2. 준비는 `window.sceneMock`으로 하고 화면 안 이동만 했다([c8-shots.mjs](c8-shots.mjs), [click-log.txt](click-log.txt)). 시계는 1일차 12:40(+09:00)으로 고정.
- 실제 서버 클릭·운영 서버 확인은 하지 않았다. 서버는 바꾸지 않았고, 참가자 조회에서 `STAFF` 항목이 빠지는 것은 기존 `ScheduleHttpIT`가 확인한다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 | DEC-081 Follow-up(2026-12-03), 로드맵 C8 줄 | — |
| 서버 통합 테스트 | 변경 없음. 기존 `ScheduleHttpIT`(조원·조장 모두 "운영진 회의"를 못 봄, STAFF만 바뀐 공개는 알림 0명) | 기존 통과 |
| 화면 테스트 | `EventSchedule.test` "lets STAFF open a staff-only item read-only…" 1건 추가 | typecheck·lint 통과, 109파일 854개 통과 |
| mock 클릭 | 아래 표 | 통과 |

| 캡처 (1440 / 390) | 확인 |
|---|---|
| `*-01-owner-board.png` | 운영자(OWNER) 시간표: "본당 세팅" 칸 시각 줄에 "다음 · 운영진만" (전에는 1시간 칸에서 잘려 안 보였다) |
| `*-02-owner-editor.png` | 항목 편집: 대상 "운영진", 안내 "…담당자·준비물은 설명에 적어요.", 설명 칸 |
| `*-03-staff-board.png` | 쓰기 권한 없는 운영진(STAFF) 시간표: 같은 표시, 칸이 "13:00 본당 세팅 보기" 링크 |
| `*-04-staff-item.png` | 눌러서 "일정 보기"(읽기 전용): 설명 "담당 김하늘 · 준비물 앰프, 멀티탭, 이름표", 저장 버튼 없음 |
| `*-05-participant-schedule.png` | 참가자 일정 탭: "본당 세팅"·"운영진 모임" 없음, 다음은 "여는 예배". 가로 넘침 없음 |
| `*-06-participant-home.png` | 참가자 홈: "본당 세팅" 없음, 다음 일정 "여는 예배" |

헤드리스 Chromium은 시각 선택기를 영어 "PM"으로 그린다(#446 기록과 같다).
