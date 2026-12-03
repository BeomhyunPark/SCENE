# D7 웹 푸시 확인 기록 (#582, DEC-098)

- 날짜: 2026-12-03 KST, 클라우드 세션
- 브랜치: `claude/d7-web-push`

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | DEC-098, api.md "참가자 웹 푸시", 홈서버 운영 §5 "웹 푸시 키", `.env.example`·`compose.yaml`, 로드맵 상태 줄 | 작성 |
| 서버 검증 | `./gradlew check`(spotless·전체 테스트, Testcontainers PostgreSQL 17) | 통과. 702개(main 0923090을 merge한 뒤. main의 `HistoryHttpIT`가 무작위 UUID에 "8765"가 들어가 한 번 우연히 실패했고 다시 돌려 통과). 새 테스트: `WebPushEncryptionTest`(RFC 8291 부록 A 예시와 바이트 단위로 같음), `VapidKeysTest`(키 없음·틀림·짝 아님 → 꺼짐, JWT 서명), `ParticipantPushHttpIT`(보내는 부분을 가짜로: 받는 사람·문구·커밋 뒤·롤백이면 안 보냄·느린 푸시 서비스가 발행을 붙잡지 않음·404/410 정리·로그아웃·같은 기기 다른 사람·주소 검사), `ParticipantPushOffHttpIT`(키 없이 서버가 뜨고 공지 발행 정상) |
| 화면 검증 | `pnpm typecheck`·`lint`·`test`·`build` | 통과. 127파일 984개(새 `PushSwitch.test.tsx` 4개: 키 없음·푸시 못 받는 휴대폰이면 안 보임, 켤 때만 허용을 묻고 저장, 막힘 안내) |
| 실제 서버 확인 | 로컬 서버(`local` 프로필, PostgreSQL 17, 빈 DB에서 Flyway V34(main)·V35까지) + 홈서버 문서의 `openssl` 명령으로 만든 새 키 + **빌드 결과물**(`dist`)을 [serve.cjs](serve.cjs)로 + Chromium(새 headless, 390×844). [flow.cjs](flow.cjs), 기록 [click-log.txt](click-log.txt) | 아래 단계 모두 통과 |
| 실제 푸시 서비스 | 하지 않았다. FCM·Apple 대신 `https://localhost`의 가짜 푸시 서비스(flow.cjs 안) | 사용자 확인 필요 |
| 실제 휴대폰 | 하지 않았다(안드로이드 Chrome, iOS 홈 화면 추가) | 사용자 확인 필요 |

## 한 흐름 (실제 서버 + 빌드 결과물 + 가짜 푸시 서비스)

가짜 푸시 서비스는 서버가 보낸 요청의 VAPID 서명을 확인하고 RFC 8291로 복호화한 뒤, DevTools 프로토콜 `ServiceWorker.deliverPushMessage`로 참가자 서비스 워커(`/sw.js`)에 진짜 `push` 이벤트를 넣는다. 서버는 이 확인에서만 `--scene.push.allowed-hosts=localhost`와 이 인증서를 믿는 JVM 신뢰 저장소로 띄웠다. 헤드리스 Chromium은 FCM에 닿지 않아 브라우저의 `pushManager.subscribe`·`getSubscription`·`unsubscribe`만 가짜로 바꿨다(권한·서비스 워커·`showNotification`은 진짜).

| # | 단계 | 결과 | 캡처 |
|---|---|---|---|
| 1 | 참가자가 알림함(머리글 종)을 연다 | "알림 받기" 스위치 꺼짐. 들어올 때 허용을 묻지 않는다 | [01](01-inbox-push-off.png) |
| 2 | 스위치를 켠다 | 켜짐, 서버 구독 1개 | [02](02-inbox-push-on.png) |
| 3 | 같은 참가자의 둘째 기기 구독(이 기기는 푸시 서비스가 410으로 답하게 함) | 서버 구독 2개 | — |
| 4 | 운영자가 중요 공지 발행(제목에 이름 "김하늘님 생일 축하해요 · 버스는 1시 출발") | 발행 응답 125ms. 발행부터 휴대폰 알림까지 339ms | — |
| 5 | 푸시 서비스가 받은 것 | VAPID 서명 맞음, `aud https://localhost`, `exp` 12시간, `TTL 43200`, `aes128gcm`, `Urgency high`. 복호화: `{"title":"2027 청년부 겨울수련회","body":"중요 공지","url":"/participate/…/notices/…","tag":"notice-…"}` | — |
| 6 | 휴대폰에 뜬 알림(`getNotifications`) | 제목 행사 이름, 본문 "중요 공지". **이름·공지 제목 없음** | — |
| 7 | 410 답한 둘째 기기 | 서버가 그 구독을 지움(남은 구독 1개) | — |
| 8 | 알림 누르기(`notificationclick`) | 열린 참가자 화면이 그 공지 상세로 간다 | [03](03-opened-from-push.png) |
| 9 | 운영자가 일정 시간을 바꿔 공개(알림 켬) | 본문 "일정이 바뀌었어요", 주소 `/participate/…/schedule`, `tag` `schedule-…`. 바뀐 일정 제목 없음 | — |
| 10 | 브라우저가 알림을 막은 휴대폰 | 스위치 꺼짐·비활성, "브라우저 설정에서 이 사이트의 알림을 허용해 주세요." | [04](04-inbox-push-blocked.png) |
| 10b | 공유하는 짧은 주소 `/e/{code}`(A14)로 들어온 휴대폰 | 새로 고침 없이 서비스 워커(범위 `/participate/`)가 붙고 알림함에 스위치가 보인다(이 PR에서 고침: 전에는 `/e/`로 처음 열면 워커가 등록되지 않았다) | — |
| 11 | 로그아웃 | 서버의 이 휴대폰 구독 0개(세션과 함께 지워짐), 브라우저 구독 해지 | — |

문서 가로 넘침 없음(390 폭).

## 하지 못한 것

- **실제 푸시 서비스와 실제 휴대폰.** FCM(안드로이드 Chrome)·Apple(`web.push.apple.com`, iOS 16.4 이상 홈 화면 추가)로 실제로 보내고 잠금 화면에 뜨는 것은 홈서버에 키를 넣은 뒤 확인한다(home-server.md §5 "웹 푸시 키" 4단계).
- **실제 누르기.** 알림을 손으로 누르는 동작은 DevTools 프로토콜에 없어, 서비스 워커 안에서 `notificationclick` 이벤트를 만들어 보냈다. 열린 창이 없을 때의 `clients.openWindow`는 확인하지 못했다.
- **브라우저 허용 창.** 헤드리스에서는 권한을 미리 줬다. "켤 때만 묻는다"는 `PushSwitch.test.tsx`(켜기 전에는 `subscribe`를 부르지 않음)로 확인했다.
- 키를 바꾼 뒤(구독의 `applicationServerKey`가 다름) 다시 켜는 경로는 코드로만 있다.
- 키 없는 서버에서 스위치가 안 보이는 것은 `ParticipantPushOffHttpIT`·`PushSwitch.test.tsx`로만 확인했다(캡처 없음).
