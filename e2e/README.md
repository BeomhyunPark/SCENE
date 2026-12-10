# E2E 흐름 시험 (J5, #593)

병합 전에 CI가 실제 브라우저로 한 흐름을 처음부터 끝까지 누른다. 스테이징이 없어 main 병합이 곧 홈 서버 배포이기 때문이다.

**신청 → 다시 들어오기 → 수정 → QR(준비 중) → 운영 시작 → 체크인 → 조 공개 → 일정·공지 공개 → 참가자 확인** ([tests/retreat-flow.spec.ts](tests/retreat-flow.spec.ts))

| 화면 | 누가 |
|---|---|
| 참가자 휴대폰 A·B (390px) | 같은 참가자. A에서 신청하고 B에서 다시 들어와 고친다 |
| 접수대 휴대폰 (390px) | 운영자. 가짜 카메라로 참가자 화면의 QR을 읽는다 |
| 운영자 데스크톱 (1440px) | 조 편성·공개, 일정 저장·공개, 공지 발행 |

행사와 신청서 만들기만 운영자 API로 한다. 나머지는 모두 운영 빌드 화면을 누른다.

## 무엇에 대고 도는가

- 백엔드: `local` 프로필(PostgreSQL 17, `backend/compose.yaml`). 운영자 로그인은 Google 대신 기존 개발 로그인(`DevLoginController`, `@Profile({"local","test"})`)과 `db/seed`의 Local owner를 쓴다. 홈 서버는 `prod` 프로필이라 이 경로가 없다(404).
- 프런트: 운영 빌드(`pnpm build`)를 `vite preview`로 띄운다. `/api`는 백엔드로 넘긴다. 개발 로그인 화면은 운영 번들에 없다(`check-dev-login-bundle.mjs`).
- QR: 참가자 화면의 QR(SVG)을 Y4M 영상으로 바꿔 Chromium 가짜 카메라(`--use-file-for-fake-video-capture`)에 넣는다. 접수대 화면은 실제 `getUserMedia` + `qr-scanner` 경로로 읽는다.

## 로컬에서 돌리기

```bash
docker compose -f backend/compose.yaml up -d --wait
(cd backend && ./gradlew bootJar && java -jar build/libs/scene-backend-*.jar --spring.profiles.active=local) &
(cd frontend && pnpm install && pnpm build && pnpm exec vite preview --port 4173 --strictPort) &
cd e2e && pnpm install && pnpm exec playwright test
```

브라우저가 없으면 `pnpm exec playwright install chromium`. 다른 주소면 `SCENE_E2E_BASE_URL`.

## 실패했을 때

평소에는 trace를 끈다. CI에서 실패하면 한 번 더 돌리며 그때만 trace를 남긴다. 실행 페이지의 `e2e-report` 아티팩트에 HTML 보고서, 실패 스크린샷, `trace.zip`, `backend.log`가 있다. `pnpm exec playwright show-trace <trace.zip>`으로 연다.
