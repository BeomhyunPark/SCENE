# Private 저장소와 직접 돌리는 CI

- 상태: **준비됨, 아직 켜지 않음 (2026-12-26, 사용자 결정)**.
- 이유: 저장소를 Private으로 바꾸면 GitHub가 빌려주는 CI 시간은 한 달 약 2,000분까지만 무료다(무료 요금제). 12월 실행 95번을 재 보니 평균 6.5분, 한 달 약 13,500분을 쓰는 속도라 초과분이 약 $70다. 온기 때문에 켜 두는 Surface가 CI를 대신 돌린다. 앱은 AWS에서만 돈다.
- 구성: [`deploy/ci-runner/`](../../deploy/ci-runner/). 컨테이너 하나가 검사 자리 하나이고, 안에 자기 Docker·파일·포트가 따로 있어 Surface의 다른 앱과 부딪히지 않는다. 다른 앱이 바쁘면 CPU를 양보한다.
- 어디서 돌지는 저장소 변수 `SCENE_CI_RUNNER`로 정한다. `scene-ci`면 Surface, 변수가 없으면 GitHub다. 가동 확인(`uptime.yml`)은 집 밖에서 봐야 하므로 늘 GitHub에서 돈다.

## 1. 지켜야 할 것

1. **저장소가 Public인 동안에는 등록하지 않는다.** 누구나 올린 PR의 코드가 Surface에서 실행될 수 있다. `setup.sh`는 Public이면 멈춘다.
2. **다시 Public으로 바꾸기 전에** 변수를 지우고 `setup.sh --remove`를 먼저 한다.
3. 컨테이너는 실수를 막는 칸막이지 완전한 벽이 아니다. Docker를 쓰느라 `privileged`로 돈다. 운영 서버에는 설치하지 않고, Surface에 운영 서버 접속 열쇠를 남기지 않는다.

## 2. 바꾸는 순서

1. **AWS와 Surface에서** 최신 스크립트를 받는다: `cd ~/scene && git pull --ff-only`. Private이 된 뒤에는 로그인 없이 받을 수 없다.
2. **AWS에서** 읽기 전용 토큰을 넣는다. [Fine-grained 토큰](https://github.com/settings/personal-access-tokens/new)을 Repository access "Only select repositories"에서 SCENE만, 권한은 Contents와 Actions를 Read-only로 만든다. 만료일에 배포가 멈추므로 수련회 뒤로 잡는다.

```bash
read -rsp 'token: ' T && echo "$T" | gh auth login --with-token; unset T
gh auth setup-git
```

3. GitHub Settings > General > Danger Zone에서 Private으로 바꾼다.
4. **AWS에서** `git -C ~/scene fetch && gh api 'repos/BeomhyunPark/SCENE/actions/runs?per_page=1' -q .total_count`가 숫자를 내는지 본다.
5. Settings > Actions > Runners > New self-hosted runner(Linux)에서 `--token` 뒤의 값을 복사하고(1시간만 유효) **Surface에서** `~/scene/deploy/ci-runner/setup.sh`를 실행해 붙여넣는다.
6. Settings > Secrets and variables > Actions > Variables에 `SCENE_CI_RUNNER` = `scene-ci`를 만든다. PR 하나로 모든 검사가 도는지, 얼마나 걸리는지 본다.

## 3. 평소

- 상태: `~/scene/deploy/ci-runner/setup.sh --status`
- **Surface가 꺼지면** 검사와 새 배포가 기다린다. 앱은 멈추지 않는다. 급하면 변수를 지우고 검사를 다시 돌린다(GitHub의 무료 시간을 쓴다).
- 수련회 주(2027-02-22~27)에는 변수를 지워 GitHub에서 돌린다. 집의 기기 때문에 급한 수정이 막히지 않게 한다.
- 무료 요금제의 Private 저장소는 "검사를 통과해야 병합" 규칙이 걸리지 않는다. 병합 전에 `ci-ok`를 직접 본다. 운영 서버는 병합된 커밋의 CI가 성공해야만 배포한다.
- 테스트 보고서는 실패했을 때만 올리고 3일 뒤 지운다. Private은 무료 저장 공간이 500 MB다.
