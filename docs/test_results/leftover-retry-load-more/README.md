# #587 기록·짧은 주소 화면 "다시 시도"·"더 보기" 전·후 기록

- 날짜: 2026-12-03, 클라우드 세션
- 브랜치: `claude/leftover-retry-load-more` (`origin/main` a2eaad7 위)
- 실행: `VITE_API_MOCK=1 pnpm exec vite --port 5199` + `NODE_PATH=<playwright 위치> node leftover-shots.mjs http://localhost:5199 . before|after`, deviceScaleFactor 2
- 불러오기 실패는 [leftover-shots.mjs](leftover-shots.mjs)가 페이지의 `fetch`를 감싸 정한 주소만 네트워크 오류로 끊어 만든다. 기록 데모가 50줄보다 적어, "더 보기"가 나오도록 기록 한 쪽을 5줄로 줄여 찍었다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 화면 테스트 | 기존 전체 | 124개 파일 930건 통과 |
| lint·typecheck | `pnpm lint`, `pnpm typecheck` | 통과 |
| 목업 화면 캡처 | 아래 3쌍 | 아래 |
| 실제 서버·실제 기기 | 없음 | 사용자 확인 필요 |

| # | 화면 | 전 | 후 |
|---|---|---|---|
| 1 | 기록 불러오기 실패(1440) | [before](before-1-history-error-1440.png) | [after](after-1-history-error-1440.png) |
| 2 | 기록 목록 끝 "더 보기"(390) | [before](before-2-history-more-390.png) | [after](after-2-history-more-390.png) |
| 3 | 짧은 주소 `/e/코드` 불러오기 실패(390) | [before](before-3-entry-error-390.png) | [after](after-3-entry-error-390.png) |
