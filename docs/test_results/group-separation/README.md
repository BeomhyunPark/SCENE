# 같은 조 피하기 확인 기록 (DEC-125, #1102)

- 날짜: 2026-12-11, 클라우드 세션. 브랜치 `claude/group-separation-pairs`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2([shots.mjs](shots.mjs), [click-log.txt](click-log.txt)). 40명·4조, 조마다 조장. mock은 AI를 부르지 않고 서버의 코드 분배처럼 짝을 먼저 피해 나눈다.
- **실제 서버 클릭·운영 서버 확인은 하지 않았다.** 서버는 단위 시험으로 확인했고, Testcontainers 통합 시험(`GroupSeparationHttpIT`, `OperatorPermissionHttpIT`)은 이 세션에 Docker가 없어 CI에서 돈다.

| 캡처 (390 / 1440) | 누구 | 확인 |
|---|---|---|
| `*-01-owner-board.png` | 행사 OWNER | 미배정 목록의 자동 편성 아래 "같은 조 피하기" |
| `*-02-owner-sheet.png` | 행사 OWNER | 짝 2개: 미배정·미배정, 손으로 1조에 넣은 짝은 "같은 조 · 1조". 사유 칸 없음 |
| `*-03-owner-auto.png` | 행사 OWNER | 모든 조장과 짝인 사람이 있을 때 그 사람은 미배정으로 남고, 결과 줄 끝에 "조장·부조장과 짝이라 1명은 미배정으로 남겼어요." |
| `*-04-granted-manager-sheet.png` | OWNER가 권한을 준 MANAGER | 같은 창 |
| `*-05-manager-board.png` | 권한 없는 MANAGER | 버튼 없음. 짝 경로 요청 0건 |
| `*-06-manager-auto.png` | 권한 없는 MANAGER | 같은 데이터로 자동 편성: 결과 줄에 짝 문장 없음(남은 1명은 미배정 수에만 보임) |
| `*-08-owner-leader-sheet-refused.png` | 행사 OWNER(키 보유) | 조장 정하기에서 조장의 짝을 그 조 부조장으로 고르면 "같은 조 피하기로 정한 두 사람이에요. 한 조의 조장·부조장으로 함께 정할 수 없어요." 키 없는 MANAGER는 같은 조작이 그대로 저장된다(시험) |
| `*-09-owner-board-warnings.png` | 행사 OWNER | 키 없는 MANAGER가 조장의 짝을 부조장으로 정한 뒤의 편성판: 1조 머리 "같은 조 피하기 2쌍", 세 사람 줄에 경고 표시(눌러서 상대 이름) |
| `*-10-manager-board-same-state.png` | 권한 없는 MANAGER | 같은 상태의 편성판: 칩·표시 없음, 짝 경로 요청 없음 |
| `*-11-owner-sheet-leading-pair.png` | 행사 OWNER | 관리 창 "같은 조 · 1조 (조장·부조장)" |
| `*-07-owner-permission-editor.png` | 행사 OWNER | MANAGER 권한 창의 "같은 조 피하기"(역할 기본 아님, 꺼짐) |

모든 캡처에서 390·1440 가로 넘침 없음.

시험으로 확인한 것: 서버 단위 시험(규칙 분배·결과 고치기·인원 보정이 짝을 피함, 조장·부조장의 짝은 그 조에 절대 안 가고 갈 곳이 없으면 미배정, 조장·부조장 임명 차단, 그 밖의 짝은 피할 수 없으면 남고 셈, 모델에 임시 번호만 감, 권한 없는 사람의 응답·로그에 짝 없음, MANAGER 기본값에서 빠지고 GRANT로 받음), 화면 시험(OWNER 추가·빼기, 권한 없는 MANAGER는 버튼·요청·문구 없음, 권한 받은 MANAGER, 손 이동은 경고 없이 됨, 권한자에게만 결과 문장).
