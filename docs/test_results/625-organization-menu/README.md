# #625 조직 메뉴 하나에서 조직 정보·멤버·설정을 본다 — 캡처

- 2026-12-04, mock 서버(`VITE_API_MOCK=1`)에서 `node capture.mjs <before|after> <앱 주소> <before|after>`로 찍었다. deviceScaleFactor 2.
- `before/`: 변경 전 main (`/settings`, `/members`). `after/`: 이 브랜치 (`/organization`, `/organization/members`).
- `*-member.png`: 대표 관리자가 아닌 멤버(Local member)로 본 정보 탭. 역할 이름은 `spaceRoleLabel`을 따르므로 #611 병합 뒤 "대표 관리자 / 멤버"로 바뀐다.
- 저장된 프로토타입 연결이나 실제 서버 검증이 아니라 mock 화면 캡처다.
