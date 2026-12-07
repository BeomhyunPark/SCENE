# 현장 운영: 오프라인이 된 뒤 처음 누른 QR 스캔 (#671)

- 날짜: 2026-12-07 KST, 클라우드 세션
- 브랜치: `claude/issue-671-qr-prefetch`

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | 이 기록, `qrCamera.ts` 머리 주석 | 작성 |
| 테스트 | `pnpm typecheck`·`lint`·`test`·`build` | 통과. 136파일 1038개(새: `qrCamera.test.ts` 2개, `EventFieldScan.test.tsx` 1개) |
| 실제 클릭 | `VITE_API_MOCK=1 pnpm dev`(MSW 목업) + Chromium 390×844, 가짜 카메라. 오프라인은 Playwright `context.setOffline(true)`. [flow.mjs](flow.mjs) | 아래 표 |
| 빌드 결과물 | `pnpm build` 청크 | `qr-scanner.min-*.js`와 `qr-scanner-worker.min-*.js`가 각각 한 덩어리. 미리 받기와 라이브러리 안의 import가 같은 worker 청크를 가리킨다 |
| 실제 서버 | 하지 않았다(프런트만 바뀜, API 변화 없음) | — |
| 실제 휴대폰 | 하지 않았다(비행기 모드) | 사용자 확인 필요 |

## 실제 클릭

현장 운영을 열고(온라인) "QR 스캔"을 누르지 않은 채 오프라인으로 바꾼 뒤 "QR 스캔"을 누른다.

| 경우 | 결과 | 캡처 |
|---|---|---|
| 고치기 전(main) | `qr-scanner.js` 요청이 `ERR_FAILED`, "카메라를 열지 못했어요". "다시 시도"도 같다 — 재현 | [before](before-offline-first-scan.png) |
| 고친 뒤 | 화면을 열 때 `qr-scanner`와 worker 코드를 받아 둠. 오프라인에서 카메라 영상이 바로 나온다(알림 없음) | [after](after-offline-first-scan.png) |
| 고친 뒤 · 미리 받기도 실패(QR 코드 요청을 처음부터 막음) | "연결이 끊겨 스캔을 열지 못했어요 / 연결되면 다시 시도해 주세요. 이름이나 전화 끝 4자리로…", "다시 시도"도 같은 문구 | [after-block](after-block-offline-first-scan.png) |

## 하지 못한 것

- 실제 휴대폰(iOS Safari·안드로이드 Chrome) 비행기 모드. 안드로이드 Chrome은 BarcodeDetector를 쓰면 worker 코드가 필요 없지만 받아 두는 것은 같다.
