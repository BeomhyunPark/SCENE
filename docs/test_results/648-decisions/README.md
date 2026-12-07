# 화면 점검 후속 — 사용자가 정한 17가지 (#656, 상위 #648)

`main`(#653·#654 병합 뒤)의 화면을 `before-*`, 이 브랜치를 `after-*`로 찍었다. Vite + `VITE_API_MOCK=1`, Playwright Chromium, 1440·390 폭, `deviceScaleFactor` 1. 다시 찍기: `node shots.mjs <outDir> <before|after> [op,opEmpty,apply,app]` (`participant-seed.mjs`는 #654 캡처의 준비를 옮긴 것).

| 항목 | 파일 |
|---|---|
| 1 머리 제목 = 화면 이름, 좁은 폭은 제목 위 행사 이름 | `home`, `settings`, `end`, `setup`, `summary`, `schedule`, `groups`, `rooms`, `retro` |
| 2·8 메뉴 "운영자"·"일정표" | 1440 캡처의 왼쪽 메뉴, `menu-390` |
| 4 참가 현황 빈 상태 카드 뺌 | `participants-empty` |
| 5 "신청 집계" 버튼 뺌 | `participants`(명단 툴바) |
| 6 행사 목록 개수·조직 이름 제목 | `event-list` |
| 9 추가 버튼 아이콘 | `schedule`, `tasks` |
| 10 "00:02 기준" | `field`, `meals` |
| 11 "업무 제목" | `task-create` |
| 12 날짜 "1월 22일 19:10" | `history`, `field`(체크인 기록 줄) |
| 13 "91 김가람" | `p-rooms`, `p-home` |
| 14 참가 주소 복사 | `apply-done` |
| 15 일정 탭 "마지막 갱신" 뺌 | `p-schedule` |
| 16 "들어가기" | `signin` |
| 17 운영자 공지 목록 한 면 + 구분선 | `notices` |

확인 방법: 위 캡처(목업 서버), vitest. 실제 휴대폰 클릭·홈서버 확인은 하지 않았다.
