# #1118 행사 홈 바로가기

2026-12-11. 브랜치 `claude/event-home-shortcuts`.

## 검증 구분

| 구분 | 상태 |
|---|---|
| 자동 테스트 | `pnpm typecheck`, `pnpm lint`, `pnpm test`(202 파일, 1546 테스트) 통과 |
| 목업 서버 화면 확인 | `VITE_API_MOCK=1 pnpm dev` + `node shots.mjs .`(Playwright, deviceScaleFactor 2). 고르기 창을 실제로 눌러 3개를 저장한 화면까지 캡처 |
| 실제 기기 클릭 | 하지 않음 |
| 실서버 검증 | 해당 없음(서버 변경 없음, 브라우저 저장) |

## 캡처

- `home-empty-1440.png`, `home-empty-390.png`: 아무것도 고르지 않았을 때("바로가기 추가" 하나)
- `home-picker-1440.png`, `home-picker-390.png`: 고르기 창(명찰·현장 운영·조 편성 선택)
- `home-three-1440.png`, `home-three-390.png`: 3개 저장 뒤

## 디자인 출처

Venture(`2yztLB533ohOebuAKuwZr0`) Dashboard 873:109446과 라이브러리 컴포넌트 검색(quick action·chip·shortcut)에서 홈의 빠른 이동 칩·타일 패턴을 찾지 못했다. 그래서 기존 SCENE 컨트롤인 현장 운영 "QR 스캔" 버튼(SCENE DS Filter Trigger 33:28: 외곽선, radius 8, 20px 아이콘 + 14px 굵은 라벨)을 그대로 따랐다. 비어 있을 때 버튼은 같은 모양에 점선 테두리로 했다.
