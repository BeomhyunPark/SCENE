# 준비 업무 추천 확인 기록 (DEC-100, #615)

- 날짜: 2026-12-04, 클라우드 세션. 브랜치 `claude/prep-task-ai-suggest`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2([suggest-shots.mjs](suggest-shots.mjs), [click-log.txt](click-log.txt)). mock은 AI를 부르지 않고 정해진 5개 후보를 준다.
- **실제 Claude API 호출·실제 서버 클릭·운영 서버 확인은 하지 않았다**(이 세션에는 키가 없다). 서버는 가짜 모델로 시험했다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 | DEC-100, api.md "준비 업무 추천"·`POST /tasks`의 `checklist` | — |
| 서버 | `TaskSuggestHttpIT` 4, `TaskSuggestOffHttpIT` 1, `AnthropicTaskSuggestModelTest` 2 | 통과(가짜 모델, 실제 API 호출 없음) |
| 화면 테스트 | `TaskSuggestionPanel.test.tsx` 새 3건 + 바뀐 1건 | 통과 |
| mock 클릭 | 아래 표 | 통과 |

| 캡처 (390 / 1440) | 확인 |
|---|---|
| `*-01-before.png` | 추천 업무 영역에 "추천 받기" 버튼 하나(키가 없으면 없음). 템플릿 목록은 그대로 |
| `*-02-suggested.png` | 누른 뒤 후보 5개(체크 항목·"N월 N일까지"). 고른 것 없음, 업무 수 변화 없음(저장 안 됨), 가로 넘침 없음 |
| `*-03-picked.png` | 2개 고름 → "선택한 업무 추가 (2)" |
| `*-04-added.png` | 추가 뒤 업무 목록: 체크 항목 수(0/3)와 기한이 저장됨 |
| `*-05-failed.png` | 실패: "추천을 받지 못했어요. 직접 추가해 주세요." 한 줄, 업무 그대로 |

화면 테스트로만 확인한 것: 키가 없으면 버튼이 없다, 하루 상한이면 "오늘은 더 추천받을 수 없어요.", 이미 있는 제목은 고를 수 없다.
