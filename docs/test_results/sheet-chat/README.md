# 시트 AI 채팅 확인 기록 (#856, 상위 #854)

- 날짜: 2026-12-09, 클라우드 세션. 브랜치 `feat/856-sheet-ai-chat`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium 1440×1000, deviceScaleFactor 2([chat-shots.mjs](chat-shots.mjs), [click-log.txt](click-log.txt)). mock은 AI를 부르지 않고 부탁 글의 낱말과 받은 시트 모양으로 제안을 만든다. 참가자 40명 데모 명단.
- **실제 Claude API 호출·실제 서버 클릭·운영 서버 확인은 하지 않았다**(이 세션에는 키가 없다). 서버는 가짜 모델로 시험했다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 | backend/docs/api.md "시트 AI 채팅" | `scripts/check_docs.py` 통과 |
| 서버 단위 | `SheetContextTest` 3(화면이 다 보내도 이름·연락처·서술·메모·민감 라벨·기타 글이 빠짐), `AnthropicSheetChatModelTest` 2 | 로컬 통과 |
| 서버 HTTP | `SheetChatHttpIT` 3(가짜 모델: 보내는 것에 민감 값 없음·제안 모양 검사·권한(STAFF 403, 밖 404)·종료 409·하루 상한·실패 502·로그와 시트에 아무것도 안 남음) | 로컬 Docker로 통과 |
| 화면 테스트 | `SheetChat.test.tsx` 4(표 제안→미리보기→적용, 보내는 것에 이름·연락처·주관식·기타 글 없음, 문법 밖 함수면 이유 붙여 재요청, 새 열 적용, 실패 안내), `sheetChat.test.ts` 5(검사·미리보기·적용 계획·자리 옮김·비공개 열) | typecheck·lint 통과, 전체 153파일 1166개 통과 |
| mock 클릭 | 아래 표 | 통과 |

| 캡처 (1440) | 확인 |
|---|---|
| `1440-01-panel.png` | 스프레드시트 보기의 "AI에게 부탁하기" → 오른쪽 480px 패널. "열 이름과 값 요약만 보내요. 이름·연락처·메모는 보내지 않아요." 한 줄과 예시 |
| `1440-02-shuttle.png` | "도착 예정 중 셔틀 타는 사람 수" → 한 줄 표 미리보기(실제 값 4)와 수식 `B41 =COUNTIFS(E:E,"도착 예정",S:S,"<>")`, "적용" 전에는 시트 그대로 |
| `1440-03-cohort.png` | "또래별 인원 표" → 또래·인원·합계 표 미리보기 |
| `1440-04-applied.png` | 또래 표 "적용" → 시트 41행부터 운영자 행으로 들어감, "시트에 넣었어요." 적용한 답은 그때 자리(B42–B52)로 고정되고, 아직 적용 안 한 셔틀 제안은 아래(B53)로 옮겨져 보인다 |
| `1440-05-failed.png` | 모델 실패 → "답을 받지 못했어요. 잠시 뒤 다시 해 주세요." 경고 상자, 새 대화로 스크롤 |
| `compare-figma-drawer.png` | 왼쪽 Figma SCENE DS 23 FEEDBACK · Drawer Mode=Side(40:167), 오른쪽 구현 패널 |

Figma 비교: Data Workbench(50:17)·Venture 참조(41:16850)에는 AI 채팅 패턴이 없다. 가장 가까운 DS **Drawer Mode=Side**를 따랐다(헤더 20px·제목 16/24 Medium·닫기 44px, 내용 좌우 20px·간격 12px, 경고 상자 warning 배경 12px·radius 8, 바닥 16px, 테두리·그림자). 다른 점: 바닥에 "닫기/완료" 대신 입력칸과 "보내기"를 두고, 높이는 화면 전체, 적용 버튼은 제안마다 둔다. 채팅 말풍선·미리보기 표·수식 줄은 **디자인 없음**.
