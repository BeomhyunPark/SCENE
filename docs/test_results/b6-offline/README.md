# B6 오프라인 보기·홈 화면 추가 확인 기록 (#549, DEC-093)

- 날짜: 2026-12-03 KST, 클라우드 세션
- 브랜치: `claude/b6-participant-pwa-offline`

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | DEC-093, 참가자 홈 계약 §11, 보안 §3, 홈서버 운영 §6(끄는 법), 로드맵 상태 줄 | 작성 |
| 화면 검증 | `pnpm typecheck`·`lint`·`test`·`build` | 통과. 테스트 111파일 872개(새 `ParticipantOffline.test.tsx` 14개, `participantPwa.test.ts` 5개) |
| 목업 확인 | 위 테스트(MSW): 저장·복원·로그아웃(실패 포함)·세션 끝·다른 참가자·다른 행사·만료·시작 주소·다시 연결 | 통과 |
| 실제 서버 확인 | 로컬 서버(`local` 프로필, PostgreSQL 16, 빈 DB에서 Flyway 전부) + **빌드 결과물**(`dist`)을 [serve.cjs](serve.cjs)로 띄움(`frontend/nginx.conf`와 같은 캐시 헤더, `/api`는 로컬 서버로) + Chromium 390×844. [flow.cjs](flow.cjs), 기록 [click-log.txt](click-log.txt) | 아래 단계 모두 통과 |
| 운영 서버 | 하지 않았다(병합이 곧 배포) | 사용자 확인 필요: 배포 뒤 `sw.js` 헤더, 실제 휴대폰 홈 화면 추가 |
| 실제 휴대폰 | 하지 않았다(iOS Safari·안드로이드 Chrome의 홈 화면 추가와 비행기 모드) | 사용자 확인 필요 |

## 한 흐름 (실제 서버 + 빌드 결과물)

비행기 모드는 Playwright `context.setOffline(true)`로 했다(페이지와 서비스 워커의 네트워크가 모두 끊긴다).

| # | 단계 | 결과 | 캡처 |
|---|---|---|---|
| 1 | 운영자(API): 행사(오늘~모레)·신청서·일정 3개 공개·중요 공지 1개 공개 | — | — |
| 2 | 참가자 신청 후 온라인으로 홈을 연다 | 매니페스트 `/manifest.webmanifest`, 서비스 워커 범위 `/participate/` | [01](01-online-home.png) |
| 3 | 일정 탭·공지 탭·공지 본문을 한 번 본다 | 저장본: `home`, `schedule`, `notices:list`, `check-in`, `notices:detail:<id>` (내 조·숙소·알림함·내 정보 없음) | — |
| 4 | **네트워크를 끊고 새로 고침** | 상태 줄 "연결이 끊겼어요 · 마지막 갱신 09:58", 행사·지금·다음 일정·최신 공지·**도착 QR** | [02](02-offline-home-qr.png) |
| 5 | 오프라인 · 일정 탭 | 일차 탭과 "저녁 집회 19:30–21:00 대강당" | [03](03-offline-schedule.png) |
| 6 | 오프라인 · 공지 탭과 본문 | 목록과 열어 본 본문 | [04](04-offline-notices.png), [05](05-offline-notice-detail.png) |
| 7 | 오프라인 · 새 탭에서 시작 주소 `/participate/` | 마지막 행사 홈으로 가서 저장본이 열린다 | — |
| 8 | 오프라인 · 운영자 주소 `/events` | **열리지 않는다**(`ERR_INTERNET_DISCONNECTED`, 서비스 워커 범위 밖) | — |
| 9 | 다시 연결 | 상태 줄이 사라진다 | — |
| 10 | 배포 흉내: `index.html`에 표시를 넣고 `sw.js` 버전을 바꿈 → 온라인 새로 고침 | 새 `index.html`이 바로 나온다(네트워크 우선). 새 워커가 넘겨받고 옛 셸 캐시가 지워진다: 캐시 `scene-assets`, `scene-shell-…-next` 하나 | — |
| 11 | 그 뒤 오프라인 새로 고침 | 저장된 셸도 새 `index.html` | — |
| 12 | 로그아웃 | 저장본 `null` | — |
| 13 | 로그아웃 뒤 오프라인으로 같은 주소 | "불러오지 못했어요 / 다시 시도"(지난 사람의 화면이 열리지 않는다) | [06](06-offline-after-logout.png) |

문서 가로 넘침 없음(390 폭).

## 하지 못한 것

- 실제 휴대폰(iOS·안드로이드)의 홈 화면 추가와 비행기 모드, Cloudflare Tunnel 뒤의 `sw.js` 캐시 상태(`cf-cache-status`).
- Cloudflare가 집 서버 정전 때 돌려주는 5xx에서 저장된 셸이 열리는 경로는 코드(`page()`의 `status >= 500`)와 목업 테스트(`502`면 저장본, `401`이면 들어오기 화면)로만 확인했다.
- 끊긴 동안의 내 조·숙소 카드는 "불러오지 못했어요"다(DEC-093 결정 대기 3).
