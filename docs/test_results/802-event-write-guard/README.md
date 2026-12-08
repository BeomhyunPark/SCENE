# #802 종료·보관된 행사의 쓰기 차단 — 화면 캡처

PR #807. 서버가 `EVENT_ENDED`/`EVENT_ARCHIVED`로 거절하는 쓰기 컨트롤을 화면에서도 막았다. 같은 화면을 ACTIVE와 ENDED로 나란히 찍었다(ARCHIVED는 ENDED와 같은 컨트롤이 막힌다).

## 검증 구분
| 구분 | 결과 |
| --- | --- |
| 서버 통합 테스트 | `./gradlew check` 통과(775개), 새 `EventWriteGuardHttpIT` 포함 |
| 프런트 테스트 | `pnpm typecheck`·`lint`·`test` 통과 |
| 목업 서버 스크린샷 | `VITE_API_MOCK=1 pnpm dev` + `event-write-guard-shots.mjs`, 1440px(운영자)·390px(신청 설정·행사 정보) |
| 실제 서버(백엔드) 확인 | 하지 않음 |
| 사람의 실제 클릭 확인 | 하지 않음(사용자 검토 대기) |

## 스크린샷
- `setup-active-1440.png` / `setup-ended-1440.png`: 신청서 설정. ACTIVE는 질문의 수정·사용·삭제·위아래·「직접 질문 추가」·설정 카드가 보이고, ENDED는 질문 목록과 미리보기만 읽기로 남는다.
- `setup-active-390.png` / `setup-ended-390.png`: 같은 화면, 휴대폰 폭.
- `info-active-1440.png` / `info-ended-1440.png`: 행사 설정의 행사 정보. ACTIVE는 날짜·장소를 고치고 저장하며, ENDED는 값만 읽기로 보인다(새 문구 없음).
- `info-active-390.png` / `info-ended-390.png`: 같은 화면, 휴대폰 폭.
- `sheet-active-1440.png` / `sheet-ended-1440.png`: 참가 현황 명단 시트. ENDED에서는 시트 편집이 막힌다(셀을 고치는 쓰기 불가).
- `drawer-active-1440.png` / `drawer-ended-1440.png`: 운영 서랍(명단에서 셀 선택 후 E). ENDED에서는 신청 취소·조 배정·운영 메모·6자리 초기화가 비활성이고, 이유는 서랍 위쪽 한 줄 「끝나거나 보관된 행사는 운영 정보를 바꿀 수 없어요.」만 보인다(칸마다 문구 없음). 운영 메모 칸도 조 배정과 같은 비활성 모양이다.

## 메모
- 응답 수정 화면(`/participants/:id/edit`)의 ENDED 차단은 별도 캡처가 없고 `editBlocked` 단위 로직으로 막는다.
- `event-write-guard-shots.mjs`: 캡처 스크립트. playwright를 찾을 수 있는 곳(`NODE_PATH`)에서 `node event-write-guard-shots.mjs <outDir>`로 돌린다. `ONLY=drawer`처럼 화면 하나만 다시 찍을 수 있다.
