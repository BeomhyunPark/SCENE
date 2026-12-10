# AI 크레딧 버튼 공통 표시 확인 기록 (#886, #902)

- 검증 종류: 저장된 프로토타입(MSW 목업, `VITE_API_MOCK=1`)에서 실제 화면을 열어 캡처. 실제 서버 확인은 아니다.
- 스크립트: [shots.cjs](shots.cjs) — `NODE_PATH=<playwright 위치> node shots.cjs`, 1440·390, deviceScaleFactor 2
- 화면 테스트(#902): lint·typecheck 통과, vitest 162파일 1243개 통과
- 콘솔 오류 없음. 1번 모바일 캡처만 하단 메뉴가 버튼을 가려 그 캡처 동안 메뉴를 숨겼다(앱 코드는 그대로).

| # | 화면 | 캡처 |
|---|---|---|
| 1 | 업무 추천 「AI에게 추천받기」 | `1-task-suggest-*.png` |
| 2 | 회고 초안 「AI로 초안 생성」 | `2-retrospective-*.png` |
| 3 | 공지 「AI로 다듬기」 | `3-notice-polish-*.png` |
| 4 | 일정표 붙여넣기 「AI로 표 만들기」 (primary) | `4-schedule-paste-*.png`, hover `4b-schedule-paste-hover-*.png` |
| 5 | 시트 채팅 패널 머리 (변경 없음) | `5-sheet-chat-*.png` |
| 6 | 자동 편성 「AI로 자동 편성」 + 크레딧 줄 | `6-groups-auto-*.png` |
| 6b | AI를 쓸 수 없을 때 일반 「자동 편성」 | `6b-groups-auto-no-ai-*.png` |

파일명 끝의 1440은 데스크톱, 390은 모바일이다. 색이 천천히 흐르는 움직임은 정지 이미지에 보이지 않는다.
