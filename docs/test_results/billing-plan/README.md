# 조직 › 플랜·결제 확인 기록 (#889, #893, #894)

- 검증 종류: 저장된 프로토타입(MSW 목업, `VITE_API_MOCK=1`)에서 실제 화면을 열어 캡처. 실제 서버 클릭 확인은 아니다.
- 서버: `SpacePlanHttpIT`·`SpacePlanLimitHttpIT`(Testcontainers Postgres) 통과, `./gradlew check` 전체 856개 통과.
- 스크립트: [shots.cjs](shots.cjs) — `NODE_PATH=<playwright 위치> node shots.cjs`, 1440·390, deviceScaleFactor 2
- 콘솔 오류: 3번에서 일부러 돌려준 `409 PLAN_LIMIT_REACHED` 두 줄뿐이다.
- 한도는 배포 기본값에서 꺼져 있다(`SCENE_PLANS_ENFORCELIMITS=false`). 3번은 목업이 409를 돌려주게 해서 본 화면이다.

| # | 화면 | 캡처 |
|---|---|---|
| 1 | 플랜·결제 탭 전체 (OWNER) | `1-plan-tab-*.png` |
| 2 | 연 결제 + 「스탠다드로 바꾸기」 → 결제 준비 중 안내 | `2-compare-yearly-*.png` |
| 3 | 행사 만들기에서 한도에 걸렸을 때 안내 창 | `3-limit-dialog-*.png` |

Figma 시안: `RreFdEVMiwgHrV7teaCEOm` › `99. SCRATCH` › 결제 플랜 시안 (#889) `2503:86255`.
시안과 다른 점: 결제가 없어서 결제 수단·청구 내역은 빈 상태로 두고, 현재 플랜 카드의 「플랜 바꾸기」는 같은 화면 아래 플랜 비교와 겹쳐서 넣지 않았다. 한도가 꺼진 동안 진행 중인 행사는 「n / 한도」 대신 「n개」로 보인다.
