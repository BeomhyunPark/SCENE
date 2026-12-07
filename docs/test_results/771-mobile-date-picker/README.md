# 휴대폰 날짜 칸 누르기 (#771)

2026-12-07. 로컬 개발 서버(`VITE_API_MOCK=1 pnpm exec vite --port 5173`)에서 Playwright Chromium으로 실제로 눌렀다.

- PC: 1280×800, 마우스 클릭
- 휴대폰: 390×844, `isMobile` + `hasTouch`, 터치 탭

`before-*`는 `main`의 `EventCreate.css`, `after-*`는 이 브랜치다. 실행: `node probe.cjs <before|after>`(새 행사 만들기), `node settings-probe.cjs <before|after>`(행사 설정).

## 결과

| | 수정 전 | 수정 후 |
|---|---|---|
| 시작일 칸 글자 자리를 눌렀을 때 맨 위 요소 | `input#event-start[type=text]`(읽기 전용 칸) | `input#event-start-picker[type=date]` |
| 달력 아이콘 자리 | `img`(아이콘 버튼) | `input#event-start-picker[type=date]` |
| 누른 뒤 | `showPicker()` 한 번 호출, 달력 열림 | `showPicker()` 호출 없음, 브라우저가 스스로 달력을 염(`:open`) |
| 행사 설정 종료일 칸 | `input#event-info-end[type=text]` | `input#event-info-end-picker[type=date]` |
| Tab으로 칸에 가서 Enter | 이름 있는 칸 `#event-start`에 포커스, `showPicker()`로 열림 | 같음 |
| 고른 날짜 표기 | `2026. 10. 24` | `2026. 10. 24` |

화면 비교(픽셀 차이):

- 처음 화면·날짜 고른 뒤 화면: PC·휴대폰 모두 차이 없음
- 누른 직후: 칸 테두리(파란 포커스 표시)는 전후 같다. 휴대폰 캡처는 하단 탭 막대만 다르다. 수정 전에는 글자 칸에 포커스가 가서 앱이 자판이 열린다고 보고 막대를 숨겼고, 수정 후에는 날짜 입력에 포커스가 가서 막대가 남는다.

로그: `before-log.txt`, `after-log.txt`, `before-settings-log.txt`, `after-settings-log.txt`.

## 확인하지 못한 것

데스크톱 Chromium의 휴대폰 에뮬레이션은 휴대폰의 날짜 고르기가 아니라 데스크톱 달력을 띄운다. 수정 전에도 에뮬레이션에서는 달력이 열렸으므로(#771 본문과 같음), 휴대폰에서 실제로 열리는지는 **실기기(안드로이드 크롬, 아이폰 사파리)에서 확인해야 한다.**
