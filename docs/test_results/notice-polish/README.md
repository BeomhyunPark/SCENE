# 공지 다듬기 확인 기록 (DEC-099, #596)

- 날짜: 2026-12-03, 클라우드 세션. 브랜치 `claude/notice-ai-polish`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2([polish-shots.mjs](polish-shots.mjs), [click-log.txt](click-log.txt)). mock은 AI를 부르지 않고 정해진 모양으로 바꿔 준다. 시계는 1일차 12:40(+09:00).
- **실제 Claude API 호출·실제 서버 클릭·운영 서버 확인은 하지 않았다**(이 세션에는 키가 없다). 서버는 가짜 모델로 시험했다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 | DEC-099, DEC-066 Follow-up, api.md "공지 다듬기", home-server.md §5 "공지 다듬기 키" | — |
| 서버 | `./gradlew check`(전체 711개) 중 새 시험 `NoticePolishHttpIT` 4, `NoticePolishOffHttpIT` 1, `ContactMaskTest` 2, `AnthropicPolishModelTest` 2 | 통과(가짜 모델, 실제 API 호출 없음) |
| 화면 테스트 | `NoticePolish.test.tsx` 5건 | typecheck·lint 통과, 128파일 989개 통과 |
| mock 클릭 | 아래 표 | 통과 |

| 캡처 (390 / 1440) | 확인 |
|---|---|
| `*-01-draft-with-polish.png` | 휴대폰 "저장하고 바로 공개" + "공지도 올리기" 뒤 공지 쓰기. 내용 아래 "다듬기" 하나 |
| `*-02-polished.png` | "다듬기" 뒤 제목·내용이 바뀌고 "다듬은 글로 바꿨어요. 되돌리기". 이때 공지 수 0(저장·발행 없음), 가로 넘침 없음 |
| `*-02b-share-text.png` | 단체 대화방 공유 문구 + 행사 짧은 주소 + "공유 문구 복사" |
| `*-03-undone.png` | "되돌리기" 뒤 원문(제목·내용)과 같음 |
| `*-04-published.png` | 다시 다듬고 "발행"한 뒤 공지 상세(공지 수 1) |
| `*-05-failed.png` | 실패: 내용 그대로, "다듬지 못했어요. 적은 내용은 그대로예요." 한 줄 |

화면 테스트로만 확인한 것: 키가 없으면(`available: false`) 버튼이 없다, 내용이 비면 누를 수 없다, 하루 상한이면 "오늘은 더 다듬을 수 없어요. 적은 내용은 그대로예요."
