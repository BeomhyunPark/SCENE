# 보기 전환·쪽 번호 정리 확인 기록 (#562)

## 2026-12-03 저장된 프로토타입(MSW 목업) 캡처

- 검증 종류: 목업(`VITE_API_MOCK=1`) 화면 캡처와 클릭(하루 보기, 유형 칩, 다른 추천도 보기, 월). 실제 서버 확인은 아니다.
- 전: main 5c3cbe8, 후: `claude/button-segmented`. 스크립트 [shots.mjs](shots.mjs)(행사 55개를 넣어 쪽 번호가 2쪽이 되게 함)
- 크기: 넓은 화면 1440, 좁은 화면 390. 가로 넘침 없음.
- `compare-*.png`는 왼쪽 전, 오른쪽 후.

| 화면 | 바뀐 것 | 캡처 |
|---|---|---|
| 행사 목록 쪽 번호 | 채운 초록 버튼 → 작은 정사각 번호, 현재 쪽은 칩 선택 색 + `aria-current="page"` | compare-event-list-pages-wide / -phone |
| 일정표 행사 전체·하루 보기 | 떨어진 버튼 두 개 → 붙은 분할 선택, 고른 칸이 흰 바탕으로 뜸. 좁은 화면에는 이 전환이 원래 없다 | compare-schedule-wide, compare-schedule-day-wide |
| 준비 업무 목록·월 | 같은 분할 선택 | compare-tasks-wide, compare-tasks-phone, after/before-tasks-month-* |
| 추천 업무 유형, 다른 추천 | 글자 버튼(고르면 채운 초록) → 칩, 고르면 칩 선택 색. "다른 추천"은 세로로 쌓이던 것이 줄바꿈되는 칩 | compare-tasks-more-wide / -phone |

검사: `pnpm lint`, `pnpm typecheck`, `pnpm test`(110파일 857개) 통과.
