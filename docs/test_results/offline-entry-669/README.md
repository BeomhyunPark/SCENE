# 연결이 끊겨도 /e/코드에서 행사 홈 열기 (#669)

2026-12-07, 로컬 실제 클릭. `vite build` 결과물을 정적 서버로 띄우고 API는 고정 응답으로 대신했다(서버 검증 아님).
Playwright Chromium, 390×844 휴대폰 화면.

순서
1. 연결된 상태에서 `/e/K7Q2MX`를 연다 → 신청이 닫힌 행사라 `/participate/event-1` 홈으로 간다. 이때 서비스 워커가 `/participate/`와 `/e/` 두 범위에 등록된다.
2. 오프라인으로 바꾸고 새 탭에서 `/e/K7Q2MX`를 다시 연다.

| | main (수정 전) | 이 브랜치 |
|---|---|---|
| 등록된 워커 범위 | `/participate/` | `/participate/`, `/e/` |
| 오프라인에서 `/e/K7Q2MX` | `net::ERR_INTERNET_DISCONNECTED` (브라우저 오류 화면) | `/participate/event-1`로 넘어가 "연결이 끊겼어요 · 마지막 갱신" 홈 |

- `1-online-e-code.png`: 1단계, 연결된 상태의 홈
- `2-offline-e-code.png`: 2단계, 오프라인에서 /e/코드로 연 저장된 홈

수정 전 화면은 헤드리스 Chromium이 오류 페이지를 빈 화면으로 그려서 캡처 대신 위 오류 문구로 남긴다.
