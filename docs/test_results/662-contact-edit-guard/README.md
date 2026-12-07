# #662 연락처 보기 권한이 없는 운영자의 신청 고치기 확인 기록

- 날짜: 2026-12-07, 클라우드 세션
- 브랜치: `claude/issue-662-contact-edit-guard`
- 이슈: #662, 관련 #332(연락처 가림), #507~#509·DEC-091(참가 현황 표 칸 고치기), DEC-088

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | DEC-088 Follow-up 2026-12-07, api.md 신청 고치기 계약 한 줄 | 작성 |
| 서버 검증 | `./gradlew test` (Testcontainers PostgreSQL 17), `spotlessCheck`. 새 `OperatorApplicationEditHttpIT.managerWithoutContactReadKeepsThePhoneButEditsTheRest` — 수정 전 코드에서는 번호가 `0007`로 덮어써져 실패 | 통과 773개, 실패 0 |
| 화면 검증 | `pnpm typecheck`·`lint`·`test` | 통과 136파일 1028개 |
| 저장된 프로토타입(mock) | `OperatorApplicationEdit.test.tsx` "locks a withheld phone…"(mock 서버도 연락처 답을 지킴) | 통과 |
| 실제 클릭 | 로컬 서버(`local` 프로필) + Vite(`VITE_API_MOCK=0`). [flow.cjs](flow.cjs), 기록 [click-log.txt](click-log.txt) | 아래 단계 모두 통과 |
| 운영 서버 | 하지 않았다 | 사용자 확인 필요 |

## 한 흐름 (시드 Local event, Local manager = MANAGER)

| # | 단계 | 방법 | 결과 | 캡처 |
|---|---|---|---|---|
| 1 | 신청서 열고 김하늘(010-3300-0001, 또래 94) 신청 | API | — | — |
| 2 | 운영 멤버 > Local manager 권한 > "연락처 보기"만 끄고 저장 | **Owner 화면** | 연락처 보기 "개별로 뺌", 참가자 정보 수정은 그대로 | 01 |
| 3 | 신청 상세 | **Manager 화면** | 전화는 가려짐, "신청 고치기" 보임 | 02 |
| 4 | 신청 고치기 | Manager 화면 | 전화 칸 비활성 "가려짐" + "연락처 보기 권한이 없어 그대로 두어요." | 03 |
| 5 | 또래 94 → 95, 저장 | Manager 화면 | 저장됨, 변경 이력 "바뀐 질문: 또래" | 04 |
| 6 | 같은 Manager 세션으로 `PUT …/answers`에 다른 번호(010-9999-0001)·또래 96 | API | 200, 전화 그대로·또래 96 | — |
| 7 | 참가자 들어오기 | 참가자 API | 원래 번호 204, 보낸 번호 401 | — |
| 8 | Owner 신청 고치기 | Owner 화면 | 전화 칸 열려 있고 번호 채워짐(전과 같음) | 05 |

## 참가 현황 표의 칸 고치기

표는 전화가 없는 운영자에게 칸 고치기를 열지 않는다(`editableAnswer`가 `contactVisible`일 때만 참, 안내 "참가자 답은 연락처 권한이 있어야 표에서 고칠 수 있어요."). 같은 저장 API라 6번의 서버 규칙이 표에서 온 요청에도 적용된다. 표 화면은 바꾸지 않았다.
