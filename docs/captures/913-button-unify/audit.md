# 컨트롤 크기 실측 (#913)

`audit.mjs`로 목업(`VITE_API_MOCK=1`) 위에서 운영·공개·참가자 화면 32개를 1440과 390으로 돌며 잰 값이다(화면×크기 64개).
테두리나 바탕이 있는 버튼, 글자 입력 칸, 선택 칸, 칩만 센다. 테두리·바탕 없는 글자 버튼·탭, 사이드바·하단 탭은 뺀다.
바깥 틀이 크기를 맞추는 안쪽 칸(월/목록·줄 간격 토글, 도구 묶음, 행사 만들기 바깥 상자 안의 선택 칸)은 틀을 잰다.
실제 서버 클릭 검증이 아니다.

## 규칙 (2026-12-10 사용자 결정)

| 자리 | 높이 | 둥글기 |
| --- | --- | --- |
| 운영 데스크톱 입력·선택·검색 칸, 그 옆 버튼 | 40 | 8 |
| 표·시트 같은 촘촘한 자리의 작은 버튼 | 32 | 8 |
| 손가락 화면(639px 이하, 현장 운영, 공개·참가자 화면)의 입력 칸·주 버튼 | 48 | 8 |
| 칩 | 32 | 999 |

## 요약

| | 전 (main c5f4688) | 후 (이 브랜치) |
| --- | --- | --- |
| 잰 컨트롤 | 443 | 449 |
| 규칙에서 벗어난 것 | 331 | 18 (아래 "남긴 것", 모두 의도) |

## 높이 분포

### 전
- button: 32(9) · 35(88) · 40(2) · 43(113) · 48(11) · 52(4) · 61(3)
- chip: 28(4) · 32(28) · 36(2) · 40(4)
- input: 34(4) · 38(2) · 40(10) · 43(8) · 44(2) · 48(8) · 50(46) · 52(2)
- select: 40(15) · 44(13) · 48(4) · 50(6)
- textarea: 85(2) · 96(14) · 102(4) · 144(2) · 169(2) · 310(2)

### 후
- button: 32(97) · 40(120) · 48(10) · 61(3)
- chip: 32(38)
- input: 34(4) · 38(2) · 40(21) · 48(55)
- select: 40(18) · 48(20)
- textarea: 81(2) · 96(14) · 102(4) · 144(2) · 169(2) · 306(2)

## 전: 규칙에서 벗어난 것

