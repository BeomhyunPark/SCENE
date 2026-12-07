# 공지 다듬기 말투 고르기 (#608, DEC-099 10)

- 화면: `NoticePolish`의 "다듬기" 위에 칩 4개(기본 / 격식 있게 / 친근하게 / 짧고 굵게). 마지막 선택은 localStorage(`scene.noticePolish.tone`)에 기억하고, 읽기·쓰기가 막히거나 값이 이상하면 기본.
- 캡처는 목(mock) 서버(`VITE_API_MOCK=1`)로 찍었다. 목은 고정 문구를 돌려줄 뿐 AI를 부르지 않는다. 말투별 실제 문장 품질은 확인하지 못했다(키 있는 홈 서버에서 사용자가 확인).
- 확인한 것: 390·1440에서 칩이 한 줄(`click-log.txt`), 가로 넘침 없음. 서버 IT는 이 환경에 Docker가 없어 돌리지 못했고 CI에서 확인한다. 서버 단위 테스트·화면 테스트 992개는 통과.

| 파일 | 내용 |
| --- | --- |
| `390-01-chips.png`, `1440-01-chips.png` | 칩이 보이는 상태 |
| `390-02-friendly-polished.png`, `1440-02-friendly-polished.png` | 친근하게로 다듬은 뒤 |
| `tone-shots.mjs`, `click-log.txt` | 캡처 스크립트와 기록 |
