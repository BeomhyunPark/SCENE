# A14 신청 주소 QR (#548) 검증 기록

2026-12-03 · 브랜치 `claude/a14-registration-qr-share`

## 구분
| 종류 | 결과 |
|---|---|
| 자동 검사 | `pnpm typecheck && pnpm lint && pnpm test` 통과 (109 파일, 853 테스트) |
| 목업 실제 클릭 | `VITE_API_MOCK=1 pnpm dev`, 1440·390 폭, 참가 현황 → "주소·QR" → "QR 복사" ([qr-shots.mjs](qr-shots.mjs)) |
| QR 읽기 | OpenCV `QRCodeDetector`로 화면 그림과 클립보드 PNG를 읽어 주소 대조 |
| 서버 검증 | 해당 없음(화면만 바뀜, 운영 서버에서는 누르지 않음) |

## 캡처
| 단계 | 1440 | 390 |
|---|---|---|
| 참가 현황 | [a14-1-participants-1440.png](a14-1-participants-1440.png) | [a14-1-participants-390.png](a14-1-participants-390.png) |
| "주소·QR" 창 | [a14-2-dialog-1440.png](a14-2-dialog-1440.png) | [a14-2-dialog-390.png](a14-2-dialog-390.png) |
| 신청 주소 "QR 복사" 뒤 | [a14-3-copied-1440.png](a14-3-copied-1440.png) | [a14-3-copied-390.png](a14-3-copied-390.png) |

## QR 읽기 결과
| 그림 | 읽은 값 | 맞음 |
|---|---|---|
| 화면 신청 주소 QR (1440·390) | `http://localhost:5199/apply/{eventId}/{formId}` — 그 창에 적힌 신청 주소와 같다 | ✅ |
| "QR 복사"로 클립보드에 들어간 PNG (1440·390, 392×392) | 위와 같은 신청 주소 | ✅ |
| 화면 참가자 주소 QR (1440·390, 기존) | `http://localhost:5199/participate/{eventId}` | ✅ |

읽은 원본 그림: `a14-qr-*.png`.
