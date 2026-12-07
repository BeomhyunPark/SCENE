# 현장 운영: 오프라인 스캔이 연결 뒤 보내졌을 때 스캔 칸 (#704)

- 날짜: 2026-12-07 KST, 클라우드 세션
- 브랜치: `fix/704-offline-scan-resend`

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | 이 기록, `EventFieldScan.tsx` 주석 | 작성 |
| 테스트 | `pnpm typecheck`·`lint`(바꾼 파일)·`test` | 통과. 138파일 1060개(새: `EventFieldScan.test.tsx` 2개). 새 테스트 중 "오프라인이에요가 결과로 바뀐다"는 main에서 실패함을 확인 |
| 실제 클릭 | `VITE_API_MOCK=1 pnpm dev`(MSW 목업) + Chromium 390×844, 한지우의 체크인 QR을 가짜 카메라 영상으로 재생. 오프라인은 Playwright `context.setOffline`. [flow.mjs](flow.mjs) | 아래 표 |
| 실제 서버 | 하지 않았다(프런트만 바뀜, API 변화 없음) | — |
| 실제 휴대폰 | 하지 않았다(비행기 모드) | 사용자 확인 필요 |

## 실제 클릭

현장 운영을 열고 오프라인으로 바꾼 뒤 "QR 스캔"으로 QR을 읽힌다 → "오프라인이에요". 그 상태로 다시 온라인으로 바꾼다.

| 경우 | 위 안내 | 스캔 칸 | 캡처 |
|---|---|---|---|
| 오프라인 스캔 직후(공통) | 오프라인 안내 | "오프라인이에요 / 아직 보내지 않았어요…" | [before-1](before-1-offline-scan.png), [after-1](after-1-offline-scan.png) |
| 고치기 전(main), 연결 뒤 | "95 한지우 님을 체크인했어요." | "오프라인이에요"가 그대로 — 재현 | [before-2](before-2-after-reconnect.png) |
| 고친 뒤, 연결 뒤 | "95 한지우 님을 체크인했어요." | "체크인됨 / 95 한지우" | [after-2](after-2-after-reconnect.png) |

다시 보내는 요청은 하나다: 스캔 칸은 페이지 큐에 같은 QR을 다시 물어 큐가 보내는 요청에 합류한다(테스트에서 POST 1건, 체크인 기록 1건 확인).
