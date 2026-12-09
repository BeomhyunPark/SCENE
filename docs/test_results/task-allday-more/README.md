# 월 달력 "+N개" 더보기와 기간의 종일 체크 (#880)

| 구분 | 결과 |
| --- | --- |
| 문서 | 이 파일, 이슈 #880 |
| 자동 테스트 | `EventTasks.test.tsx`(더보기 3건, 종일 서랍 2건), `TaskDetail.test.tsx`(종일 켬·끔 저장) |
| 저장된 프로토타입(mock) 클릭 | `VITE_API_MOCK=1 pnpm dev` + Playwright, 1440·390, [shots.mjs](shots.mjs) · [click-log.txt](click-log.txt) |
| 실제 서버 클릭 | 하지 않음 (프런트엔드만 변경, API 그대로) |

| 캡처 | 확인 |
| --- | --- |
| `1440-01-popover.png` | 12/9 칸의 "+N개"를 누른 팝오버. 맨 위 `12월 9일 (수)`, 하루 종일 먼저, 시각 업무는 시각 순. 새 업무 만들기는 열리지 않음 |
| `390-02-sheet.png` | 같은 목록이 아래에서 올라오는 창(어두운 덮개, 맨 위 날짜). 이 앱은 720px 미만에서 달력을 목록으로 바꿔 "+N개"가 없으므로, 넓은 화면에서 연 뒤 창을 390으로 줄여 찍었다 |
| `1440-03-drawer-allday-on.png` | 서랍: 종일 켠 채 날짜 칸만 |
| `1440-04-drawer-allday-off.png`, `390-04-drawer-allday-off.png` | 종일을 끄면 날짜 옆에 시각 칸. "시각 없음" 문구 없음 |
| `1440-05-detail-timed.png` | 팝오버에서 연 업무 상세(시각 있는 업무). 돌아가면 `?view=month&month=2026-12`로 복귀(click-log) |
