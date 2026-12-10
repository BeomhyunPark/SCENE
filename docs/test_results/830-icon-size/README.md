# 홈 화면 아이콘 로고 키우기

- 원인: `apple-touch-icon.png`·`icon-maskable-512.png`의 로고가 캔버스의 가로 39%·세로 50%라 홈 화면에서 작고 여백이 컸음.
- 수정: 로고 모양·색·배경은 그대로, 크기만 변경. `frontend/scripts/generate-icons.mjs`의 `bleed`를 `ios`(62%)와 `maskable`(58%)로 나눔.
  - apple-touch-icon: 가로 39→49%, 세로 50→61%, 정가운데.
  - icon-maskable-512: 가로 39→45%, 세로 50→58%. 가장 먼 점이 중심에서 33.8%(안전 원 반지름 40% 이내).
  - icon-192, icon-512, favicon은 그대로(다시 생성해도 바이트가 같음).
- 캐시: 아이콘 주소 `?v=2` → `?v=3`(index.html, manifest, participantPwa.ts).
- 그림: `icon-size-before-after.png`(iOS 둥근 사각형, 안드로이드 원·둥근 사각형·물방울 마스크 전/후). `node frontend/scripts/capture-icon-compare.mjs <전 파일 폴더>`
- 검증 구분: 파일 생성·마스크 미리보기·lint/test까지 확인. 실제 휴대폰 확인은 못 함. 홈 화면에 이미 추가한 아이콘은 다시 추가해야 바뀜.
