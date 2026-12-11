# 자동 편성 창 확인 기록 (DEC-126, #1134)

- 날짜: 2026-12-11, 클라우드 세션. 브랜치 `feat/group-auto-options`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2([shots.mjs](shots.mjs), [click-log.txt](click-log.txt)). 40명·4조, 조장 1조 여 96·2조 여 94·3조 남 97·4조 남 01(2001). mock은 AI를 부르지 않고 서버 규칙 분배처럼 옵션을 먼저 지킨다.
- **서버 검증:** 같은 규칙을 서버 단위 시험(`GroupAutoAssignTest`)과 Testcontainers 통합 시험(`GroupHttpIT.autoAssignOptionsAreSavedOnTheBoardAndKept`, `togetherPairsAreListedAddedRemovedAndKeptByAutoAssign`)으로 확인했다. 실제 서버에 대고 화면을 누른 캡처는 아니다. 운영 서버 확인은 하지 않았다.
- 캡처(png)는 저장소에 넣지 않는다(PR에 첨부).

| 캡처 (390 / 1440) | 확인 |
|---|---|
| `*-01-window-owner` | 행사 OWNER(같은 조 피하기 키 있음): 성비·조장 기준 나이·조원 나이 폭·꼭 같은 조 3쌍·같은 조 피하기 2쌍·"미배정 36명을 조 4개에 나눠요."·[취소] [자동 편성 시작] |
| `*-01-window-manager` | 키 없는 MANAGER: 같은 조 피하기 섹션 없음(짝 경로 요청도 없음). 휴대폰은 아래 시트 |
| `*-01b-window-set` | 안 섞기 · N살 위까지 + 스테퍼 "조장보다 2살 많은 것까지" · 나이 폭 스위치 켬 + "3살 이내" |
| `*-01c-together-manage` | 꼭 같은 조 [관리] 펼침: 목록(각자 지금 조)·빼기·이름 검색·두 사람 골라 짝 더하기 |
| `*-01d-apart-manage-owner-only` | 같은 조 피하기 [관리] 펼침(OWNER만). 편성판의 따로 된 "같은 조 피하기" 버튼은 없앰 |
| `*-02-mix` | 섞기(기본): 36명 모두 배정, 문구는 예전과 같음 |
| `*-03-separate` | 안 섞기: 1·2조 여자만, 3·4조 남자만. 성별 답 없는 3명은 미배정 + "조건에 맞는 조가 없어 3명은 미배정으로 남겼어요." |
| `*-04-leader-up-to-2` | 조장보다 2살 많은 것까지: 4조(01)에는 99년생까지, 2조(94)에는 92까지 |
| `*-05-leader-younger` | 조장보다 어린 사람만: 같은 해·더 많은 사람 15명 미배정 |
| `*-06-span-2` | 조원 나이 폭 2살 이내: 조마다 출생연도 차이 2 이하(4조 99–01, 세기 넘김) |
| `*-07-manager-sees-saved-options` | OWNER가 실행한 옵션(안 섞기·2살 이내)이 다른 운영자의 창에 그대로 |
| `*-08-owner-options-and-pair` | 짝 키가 있는 OWNER: 옵션 문장 + "조장·부조장과 짝이라 1명은 미배정으로 남겼어요." |
| `*-09-manager-options-and-pair` | 같은 데이터, 키 없는 MANAGER: 옵션 문장만, 짝 때문에 남은 1명은 옵션 수에 섞이지 않음 |
| `*-10-together-exception` | 꼭 같은 조(남 95–여 96, 92 세 사람 묶음) + 안 섞기: 남녀 짝은 한 조에 함께 + "조건 예외로 함께 넣은 짝이 1쌍 있어요.", 세 사람은 한 조 |

모든 캡처에서 390·1440 가로 넘침 없음.
