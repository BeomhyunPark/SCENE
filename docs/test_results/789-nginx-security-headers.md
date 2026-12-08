# #789 nginx 보안 헤더 전후 응답 (로컬 nginx)

검증 환경: `nginx:1.29-alpine`(frontend Dockerfile과 같은 이미지)에 `pnpm build` 결과(`dist/`)와 `frontend/nginx.conf`를 올리고 `curl -D -`로 확인했다. 컨테이너 안 Docker 빌드에서 corepack이 pnpm을 받지 못해, 빌드만 호스트에서 하고 nginx 단계(Dockerfile의 두 번째 FROM)는 같은 내용으로 따로 구성했다. `backend`는 `127.0.0.1`로 연결해 두어 `/api/`·`/actuator/health`·`/oauth2/`는 502가 나오며, 이 위치들은 헤더 설정이 어떻게 붙는지만 본다. **운영 서버(Cloudflare Tunnel 뒤)는 확인하지 않았다.**

범례: ✅ 있음 / ❌ 없음. 세 보안 헤더 = `X-Content-Type-Options: nosniff`(N), `Referrer-Policy: strict-origin-when-cross-origin`(R), `X-Frame-Options: DENY`(F).

| 위치 | 상태 | 수정 전 N / R / F | 수정 후 N / R / F | Cache-Control (전 = 후) |
| --- | --- | --- | --- | --- |
| `/` | 200 | ❌ / ❌ / ❌ | ✅ / ✅ / ✅ | `no-cache` |
| `/operator/events` (SPA 경로) | 200 | ❌ / ❌ / ❌ | ✅ / ✅ / ✅ | `no-cache` |
| `/assets/<파일>` | 200 | ❌ / ❌ / ❌ | ✅ / ✅ / ✅ | `max-age=31536000`, `public, immutable` |
| `/sw.js` | 200 | ✅ / ❌ / ❌ | ✅ / ✅ / ✅ | `no-store, max-age=0` |
| `/manifest.webmanifest` | 200 | ✅ / ❌ / ❌ | ✅ / ✅ / ✅ | `no-cache` |
| `/icons/apple-touch-icon.png` | 200 | ✅ / ❌ / ❌ | ✅ / ✅ / ✅ | `no-cache` |
| `/icons/missing.png` | 404 | ✅ / ❌ / ❌ | ✅ / ✅ / ✅ | `no-cache` |
| `/favicon.ico` | 200 | ✅ / ❌ / ❌ | ✅ / ✅ / ✅ | `no-cache` |
| `/api/…` (프록시) | 502* | ✅ / ✅ / ✅ | ✅ / ✅ / ✅ (변경 없음) | 없음 |
| `/actuator/health` (프록시) | 502* | ❌ / ❌ / ❌ | ❌ / ❌ / ❌ (변경 없음) | `no-store` |
| `/oauth2/…` (프록시) | 502* | ✅ / ✅ / ✅ | ✅ / ✅ / ✅ (변경 없음) | 없음 |

\* 이 환경에는 백엔드가 없어 502다. 위 세 줄의 헤더는 nginx가 붙인 것만 보인다.

Content-Type, 상태 코드(없는 아이콘 404 포함), `Expires`는 전후 동일했다.

## 프록시 위치를 건드리지 않은 이유

백엔드(Spring Security)는 기본으로 `X-Content-Type-Options`와 `X-Frame-Options`를 붙이는 설정이다(backend에 별도 헤더 설정 없음, 코드 읽기). `/api/`·`/oauth2/`는 이미 nginx가 서버 수준 헤더를 붙이고 있어 백엔드 응답에서는 같은 헤더가 두 번 나올 수 있다. 이는 이 이슈 범위 밖이고 백엔드 응답으로 확인하지 못해, 위치를 고치지 않고 PR 본문에 적었다. `/actuator/health`는 `Cache-Control: no-store`만 붙는 기존 동작을 유지했다.

## 자동 검사

`frontend/src/nginxConf.test.ts`(vitest, 기존 CI frontend 작업에서 실행)가 `nginx.conf`에서 `add_header`가 있고 `proxy_pass`가 없는 location마다 세 헤더가 함께 있는지 확인한다.

- 수정 전 `nginx.conf`: 8개 중 6개 실패(`/assets/`, `/sw.js`, manifest, `/icons/`, favicon, `/`)
- 수정 후: 8개 모두 통과, 전체 `pnpm test` 145개 파일 1109개 통과, `pnpm lint` 통과
- `nginx -t` (`nginx:1.29-alpine`): `syntax is ok` / `test is successful`
