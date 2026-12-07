# 보관한 공지의 알림을 참가자 알림함에서 숨김 — 실제 서버 클릭(로컬)

- 이슈: [#719](https://github.com/BeomhyunPark/SCENE/issues/719)
- 날짜: 2026-12-07
- 방법: 이 브랜치 백엔드를 `local` 프로파일(PostgreSQL 17, Docker)로 띄우고 `VITE_API_MOCK=0` 개발 서버에서 Playwright(390px)로 클릭. 행사·신청·공지 발행·보관·보관 해제는 운영자 API로 했다. 스크립트: [inbox-archive-click.mjs](inbox-archive-click.mjs), 기록: [click-log.txt](click-log.txt)

| 파일 | 확인한 것 |
|---|---|
| `01-inbox-before-archive.png` | 전체 공지 두 개 발행 직후 알림함에 "새 공지" 두 줄 |
| `02-inbox-after-archive.png` | "[테스트] 엔터 공지"를 보관하면 그 줄이 사라지고 한 줄만 남음. 종은 다음 `updates` 폴링 뒤 1 |
| `03-inbox-after-unarchive.png` | 보관 해제하면 그 줄이 다시 보임(보관 때 읽음 처리돼 읽은 줄로) |
| `04-unarchived-row-opens.png` | 다시 보인 줄을 누르면 공지가 열림("공지를 볼 수 없어요"가 아님) |

못 한 것: 운영 서버 확인, 실제 휴대폰 기기.
