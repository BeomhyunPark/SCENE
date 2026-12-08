# QR 체크인 속도·자동 넘김·참가자 확인 기록 (#790: #791 #792 #793, DEC-108)

- 날짜: 2026-12-08, 클라우드 세션
- 브랜치: `claude/qr-checkin-speed`
- 계기: 사용자 실기기 피드백(2026-12-08) "QR 체크인 속도가 조금 느린 것 같다", "QR 찍을 때 참가자가 이게 찍히는 건지 아닌지 알 방도가 없더라"

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | DEC-108 | 작성 |
| 화면 검증 | `pnpm lint`·`typecheck`·`test`·`build` | 통과 |
| 서버 검증 | `./gradlew check` (서버 코드 변경 없음) | PR 본문 참고 |
| 실제 클릭(로컬) | 로컬 서버(local 프로필, PostgreSQL 16, 참가자 200명) + Vite `VITE_API_MOCK=0`, Playwright Chromium. 운영자 화면은 가짜 카메라(`--use-file-for-fake-video-capture`, 1280×720 영상에 실제 서명 QR)로 진짜 디코더를 거쳤다 | 아래 |
| 실기기 | 하지 않았다 | 배포 후 사용자 확인 필요(iPhone Safari·안드로이드 Chrome) |

## A. 한 번 디코딩 시간 (#791)

Playwright Chromium(이 컨테이너에는 BarcodeDetector가 없어 iOS와 같은 qr-scanner 워커 경로), 1280×720 프레임(부드러운 배경+약한 잡음) 한가운데 QR, 15회 중앙값. `full` = 이전(프레임 전체), `region` = 이후(가운데 576px 정사각 → 480px).

| 프레임 | CPU | 이전 full | 이후 region |
|---|---|---|---|
| QR 300px | 1× | 27.5ms | 11.3ms |
| QR 180px | 1× | 25.2ms | 6.8ms |
| QR 120px | 1× | 19.5ms | 7.2ms |
| QR 없음 | 1× | 16.4ms | 4.2ms |
| QR 300px | 4× 느리게 | 41.6ms | 12.1ms |
| QR 180px | 4× 느리게 | 39.9ms | 12.2ms |
| QR 120px | 4× 느리게 | 33.6ms | 12.7ms |
| QR 없음 | 4× 느리게 | 33.9ms | 8.7ms |

모든 경우 둘 다 18/18 읽었다. 거친 잡음 배경(픽셀마다 ±40)에서는 이전 방식이 프레임당 약 556ms 걸리고 한 번도 읽지 못했고, 이후 방식은 약 114ms에 33/33 읽었다.

QR을 들이댄 뒤 읽힐 때까지 최악 대기(간격 + 디코딩): 이전 약 200 + 27~42ms, 이후 약 100 + 7~13ms.

## 서버 체크인 API (#791)

같은 로컬 서버에 `POST /api/v1/operator/events/{eventId}/check-ins`(QR) 반복, 앞 5개 제외.

| 결과 | 횟수 | 중앙값 | p90 | 최대 |
|---|---|---|---|---|
| CHECKED_IN | 95 | 9.3ms | 12.9ms | 16.9ms |
| ALREADY_CHECKED_IN | 45 | 5.7ms | 7.2ms | 10.6ms |

서버 로그 `durationMs`도 중앙값 6ms, p90 11ms. 서버는 병목이 아니다. 실제 대기는 휴대폰 ↔ Cloudflare Tunnel ↔ 집 서버 왕복(로컬에서 잴 수 없음, 배포 후 확인)과, 무엇보다 결과마다 "다음 스캔"을 누르던 사람 손이었다. 서버 코드는 바꾸지 않았다.

## B. 자동 넘김 (#792)

가짜 카메라에 같은 QR을 계속 비춘 채로:

- 스캔 열기 → "체크인됨": 205ms
- "체크인됨" → 다음 스캔 안내로 자동 복귀: 1293ms(1초 + 화면 갱신)
- 같은 QR이 그 뒤 3초 더 비쳐도 "이미 체크인됨"으로 바뀌지 않음(0회)

| 캡처 | 내용 |
|---|---|
| [operator-1-checked-in.png](operator-1-checked-in.png) | 390 폭, 읽자마자 "체크인됨 · 참가자101" |
| [operator-2-auto-next.png](operator-2-auto-next.png) | 1초 뒤 스스로 "참가자의 체크인 QR을 네모 안에 맞춰 주세요."로 돌아옴. 같은 QR이 아직 비치지만 무시됨 |

## C. 참가자 확인 (#793)

참가자(김하늘) 홈의 도착 QR 카드를 띄워 둔 채 운영자 API로 체크인:

- 운영자 체크인 → 참가자 화면 "도착 확인됨": 2879ms(3초 간격 안)
- 체크인된 뒤 4초 동안 다시 읽기 0회(멈춤)

| 캡처 | 내용 |
|---|---|
| [participant-1-before.png](participant-1-before.png) | 390 폭, 체크인 전 도착 QR |
| [participant-2-after.png](participant-2-after.png) | 운영자가 찍은 뒤 몇 초 안에 QR 위 "도착 확인됨 · 12월 8일 09:28" |
