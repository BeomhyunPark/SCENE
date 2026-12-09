# #873 화면 이동 일관성

[#873](https://github.com/BeomhyunPark/SCENE/issues/873) · 브랜치 `claude/nav-consistency`

목업 앱(`VITE_API_MOCK=1 npx vite`)에서 `node nav-shots.mjs <appUrl> . before|after`로 찍었다. 1440·390, deviceScaleFactor 2, 목업 시각 2027-01-23 14:30(KST, 2일차) 고정.

| # | 항목 | 확인한 원인 | 전 → 후 (측정) | 캡처 |
| --- | --- | --- | --- | --- |
| 1 | 하단 탭 활성 표시 | 현재 표시(aria-current·글자색·윗줄)는 맞음. `events.svg`만 브랜드 색 `#0B5866`으로 그려져 '홈'이 늘 켜져 보임 | 홈 아이콘 청록 → 회색(다른 아이콘과 같음) | `*-1-bottomnav-*-390.png` |
| 2 | 1단 화면의 ← | 3개 화면만이 아니라 행사 메뉴 1단 9개 화면이 모두 '← 행사 홈'을 달고 있었음 | 1단에서는 없음, 하위 화면에만 | `*-2-header-*` |
| 3 | 본문 시작 x | 참가 현황(wide)만 좌우 24px | 1440 제목 x 272 → 280 (다른 화면 280) | `*-2-header-participants-1440.png` |
| 4 | 참가자 헤더 | 입장·신청 `ParticipantFrame` 64/24/36 ↔ 참가자 홈 56/20/32 | 세 화면 모두 높이 56 · 로고 x 20 · 32px | `*-4-participant-header-*-390.png` |
| 5 | 공개 확인창 겹침 | 재현 안 됨: 선택 바(z 5)는 스크림(z 20) 아래, 바 위 지점 hit-test가 `.confirm-dialog` | 변경 없음 | `*-5-groups-publish-dialog-*.png` |
| 6 | '지금' 선 | 한 칸용 '거터까지 늘리기'가 여러 날 보드에서 전날 칸을 침범, z-index 0이라 카드에 끊김 | 1440 x 637..1051 → 701..1051(오늘 칸만), 카드 밑 그대로, 동그라미는 칸 앞 틈에 · 390 그대로 | `*-6-schedule-now-*.png` |
