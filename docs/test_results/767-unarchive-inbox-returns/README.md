# 보관 해제한 공지의 알림이 알림함에 돌아옴 — 실제 서버 클릭(로컬)

- 이슈: [#767](https://github.com/BeomhyunPark/SCENE/issues/767)
- 날짜: 2026-12-07
- 방법: `local` 프로파일 백엔드(PostgreSQL 16) + `VITE_API_MOCK=0` 개발 서버, Playwright 390px. 참가자 폰은 알림함을 연 채 새로 고침 없이 둔다. 스크립트: [inbox-unarchive-click.mjs](inbox-unarchive-click.mjs)

| 단계 | 수정 전 ([log](click-log-before.txt)) | 수정 후 ([log](click-log-after.txt)) |
|---|---|---|
| 보관 → 줄이 사라짐 | 23.1초 | 20.1초 |
| 보관 해제 → 줄이 돌아옴 | 75초를 기다려도 안 돌아옴 | 24.1초 |

파일: `before-*.png`, `after-*.png` (1 발행 직후 / 2 보관 뒤 / 3 보관 해제 뒤). 돌아온 줄은 읽음 상태(#757 의도).

못 한 것: 운영 서버 확인, 실제 휴대폰 기기.
