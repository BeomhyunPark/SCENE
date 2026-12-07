# #778 홈 화면 아이콘 — 로컬 확인 기록 (2026-12-07)

기준: `fix/778-home-icon`, `pnpm build` 결과(`dist/`)를 `vite preview`(포트 4173)로 띄워 Chromium(Playwright)으로 확인했다. 스크립트는 `check.js`, 원본 출력은 `chromium-check.json`.

## Chromium (`/participate/`, `/e/K7Q2MX`, `/login`)

| 화면 | 파비콘 link | apple-touch-icon | manifest link | `Page.getAppManifest` 오류 | `Page.getInstallabilityErrors` |
| --- | --- | --- | --- | --- | --- |
| `/participate/` | 192·512 | 있음 | 있음 (이름 SCENE) | 없음 | 없음 |
| `/e/K7Q2MX` | 192·512 | 있음 | 없음 (의도: B6 #549) | 없음(manifest 없음) | 없음 |
| `/login` | 192·512 | 있음 | 없음 (의도) | 없음(manifest 없음) | 없음 |

세 화면 모두 아이콘 link 세 개가 가리키는 파일이 `200 image/png`로 응답한다. `/participate/`의 link는 정적 3개 + 스크립트로 붙는 manifest 1개이고 `apple-touch-icon`은 중복되지 않는다.

## nginx 응답 (`frontend/nginx.conf`, `nginx-curl.txt`)

Docker 데몬이 없어 frontend Dockerfile의 `nginx:1.29-alpine` 이미지는 띄우지 못했다. 대신 같은 `nginx.conf`(루트·포트만 바꿈)를 Ubuntu nginx 1.24로 띄워 `dist/`를 서빙하고 `curl -I`로 확인했다. 이미지 버전 차이는 확인하지 못했다.

- 수정 전: 아이콘 3종·manifest는 정상(`image/png`, `application/manifest+json`). 그러나 **없는 `/icons/*`와 `/favicon.ico`가 `index.html`(text/html, 200)로 떨어졌다.**
- 수정 후: `/icons/`와 `/favicon.ico`는 파일이 없으면 404. 아이콘은 `Cache-Control: no-cache`(교체 시 다음 방문에 반영).
- Cloudflare Tunnel 쪽(엣지 캐시 규칙)은 이 저장소에서 볼 수 없어 확인하지 못했다.

## 확인하지 못한 것

- 안드로이드 크롬·아이폰 사파리/크롬의 "홈 화면에 추가" 결과. 에뮬레이션으로는 볼 수 없다. 실기기 확인 필요, 이미 추가한 아이콘은 지우고 다시 추가해야 바뀐다.