| 종류 | 클래스 | 벗어난 값 | 규칙 | 개수 | 화면 |
| --- | --- | --- | --- | --- | --- |
| button | `scene-button.scene-button--primary` | h43 | 32/40/48 | 53 | apply@d, event-new@m, event-settings@m, field@d, field@m … |
| button | `scene-button.scene-button--secondary` | h35 | 32/40 | 34 | groups@d, org-plan@d, setup@d, tasks@d |
| button | `scene-button.scene-button--secondary` | h35 | 32/40/48 | 34 | groups@m, org-plan@m, setup@m, tasks@m |
| input | `participant-gate__input` | h50 r12 | 48 | 28 | apply@d, apply@m, participant-new@m, setup@m |
| button | `scene-button.scene-button--secondary` | h43 | 32/40/48 | 20 | event-new@m, login@d, login@m, notice-new@m, notifications@m … |
| button | `scene-button.scene-button--primary` | h43 | 32/40 | 14 | event-new@d, event-settings@d, groups@d, operators@d, org-plan@d … |
| button | `scene-button.scene-button--secondary` | h43 | 32/40 | 14 | event-new@d, notice-new@d, notifications@d, org-plan@d, participant-new@d … |
| input | `participant-gate__input` | h50 r12 | 40/32 | 12 | participant-new@d, setup@d |
| textarea | `participant-gate__input.participant-gate__textarea` | r12 | - | 12 | apply@d, apply@m, participant-new@d, participant-new@m, setup@d … |
| select | `scene-select__trigger.event-groups__select` | h44 | 48 | 12 | groups@m, rooms@m |
| button | `scene-button.scene-button--danger-outline` | h35 | 32/40 | 8 | setup@d |
| button | `scene-button.scene-button--danger-outline` | h35 | 32/40/48 | 8 | setup@m |
| input | `event-schedule__input` | h48 | 40/32 | 4 | schedule-item@d |
| chip | `event-field__filter` | h28 | 32 | 4 | field@d |
| input | `space-profile__control` | h43 r4 | 40/32 | 4 | org@d |
| select | `scene-select__trigger.participant-gate__input` | h50 r12 | 48 | 4 | apply@d, apply@m, participant-new@m, setup@m |
| input | `participant-gate__input.participant-gate__number` | h50 r12 | 48 | 4 | apply@d, apply@m, participant-new@m, setup@m |
| chip | `event-field__filter` | h40 | 32 | 4 | field@m |
| input | `space-profile__control` | h43 r4 | 48 | 4 | org@m |
| button | `scene-button.scene-button-link` | h43 | 32/40 | 3 | events@d, notices@d, participants@d |
| button | `scene-button.scene-button--danger-outline` | h43 | 32/40 | 3 | event-settings@d, org@d, schedule-item@d |
| button | `scene-button.scene-button--primary` | h48 | 32/40 | 3 | notice-new@d, schedule-item@d, schedule-paste@d |
| button | `scene-button.scene-button-link` | h43 | 32/40/48 | 3 | events@m, notices@m, participants@m |
| button | `scene-button.scene-button--danger-outline` | h43 | 32/40/48 | 3 | event-settings@m, org@m, schedule-item@m |
| button | `public-login__google` | h52 | 32/40/48 | 2 | login@d, login@m |
| chip | `roster__chip` | h36 | 32 | 2 | participants@d, participants@m |
| input | `sheet-bar` | h34 r0 | 40/32 | 2 | participants@d |
| select | `scene-select__trigger.participant-gate__input` | h50 r12 | 40/32 | 2 | participant-new@d, setup@d |
| input | `participant-gate__input.participant-gate__number` | h50 r12 | 40/32 | 2 | participant-new@d, setup@d |
| select | `scene-select__trigger.event-schedule__input` | h48 | 40/32 | 2 | schedule-item@d |
| button | `scene-button.scene-button--secondary` | h48 | 32/40 | 2 | notice-new@d, schedule-item@d |
| input | `event-field__search-input` | h52 r10 | 48 | 2 | field@d, field@m |
| button | `event-field__scan-open` | h52 | 32/40/48 | 2 | field@d, field@m |
| button | `scene-button.scene-button--primary` | h35 | 32/40 | 2 | org-members@d, org-plan@d |
| input | `task-schedule__chip.task-schedule__date` | h40 | 48 | 2 | task-detail@m |
| input | `sheet-bar` | h34 r0 | 48 | 2 | participants@m |
| button | `event-schedule__day` | h61 r10 | 32/40/48 | 2 | schedule@m |
| input | `event-groups__input` | h40 | 48 | 2 | groups@m, rooms@m |
| button | `scene-button.scene-button--primary` | h35 | 32/40/48 | 2 | org-members@m, org-plan@m |
| input | `task-detail__title` | h38 | 40/32 | 1 | task-detail@d |
| select | `scene-select__trigger` | r6 | 40/32 | 1 | participants@d |
| input | `(클래스 없음)` | h44 | 40/32 | 1 | notice-new@d |
| input | `task-detail__title` | h38 | 48 | 1 | task-detail@m |
| select | `scene-select__trigger.task-detail__control` | h44 | 48 | 1 | task-detail@m |
| input | `roster__search` | h40 | 48 | 1 | participants@m |
| select | `scene-select__trigger` | h40 r6 | 48 | 1 | participants@m |
| button | `event-schedule__day.event-schedule__day--current` | h61 r10 | 32/40/48 | 1 | schedule@m |
| input | `(클래스 없음)` | h44 | 48 | 1 | notice-new@m |

## 후: 남긴 것

| 종류 | 클래스 | 벗어난 값 | 규칙 | 개수 | 화면 |
| --- | --- | --- | --- | --- | --- |
| input | `participant-gate__input` | h48 | 40/32 | 6 | setup@d |
| input | `sheet-bar` | h34 r0 | 40/32 | 2 | participants@d |
| input | `sheet-bar` | h34 r0 | 48 | 2 | participants@m |
| button | `event-schedule__day` | h61 r10 | 32/40/48 | 2 | schedule@m |
| input | `task-detail__title` | h38 | 40/32 | 1 | task-detail@d |
| select | `scene-select__trigger.participant-gate__input` | h48 | 40/32 | 1 | setup@d |
| input | `participant-gate__input.participant-gate__number` | h48 | 40/32 | 1 | setup@d |
| input | `task-detail__title` | h38 | 48 | 1 | task-detail@m |
| select | `scene-select__trigger` | h40 | 48 | 1 | participants@m |
| button | `event-schedule__day.event-schedule__day--current` | h61 r10 | 32/40/48 | 1 | schedule@m |

남긴 이유:
- `task-detail__title`(업무 제목): 제목 글씨로 보이다가 누르면 고치는 인라인 편집 칸이다. 테두리는 hover·포커스 때만 보인다.
- `sheet-bar`(칸 주소·수식 입력줄): 시트 안의 인라인 편집 줄이다(34, 모서리 없음).
- 신청서 설정의 `participant-gate__input`(데스크톱 48): 참가자에게 보일 신청서를 미리 보여 주는 칸이라 참가자 화면 크기(48)를 그대로 보여 준다.
- 참가 현황 390의 분류 기준 선택 칸(40): 같은 줄의 줄 간격 토글·AI 버튼(40)과 높이를 맞췄다.
- `event-schedule__day`(일정표 390의 날짜 카드 61·둥글기 10): 날짜와 개수가 두 줄로 들어가는 카드라 버튼 크기 규칙을 적용하기 애매하다.
