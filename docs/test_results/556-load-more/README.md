# #556 목록 끝 "더 보기" 전·후 캡처

- 방식: Vite 목업 서버(`VITE_API_MOCK=1`)에서 페이지 안에 발행 공지 35개와 참가자 1명을 만들고 `shots.mjs`로 찍었다. "불러오는 중"은 다음 페이지 요청(`before=`)을 잠시 붙잡아 둔 상태다. 서버 검증 아님(목업 연결 확인).
- 운영자: 공지(데스크톱 1280) `*-operator-notices-desktop-{default,loading}.png`
- 참가자: 공지(폰 390) `*-participant-notices-phone-{default,loading}.png`
- 전(`before-*`): 카드와 같은 굵은 테두리의 `secondary` 40 버튼. 불러오는 중 표시는 화면마다 달랐다(공지는 스피너, 운영자 알림은 "불러오는 중…" 문구 + 비활성).
- 후(`after-*`): 목록 너비의 점선·투명 배경 "더 보기 ⌄". 불러오는 중에는 같은 자리에서 ⌄ 대신 스피너가 돈다(`aria-busy`, 겹쳐 누르면 무시). 다음 묶음이 없으면 사라진다(두 화면 모두 마지막 페이지 뒤 버튼 0개 확인).

실행: `VITE_API_MOCK=1 pnpm exec vite --port 5179` 뒤 `node shots.mjs http://localhost:5179 . after`
