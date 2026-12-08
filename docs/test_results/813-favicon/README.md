# #813 파비콘이 보이지 않는 문제

- 원인: 기존 아이콘이 흰 바탕에 가는 회색·검정 선이라 흰 탭에서 빈 칸처럼 보임.
- 수정: 기존 심볼(`docs/assets/scene-symbol.svg`)만 사용. 진한 청록 `#084652`(`--color-action-primary-bg-pressed`) 둥근 사각형 + 흰 심볼. 16·32·48px는 획 21(원래 14)·여백 축소.
- 다시 만들기: `node frontend/scripts/generate-icons.mjs` → `node frontend/scripts/capture-icon-previews.mjs` (Playwright Chromium 필요).
- 캡처: `icon-sizes.png`(16·32·48·180·192 실제 크기 + 8배), `tab-16px-white.png`, `tab-16px-dark.png`.
- 검증 구분: 생성 파일·캡처·lint/test/build 통과까지 확인. 실기기(PC 크롬·휴대폰) 탭 표시는 병합·배포 후 사용자 확인 필요(캐시는 `?v=2`로 우회).
