# 컨트롤 높이 실측 (#913)

`audit.mjs`로 목업(`VITE_API_MOCK=1`) 위에서 운영·공개·참가자 화면 32개를 1440과 390으로 돌며 잰 값이다(화면×크기 64개).
테두리나 바탕이 있는 버튼, 글자 입력 칸, 선택 칸, 칩만 센다. 테두리·바탕 없는 글자 버튼·탭, 사이드바·하단 탭, textarea는 뺀다.
바깥 틀이 크기를 맞추는 안쪽 칸(월/목록·줄 간격 토글 안쪽 칸, 도구 묶음 칸, 행사 만들기 바깥 상자 안의 선택 칸)은 틀 쪽을 본다.
실제 서버 클릭 검증이 아니다.

## 규칙 (2026-12-10 사용자 결정)

모든 화면(운영·현장·공개·참가자, 데스크톱·휴대폰)에서 두 단계뿐이다. 값은 `frontend/src/styles/tokens.css` 한 곳.

| 토큰 | 값 | 쓰는 곳 |
| --- | --- | --- |
| `--scene-control-height` | 32px (같은 날 36에서 낮춤) | 모든 버튼, 아이콘 버튼, 글자 입력 칸, 검색 칸, 선택 칸, 스테퍼, 날짜 칸 |
| `--scene-control-height-s` | 28px | 표·목록 행 안의 버튼, 칩·필터 칩, 전환 안쪽 칸, 시트 툴바, 조 카드 메뉴 같은 촘촘한 자리 |
| `--scene-control-radius` | 8px | 둥글기(칩은 999) |

한 줄에 나란히 놓인 컨트롤(세로 가운데가 4px 안, 가로 간격 24px 안)은 같은 높이여야 한다.

## 요약

| | 전 (main 9ddacdd) | 후 (이 브랜치, main 25d611a 위) |
| --- | --- | --- |
| 잰 컨트롤 | 388 | 390 |
| 높이 분포 | 28px 4개 · 32px 37개 · 34px 4개 · 35px 88개 · 36px 2개 · 38px 2개 · 40px 31개 · 43px 121개 · 44px 15개 · 48px 23개 · 50px 52개 · 52px 6개 · 61px 3개 | 28px 137개 · 32px 244개 · 34px 4개 · 38px 2개 · 61px 3개 |
| 규칙에서 벗어난 것 | 384 | 9 (아래 "남긴 것", 모두 의도) |
| 한 줄인데 높이가 다른 쌍 | 6 | 0 |

## 전: 한 줄인데 높이가 다른 쌍

| 화면 | 한쪽 | 다른 쪽 |
| --- | --- | --- |
| tasks@d | button scene-icon-button.scene-icon-button--secondary "이전 달" 32 | button scene-button.scene-button--secondary "오늘" 35 |
| tasks@d | button scene-button.scene-button--secondary "오늘" 35 | button scene-icon-button.scene-icon-button--secondary "다음 달" 32 |
| tasks@m | button scene-icon-button.scene-icon-button--secondary "이전 달" 32 | button scene-button.scene-button--secondary "오늘" 35 |
| tasks@m | button scene-button.scene-button--secondary "오늘" 35 | button scene-icon-button.scene-icon-button--secondary "다음 달" 32 |
| groups@m | input event-groups__input "예: 김하늘, 94" 40 | select scene-select__trigger.event-groups__select "미배정" 44 |
| rooms@m | input event-groups__input "예: 김하늘, 94" 40 | select scene-select__trigger.event-groups__select "미배정" 44 |

## 전: 규칙에서 벗어난 것

