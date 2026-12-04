# 회고 "초안 받기" 확인 기록 (DEC-101, #613)

- 날짜: 2026-12-04, 클라우드 세션. 브랜치 `claude/ai-retrospective-draft`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2([retro-draft-shots.mjs](retro-draft-shots.mjs), [click-log.txt](click-log.txt)). mock은 AI를 부르지 않고 정해진 초안을 돌려준다. 행사 상태는 ENDED.
- **실제 Claude API 호출·실제 서버 클릭·운영 서버 확인은 하지 않았다**(이 세션에는 키가 없다). 서버는 가짜 모델로 시험했다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 | DEC-101, api.md "회고 초안" | — |
| 서버 | `RetrospectiveDraftHttpIT` 3, `RetrospectiveHttpIT`(키 없음 1건 추가) 5, `DraftMaterialsTest` 2, `RetrospectiveDraftTest` 3 | 이 세션의 로컬 PostgreSQL 16에서 통과(가짜 모델). 전체는 CI(PostgreSQL 17 컨테이너)에서 확인 |
| 화면 테스트 | `RetrospectiveDraft.test.tsx` 5건 | 통과 |
| mock 클릭 | 아래 표 | 통과 |

| 캡처 (390 / 1440) | 확인 |
|---|---|
| `*-01-empty.png` | 끝난 행사 회고, 빈 칸 위에 "초안 받기" 하나 |
| `*-02-filled.png` | 초안이 칸에 채워지고 "초안을 채웠어요. 고쳐서 저장해 주세요." 이때 저장된 버전 0(저장 없음), 가로 넘침 없음 |
| `*-03-saved.png` | 한 줄 고쳐 기존 "저장" → 버전 1 |
| `*-04-confirm.png` | 글이 있을 때 "지금 글을 초안으로 바꿀까요?" 확인 |
| `*-05-replaced.png` | "바꾸기" 뒤 초안 + "되돌리기" |
| `*-06-undone.png` | "되돌리기" 뒤 저장한 글과 같음, 버전 1 그대로 |

화면 테스트로만 확인한 것: 키가 없으면(`available: false`) 버튼이 없다, 행사가 끝나지 않았으면 버튼이 없다, 실패·하루 상한이면 칸 그대로 한 줄("초안을 받지 못했어요. 적은 내용은 그대로예요." / "오늘은 더 받을 수 없어요. 적은 내용은 그대로예요.").
