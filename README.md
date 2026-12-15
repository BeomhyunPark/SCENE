<p align="center">
  <img src="docs/assets/scene-banner.png" alt="SCENE" width="100%" />
</p>

<h3 align="center">교회 행사, 준비부터 마지막 날까지 한곳에서.</h3>

<p align="center">
  수련회, 성경학교, 비전트립, 캠프, 아웃리치.<br />
  시작과 끝이 있는 교회·기독교 단체 행사를 준비하고 운영하는 앱입니다.
</p>

<p align="center">
  <a href="docs/product/PRODUCT_DEFINITION.md">제품 정의</a> &nbsp;·&nbsp;
  <a href="https://www.figma.com/design/RreFdEVMiwgHrV7teaCEOm/?node-id=4-2">디자인</a> &nbsp;·&nbsp;
  <a href="docs/README.md">문서</a>
</p>

<p align="center">
  <img src="docs/assets/readme/landing.jpg" alt="SCENE 첫 화면" width="100%" />
</p>

---

## 왜 만들었나

행사 하나를 준비하면 정보가 흩어집니다.
신청 명단은 스프레드시트에, 바뀐 공지는 단체 대화방에, 누가 어느 조이고 몇 호차를 타는지는 담당자 머릿속에.
행사 당일에는 그 정보를 다시 찾고 다시 전달하느라 정작 사람을 볼 시간이 줄어듭니다.

SCENE은 그 정보를 한곳에 모읍니다. 운영자는 한 번 정하고, 참가자는 자기 휴대폰에서 필요한 것만 봅니다.

## 작게 시작해서, 필요한 만큼

모든 행사는 홈·참가·공지·일정표·운영자·설정, 여섯 메뉴로 시작합니다.
조 편성, 숙소, 식수, 차량, 현장 체크인, 회비가 필요해지면 그때 켭니다. 행사 유형을 고르면 어울리는 기능을 추천해 줍니다.
작은 리더 모임은 가볍게, 3일짜리 수련회는 빠짐없이 쓸 수 있습니다.

<p align="center">
  <img src="docs/assets/readme/features.jpg" alt="기능 더하기" width="100%" />
</p>

## 행사가 흘러가는 순서대로

**준비할 때**
행사 날짜에 맞춘 준비 일정이 날짜와 함께 잡히고, 운영진끼리 업무를 나눠 챙깁니다.
신청서는 행사 유형에 맞는 질문 묶음으로 금방 만들고, 링크 하나로 받습니다.

**신청 받을 때**
참가자는 앱 설치 없이 카카오로 신청합니다. 보호자 한 명이 형제자매를 함께 신청할 수 있습니다.
들어온 신청은 명단으로 바로 쌓이고, 조와 숙소와 차량·항공편을 끌어다 놓듯 배정합니다. 조 편성은 AI에게 맡길 수도 있습니다.

<p align="center">
  <img src="docs/assets/readme/groups.jpg" alt="조 편성" width="100%" />
</p>

**행사 당일**
참가자는 자기 휴대폰에서 내 조, 내 방, 내 차량·항공편, 지금 일정과 새 공지를 봅니다.
접수처에서는 QR로 도착을 확인하고, 아이들 행사라면 누가 데려갔는지까지 남깁니다. 가족은 QR 하나로 한 번에 체크인합니다.
바뀐 내용은 공지를 보낼 그룹만 골라 휴대폰 알림으로 전합니다.

<p align="center">
  <img src="docs/assets/readme/phone-apply.jpg" alt="참가 신청" width="300" />
  &nbsp;&nbsp;
  <img src="docs/assets/readme/phone-home.jpg" alt="참가자 홈" width="300" />
</p>

**끝난 뒤**
설문과 회고를 남겨 두면 다음 행사 때 다시 꺼내 봅니다. 행사를 복제해 다음 해에 그대로 이어 갈 수도 있습니다.

## 이런 것도 됩니다

- 해외 행사는 현지 시간대로 일정을 보여 줍니다.
- 회비와 입금 여부를 운영자와 참가자가 같이 확인합니다.
- 공지 다듬기, 준비 업무 추천, 일정표 사진 읽기, 회고 초안을 AI가 돕습니다.
- 라이트·다크 모드, 휴대폰 홈 화면에 추가해서 앱처럼 쓸 수 있습니다.

<sub>화면 캡처는 모두 목업 데이터입니다.</sub>

---

## 개발

| 위치 | 내용 |
| :--- | :--- |
| [`frontend/`](frontend/) | React, TypeScript, Vite, PWA |
| [`backend/`](backend/) | Java, Spring Boot, MyBatis, PostgreSQL |
| [`e2e/`](e2e/) | Playwright 브라우저 흐름 |
| [`docs/`](docs/) | 제품 결정, 설계 문서 |

화면만 볼 때는 목업 데이터로 띄웁니다.

```bash
cd frontend && pnpm install && VITE_API_MOCK=1 pnpm dev
```

서버까지 띄우는 방법은 [backend/README.md](backend/README.md), 작업 규칙은 [AGENTS.md](AGENTS.md)에 있습니다.