| 종류 | 클래스 | 벗어난 값 | 개수 | 화면 |
| --- | --- | --- | --- | --- |
| button | `scene-button.scene-button--secondary` | h35 | 68 | groups@d, groups@m, org-plan@d, org-plan@m, setup@d … |
| button | `scene-button.scene-button--primary` | h43 | 67 | apply@d, event-new@d, event-new@m, event-settings@d, event-settings@m … |
| input | `participant-gate__input` | h50 r12 | 40 | apply@d, apply@m, participant-new@d, participant-new@m, setup@d … |
| button | `scene-button.scene-button--secondary` | h43 | 34 | event-new@d, event-new@m, login@d, login@m, notice-new@d … |
| button | `scene-button.scene-button--danger-outline` | h35 | 16 | setup@d, setup@m |
| select | `scene-select__trigger.event-groups__select` | h40 | 12 | groups@d, rooms@d |
| chip | `event-history__filter` | h32 | 12 | history@d, history@m |
| select | `scene-select__trigger.event-groups__select` | h44 | 12 | groups@m, rooms@m |
| chip | `scene-chips__chip` | h32 | 10 | notice-new@d, notice-new@m |
| input | `event-schedule__input` | h48 | 8 | schedule-item@d, schedule-item@m |
| input | `space-profile__control` | h43 r4 | 8 | org@d, org@m |
| button | `scene-button.scene-button--primary` | h48 | 7 | apply@m, notice-new@d, notice-new@m, schedule-item@d, schedule-item@m … |
| button | `scene-button.scene-button-link` | h43 | 6 | events@d, events@m, notices@d, notices@m, participants@d … |
| select | `scene-select__trigger.participant-gate__input` | h50 r12 | 6 | apply@d, apply@m, participant-new@d, participant-new@m, setup@d … |
| input | `participant-gate__input.participant-gate__number` | h50 r12 | 6 | apply@d, apply@m, participant-new@d, participant-new@m, setup@d … |
| button | `scene-button.scene-button--danger-outline` | h43 | 6 | event-settings@d, event-settings@m, org@d, org@m, schedule-item@d … |
| chip | `notices__filter` | h32 | 6 | notices@d, notices@m |
| button | `scene-icon-button.scene-icon-button--secondary` | h32 | 4 | tasks@d, tasks@m |
| input | `task-schedule__chip.task-schedule__date` | h40 | 4 | task-detail@d, task-detail@m |
| input | `sheet-bar` | h34 r0 | 4 | participants@d, participants@m |
| select | `scene-select__trigger.event-schedule__input` | h48 | 4 | schedule-item@d, schedule-item@m |
| button | `scene-button.scene-button--secondary` | h48 | 4 | notice-new@d, notice-new@m, schedule-item@d, schedule-item@m |
| button | `scene-icon-button.scene-icon-button--with-text` | h32 | 4 | groups@d, groups@m, rooms@d, rooms@m |
| input | `event-groups__input` | h40 | 4 | groups@d, groups@m, rooms@d, rooms@m |
| button | `scene-button.scene-button--primary` | h35 | 4 | org-members@d, org-members@m, org-plan@d, org-plan@m |
| chip | `event-field__filter` | h40 | 4 | field@m |
| button | `public-login__google` | h52 | 2 | login@d, login@m |
| input | `task-detail__title` | h38 | 2 | task-detail@d, task-detail@m |
| input | `roster__search` | h40 | 2 | participants@d, participants@m |
| chip | `roster__chip` | h36 | 2 | participants@d, participants@m |
| select | `scene-select__trigger` | h40 r6 | 2 | participants@d, participants@m |
| button | `event-groups__side-arrow.event-groups__side-arrow--next` | h40 | 2 | groups@d, groups@m |
| input | `event-field__search-input` | h52 r10 | 2 | field@d, field@m |
| button | `event-field__scan-open` | h52 | 2 | field@d, field@m |
| input | `(클래스 없음)` | h44 | 2 | notice-new@d, notice-new@m |
| button | `event-schedule__day` | h61 r10 | 2 | schedule@m |
| select | `scene-select__trigger.task-detail__control` | h40 | 1 | task-detail@d |
| button | `task-month__add` | h32 | 1 | tasks@m |
| select | `scene-select__trigger.task-detail__control` | h44 | 1 | task-detail@m |
| button | `event-schedule__day.event-schedule__day--current` | h61 r10 | 1 | schedule@m |

## 후: 남긴 것

| 종류 | 클래스 | 벗어난 값 | 개수 | 화면 |
| --- | --- | --- | --- | --- |
| input | `sheet-bar` | h34 r0 | 4 | participants@d, participants@m |
| input | `task-detail__title` | h38 | 2 | task-detail@d, task-detail@m |
| button | `event-schedule__day` | h61 r10 | 2 | schedule@m |
| button | `event-schedule__day.event-schedule__day--current` | h61 r10 | 1 | schedule@m |

남긴 이유:
- `task-detail__title`(업무 제목, 38): 제목 글씨로 보이다가 누르면 고치는 인라인 편집 칸이다. 테두리는 hover·포커스 때만 보인다.
- `sheet-bar`(칸 주소·수식 입력줄, 34·모서리 없음): 시트 안의 인라인 편집 줄이다.
- `event-schedule__day`(일정표 390의 날짜 카드, 61·둥글기 10): 날짜와 개수가 두 줄로 들어가는 카드형 선택이라 규칙 대상이 아니다.
