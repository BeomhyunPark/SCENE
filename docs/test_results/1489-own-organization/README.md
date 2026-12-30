# 다른 조직의 멤버도 내 조직 만들기 (#1489, DEC-172) 검증 기록

| 구분 | 확인한 것 |
| --- | --- |
| 서버 | `SpaceCreateHttpIT`: 다른 조직의 `MEMBER`·`ADMIN`은 하나 만들고 전 소속은 그대로다. `OWNER`는 `409 CONFLICT`. 동시에 여러 번 보내도 하나만 생긴다 |
| 화면 테스트 | `OrganizationCreate.test.tsx`: 계정 메뉴에서 등록하면 새 조직으로 바뀌고, 그 뒤에는 "새 교회·단체 등록"이 보이지 않는다 |
| 실제 클릭 | `shots.mjs`: PC·휴대폰에서 메뉴 → 등록 → 새 조직(Vite, `VITE_API_MOCK=1`). 실제 서버와 이어서는 눌러 보지 않았다 |
