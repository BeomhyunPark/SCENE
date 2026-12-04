# #651 참가자 화면 점검(C) 캡처

`shots.mjs`로 VITE_API_MOCK=1 Vite(5173)에 붙여 찍었다. 390px(휴대폰)과 1280px, 다크는 `data-theme="dark"`를 직접 걸었다(앱에 테마 전환이 아직 없다).
`before-*`은 main(b6391d7), `after-*`은 이 브랜치다. 시계는 2027-01-22 19:10(KST)에 고정했다.

```
cd frontend && VITE_API_MOCK=1 pnpm dev --port 5173
node docs/test_results/648-participant-audit/shots.mjs <outDir> after [apply,gates,temppin,app,empty]
```

이 폴더에는 바뀐 화면만 남겼다. 실제 클릭 확인은 mock 기준이며, 백엔드 서버에서 다시 누르지는 않았다.
