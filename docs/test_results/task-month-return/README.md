# 월 달력에서 연 업무 상세에서 돌아오기 (#694)

보던 보기(월)와 달을 주소(`?view=month&month=YYYY-MM`)에 둔다. 상세의 왼쪽 위 화살표는 열기 전 주소로, 브라우저 뒤로는 기록된 주소로 돌아온다.

| 구분 | 결과 |
| --- | --- |
| 문서 | 이 파일 |
| 자동 테스트 | `EventTasks.test.tsx` "returns to the month and the month being viewed…" (고치기 전 실패, 후 통과) |
| 실제 클릭 | 로컬 Vite + `VITE_API_MOCK=1`, Playwright, 1440·390. `click-log.txt`, `*.png` |
| 서버 검증 | 해당 없음(화면 상태만 바뀜, API 변경 없음) |

사진: `01-month-jan`(1월로 넘긴 월) → `02-detail`(상세) → `03-back-arrow`(화살표) / `04-browser-back`(브라우저 뒤로).
