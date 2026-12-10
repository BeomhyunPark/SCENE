# #960 전날 인쇄본 캡처

목업 캡처(`VITE_API_MOCK=1`)이며 실제 서버 클릭 검증이 아니다. `node shots.mjs <appUrl> <outDir>`로 다시 찍는다.

- `0-field-entry-*`: 현장 운영 머리의 "인쇄본" 진입 버튼
- `1-groups-*`, `2-rooms-*`, `3-schedule-*`: 조별·방별·일정표 화면 (`d` 1440, `m` 390)
- `print-*.pdf`, `pdf-*-N.png`: 인쇄 미리보기(A4). 조·방이 쪽 중간에서 끊기지 않고 일정표는 일차마다 새 쪽이다.
- 목업은 성별·전화가 비어 있어 그 칸이 빈다(실제 값 확인은 서버 통합 시험 `PrintoutHttpIT`).
