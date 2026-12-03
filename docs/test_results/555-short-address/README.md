# 짧은 참가 주소 `/e/{code}`와 QR (#555, A14 #548) 검증 기록

2026-12-03 · 브랜치 `claude/a14-registration-qr-share` · DEC-096 (작업 때 DEC-092, V31 → main 합치며 V33)

## 구분
| 종류 | 결과 |
|---|---|
| 화면 자동 검사 | `pnpm typecheck && pnpm lint && pnpm test` 통과 (109 파일, 856 테스트) |
| 서버 자동 검사 | `EntryHttpIT`(3)·`EntryCodeTest`(2) 통과. 전체 `./gradlew test` 625개 중 619개 통과. 실패 6개는 이 컨테이너에 Docker가 없어 로컬 PostgreSQL 16 한 개로 돌린 탓(Docker 필요 3, PostgreSQL 17 확인 1, 빈 DB 가정 1, `LocalSeedIT`는 공유 DB를 더럽혀 빼고 돌림). CI의 Testcontainers에서 다시 확인해야 한다 |
| 목업 실제 클릭 | `VITE_API_MOCK=1 pnpm dev`, 1440·390 폭 ([shots.mjs](shots.mjs)) |
| QR 읽기 | OpenCV `QRCodeDetector`로 화면 QR과 "QR 복사"로 클립보드에 들어간 PNG를 읽어 창의 주소와 대조 |
| 운영 서버 | 누르지 않음 |

## 캡처
| 단계 | 1440 | 390 |
|---|---|---|
| 운영자 "주소·QR" 창: 주소 하나, QR 하나(안내 문구 없음, 사용자 결정) | [1-address-dialog-1440.png](1-address-dialog-1440.png) | [1-address-dialog-390.png](1-address-dialog-390.png) |
| 신청 받는 중 짧은 주소 → 신청서("이미 신청했다면 들어가기") | [2-open-apply-1440.png](2-open-apply-1440.png) | [2-open-apply-390.png](2-open-apply-390.png) |
| 신청 닫은 뒤 같은 주소 → 들어오기 | [3-closed-signin-1440.png](3-closed-signin-1440.png) | [3-closed-signin-390.png](3-closed-signin-390.png) |

## 결과
| 확인 | 결과 |
|---|---|
| 주소 길이 | `http://localhost:5199/e/S7VM5K` 30자. 운영에서는 `https://scene.greengroove.app/e/XXXXXX` 36자 (전에는 신청 주소 약 110자) |
| 화면 QR·복사된 PNG 읽기 (1440·390) | 창에 적힌 짧은 주소와 같다 ✅ |
| QR 크기 | 37칸(296px PNG). 전 신청 주소 QR은 49칸 |
| 신청 받는 중 | `/apply/{eventId}/{formId}`로 간다 ✅ |
| 신청 닫은 뒤 | `/participate/{eventId}` 들어오기로 간다 ✅ |
| 이미 들어와 있는 사람, 없는 코드 | 화면 테스트(`ParticipantApply.test.tsx` "the one short address")로 확인 |

A14 첫 판(신청 주소·참가자 주소 두 줄, 각 QR) 캡처는 이 판으로 대체해 지웠다. 커밋 `2903541`에 남아 있다.
