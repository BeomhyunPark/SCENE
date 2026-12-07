# #717 "전체 방 배정표" 링크로 내려가면 제목이 머리줄에 가려진다

- 방법: `VITE_API_MOCK=1` 개발 서버(목업)에서 Playwright 휴대폰 390px, 방 11개 공개 후 홈 숙소 카드의 "전체 방 배정표"를 실제로 눌렀다. 스크립트: [roster-anchor.mjs](roster-anchor.mjs). **서버 검증은 하지 않았다(화면 CSS만 바뀜).**

| 파일 | 제목(`#room-roster-title`) 위쪽 | 머리줄 아래 |
|---|---|---|
| `1-before.png` | y=24 (머리줄 뒤에 가려짐) | 56 |
| `2-after.png` | y=80 (머리줄 바로 아래) | 56 |
