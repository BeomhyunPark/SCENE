# B. 운영자 웹 — 행사 운영 화면 점검 (#648)

2026-12-04, `VITE_API_MOCK=1` dev 서버에서 [shots.mjs](shots.mjs)로 캡처했다. 1440px와 390px, 데이터가 있을 때와 없을 때, 라이트·다크를 봤다.

| 화면 | 전 | 후 |
| --- | --- | --- |
| 조 편성 빈 화면 1440 — "아직 조가 없어요" 두 번 | [전](before-groups-empty-1440.png) | [후](after-groups-empty-1440.png) |
| 일정표 1440 — "추가 2 · 변경 0 · 삭제 0" | [전](before-schedule-1440.png) | [후](after-schedule-1440.png) |
| 조 편성 390 — 조 카드 "응답 없음 2" | [전](before-groups-390.png) | [후](after-groups-390.png) |
| 기록 390 — 거르기 칩 크기 | [전](before-history-390.png) | [후](after-history-390.png) |
| 준비 업무 390 — 좌우 여백 32px | [전](before-tasks-390.png) | [후](after-tasks-390.png) |
