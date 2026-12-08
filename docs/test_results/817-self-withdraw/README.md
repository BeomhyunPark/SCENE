# 참가자 본인 신청 취소 확인 기록 (#817, DEC-084 Follow-up 2026-12-08)

- 날짜: 2026-12-08, 클라우드 세션
- 브랜치: `claude/participant-self-withdraw-817`

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | DEC-084 Follow-up 2026-12-08(§10을 연다, 결정 대기 4개), api.md `POST /participant/application/withdraw`·`checkedIn`·`withdrawnBy` | 작성. 결정 대기 4개는 사용자 확인 필요 |
| 서버 검증 | `./gradlew check`(Testcontainers PostgreSQL 17). `ApplicationWithdrawalHttpIT`에 참가자 취소 시험 1개: 판정 순서(400 → `EDITS_CLOSED` → `CHECKED_IN`), CSRF, 같은 부수 효과(조 배정·조장 표시·갱신 값·세션·기록 테이블 처리자 `PARTICIPANT`), audit 없음, `APPLICATION_CANCELLED`, 운영자 상세·표 `withdrawnBy`, CSV·행사 기록에 사유 없음, 재신청 복귀, 끝난 행사 | 790개 통과, 실패 0(마이그레이션 번호 검사를 V39로 고친 뒤) |
| 화면 검증 | `pnpm lint`·`typecheck`·`test` | 1128개 통과, lint·typecheck 성공 |
| 실제 클릭 | 로컬 서버(local 프로필, PostgreSQL 17, 새 DB에 Flyway V1~V39) + Vite `VITE_API_MOCK=0`, Playwright `self-withdraw-click.mjs`, 모든 캡처 390 폭 | 아래 단계 모두 통과. 기록은 `click-log.txt` |
| 운영 서버 | 하지 않았다 | 사용자 확인 필요 |

행사·신청서(신청 받기·수정 받기 켬)·신청 3명·조 편성·조장·공개·도착 체크인·MANAGER 한 명은 HTTP API로 만들고, 참가자 취소와 운영자 화면은 눌렀다.

## 단계

1. `01` 김가람(1조 조장) 내 정보: 내 신청 카드 끝에 빨간 글자 "신청 취소"
2. `02` 확인 창: "취소하면 이 화면에서 나가요. 다시 오게 되면 신청서를 다시 내 주세요." + 사유(선택, 운영진만 봐요 n/200자)
3. `03` 취소하면 들어오기 화면 "신청을 취소했어요"
   - DB: 신청 `WITHDRAWN`, 기록 `WITHDRAWN:PARTICIPANT`(운영자 id 없음, 사유 저장), 조 이력 `WITHDRAWN`(조장이었음, 처리자 없음), 세션 0, audit 늘지 않음
   - 알림 `APPLICATION_CANCELLED`: OWNER·MANAGER 둘 다(처리한 운영자가 없어 빠지는 사람 없음), 본문에 사유 없음
   - 남은 쿠키 `401`, 이나래가 보는 1조 조장 "없음"
4. `04` 이나래(도착 체크인함): 버튼 없이 "도착 체크인을 해서 신청 취소는 운영진에게 말해 주세요." API로 보내도 `409 INVALID_STATE_TRANSITION`/`CHECKED_IN`
5. `05` 운영자 참가 현황 "취소 1": "… 취소 · 본인", 사유, 이전 조, 되돌리기
6. `06` 신청 상세 "취소된 신청 … 취소 · 본인", 사유
7. `07` MANAGER 알림 "김가람님의 신청이 취소됐어요"
8. `08` 행사 기록 "김가람 신청 취소 / 본인 · 시각"(이미 있던 화면, 사유 없음)
9. `09` 박다솜(수정 닫음): 고치기·신청 취소 없이 "지금은 신청을 고치거나 취소할 수 없어요. 운영진에게 말해 주세요."
10. `10` 김가람이 같은 전화·6자리로 다시 신청 → `200 restored=true`, 신청 `SUBMITTED`, 내 정보로 돌아옴(이때는 수정이 닫혀 있어 안내만 보임)

## 실제 클릭에서 고친 것

- 운영자 목록·상세의 처리자를 처음에 "참가자 본인"으로 썼는데, 같은 사실을 행사 기록 화면은 이미 "본인"으로 보이고 있었다. 화면마다 말이 다르지 않게 "본인"으로 맞췄다.
- 확인 창의 안내 문장과 "사유 (선택)"이 붙어 보여 간격을 줬다.
