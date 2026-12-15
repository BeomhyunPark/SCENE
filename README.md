<p align="center">
  <img src="docs/assets/scene-banner.png" alt="SCENE — 교회 행사 준비·운영 앱" width="100%" />
</p>

<p align="center">
  <strong>행사에 필요한 정보는 한곳에. 사람에게 집중할 시간은 더 많이.</strong>
</p>

<p align="center">
  <a href="docs/product/PRODUCT_DEFINITION.md">제품 정의</a> &nbsp;·&nbsp;
  <a href="https://www.figma.com/design/RreFdEVMiwgHrV7teaCEOm/?node-id=4-2">디자인</a> &nbsp;·&nbsp;
  <a href="docs/README.md">문서</a> &nbsp;·&nbsp;
  <a href="https://github.com/users/BeomhyunPark/projects/5/views/1">진행 보드</a>
</p>

---

SCENE은 교회와 기독교 단체가 여는, 시작과 끝이 있는 행사를 준비하고 운영하는 웹 앱입니다.
수련회, 캠프, 성경학교, 비전트립, 단기선교, 아웃리치, 워크숍처럼 행사마다 필요한 것이 다르기 때문에, 작게 시작해서 필요한 기능만 더해 씁니다.

## 기본으로 있는 것

모든 행사는 여섯 메뉴로 시작합니다.

| 메뉴 | 하는 일 |
| :--- | :--- |
| 홈 | 다음에 할 일, 날짜 붙은 준비 일정 |
| 참가 | 신청서, 참가자 명단 |
| 공지 | 대상 그룹을 골라 공지, 웹 푸시 알림 |
| 일정표 | 행사 일정, 행사 현지 시간대 |
| 운영자 | 함께 준비하는 사람과 역할 |
| 설정 | 행사 정보, 종료·보관·복제 |

## 필요하면 더하는 기능

`기능 더하기`에서 켜고 끕니다. 꺼도 데이터는 남습니다. 행사 유형을 고르면 어울리는 묶음을 추천하지만 미리 켜 두지는 않습니다.

- 준비 업무
- 조 편성
- 숙소
- 식수
- 차량·항공편 배정
- 현장 체크인 (QR, 가족 QR, 떠남·귀가 인계 기록)
- 회비와 입금 확인
- 설문·회고

## 참가자 쪽

- 링크나 코드로 신청, 보호자 한 명이 형제자매를 함께 신청
- 성경학교·해외 행사용 질문 묶음
- 카카오로 다시 들어오기, 휴대폰 홈 화면에 추가
- 참가자 홈에서 내 조·숙소·차량·일정·공지·회비 확인

## AI 도움

공지 다듬기, 준비 업무 추천, 조 자동 편성, 일정표 붙여넣기·사진 읽기, 회고 초안.

## 구성

| 위치 | 내용 |
| :--- | :--- |
| [`frontend/`](frontend/) | React 19, TypeScript, Vite, TanStack Query, Tailwind. PWA, 라이트·다크 모드 |
| [`backend/`](backend/) | Java 25, Spring Boot 4, MyBatis, PostgreSQL, Flyway |
| [`e2e/`](e2e/) | Playwright 브라우저 흐름 |
| [`docs/`](docs/) | 제품 결정, 설계, 운영 문서 |

## 로컬에서 띄우기

화면만 볼 때는 목업 데이터로 띄웁니다.

```bash
cd frontend
pnpm install
VITE_API_MOCK=1 pnpm dev
```

백엔드까지 띄울 때는 [backend/README.md](backend/README.md)를 따릅니다.

```bash
cd backend
docker compose up -d --wait
./gradlew bootRun --args='--spring.profiles.active=local'
```

푸시 전에는 CI와 같은 검사를 돌립니다.

```bash
scripts/verify.sh
```

작업 규칙은 [AGENTS.md](AGENTS.md)와 [docs/project-management.md](docs/project-management.md)에 있습니다.
