# #567 "다시 시도"·"새로 고침" 버튼 전·후 기록

- 날짜: 2026-12-03, 클라우드 세션
- 브랜치: `claude/button-retry` (`origin/main` 5c3cbe8 위)
- 실행: `VITE_API_MOCK=1 pnpm exec vite --port 5199` + `NODE_PATH=<playwright 위치> node retry-shots.mjs http://localhost:5199 . before|after`, deviceScaleFactor 2
- 불러오기 실패는 [retry-shots.mjs](retry-shots.mjs)가 페이지의 `fetch`를 감싸 정한 주소만 네트워크 오류로 끊어 만든다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 화면 테스트 | `RetryButton.test`(이름·아이콘, 누르는 동안 busy·중복 무시, `loading`) 3건 + 기존 전체 | 110개 파일 857건 통과 |
| lint·typecheck | `pnpm lint`, `pnpm typecheck` | 통과 |
| 목업 화면 캡처 | 아래 5쌍 | 아래 |
| 실제 서버·실제 기기 | 없음 | 사용자 확인 필요 |

| # | 화면 | 전 | 후 |
|---|---|---|---|
| 1 | 식수 현황 불러오기 실패(1440) | [before](before-1-meals-error-1440.png) | [after](after-1-meals-error-1440.png) |
| 2 | 식수 현황 "새로 고침"(1440) | [before](before-2-meals-refresh-1440.png) | [after](after-2-meals-refresh-1440.png) |
| 3 | 현장 운영 현황 줄 안 "다시 시도"(32, 390) | [before](before-3-field-summary-390.png) | [after](after-3-field-summary-390.png) |
| 4 | 행사 목록 불러오기 실패(390) | [before](before-4-events-error-390.png) | [after](after-4-events-error-390.png) |
| 5 | 운영자 공지 목록 불러오기 실패(1440) | [before](before-5-notices-error-1440.png) | [after](after-5-notices-error-1440.png) |

참고: 4번 행사 목록은 바뀌기 전에도 실패 문구 없이 "다시 시도"만 있다(`EventList.tsx`). 문구 추가는 이번 범위(모양만) 밖이라 그대로 두었다.
