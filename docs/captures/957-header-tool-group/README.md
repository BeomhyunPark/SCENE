# 조 편성·숙소 머리줄 도구 묶음 전후 캡처 (#957)

- **모의 캡처만, 실제 서버 클릭 검증 없음.** `VITE_API_MOCK=1` 위에서 Playwright(Chromium)로 구역 머리줄만 잘라 찍었다. 스크립트는 `shots.mjs`.
- `before/` = main(eb6af2e), `after/` = 이 브랜치. 같은 스크립트·같은 목업 데이터. 라이트/다크 × 1440(`d`)/390(`m`).
- 화면: `groups`(조 추가로 조를 만든 뒤: 편성 초기화 + 조장 정하기|조 추가), `groups-empty`, `rooms`(방 4개: 배정 초기화 + 자동 배정|방 추가), `rooms-empty`(방이 없어 방 추가 하나만 남는 경우), `participants`(참가 현황 툴바: before/after 픽셀 동일해야 한다).
- 참가 현황 4장(라이트/다크 × d/m)은 before/after가 픽셀 단위로 같다.
- 감사: `../913-button-unify/audit.mjs` → screens 64, controls 451, off-rule 7, row mismatches 0 (기존 audit-after.json은 off 9).
- 조장 정하기(별)·자동 배정(엇갈린 화살표)에 기능 아이콘을 달았다(사용자 결정). 390px에서는 묶음이 아이콘 때문에 폭이 늘어 초기화 버튼 줄 아래로 한 줄 내려간다.
