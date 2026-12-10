SCENE 수동 테스트 체크리스트의 아래 묶음를 로컬에서 직접 눌러 보고 결과를 남겨 줘. 코드는 고치지 않는다(테스트만).

## 입력
- 브랜치 `claude/gifted-einstein-d4s2g3`의 `docs/test_results/checklist-2026-12-10/input/<묶음>.csv` (`git fetch origin claude/gifted-einstein-d4s2g3 && git show FETCH_HEAD:docs/test_results/checklist-2026-12-10/input/<묶음>.csv`). 열: sheet_row, 번호, 구역, 화면, 주소, 기기, 확인할 내용, 기대 결과, 비고, 결과…  기준은 main(80ec28c 이후 최신 main)이다. main에서 작업 브랜치를 만들어 그 위에서 돌린다.
- 준비물 설명은 같은 폴더 README.md와, 비고 칸을 따른다.

## 돌리는 법
- e2e/README.md "로컬에서 돌리기" 그대로: `docker compose -f backend/compose.yaml up -d --wait`, 백엔드 `local` 프로필 jar, 프런트 `pnpm build` 후 `vite preview`. 운영자 로그인은 개발 로그인(DevLoginController, 시드의 Local owner/manager/staff). 카카오는 local 프로필에서 키가 비어 있으면 가짜 카카오 화면(회원번호 직접 입력)이 나온다(docs/devops/kakao-login.md).
- Playwright(사전 설치됨, `require('playwright')`)로 PC 1440px, 휴대폰 390px을 띄워 실제로 누른다. 시험 데이터(행사, 참가자, 조, 숙소 등)는 화면이나 운영자 API로 직접 만든다. 시각 조건(신청 기간 등)은 기다리거나 DB/설정으로 맞춘다.

## 판정 규칙
- 기대 결과와 같으면 `통과`, 다르면 `수정 필요`(수정할 내용에 무엇이 달랐는지와 바라는 모습, 중요도 낮음/보통/높음).
- 화면·기능이 사라져 확인 대상이 아니면 `해당 없음`.
- 실제 휴대폰, 운영 서버, 실제 Google/카카오, 메일 수신, 웹 푸시, 실제 결제, AI 키, 비행기 모드처럼 로컬에서 정말로 확인할 수 없는 줄은 결과를 비우고 비고에 이유("실기기·운영 서버에서만 확인 가능" 등)를 적는다. 로컬에서 일부라도 확인했으면 그 범위를 비고에 적는다.
- "-기타" 줄: 항목에 없는데 눈에 띈 문제가 있으면 수정 필요로 적는다(여러 건이면 줄을 더하고 sheet_row는 비운다). 없으면 비운다.
- 비고 덧붙임은 끝에 "(Claude 로컬 에뮬 12-10)"을 붙인다.
- 추측으로 통과를 적지 않는다. 실제로 눌러 본 줄만 판정한다.

## 결과
- `docs/test_results/checklist-2026-12-10/results/<묶음>.csv` (UTF-8, 열: sheet_row, 번호, 결과, 수정할 내용, 중요도, 비고 덧붙임; 입력의 모든 줄을 같은 순서로).
- 수정 필요 줄의 캡처는 `docs/test_results/checklist-2026-12-10/captures/<묶음>/<번호>.png` (deviceScaleFactor 1, 꼭 필요한 것만).
- 브랜치 `claude/checklist-<묶음 소문자>-20261210`에 커밋해 푸시한다. PR은 만들지 않는다. GitHub 이슈도 만들지 않는다(조정 세션이 모아서 정리한다). Google 시트는 건드리지 않는다.
- 끝나면 마지막 메시지에 통과/수정 필요/보류/해당 없음/빈칸 개수와 수정 필요 요약을 적는다.
