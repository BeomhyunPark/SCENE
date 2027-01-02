# Church Event Operations Platform — Product Decisions

> **2026-09-30 baseline:** DEC-001~027의 기존 본문·Status 보존. 최초 정리 당시에는 새 DEC를 만들지 않았고, 이후 검토에서 DEC-028~059를 추가했다. 2026-10-01 #11·#12 기술 계약으로 DEC-060~061을, 2026-10-02 #31 업무·체크리스트 저장 계약으로 DEC-062를, #30 행사 lifecycle command 계약으로 DEC-063을, 2026-10-06 MVP 참여자 인증 결정으로 DEC-064를, 같은 날 업무 오류 판정 순서·Override 사유 저장 보강으로 DEC-065를, 2026-10-15 AI 기능 포함과 첫 AI 범위(C1·C7) 결정으로 DEC-066을, 2026-10-21 개발용 로그인 profile gate·세션 쿠키 결정으로 DEC-067을, 2026-11-16 신청서 질문 유형·조건부 표시·편집 잠금 결정으로 DEC-068을, 같은 날 운영자 Google 로그인·초대 기반 가입·첫 관리자 지정 결정으로 DEC-069를, 신청서 설정·자동 질문·기본항목(이름·전화·또래) 결정으로 DEC-070을, 2026-11-17 체크인·조 편성·신청 집계·부분 참석·운영 메모 결정으로 DEC-071~075를, 2026-11-18 조직 역할·조직 초대 결정으로 DEC-076을, 2026-11-19 행사 생성 권한(조직 OWNER·ADMIN만) 결정으로 DEC-077을, 같은 날 역할 기본 권한 표와 운영자별 권한 화면 결정으로 DEC-079를, 참가자 홈·일정표·공지·조장조원 결정으로 DEC-080~083을 추가했다, 같은 날 참가자 이름·전화번호·숫자 6자리 들어오기와 신청 revision 결정으로 DEC-078을. 최신 요청의 제품명 SCENE 및 Technical Design / implementation 전 상태가 현재 기준이다. DEC-024/027의 단계와 §17 Product Name OPEN은 이전 이력이며 기술 기준은 [Architecture](../architecture/architecture-v0.1.md)를 따른다. 공식 Decision Log 정합화는 검토 필요.
>
> DEC-027은 단계 설명에 한해 DEC-024를 대체한다고 기록하지만 DEC-024의 원래 CONFIRMED 표기는 보존한다. Evidence Type의 HYPOTHESIS 용어 충돌도 [검토 기록](../architecture/architecture-v0.1.md)에 남긴다.
> [Product Definition](PRODUCT_DEFINITION.md) · [Research](RESEARCH.md)

> **2026-09-30 후속 검토:** [이슈 #3 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/3#issuecomment-5902388629)에 근거한 접근·권한 방향을 DEC-028~030에 추가했다. [추가 답변](https://github.com/BeomhyunPark/SCENE/issues/3#issuecomment-5902501911)의 전체 조회 범위와 화면·서버 일치 원칙은 해당 결정과 DEC-031에 반영했다. 앞의 baseline 설명은 문서 최초 정리 당시 이력이다. 확정 정책과 후속 작업은 [권한 검토](access-policy-review.md)에 기록한다.

> 이 문서는 프로젝트에서 **실제로 확정된 제품 의사결정만 기록하는 Decision Log**다.
>
> 아이디어나 Research Hypothesis는 확정사항으로 기록하지 않는다.
>
> 새로운 대화에서 이 문서를 읽은 ChatGPT는 아래 결정을 기본 전제로 사용해야 하며, 사용자 승인 없이 임의로 변경하지 않는다.

---

# 1. Decision Status

각 Decision은 다음 상태를 사용한다.

- `CONFIRMED` — 현재 제품 원칙 또는 방향으로 확정
- `SUPERSEDED` — 이후 다른 Decision에 의해 대체됨
- `DEPRECATED` — 더 이상 적용하지 않음

`HYPOTHESIS`, `RESEARCHED`, `VALIDATED` 상태는 이 문서가 아니라 `RESEARCH.md`에서 관리한다.

---

# 2. Product Identity

## DEC-001 — Event Operations Platform

**Status:** CONFIRMED

### Decision

제품의 핵심 정체성은 **Church Event Operations Platform**이다.

특정 수련회를 위한 단발성 애플리케이션으로 만들지 않는다.

### Reason

장기적으로 다양한 교회 Event의 운영 문제를 해결하는 상용 제품을 목표로 하기 때문이다.

---

## DEC-002 — Church Management System이 아니다

**Status:** CONFIRMED

### Decision

일반적인 Church Management System을 만드는 것을 목표로 하지 않는다.

다음은 핵심 제품 범위가 아니다.

- 상시 교적관리
- 매주 셀모임 관리
- 주일 출석관리
- 목양 CRM
- 헌금관리 중심 기능

### Reason

제품의 핵심 Problem Space를 Event Operations에 집중시키기 위함이다.

---

# 3. Supported Event Direction

## DEC-003 — 특정 Event Type에 종속하지 않는다

**Status:** CONFIRMED

### Decision

제품은 특정한 수련회 Workflow에 하드코딩하지 않는다.

장기적으로 다음과 같은 Event를 고려한다.

- 수련회
- 비전트립
- 아웃리치
- 단기선교
- 성경학교
- 캠프
- 워크숍
- 기타 교회 특별 Event

### Constraint

초기 제품에서 모든 Event Type을 지원한다는 의미는 아니다.

---

## DEC-004 — 일상적인 반복 모임은 핵심 대상이 아니다

**Status:** CONFIRMED

### Decision

매주 반복되는 일반적인 모임보다 **명확한 시작과 종료가 존재하며 별도의 준비와 운영이 필요한 Event**를 중심으로 한다.

예:

- 대규모 비전트립
- 수련회
- 아웃리치
- 캠프
- 소규모 임원 MT/워크숍

---

# 4. Product Development Process

## DEC-005 — Product Discovery를 개발보다 우선한다

**Status:** CONFIRMED

### Decision

요구사항, 사용자, 문제, Workflow, Information Architecture, UX가 충분히 정의되기 전에 Backend/Frontend 구현을 시작하지 않는다.

### Forbidden Premature Work

- DB Schema 확정
- Entity 설계
- API 설계
- 구현 중심 논의
- Infrastructure 구축

### Reason

과거처럼 기능 개발을 먼저 한 뒤 제품 방향을 맞추는 방식이 아니라 실제 판매 가능한 제품을 설계하기 위함이다.

---

## DEC-006 — Product Research와 UX Design을 병렬적으로 진행할 수 있다

**Status:** CONFIRMED

### Decision

초기 화면과 User Flow를 Research 이후에만 만드는 선형 방식으로 진행하지 않는다.

다음 Loop를 허용한다.

Research  
→ UX Hypothesis  
→ Wireframe / Concept  
→ User Feedback  
→ Research  
→ Revision

### Reason

화면 자체를 Research Artifact로 활용할 수 있기 때문이다.

---

# 5. Evidence

## DEC-007 — 경험과 시장 사실을 구분한다

**Status:** CONFIRMED

### Decision

사용자의 개인적인 Event 운영 경험은 중요한 Evidence지만 시장 전체의 사실로 자동 일반화하지 않는다.

### Evidence Types

- EXPERIENCE
- INTERVIEW
- SURVEY
- OBSERVATION
- HYPOTHESIS

---

## DEC-008 — Product State를 명시한다

**Status:** CONFIRMED

### Decision

기능, 화면, 문제, 아이디어를 다음 상태로 구분한다.

- HYPOTHESIS
- RESEARCHED
- VALIDATED
- CONFIRMED
- DEFERRED
- REJECTED

ChatGPT는 사용자 승인 없이 상태를 `CONFIRMED`로 승격하지 않는다.

---

# 6. Product Architecture Direction

## DEC-009 — Platform Core + Optional Module 방향

**Status:** CONFIRMED

### Decision

제품은 장기적으로 다음 두 층을 구분한다.

### Platform Core

다양한 Event에서 공통으로 반복되는 운영 능력.

### Event-specific Capability / Module

특정 Event에서만 필요한 Workflow.

### Constraint

실제 Research 전에 기술적인 Plugin Architecture나 지나친 추상화를 만들지 않는다.

---

## DEC-010 — 범용화를 위해 무한한 Configuration을 만들지 않는다

**Status:** CONFIRMED

### Decision

"교회마다 다르다"는 이유로 초기부터 모든 것을 설정 가능하게 만들지 않는다.

Repeated Evidence가 있는 차이만 제품 구조에 반영한다.

### Principle

> Convention before Configuration.

좋은 기본값을 먼저 제공하고 실제 필요성이 확인될 때 Configuration을 늘린다.

---

# 7. User Scope

## DEC-011 — 관리자만을 위한 제품이 아니다

**Status:** CONFIRMED

### Decision

제품의 주요 가치는 준비팀과 운영진에게 집중될 가능성이 크지만 Participant Experience도 제품의 일부로 취급한다.

참가자는 권한이 제한되어 있더라도 자신의 Event 정보를 쉽게 확인할 수 있어야 한다.

예:

- 신청 정보
- 일정
- 공지
- 준비물
- 이동 정보
- 소속 팀/조
- 필요한 개인 안내

---

## DEC-012 — Buyer, Operator, Participant를 구분한다

**Status:** CONFIRMED

### Decision

제품 기획에서 다음을 동일 사용자로 취급하지 않는다.

- Buyer
- Event Owner / Leadership
- Operator
- Group Leader
- Participant

각 사용자의 Problem과 Product Value를 별도로 검토한다.

---

# 8. UX Direction

## DEC-013 — Participant는 Mobile First

**Status:** CONFIRMED

### Decision

일반 참가자의 UX는 Mobile First를 기본으로 한다.

별도의 사용법 학습 없이 사용할 수 있는 수준을 목표로 한다.

---

## DEC-014 — Operator는 Desktop + Mobile Context를 모두 고려한다

**Status:** CONFIRMED

### Decision

운영자의 업무 환경을 하나의 Device에 고정하지 않는다.

### Preparation

Desktop이 효율적인 업무가 많을 수 있다.

### Event Day

Mobile / Tablet이 핵심이 될 수 있다.

따라서 기능별 Usage Context를 분석한다.

---

## DEC-015 — 현장 UX를 독립적인 Context로 본다

**Status:** CONFIRMED

### Decision

사전 준비 화면이 잘 동작한다는 이유로 현장에서도 좋은 UX라고 판단하지 않는다.

현장에서는

- 시간 압박
- 한 손 사용
- 낮은 집중력
- 참가자 밀집
- 네트워크 문제
- 긴급 변경

등을 고려한다.

---

# 9. Information Strategy

## DEC-016 — Single Source of Truth를 핵심 방향 중 하나로 본다

**Status:** CONFIRMED

### Decision

Event 운영 핵심 정보가 개인의 기억과 여러 채팅방·문서에 분산되지 않도록 구조화하는 것을 중요한 제품 방향으로 삼는다.

### Constraint

모든 외부 문서를 제품 안에 복제하지 않는다.

외부 서비스가 더 적절하다면 Integration을 검토한다.

---

# 10. Commercial Product

## DEC-017 — 실제 유료 제품을 목표로 한다

**Status:** CONFIRMED

### Decision

이 프로젝트는 포트폴리오 데모를 최종 목표로 하지 않는다.

실제 교회 및 기독교 조직이 비용을 지불하는 상용 제품을 목표로 한다.

따라서 Product Decision에서 다음까지 고려한다.

- Buyer
- Pricing
- Packaging
- Sales
- Onboarding
- Customer Support
- Retention
- Operational Cost
- Service Reliability

---

## DEC-018 — Pricing을 아직 확정하지 않는다

**Status:** CONFIRMED

### Decision

다음과 같은 Pricing Option을 검토할 수 있으나 현재 확정하지 않는다.

- Event 기반
- Organization Subscription
- 참가자 수 기반
- Tier 기반
- Platform + Module
- Hybrid

Research와 Pilot 결과를 통해 판단한다.

---

# 11. Security / Privacy

## DEC-019 — 개인정보 보호는 Core Requirement다

**Status:** CONFIRMED

### Decision

Privacy와 Security는 개발 완료 후 추가하는 요소가 아니라 Product Design 단계부터 고려한다.

### Principles

- Data Minimization
- Least Privilege
- Server-side Authorization
- Access Logging
- Retention Policy
- Secure Export
- Sensitive Screen Protection

---

## DEC-020 — "교회니까 괜찮다"는 보안 기준을 허용하지 않는다

**Status:** CONFIRMED

### Decision

사용자들이 서로 아는 관계라는 이유로 개인정보 보호나 권한 통제를 완화하지 않는다.

---

# 12. Product Quality

## DEC-021 — 코드 동작을 Feature 완료 기준으로 사용하지 않는다

**Status:** CONFIRMED

### Decision

실제 서비스 Feature에는 필요에 따라 다음을 함께 검토한다.

- UX
- Error State
- Empty State
- Failure Scenario
- Authorization
- Privacy
- Logging
- Test
- Monitoring
- Documentation
- Operational Procedure

---

# 13. Project Standard

## DEC-022 — "대기업 수준"은 프로세스의 정교함을 의미한다

**Status:** CONFIRMED

### Decision

불필요하게 많은 문서를 만드는 것을 목표로 하지 않는다.

대신 다음을 중요하게 여긴다.

- Evidence
- Decision History
- User Research
- Alternative Comparison
- Risk
- Ownership
- Validation
- Measurement
- Operational Readiness

---

# 14. Intellectual Property

## DEC-023 — 타인의 지적재산을 침해하지 않는다

**Status:** CONFIRMED

### Decision

경쟁 서비스나 타 제품을 Research 및 Benchmark할 수 있지만

- 디자인의 직접 복제
- 소스 코드 도용
- 브랜드 자산 무단 사용
- 저작물 무단 복제

등은 제품 개발 방식으로 사용하지 않는다.

경쟁 제품에서는 **문제 해결 방식과 Product Insight**를 학습한다.

---

# 15. Current Phase

## DEC-024 — 현재는 Product Discovery 단계다

**Status:** CONFIRMED

### Decision

현재 우선순위는 구현이 아니다.

주요 작업은 다음이다.

- Product Foundation
- Problem Space
- Experience Review
- User Research
- Survey
- Interview
- Current Workflow
- Pain Point
- UX Hypothesis
- Concept Screen
- Validation

Technical Design은 충분한 Product Definition 이후 진행한다.

---

# 16. Decision Log 추가 규칙

새로운 Decision을 추가할 때 다음 형식을 사용한다.

## DEC-XXX — Decision Title

**Date:** YYYY-MM-DD  
**Status:** CONFIRMED

### Context

왜 이 결정이 필요했는가?

### Decision

무엇을 결정했는가?

### Alternatives

어떤 대안을 검토했는가?

### Reason

왜 이 선택을 했는가?

### Consequence

이 결정으로 무엇이 달라지는가?

### Evidence

어떤 Evidence가 있었는가?

---

# 17. Open Decisions

다음 항목은 아직 확정하지 않는다.

- 최초 Target Customer Segment
- 최초 Target Event Type
- MVP Scope
- Product Name
- Pricing Model
- Organization / Workspace 구조
- Event Module 구분
- Participant Account Model
- Billing Unit
- Integration Strategy
- Native App 필요 여부
- Offline 지원 수준
- ~~AI 기능 포함 여부~~ → 2026-10-15 포함으로 확정. [DEC-066](#dec-066--scene은-ai-기능을-포함하고-첫-ai-범위는-c1과-c7이다) 참고(공급자·재위탁 등 세부는 DEC-066의 OPEN. 공지 다듬기의 공급자는 DEC-099)

별도 Research와 Product Definition을 통해 결정한다.

---

# 18. Product Definition Gate v0.1 동기화

> **Gate date:** 2026-08-31  
> **Product Definition:** `PRODUCT_DEFINITION.md` v0.1
>
> 이 절은 기존 Decision을 삭제하거나 재작성하지 않고 Gate 이후 승격된 최소 결정과 현재 단계만 추가한다. `RESEARCHED`, `HYPOTHESIS`, `OPEN QUESTION`의 세부 상태는 `PRODUCT_DEFINITION.md`에서 관리하며, 이 Decision Log에 확정 Decision으로 올리지 않는다.

## DEC-025 — Not Used ≠ Incomplete

**Date:** 2026-08-31  
**Status:** CONFIRMED

### Context

Event마다 실제로 필요한 Operational Area가 다르며, 낮은 복잡도의 Event에 사용하지 않는 영역까지 Setup 또는 완료 대상으로 강제하면 불필요한 운영 부담이 생길 수 있다.

### Decision

> 사용하지 않는 운영영역은 미완료가 아니다.

특정 Capability 또는 Operational Area가 한 Event에서 필요하지 않다면, 그 미사용 상태를 Event Setup 누락이나 완료도 부족으로 취급하지 않는다.

### Alternatives

- 모든 Event에 동일한 운영영역과 완료 조건을 강제
- Event 시작 전에 필요한 모든 Module을 선택하도록 요구

### Reason

Leadership Event와 일부 Outreach의 Negative Evidence는 모든 Event에 같은 Software 구조가 필요한 것이 아님을 보여준다. Product Definition Gate v0.1에서 이 원칙을 `CONFIRMED`로 판정했다.

### Consequence

- Product completion을 사용하지 않는 Area의 활성화 여부로 판단하지 않는다.
- Event Type별 고정 Feature Set이나 사전 Module 선택을 전제하지 않는다.
- 구체적인 IA, Navigation, Workspace 생성 규칙은 이 결정으로 확정하지 않는다.

### Evidence

- Product Definition Gate v0.1
- `Problem Cluster Synthesis v0.1`의 Negative Evidence
- `13-Year Cross-event Experience Analysis v0.1`의 Leadership MT 및 일부 Outreach 사례

---

## DEC-026 — Product Definition v0.1을 현재 기준선으로 사용한다

**Date:** 2026-08-31  
**Status:** CONFIRMED

### Context

Operational Structure Research와 Product Definition Gate를 거치며 확정 원칙과 제한적으로 승격 가능한 Research 결과, 계속 열어둘 가설을 한 문서에서 구분할 필요가 생겼다.

### Decision

`PRODUCT_DEFINITION.md` v0.1을 현재 Product Definition 기준선으로 사용한다.

이 기준선은 다음 상태를 보존한다.

- `Platform Core + Optional Capability / Module`: `CONFIRMED` 방향 유지. `DEC-009`를 변경하지 않는다.
- `Minimal Event`: `RESEARCHED`. “사전 Operational Workspace 선택·구성 없이 시작 가능”만 제한적으로 포함한다.
- `Work-first Operational Deepening`: `RESEARCHED`. 실제 운영 Job이 생길 때 Context가 깊어진다는 방향만 Caveat와 함께 포함한다.
- `State separation`: `RESEARCHED`. Participant Response / Source Information과 Operational Current State를 동일시하지 않는 원칙만 Caveat와 함께 포함한다.

### Alternatives

- Gate 결과 전체를 모두 `CONFIRMED` Decision으로 승격
- 추가 Research가 끝날 때까지 Product Definition 작성을 보류
- Figma Gate만 기준으로 사용하고 문서 기준선을 만들지 않음

### Reason

현재 Evidence가 허용하는 제품 방향은 고정하되, 메커니즘과 범용성이 아직 검증되지 않은 항목의 Research State를 보존하기 위함이다.

### Consequence

- Product Definition에 포함됐다는 이유만으로 `RESEARCHED` 항목을 `CONFIRMED`로 해석하지 않는다.
- Minimal Event의 최종 Core IA, Operational Area 정의, Navigation / Workspace 생성 규칙과 공통 State Model은 계속 미정이다.
- Module이 사용자 Mental Model / IA에 그대로 노출돼야 하는지는 `OPEN QUESTION`으로 유지한다.
- `Operational Lens`와 `Change Coordination`은 `HYPOTHESIS`로 유지하며 Decision으로 승격하지 않는다.

### Evidence

- Product Definition Gate v0.1
- `RESEARCH.md`
- `Problem Cluster Synthesis v0.1`
- `Event Operational Complexity Dimensions v0.2`
- `13-Year Cross-event Experience Analysis v0.1`
- `Retreat v0.9 Product Audit — Source-backed Second Pass`

---

## DEC-027 — 현재 단계는 초기 Product Definition v0.1이다

**Date:** 2026-08-31  
**Status:** CONFIRMED

### Context

`DEC-024` 이후 Product Definition Gate v0.1을 통과하고 초기 Product Definition 문서를 만들었다. 현재 단계를 과거의 Discovery 설명에만 두거나 곧바로 Technical Design / Implementation으로 해석하지 않도록 상태를 갱신할 필요가 있다.

### Decision

현재 Phase는 **Product Discovery에서 Product Definition Gate를 통과한 뒤의 초기 Product Definition v0.1 단계**다.

이 Decision은 현재 Phase 설명에 한해 `DEC-024`를 대체한다. `DEC-024`의 Discovery 우선 원칙과 구현 선행 금지는 계속 적용한다.

### Alternatives

- Product Discovery 단계로만 계속 표시
- Product Definition Gate 통과를 Technical Design 또는 Implementation 진입으로 해석

### Reason

현재 진행 상태를 정확히 반영하면서도, 아직 해결되지 않은 Product Scope와 UX / Business 질문보다 Engineering이 앞서지 않도록 하기 위함이다.

### Consequence

- 최종 IA, Domain Model, DB Schema, API와 Architecture는 미정이다.
- MVP Scope, Pricing / Packaging과 최초 Target Segment도 미정이다.
- Technical Design 및 Implementation 단계로 진입하지 않는다.

### Evidence

- Product Definition Gate v0.1
- `PRODUCT_DEFINITION.md` v0.1

---

## DEC-028 — 조직 관리자의 행사 조회와 행사 수정 권한을 구분한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 방향

### Context

조직 관리자에게 행사 진행 상황을 보고하는 업무가 있다.

### Decision

조직 관리자는 해당 행사 운영진이 아니어도 같은 조직 행사의 전체 정보를 조회한다. 참가자 개인정보·연락처·신청 답변·개인별 정산 상세 등 행사 데이터를 일부 숨기거나 별도 조회 허용 단계로 나누지 않는다. 이 조회 권한이 행사 수정 권한을 자동으로 부여하지 않는다. 조직 관리자는 앱과 운영진을 관리하는 사용자로 본다.

### Alternatives

행사 운영진에게만 조회를 허용하는 방식과 보고용 요약만 기본 제공하고 개인별 정보·정산 상세를 별도 허용하는 방식은 채택하지 않는다. 조회와 수정은 구분한다.

### Reason

조직 관리자가 행사 진행을 직접 확인할 수 있도록 한다. 사용자는 조직 관리자가 이미 교적 관리 과정에서 정보를 알고 있어 일부 정보를 숨길 필요가 없다고 설명했다.

### Consequence

조직 역할과 행사 작업 권한을 구분한다. 사용자 사례의 직책을 시스템 역할에 자동 매핑하지 않는다. 개인별 정보·정산 상세를 포함한 행사 전체 조회 방향은 확정한다. 시스템 역할 매핑·조회 계약은 기술 검토에서 정한다.

### Evidence

[최초 답변의 첫 번째 항목](https://github.com/BeomhyunPark/SCENE/issues/3#issuecomment-5902388629), [추가 답변의 첫 번째 항목](https://github.com/BeomhyunPark/SCENE/issues/3#issuecomment-5902501911).

---

## DEC-029 — 행사 운영진의 업무 권한을 사람별로 달리 부여한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 방향

### Context

조 편성·정산 등 특정 업무 정보가 필요 없는 운영진도 있다.

### Decision

행사 운영진의 조회·작업 권한은 담당 업무에 맞게 사람별로 달리 부여할 수 있어야 한다. 운영진이라는 이유만으로 조 편성·정산 등의 모든 정보를 제공하지 않는다.

### Alternatives

모든 행사 운영진에게 같은 정보와 작업 권한을 주는 방식은 사용자 답변의 방향으로 선택되지 않았다. 구체적인 권한 설정 UI와 기술 대안은 아직 비교·확정하지 않았다. (2026-10-02 기술 방식은 아래 Consequence 보강으로 정했다. 권한 설정 UI는 미정.)

### Reason

사용자가 경험한 실제 행사 운영에서도 운영진별로 필요한 정보와 업무가 다르다.

### Consequence

기존 고정 Role → Permission Set 기준이 개별 권한 요구를 표현할 수 있는지 재검토한다. 개별 권한 저장 구조·부여자·기본값·회수 방식과 업무별 정확한 허용 집합은 OPEN이다.

- (2026-10-02 보강, 현 결정, SCENE 개발 리드 전달) Event 권한은 `event_users` role의 기본 Permission Set에 사람별 `event_user_permissions` GRANT/REVOKE를 더하고 뺀 effective 집합이다. role 기본 집합은 Java enum mapping으로 두고, 고정 Role만으로 권한이 정해진다는 기존 기준을 대체한다.
- (2026-10-02 보강) 부여·회수는 Event Owner만 한다. OWNER 권한은 override하지 않고, Owner 위임·행사 삭제 요청·개인정보 정리·권한 관리 등 OWNER 전용 권한은 다른 운영자(행사 전용 협력자 포함)에게 부여하지 않는다. role 변경과 운영자 제거 시 해당 운영자의 override는 사라진다. 서버가 모든 요청에서 effective 집합으로 판정하고 변경마다 audit을 남긴다.
- (2026-10-02 보강, 현 결정 10/2) 운영자 추가·제거·role 변경과 개인별 권한 변경은 Event Owner만 한다. 개인별 권한 조회는 Event Owner·본인·Space OWNER(조회만)만 하고 Space ADMIN은 할 수 없다. 행사 전용 협력자의 연락처 숨김(DEC-060)은 어떤 GRANT로도 풀리지 않는다. Owner 위임 수락 시 받는 사람의 override는 위임 기록에 저장 후 지우고 취소 시 되살린다. ENDED에서는 권한 변경을 허용하고 ARCHIVED에서는 줄이는 변경만 허용한다(#30 L5).
- (2026-11-19 → [DEC-079](#dec-079--역할-기본-권한은-manager가-일정공지-쓰기까지-staff는-체크인까지이고-나머지는-행사-owner가-운영-멤버-화면에서-사람별로-준다)) MANAGER·STAFF 기본 집합과 권한 설정 화면을 정했다.
- (2026-11-20 → [DEC-079 Follow-up 2026-11-20](#follow-up-2026-11-20-manager는-owner-전용-둘만-빼고-전부를-기본으로-갖는다-i2)) MANAGER는 OWNER 전용 키(`EVENT_LIFECYCLE`·`EVENT_USER_MANAGE`)만 빼고 모든 키를 기본으로 갖는다. 사람별 권한은 STAFF에게 더하거나 MANAGER에게서 빼는 예외 처리로 남는다.
- (2026-10-02 보강) 위 OPEN 중 저장 구조·부여자·회수 방식은 해소했다. MANAGER/STAFF 기본 집합은 Backend Lead가 초안을 쓰고 현이 승인한다(현 결정 10/2). 미확정, 백엔드 리드 초안 대기. 예외로 `TASK_WRITE` 기본값은 DEC-062에서 확정한다. OWNER·MANAGER 포함, STAFF 미포함. 업무별 정확한 허용 집합(Permission 키 목록 초안)도 계속 확인이 필요하다. 테이블은 Flyway V1 초기 스키마에 포함하며(SCENE Backend Lead) 상세 계약은 아키텍처 문서의 2026-10-02 절에 둔다.

### Evidence

[이슈 #3 사용자 답변의 두 번째 항목](https://github.com/BeomhyunPark/SCENE/issues/3#issuecomment-5902388629), 2026-10-02 현 결정(SCENE 개발 리드 전달, 테이블 형태는 SCENE Backend Lead와 합의).

---

## DEC-030 — 그룹 리더와 참가자의 정보 범위를 관계와 대상에 맞게 제한한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 방향

### Context

그룹 리더용 정보와 일반 참가자가 필요한 정보는 다르다.

### Decision

그룹 리더는 자기 그룹원의 전체 정보와 리더에게 공개된 정보를 본다. 연락처·신청 정보도 자기 그룹원 조회 범위에 포함한다. 일반 참가자는 자기 개인정보와 참가자용 공지·시간표를 본다. 운영진·리더용 정보를 일반 참가자에게 자동으로 제공하지 않는다.

### Alternatives

자기 그룹원의 이름·배정만 보여주고 연락처 등을 제한하는 안은 채택하지 않는다. 참가자에게 운영진·그룹 리더와 같은 범위의 정보를 자동 공개하지 않는다.

### Reason

그룹 리더가 자기 조원을 관리하는 데 필요한 전체 정보를 확인하고 일반 참가자는 자기 정보와 안내를 확인하도록 한다.

### Consequence

자기 정보·자기 그룹·공지 대상의 접근 경계를 구분한다. 자기 그룹원의 연락처·신청 정보를 포함한 전체 조회는 확정한다. 그룹 리더의 수정·Export 권한은 자동 부여하지 않으며 identity·Notice targeting 기술 방식은 별도 검토한다.

### Evidence

[최초 답변의 세 번째 항목](https://github.com/BeomhyunPark/SCENE/issues/3#issuecomment-5902388629), [추가 답변의 두 번째 항목](https://github.com/BeomhyunPark/SCENE/issues/3#issuecomment-5902501911).


---

## DEC-031 — 정보 분류를 유지하고 화면과 서버의 권한 판단을 일치시킨다

**Date:** 2026-09-30

**Status:** CONFIRMED

### Context

사용자가 정보 구분 추천안과 권한 없는 화면·서버 처리 설명을 검토했다.

### Decision

기존 PUBLIC / INTERNAL / PERSONAL / SENSITIVE / SECURITY 정보 분류를 유지하고, 실제 조회 범위는 DEC-028~030을 따른다. 조회 권한이 없는 메뉴·정보는 숨기고, 조회만 가능하면 읽기 전용, 업무 조건으로 실행 불가하면 이유와 함께 비활성화한다. 직접 URL 진입과 권한 회수 상황에도 화면과 서버가 같은 현재 권한·대상 범위를 적용한다.

### Alternatives

화면의 버튼만 숨기고 실제 데이터 요청은 허용하는 방식은 채택하지 않는다.

### Reason

사용자는 URL 등 다른 방식으로 접근할 수 있으므로 앞단과 뒷단의 권한 판단이 일치해야 한다고 답했다.

### Consequence

정보 분류만으로 승인된 조직 관리자·자기 그룹원 전체 조회를 축소하지 않는다. 기존 Permission·tenant·resource 검사를 유지한다. 조회 허용을 수정·공개·Export 허용으로 자동 확대하지 않는다.

### Evidence

[추가 답변의 세 번째 항목](https://github.com/BeomhyunPark/SCENE/issues/3#issuecomment-5902501911).


---

## DEC-032 — 조직·행사 Owner는 복수 가능하며 같은 사람이 두 역할을 맡을 수 있다

**Date:** 2026-09-30

**Status:** CONFIRMED — 현재 전제

### Context

조직과 행사 책임자가 여러 명일 수 있고 같은 사람이 조직 운영과 행사 주관을 함께 맡는다.

### Decision

조직 Owner와 행사 Owner는 각각 복수 가능하다는 전제로 진행한다. 같은 사람이 두 역할을 함께 맡을 수 있다. 사용자는 조직 Owner를 단수로 제한할지는 고민 중이지만 현재는 복수를 전제로 진행하라고 답했다.

### Alternatives

조직 Owner를 한 명으로 제한하는 안은 현 단계에서 선택하지 않았다.

### Reason

사용자가 설명한 실제 조직·행사 운영 방식에 맞춘다.

### Consequence

조직 Owner와 행사 Owner를 서로 배타적인 사용자로 모델링하지 않는다. 조직 Owner라는 이유로 모든 행사 Owner·수정 권한을 자동 부여하지 않는다. 복수 관계를 반영하되 상세 cardinality·DB 제약은 기술 설계에서 정한다.

### Evidence

[이슈 #4 첫 번째 답변](https://github.com/BeomhyunPark/SCENE/issues/4#issuecomment-5902713929).

---

## DEC-033 — Owner 위임은 수락과 인수인계 기간을 거친다

**Date:** 2026-09-30

**Status:** CONFIRMED — 업무 방향

### Context

인수인계 중 취소하는 일이 있어 위임 즉시 기존 책임자를 완전히 제거하는 방식은 적절하지 않다.

### Decision

넘기는 Owner가 시작하고 받는 사람이 수락한다. PENDING에서는 넘기는 사람이 취소하고 받는 사람은 거절한다. 수락 T0에 받는 사람이 즉시 정상 Owner가 되며 HANDOVER 14일 동안 넘기는 사람에게 해당 Owner·인수인계 권한을 유지한다. T0+14일에 넘기는 사람의 해당 권한을 종료하고 새 Owner는 유지한다. HANDOVER에서는 양쪽 모두 취소할 수 있다. COMPLETED 이후에는 취소할 수 없고 새 위임을 시작한다.

### Alternatives

수락 없이 권한을 이전하거나 위임 직후 넘기는 사람의 권한을 모두 회수하는 방식은 채택하지 않는다.

### Reason

사용자가 실제 인수인계에서 취소가 빈번하다고 설명했다.

### Consequence

수락·인수인계·취소·완료를 구분한다. 취소는 위임·인수인계 상태와 그 위임에 따른 권한·책임 이전만 복구하고 실제 행사 업무 데이터는 유지한다. 다른 조직·행사 역할과 별도 권한은 유지한다. 위임과 Membership 종료는 별도이며 인수인계 후 조직 이탈에도 남은 책임을 다시 검사한다. 기술 상세는 [검토 결과](owner-handover-review.md)에 정리한다.

### Evidence

[최초 세 번째 답변](https://github.com/BeomhyunPark/SCENE/issues/4#issuecomment-5902713929), [추가 확정의 두 번째·세 번째 항목](https://github.com/BeomhyunPark/SCENE/issues/4#issuecomment-5902838001).

---

## DEC-034 — 남은 행사 책임과 준비 업무는 수락된 인계 없이 버리지 않는다

**Date:** 2026-09-30

**Status:** CONFIRMED — 업무 방향

### Context

운영자가 탈퇴하거나 제거될 때 맡은 책임이 남을 수 있다.

### Decision

남은 행사 책임·준비 업무를 맡을 사람이 수락하지 않았다면 조직 탈퇴·멤버 제거를 허용하지 않는다. 마지막 Owner도 후임 수락 전 이탈할 수 없으며 경고·동의만으로 예외를 허용하지 않는다. (2026-12-11 DEC-123: 조직에 다른 활성 멤버가 없으면 넘길 사람이 없으므로 이 차단을 보지 않고, 나가면 조직을 삭제한다.) 적합한 행사 담당 인계자가 없다면 조직 Owner가 책임을 받고 다른 사람에게 수락을 받아 인계할 수 있어야 한다.

### Alternatives

남은 책임을 처리하지 않고 운영자가 자유롭게 탈퇴하거나 제거되는 방식은 채택하지 않는다.

### Reason

사용자는 담당자가 임의로 이탈해 책임이 남는 것을 방지해야 한다고 답했다.

### Consequence

탈퇴·제거 전 미인계 책임과 인수자의 수락을 검사한다. 개인 이탈과 조직·행사 종료 및 데이터 삭제는 구분한다. 긴급 접근 차단은 DEC-035의 복구 흐름으로 처리하며 Membership 종료를 자동 실행하지 않는다.

### Evidence

[최초 네 번째 답변](https://github.com/BeomhyunPark/SCENE/issues/4#issuecomment-5902713929), [추가 확정의 첫 번째·세 번째 항목](https://github.com/BeomhyunPark/SCENE/issues/4#issuecomment-5902838001).


---

## DEC-035 — 조직 Owner는 행사 책임구조를 복구할 수 있다

**Date:** 2026-09-30

**Status:** CONFIRMED

### Context

행사 책임자의 부재·중단 또는 긴급 접근 차단 후에도 책임자를 지정할 수 있어야 한다.

### Decision

조직 Owner가 복구를 시작하고 새 행사 Owner를 지정한다. 대상자가 수락하면 책임을 이전한다. 긴급 상황에서는 기존 담당자 접근을 먼저 차단하고 행사에 책임자 지정 필요 상태를 표시한 뒤 새 Owner를 지정할 수 있다.

### Alternatives

조직 Owner를 모든 행사의 상시 Owner로 자동 지정하는 방식은 채택하지 않는다.

### Reason

행사 책임구조를 복구하는 관리 권한과 평소 행사 운영 권한을 구분한다.

### Consequence

긴급 접근 차단은 일반 탈퇴·제거와 구분하고 Membership 종료·실제 업무 데이터 삭제로 확대하지 않는다. 책임자 지정 필요의 저장 방식은 기술 설계에서 정하며 행사 lifecycle enum을 새로 추가하지 않는다. 모든 조직 Owner가 접근 불가능한 경우는 별도 Account/Organization Recovery 정책으로 남긴다.

### Evidence

[이슈 #4 추가 확정의 네 번째 항목](https://github.com/BeomhyunPark/SCENE/issues/4#issuecomment-5902838001).


---

## DEC-036 — 검증된 조직 생성자가 최초 Owner가 된다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조직 생성·가입·초대와 행사 운영자 접근 경계를 검토했다.

### Decision

검증된 운영계정 사용자가 이메일 인증과 조직 검색·중복 후보 확인을 거쳐 조직을 생성하면 최초 조직 Owner가 된다. 생성·운영 권한 확인을 받고 초기에는 별도 SCENE 승인·증명서 제출을 요구하지 않는다. Owner와 결제 담당자는 구분한다.

### Alternatives

생성자와 Owner를 분리하거나 결제자를 Owner로 고정하는 안은 채택하지 않는다.

### Reason

조직 생성의 책임자를 명확히 하면서 초기 진입 부담을 줄인다.

### Consequence

복수 Owner 정책을 유지한다. 이메일 인증·중복 확인의 상세 계약은 후속 설계에서 정한다.

> 2026-12-03: DEC-097([#584](https://github.com/BeomhyunPark/SCENE/issues/584))이 첫 구현이다. 이메일 인증은 Google의 확인으로 갈음하고, 조직 검색·중복 후보 확인은 아직 없다.

### Evidence

[이슈 #5 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/5#issuecomment-5902896850).


---

## DEC-037 — 조직 가입 요청은 Owner 승인, 대상자 초대는 수락으로 가입한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조직 생성·가입·초대와 행사 운영자 접근 경계를 검토했다.

### Decision

조직 검색 후 가입 요청은 조직 Owner가 승인·거절한다. 조직 Owner의 대상자 초대는 수락하면 추가 승인 없이 Membership이 성립한다. 초기 승인권은 조직 Owner에게만 있고 행사 Owner에게 자동 부여하지 않는다. 대기 사용자는 조직 내부 정보에 접근하지 못한다. 대상 이메일·조직·기본 접근 범위·만료·1회 사용 토큰을 갖는 초대를 사용한다.

### Alternatives

가입 요청과 초대에 동일한 이중 승인 절차를 적용하거나 무제한 공개 초대 링크를 사용하는 안은 채택하지 않는다.

### Reason

관계를 먼저 요청한 주체에 따라 확인 절차를 구분한다.

### Consequence

사용자 대기 요청 취소·거절 후 재신청, 초대 수락 전 취소·만료·재초대를 지원한다. 정확한 TTL과 재전송 계약은 후속 상세다. 7일은 사용자 제안값이다. (2026-10-01 DEC-060에서 초대 TTL 7일과 재전송 계약을 확정했다.)

### Evidence

[이슈 #5 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/5#issuecomment-5902896850).


---

## DEC-038 — 중복 조직은 후보로 안내하며 이름만으로 생성 차단·자동 병합하지 않는다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조직 생성·가입·초대와 행사 운영자 접근 경계를 검토했다.

### Decision

생성 전 조직명·지역 등 최소 비교 정보로 중복 후보를 안내한다. 기존 조직 가입 요청 또는 다른 조직으로 새로 만들기를 선택할 수 있다. 이름만 같다고 생성을 차단하지 않고 중복 조직을 자동 병합하지 않는다.

### Alternatives

조직 이름 UNIQUE만으로 동일 조직을 판정하거나 자동 병합하는 안은 채택하지 않는다.

### Reason

같은 이름의 교회가 있을 수 있고 조직 병합은 권한·행사·결제·개인정보 관계를 함께 다뤄야 한다.

### Consequence

실제 중복 확인·이전·보관/종료는 별도 운영지원 복구 절차로 검토한다. 회원 제거는 기존 책임 인계 정책을 따른다.

### Evidence

[이슈 #5 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/5#issuecomment-5902896850).


---

## DEC-039 — 조직 소속 없이 특정 행사만 운영하는 협력자를 허용한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조직 생성·가입·초대와 행사 운영자 접근 경계를 검토했다.

### Decision

Organization Membership과 Event Role은 별개다. 조직 Member에게 행사 Role을 부여할 수 있고 조직 Membership 없이 특정 행사만 운영하는 Event-scoped Collaborator를 허용한다. 행사 초대는 해당 행사 접근만 부여하고 조직 가입은 별도로 처리한다.

### Alternatives

모든 행사 운영자에게 영구 조직 Membership을 강제하거나 행사 초대가 조직 소속을 자동 부여하는 안은 채택하지 않는다.

### Reason

임시 스태프·외부 협력자는 한 행사를 도울 수 있지만 조직 전체에 소속될 필요는 없다.

### Consequence

기존 user → member → event_user 필수 관계와 모든 추가에 memberId를 요구한 기준을 재검토한다. 운영계정과 Participant 구분·tenant·Permission 검사는 유지한다. 상세 관계·권한·API/DTO 계약은 후속 이슈에서 정한다.

### Evidence

[이슈 #5 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/5#issuecomment-5902896850).


---

## DEC-040 — 조 편성의 작업본 저장과 참가자 공개를 분리한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조 편성 저장·공개와 참가자 안내 범위를 검토했다.

### Decision

Working State와 Published State를 구분한다. 저장은 작업 보존이며 참가자·일반 조장에게 자동 노출하거나 안내하지 않는다. 공개 후 수정하면 미공개 변경 있음 상태가 되고 다시 공개하기 전까지 직전 공개본을 제공한다. 공개는 한 번에 반영하며 마지막 공개 시각·미공개 변경 건수·이전 편성 표시 안내·변경사항 공개 행동을 제공한다.

### Alternatives

저장 즉시 참가자에게 공개하는 방식 대신 별도 공개 실행을 사용한다.

### Reason

운영자가 재편성하는 중간 상태를 참가자에게 노출하지 않고 공식 안내 시점을 선택한다.

### Consequence

작업본과 공개본의 저장·버전·스냅샷 구현, 공개 권한과 API는 후속 설계한다.

### Evidence

[이슈 #6 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/6#issuecomment-5903217761).


---

## DEC-041 — 일부 배정도 저장·공개하며 미배정 공개는 경고와 확인을 받는다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조 편성 저장·공개와 참가자 안내 범위를 검토했다.

### Decision

부분 배정·미배정이 남아 있어도 저장한다. 공개도 가능하되 활성 미배정자의 수와 참가자에게 보일 상태를 경고하고 명시적 확인을 받는다. 취소 참가자는 완료 검사·공개 명단에서 제외한다. 부분 참석자는 배정됐다면 일반 배정처럼 공개한다.

### Alternatives

전체 배정 완료를 저장·공개의 필수 조건으로 강제하는 방식 대신 미배정 경고와 공개 확인을 사용한다.

### Reason

늦은 신청·참석 확인·판단 보류 때문에 전체 배정 완료를 기다리지 않고 확정된 편성을 안내할 수 있어야 한다.

### Consequence

인증·권한·유효성 검사는 유지한다. 이후 #7의 DEC-044에서 취소자의 활성 편성·공개 명단·조장 조회 즉시 제외를 확정했다.

### Evidence

[이슈 #6 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/6#issuecomment-5903217761).


---

## DEC-042 — 공개와 안내 전달을 구분하고 변경 영향에 따라 안내 대상을 정한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조 편성 저장·공개와 참가자 안내 범위를 검토했다.

### Decision

최초 공개는 대상 참가자·조장에게 안내한다. 이후 변경 공개는 실제 영향을 받은 참가자와 기존·신규 조장에게 안내한다. 내부 저장은 안내를 발생시키지 않는다. A의 1조→3조 변경은 A·1조 조장·3조 조장에게 안내한다.

### Alternatives

저장마다 또는 변경과 무관하게 모든 참가자에게 안내하는 방식 대신 공개 시 영향 대상을 식별한다.

### Reason

변경을 알아야 할 사람이 안내를 받고 관련 없는 전체 참가자는 반복 안내를 받지 않도록 한다.

### Consequence

전달 채널·실패·재시도·중복 방지·공개와 알림의 기술 경계는 후속 검토한다.

### Evidence

[이슈 #6 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/6#issuecomment-5903217761).


---

## DEC-043 — 참가자와 일반 조장은 공개본을 조회하며 준비 중 접근은 업무 권한으로 구분한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조 편성 저장·공개와 참가자 안내 범위를 검토했다.

### Decision

일반 참가자는 자기 공개된 배정과 참가자용 정보만 본다. 일반 조장은 공개된 자기 조 명단과 #3에서 허용한 자기 조원 전체 정보·리더용 정보를 본다. 편성 작업 권한을 가진 조장·운영자는 준비 중 편성도 조회한다. 참가자 화면은 준비 중·아직 미배정·현재 배정을 구분하고 공개된 배정의 마지막 갱신 시각을 제공한다.

### Alternatives

일반 조장 역할만으로 준비 중 편성을 조회하는 방식 대신 편성 업무 권한을 구분한다.

### Reason

공식 편성 기준의 접근 범위를 유지하고 참가자가 자신의 배정 상태와 정보 갱신 시점을 이해하도록 한다.

### Consequence

다른 조 개인정보·전체 명단을 참가자에게 자동 공개하지 않는다. 조직 관리자 전체 조회 원칙은 유지하며 겸임 권한 계약과 공개 시 조장 범위 전환·권한 회수는 후속 설계한다.

### Evidence

[이슈 #6 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/6#issuecomment-5903217761).


---

## DEC-044 — 참가 정보 변경은 배정을 검토하고 취소자는 즉시 활성 편성·조장 조회에서 제외한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조 편성 변경·동시 수정·실패 복구를 검토했다.

### Decision

배정을 무효화하지 않는 정보 변경은 기존 배정을 유지한다. 편성 판단에 영향을 주는 변경은 배정 검토 필요와 영향을 표시하고 운영자가 유지·이동·미배정을 결정한다. 취소자는 재공개를 기다리지 않고 활성 편성·공개 명단·조장 조회에서 즉시 제외하며 과거 기록은 보존한다. 복귀 시 과거 조를 자동 복원하지 않고 참고값으로 운영자에게 제시한다.

### Alternatives

정보 변경마다 자동으로 미배정 처리하거나 취소자의 접근 제외를 다음 공개까지 미루는 방식을 채택하지 않는다.

### Reason

운영자 배정 판단을 유지하면서 현재 참가 자격·접근 상태를 공개본 유지보다 우선한다.

### Consequence

과거 기록은 보존하되 일반 조장 조회 근거로 사용하지 않는다. 변경 검토 조건과 복귀 확인 계약은 후속 설계한다.

### Evidence

[이슈 #7 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/7#issuecomment-5903652283), [검토 결과](group-change-recovery-review.md).


---

## DEC-045 — 배정 변경의 영향을 식별하고 관련 운영정보의 재검토를 안내한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조 편성 변경·동시 수정·실패 복구를 검토했다.

### Decision

영향 참가자·이전/신규 조장·조별 현황·조 단위 안내 대상·배정을 참조하는 운영정보를 식별해 보여준다. 숙소·차량 등 실제 의존 정보는 필요한 재검토를 안내하며 무조건 자동 수정하지 않는다.

### Alternatives

조 이동에 따라 관련 배정을 일괄 자동 변경하는 방식 대신 의존 감지와 재검토 안내를 구분한다.

### Reason

관련 업무의 변경 누락을 줄이면서 숙소·차량 등의 별도 판단을 유지한다.

### Consequence

실제 참조 관계와 영향 감지 범위는 후속 기술 계약이다. 작업본 이동과 공식 공개 반영 시점은 #6을 따른다.

### Evidence

[이슈 #7 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/7#issuecomment-5903652283), [검토 결과](group-change-recovery-review.md).


---

## DEC-046 — 오래된 저장의 조용한 덮어쓰기를 금지하고 공개 버전을 재확인한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조 편성 변경·동시 수정·실패 복구를 검토했다.

### Decision

최신 상태와 내 변경을 비교한다. 같은 대상 충돌은 사용자 확인 후 해결하고 판단하기 어려우면 저장을 거절한다. 안전하게 병합할 수 있는 비충돌 변경은 유지할 수 있다. 공개 확인 이후 현재 편성이 달라지면 최신 내용을 다시 확인해야 한다. 화면 열기만으로 전체 편성을 독점 잠그지 않는다.

### Alternatives

마지막 저장이 이전 변경을 조용히 덮어쓰는 방식이나 화면 전체 독점 잠금을 채택하지 않는다.

### Reason

여러 운영자의 작업을 보존하고 실제 공개되는 편성을 사용자가 확인하도록 한다.

### Consequence

버전 단위·병합·검사 형식은 후속 설계한다. Presence는 보조 제안이며 필수 구현으로 확정하지 않는다.

### Evidence

[이슈 #7 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/7#issuecomment-5903652283), [검토 결과](group-change-recovery-review.md).


---

## DEC-047 — 저장·공개 결과와 알림 결과를 구분하며 재시도 중복 반영을 막는다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조 편성 변경·동시 수정·실패 복구를 검토했다.

### Decision

확실한 저장 실패는 변경을 기기에 임시 보관하고 재시도한다. 결과 불명은 서버 반영 여부 확인 후 이미 반영됐다면 성공 처리하고 없으면 재시도한다. 공개 실패는 작업본과 이전 공개본을 유지한다. 공개 성공·알림 실패는 실패 알림만 재전송하고 공개를 재실행하지 않는다. 동일 작업 재시도로 변경·공개가 중복 반영되지 않아야 한다.

### Alternatives

응답 유실을 무조건 실패로 간주해 즉시 중복 요청하거나 알림 실패 때문에 공개를 다시 실행하는 방식을 채택하지 않는다.

### Reason

네트워크 장애가 중복 변경이나 공식 편성의 되돌림으로 이어지지 않도록 한다.

### Consequence

key·TTL·반영 확인·알림 추적·임시 보관 방식과 개인정보 처리 계약은 후속 설계한다. 최초 공개 실패는 공개 전 상태를 유지한다.

### Evidence

[이슈 #7 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/7#issuecomment-5903652283), [검토 결과](group-change-recovery-review.md).


---

## DEC-048 — 편성 변경을 기록하고 되돌리기는 현재 상태의 새로운 역변경으로 처리한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

조 편성 변경·동시 수정·실패 복구를 검토했다.

### Decision

변경자·시간·대상·변경 전후를 기록한다. 되돌리기는 현재 상태에서 역변경·영향·충돌을 확인한 뒤 새로운 작업 변경으로 저장하고 필요하면 별도 공개한다.

### Alternatives

과거 전체 편성을 강제 복원하는 방식 대신 현재 상태의 역변경을 생성한다.

### Reason

후속 정상 변경을 보존하면서 되돌리기 영향도 확인한다.

### Consequence

현재 참가 자격·권한·동시성 검사를 유지한다. History schema·공개 기록 필드·보존 기간은 후속 설계한다.

### Evidence

[이슈 #7 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/7#issuecomment-5903652283), [검토 결과](group-change-recovery-review.md).


---

## DEC-049 — 행사 활성화·종료·재개는 Event Owner가 결정하고 조직 Owner의 복구 권한을 구분한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

행사 종료·보관·재개와 상태별 허용 행동을 검토했다.

### Decision

활성화·종료·재개는 Event Owner가 실행한다. Organization Owner는 Owner 부재·복구 등 조직 관리 상황에서 Override할 수 있다. ENDED 보관은 Event Owner 또는 Organization Owner가 실행한다.

### Alternatives

모든 운영자에게 전이를 자동 허용하거나 조직 전체 조회를 일상 행사 종료 권한으로 취급하지 않는다.

### Reason

일상 행사 책임과 조직의 복구·관리 책임을 구분한다.

### Consequence

전이 Permission·Override 조건·보관 해제 권한과 API는 상세 계약에서 정한다.

### Evidence

[이슈 #8 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/8#issuecomment-5903987318), [검토 결과](event-lifecycle-review.md).

### Follow-up (2026-12-10): 신청 열기와 행사 운영 시작 분리 (#917, DEC-111)

활성화("행사 운영 시작")는 행사 첫날부터 종료일까지(Asia/Seoul)만 된다. 실행자는 그대로 Event Owner, 조직 Owner는 사유를 남기는 대행이다. 신청 열기는 활성화와 떨어져 `FORM_WRITE`로 준비 중에도 한다(DEC-111 §3).

---

## DEC-050 — 미완료 항목은 경고와 확인 후 행사 종료를 허용한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

행사 종료·보관·재개와 상태별 허용 행동을 검토했다.

### Decision

미완료 업무·미정산·미배정 등 운영상 미완료가 남아 있어도 종료 가능하다. 종료 전 현황·영향과 후속 정리 가능 안내를 제공하고 명시적 확인을 받는다.

### Alternatives

모든 업무 완료를 종료의 필수 조건으로 강제하지 않는다.

### Reason

실제 행사가 끝났어도 후속 정리 때문에 시스템에서 계속 진행 중으로 남는 상황을 줄인다.

### Consequence

현재 상태·인증·권한은 검사한다. 미사용 업무를 새로 시작하거나 회고를 작성하도록 강제하지 않는다.

### Evidence

[이슈 #8 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/8#issuecomment-5903987318), [검토 결과](event-lifecycle-review.md).

### Follow-up (2026-12-10): 신청 열기와 행사 운영 시작 분리 (#917, DEC-111)

종료는 준비 중(DRAFT)에서도 된다. 경고·확인 방식은 같다(DEC-111 §4).

---

## DEC-051 — 종료 후 정산·후속 정리를 허용하고 현장 운영과 기록 정정을 구분한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

행사 종료·보관·재개와 상태별 허용 행동을 검토했다.

### Decision

ENDED에서 조회·정산·회고·후속 업무·후속 공지·감사 가능한 기록 정리를 허용한다. 참가 신청·체크인 및 취소 등 현장 작업·새 조 편성·참가자 재공개·현장 일정 운영은 차단한다. 마지막 공개 편성은 기록으로 유지한다. 기록 오류 정정은 일반 운영 변경과 구분하고 이유·이력을 남긴다.

### Alternatives

ENDED를 완전 읽기 전용으로 만들거나 현장 운영을 계속 허용하지 않는다.

### Reason

행사 후 정산·회고·후속 소통이 이어지는 실제 업무를 지원한다.

### Consequence

정정 가능한 필드·권한·계약, 종료 후 참가 취소/복귀·지연 알림 범위는 후속 설계한다. 현재 접근 회수·취소자 조회 제외를 유지한다.

### Evidence

[이슈 #8 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/8#issuecomment-5903987318), [검토 결과](event-lifecycle-review.md).


---

## DEC-052 — 종료 행사 재개는 사유를 기록하는 새로운 상태 전이다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

행사 종료·보관·재개와 상태별 허용 행동을 검토했다.

### Decision

Event Owner는 ENDED → ACTIVE로 재개할 수 있다. 중단된 운영 기능의 사용 가능성을 안내하고 실행자·시간·사유를 기록한다. Organization Owner Override는 복구 등 조직 관리 상황을 따른다.

### Alternatives

종료 전 데이터 전체를 Rollback하지 않는다.

### Reason

잘못 종료하거나 일정이 연장된 행사를 재개하면서 종료 후 정상 작업을 유지한다.

### Consequence

전이·신청 설정·동시성·실패 계약은 후속 설계한다. 재개가 모든 접수 설정을 자동 변경하는 결정은 아니다.

### Evidence

[이슈 #8 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/8#issuecomment-5903987318), [검토 결과](event-lifecycle-review.md).

### Follow-up (2026-12-10): 신청 열기와 행사 운영 시작 분리 (#917, DEC-111)

재개는 오늘이 행사 시작일 이상이면 ACTIVE, 그 전이거나 시작일이 없으면 DRAFT로 돌아간다(DEC-111 §5).

---

## DEC-053 — 보관은 읽기 전용 기록 전환이며 보관 해제와 재개를 분리한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

행사 종료·보관·재개와 상태별 허용 행동을 검토했다.

### Decision

ENDED → ARCHIVED만 허용하고 ACTIVE 직접 보관은 차단한다. 남은 후속 업무는 강하게 경고하되 확인 후 보관 가능하다. 보관은 삭제가 아니며 기본 작업 목록에서 분리하고 보관 목록·검색으로 재진입한다. 다시 운영하려면 ARCHIVED → 보관 해제 → ENDED → 재개 → ACTIVE를 거친다.

### Alternatives

보관을 삭제로 처리하거나 보관 해제만으로 즉시 ACTIVE로 전환하지 않는다.

### Reason

과거 기록 정리와 실제 운영 재시작을 별도 의사결정으로 구분한다.

### Consequence

ARCHIVED는 읽기 전용이고 수정 전 해제한다. 보존·삭제·Export는 #9, 실제 재진입·해제·재개 클릭은 #10에서 검토한다.

### Evidence

[이슈 #8 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/8#issuecomment-5903987318), [검토 결과](event-lifecycle-review.md).


---

## DEC-054 — Export는 조회와 별도 권한이며 목적·대상·필드를 최소화한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

Export·보존·삭제·복구를 검토했다.

### Decision

행사 Export는 Event Owner, 조직 관리·복구 목적의 Organization Owner, 명시적 Export 권한을 받은 운영자에게 해당 범위로 허용한다. 일반 조장은 기본 불가이며 참가자 자기 다운로드는 별도다. 목적·대상·필드를 최소화하고 민감정보 포함은 추가 확인한다.

### Alternatives

전체 조회가 대량 반출 권한을 자동 부여하거나 전체 컬럼 반출을 기본값으로 삼지 않는다.

### Reason

조회와 파일 반출의 범위를 구분한다.

### Consequence

기간·삭제 실행권·익명화 필드·Export 파일/다운로드·파기와 백업 상세 계약은 #12에서 정한다. 행사 전체 삭제의 조직 Owner 제한은 본문의 제안으로 남기며 최종 실행권으로 자동 확정하지 않는다. 실제 클릭 검토는 #10이다.

### Evidence

[사용자 #9 답변](https://github.com/BeomhyunPark/SCENE/issues/9#issuecomment-5904121761), [검토 결과](data-retention-export-review.md).



### Follow-up (2026-11-17): 참가 현황 표는 조회이고, 연락처 열은 연락처 권한에만 (#308)

사용자 위임(2026-11-17), 추천안 채택. 질문·선택지·이유는 [#308](https://github.com/BeomhyunPark/SCENE/issues/308)에 있다.

- 신청자 목록(#220)은 "이름만"이었다. 이제 참가 현황 표(`GET …/applications/table`)가 신청자 전원의 답을 한 화면에 보인다. 권한은 목록·상세와 같은 `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`이다. 같은 사람이 상세에서 이미 한 건씩 모든 답을 보고, 표는 파일을 만들지 않으므로 이 DEC의 반출이 아니다. CSV는 그대로 `DATA_EXPORT`다. #220의 "목록에는 이름만"은 이 표로 대체한다.
- 전화 질문(SYSTEM `PHONE`, `format: PHONE`)은 effective `PARTICIPANT_CONTACT_READ`가 있을 때만 열로 보낸다(security-privacy §5, DEC-060의 연락처 경계). 없으면 서버가 열과 값을 빼고, 화면은 연락처 열을 숨긴다. 행사 OWNER는 기본으로 갖고, 다른 운영자는 개인별 GRANT로 받는다.
- `CONTACT_VIEW` privacy log는 아직 없다. 그동안 전화 열을 보낸 응답마다 audit `APPLICANT_CONTACTS_VIEWED`(`{count}`만)를 남긴다. privacy log가 생기면 그쪽으로 옮긴다.
- 조 열은 작업본이라 DEC-072 §7대로 `GROUP_WRITE` 또는 공간 `OWNER`·`ADMIN`에게만 보낸다. 체크인 여부는 명단 조회와 같은 권한이다(DEC-071).
- 버린 안: 표를 `DATA_EXPORT`에만(MANAGER·STAFF가 명단을 거를 수 없어 시트를 대신하지 못한다), 끝 4자리만 모두에게(사용자 디자인 P03-01이 연락처 열을 둔다), 전체 번호를 기록 없이 `EVENT_READ`에(연락처 경계가 빈 껍데기가 된다).
- ~~남은 차이: 신청 상세(`GET …/applications/{id}`)는 지금도 `EVENT_READ`로 전체 전화번호를 보인다. 표와 맞출지는 따로 정한다.~~ → 아래 Follow-up으로 맞췄다.

### Follow-up (2026-11-17): 신청 상세의 전화도 연락처 권한에만 (#332)

사용자 결정(2026-11-17): 표와 맞춘다.

- 신청 상세는 전화 질문(SYSTEM `PHONE`, `format: PHONE`)의 답을 effective `PARTICIPANT_CONTACT_READ`가 있을 때만 값과 함께 보낸다. 없으면 답 항목은 남기되 `value: null`·`contact: true`로 보내고, 화면은 "연락처 권한이 있는 운영자만 볼 수 있어요"를 보인다. 표와 같이 공간 `OWNER`·`ADMIN`이라는 것만으로는 보이지 않는다.
- 값을 보낸 응답마다 표와 같은 audit `APPLICANT_CONTACTS_VIEWED`를 남긴다. detail은 `{count: 1, applicationId}`다. 한 건 조회라 대상 신청을 남기고, 번호·이름은 남기지 않는다(security-privacy §6). privacy log `CONTACT_VIEW`가 생기면 표와 함께 옮긴다.
- 다른 읽기 경로를 훑었다. 신청 목록(이름만), 집계의 카풀·이동 지원 목록(이름·또래·동네), 조 편성판·공개 스냅샷·참가자 조 조회(전화 없음)에는 전화가 없다. 체크인 명단의 끝 4자리(DEC-071, `CHECKIN_WRITE`)와 CSV(`DATA_EXPORT`)는 바꾸지 않는다.

### Follow-up (2026-12-10): 신청자 표·목록·상세·수정 이력은 `PARTICIPANT_READ`로 본다 (#1033)

사용자 결정(2026-12-10, [#1033](https://github.com/BeomhyunPark/SCENE/issues/1033) 선택지 1). 위 2026-11-17 Follow-up의 "권한은 목록·상세와 같은 `EVENT_READ`"를 바꾼다.

- 참가 현황 표, 신청 목록, 신청 상세, 수정 이력은 유효한 `PARTICIPANT_READ` 또는 활성 공간 `OWNER`·`ADMIN`이 본다. 명찰·인쇄본과 같은 키다. `APPLICATION_READ`는 쓰지 않는다.
- 기본 STAFF(`EVENT_READ`·`CHECKIN_WRITE`)는 이 화면에서 `403 FORBIDDEN`을 받는다. 현장 체크인(명단·이름 검색·도착 처리)은 `EVENT_READ`·`CHECKIN_WRITE`인 체크인 명단으로 하므로 그대로다. 표가 필요한 STAFF는 개인별 GRANT로 받는다.
- 신청 집계와 식수는 `EVENT_READ` 그대로다. 다만 집계의 카풀 제공자·이동 지원 요청 목록은 이름·동네·메모를 담으므로 `PARTICIPANT_READ`(또는 활성 공간 `OWNER`·`ADMIN`)가 있을 때만 채운다(`peopleVisible`). 없으면 목록은 비고 운전자 수·좌석 수는 그대로 보인다.
- 역할 기본값과 저장된 권한은 바꾸지 않는다. 마이그레이션은 없다.
- 2026-12-17 보완([#1051](https://github.com/BeomhyunPark/SCENE/issues/1051)): 행사 OWNER의 권한 창(운영자 → ⋯ → 권한) 참가자 묶음 맨 위에 `PARTICIPANT_READ`를 "참가자 명단 보기"로 둔다. 그전에는 창에 이 키가 없어 STAFF에게 GRANT할 길이 없었다. 서버 API·역할 기본값은 그대로다.

### Follow-up (2026-11-20): MANAGER는 기본으로 명단을 내려받고 연락처를 본다 (I2)

사용자 결정(2026-11-20, [DEC-079 Follow-up 2026-11-20](#follow-up-2026-11-20-manager는-owner-전용-둘만-빼고-전부를-기본으로-갖는다-i2)). `DATA_EXPORT`와 `PARTICIPANT_CONTACT_READ`가 MANAGER 기본값에 들어간다. 위 두 Follow-up의 "행사 OWNER는 기본으로 갖고, 다른 운영자는 개인별 GRANT로 받는다"는 이제 "행사 OWNER와 MANAGER는 기본으로 갖고, STAFF는 개인별 GRANT로 받는다"로 읽는다. 반출 권한이 조회와 별개라는 원칙, 내려받을 때마다 남기는 audit, 연락처를 보낸 응답마다 남기는 `APPLICANT_CONTACTS_VIEWED`는 그대로다. 특정 MANAGER에게서 빼려면 OWNER가 개별 `REVOKE`를 건다. STAFF 기본값에는 넣지 않는다.

---

## DEC-055 — Export 생성과 다운로드를 구분하고 반출 범위를 기록한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

Export·보존·삭제·복구를 검토했다.

### Decision

개인정보/내부정보 Export에 실행자·시각·조직/행사·목적·범위·등급·건수·성공 여부를 기록한다. 생성과 실제 다운로드를 구분하고 파일 내용을 로그에 복제하지 않는다.

### Alternatives

파일 내용 전체를 감사 로그에 복제하거나 생성만으로 실제 다운로드를 완료 처리하지 않는다.

### Reason

누가 무엇을 반출했는지 확인하면서 로그에 개인정보를 중복 축적하지 않는다.

### Consequence

기간·삭제 실행권·익명화 필드·Export 파일/다운로드·파기와 백업 상세 계약은 #12에서 정한다. 행사 전체 삭제의 조직 Owner 제한은 본문의 제안으로 남기며 최종 실행권으로 자동 확정하지 않는다. 실제 클릭 검토는 #10이다.

### Evidence

[사용자 #9 답변](https://github.com/BeomhyunPark/SCENE/issues/9#issuecomment-5904121761), [검토 결과](data-retention-export-review.md).


---

## DEC-056 — 데이터 종류별 보존 목적과 lifecycle을 구분한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

Export·보존·삭제·복구를 검토했다.

### Decision

참가자 개인정보·운영 기록·정산·Audit/Security는 각각 보존 목적을 가진다. 행사 보관을 무기한 개인정보 보존 근거로 사용하지 않는다. 필요한 운영 기록은 유지하고 불필요한 개인 연결은 제거한다. 행사 삭제와 감사 기록의 lifecycle을 구분한다.

### Alternatives

모든 데이터에 동일 기간을 적용하거나 행사 삭제로 감사 기록까지 무조건 제거하지 않는다.

### Reason

운영 기록 활용과 불필요한 개인 정보 보유를 구분한다.

### Consequence

기간·삭제 실행권·익명화 필드·Export 파일/다운로드·파기와 백업 상세 계약은 #12에서 정한다. 행사 전체 삭제의 조직 Owner 제한은 본문의 제안으로 남기며 최종 실행권으로 자동 확정하지 않는다. 실제 클릭 검토는 #10이다.

### Evidence

[사용자 #9 답변](https://github.com/BeomhyunPark/SCENE/issues/9#issuecomment-5904121761), [검토 결과](data-retention-export-review.md).


---

## DEC-057 — 보관·익명화·최종 삭제는 서로 다른 처리다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

Export·보존·삭제·복구를 검토했다.

### Decision

보관은 읽기 전용 관리 상태다. 익명화와 최종 삭제는 원칙적으로 되돌릴 수 없다. 이름만 제거한 데이터를 실질 익명화로 단정하지 않고 soft delete를 삭제 완료로 표시하지 않는다.

### Alternatives

보관을 삭제로 안내하거나 논리 삭제를 최종 파기로 완료 처리하지 않는다.

### Reason

사용자가 데이터 상태와 복구 가능성을 정확히 이해하도록 한다.

### Consequence

기간·삭제 실행권·익명화 필드·Export 파일/다운로드·파기와 백업 상세 계약은 #12에서 정한다. 행사 전체 삭제의 조직 Owner 제한은 본문의 제안으로 남기며 최종 실행권으로 자동 확정하지 않는다. 실제 클릭 검토는 #10이다.

### Evidence

[사용자 #9 답변](https://github.com/BeomhyunPark/SCENE/issues/9#issuecomment-5904121761), [검토 결과](data-retention-export-review.md).


---

## DEC-058 — 삭제 전 영향·유지 데이터와 의존 관계를 확인한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

Export·보존·삭제·복구를 검토했다.

### Decision

삭제 전 영향 데이터와 유지 데이터를 보여주고 명시적 확인을 받는다. 배정·체크인·정산·History·안내 등 의존 관계를 검사해 삭제·익명화·참조 제거·필요 보존을 구분한다.

### Alternatives

단순 row 삭제 또는 사용자가 감사/예외 보존 데이터를 임의 청소하는 흐름을 제공하지 않는다.

### Reason

연결된 업무 기록과 보존 근거를 함께 처리한다.

### Consequence

기간·삭제 실행권·익명화 필드·Export 파일/다운로드·파기와 백업 상세 계약은 #12에서 정한다. 행사 전체 삭제의 조직 Owner 제한은 본문의 제안으로 남기며 최종 실행권으로 자동 확정하지 않는다. 실제 클릭 검토는 #10이다.

### Evidence

[사용자 #9 답변](https://github.com/BeomhyunPark/SCENE/issues/9#issuecomment-5904121761), [검토 결과](data-retention-export-review.md).


---

## DEC-059 — 최종 삭제의 일반 복구를 제공하지 않으며 보존·유예·백업 기간은 근거로 정한다

**Date:** 2026-09-30

**Status:** CONFIRMED — 제품 정책

### Context

Export·보존·삭제·복구를 검토했다.

### Decision

최종 삭제 후 일반 복구를 제공하지 않는다. 유예 상태를 도입하면 최종 삭제와 구분한다. 백업 재해복구와 사용자 복구를 구분한다. 보존·유예·백업 소멸 기간은 실제 목적·적용 법령·계약·운영 필요에 따라 데이터별 근거로 정한다.

### Alternatives

7일/30일/5년/7년 또는 백업 기반 휴지통 복원을 임의 약속하지 않는다.

### Reason

복구 약속과 파기 요구가 충돌하지 않게 한다.

### Consequence

기간·삭제 실행권·익명화 필드·Export 파일/다운로드·파기와 백업 상세 계약은 #12에서 정한다. 행사 전체 삭제의 조직 Owner 제한은 본문의 제안으로 남기며 최종 실행권으로 자동 확정하지 않는다. 실제 클릭 검토는 #10이다.

### Evidence

[사용자 #9 답변](https://github.com/BeomhyunPark/SCENE/issues/9#issuecomment-5904121761), [검토 결과](data-retention-export-review.md).

---

## DEC-060 — 행사 전용 협력자는 Event 운영자 관계로 접근하고 초대는 1회 소비 토큰으로 처리한다

**Date:** 2026-10-01

**Status:** CONFIRMED — 기술 계약

### Context

DEC-039로 조직 Membership 없이 특정 행사만 운영하는 협력자를 허용했다. 최초 기술 기준은 `user → member → event_user` 필수 경로와 memberId 기반 운영자 추가였다. [#11 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/11#issuecomment-5906372340)에서 외부 협력자는 운영자·팀/조 리더까지, Event Owner는 활성 조직 멤버만 맡도록 정했다.

### Decision

- `event_users`는 `user_id`를 직접 참조한다(`space_id`, `event_id`, `user_id`, `role`). `member_id` 필수 참조는 두지 않는다. 조직 소속 여부는 저장하지 않고 `members` 조인으로 계산한다. `UNIQUE(event_id, user_id)`와 composite FK `(event_id, space_id) → events`를 유지한다.
- Event 권한은 `event_users` role과 개인별 업무 권한에서만 나온다. (2026-10-02: 개인별 업무 권한은 `event_user_permissions`, DEC-029 보강) 조직 설정·구성원 목록·다른 행사 등 Space 범위 API는 활성 Membership이 필요하다. 행사 전용 협력자에게 다른 운영자는 이름·역할만 보이고 연락처는 숨긴다. (2026-10-02 현 결정: 이 숨김은 개인별 GRANT보다 앞선다.)
- 외부 협력자는 MANAGER/STAFF와 리더만 맡는다. OWNER 지정·위임 시 활성 Membership을 서비스에서 검사한다.
- 자진 조직 탈퇴 시 행사별 접근 유지/회수를 묻고 유지하면 행사 전용 협력자로 전환한다. 관리자 제거 시 기본값은 해당 Space 행사 접근 전체 회수이며 유지할 행사만 명시 선택하고 남는 접근권을 표시한다. Event Owner는 #4 인수인계 완료 전 탈퇴·제거를 차단한다.
- 기존 멤버는 userId로 바로 추가한다. 비멤버는 `event_invitations`로 초대한다. 저장 상태는 `PENDING / ACCEPTED / REVOKED / SUPERSEDED`이며 만료는 `expires_at`으로 계산하고 저장하지 않는다. 같은 행사·이메일의 PENDING은 하나만 허용한다. 재전송은 새 행을 만들고 이전 행을 SUPERSEDED로 남긴다. 초대 TTL은 7일 서버 상수다.
- 수락은 대상 이메일로 로그인한 사용자만 가능하며 결과를 성공과 6가지 오류 코드(토큰 없음·이메일 불일치·만료·회수·재전송 무효·타인 수락)로 구분한다. 로그인 전에는 서버를 호출하지 않고 단일 안내 화면을 보여 토큰 존재 여부를 드러내지 않는다.
- (2026-10-02 보강, #27) 로그인 후 수락 전에 조회 전용 미리보기(`POST /api/v1/operator/invitations/preview`)로 행사명·역할을 보여 준다. 미리보기는 수락과 같은 판정 순서·같은 오류 코드를 쓰고 상태를 바꾸지 않으며, 수락은 미리보기 결과와 무관하게 다시 판정한다. 같은 사용자의 재수락은 200 `outcome: ALREADY_ACCEPTED`로 구분한다.
- (2026-10-02 보강, #27) 이메일 불일치 화면에서 '계정 바꾸기'는 로그아웃해도 저장된 토큰을 최초 저장 시각 기준 30분 안에서만 유지하고 시간을 연장하지 않는다. '돌아가기'는 토큰을 지우고 S00으로 간다. 그 밖의 로그아웃은 토큰을 지운다. 미리보기·수락이 종결 결과(토큰 없음·만료·회수·재전송 무효·타인 수락·본인 재수락)를 돌려주면 토큰을 즉시 지운다. 토큰은 128비트 이상 난수이고 해시만 저장하며, 미리보기·수락에 계정·IP별 rate limit(429)을 둔다. (2026-11-19 Follow-up(#391)에서 rate limit을 없앴다.)
- 행사 전용 협력자도 조회 권한만으로 Export하지 않는다(DEC-054, DEC-061). Space OWNER는 행사 운영자가 아니어도 자기 Space 행사의 협력자를 조회·회수할 수 있다.

### Alternatives

비멤버를 '게스트 Membership'으로 `members`에 넣는 안은 Space 범위 접근이 새기 쉽고 DEC-039와 어긋나 채택하지 않는다. memberId를 userId로 단순 치환하는 안은 #11에서 금지했다. 재전송 시 같은 행의 `token_hash`만 교체하는 안은 재전송 무효와 없는 토큰을 구분할 수 없어 채택하지 않는다.

### Reason

조직 소속과 행사 접근을 분리하면서도 Event Owner 책임과 조직 내부 정보 경계를 지킨다.

### Consequence

상세 계약은 [Data Model](../architecture/data-model-v0.1.md), [Security / Privacy](../architecture/security-privacy-v0.1.md), [API Architecture](../architecture/api-architecture-v0.1.md)의 2026-10-01 절에 둔다. 아직 코드가 없으므로 `event_users.user_id` 직접 참조는 Flyway V1 초기 스키마에 반영한다. 초대 랜딩 화면 누락은 #27에서 다룬다.

### Evidence

[#11 기술 계약](https://github.com/BeomhyunPark/SCENE/issues/11#issuecomment-5922367345), [#11 결정 (10/1 현)](https://github.com/BeomhyunPark/SCENE/issues/11#issuecomment-5922384963), 2026-10-02 #27 보강(현 승인, 단톡방 5번 항목), [#27 화면 매핑](https://github.com/BeomhyunPark/SCENE/issues/27#issuecomment-5945556067).

### Follow-up (2026-11-16): 메일 발송 전 링크 전달과 대기 초대 목록 (#222)

- SMTP가 없는 동안 생성·재전송 응답이 초대 링크(`/operator/invitations#<token>`)를 **한 번만** 돌려준다. 행사 OWNER가 복사해 전달한다. 서버는 여전히 해시만 저장하며 링크를 DB·audit·로그에 남기지 않는다. 같은 링크를 다시 볼 방법은 없고, 잃어버리면 재전송한다. 메일 포트 호출은 그대로 둔다.
- 수락 조건은 바뀌지 않는다. 세션의 검증된 이메일이 초대 이메일과 같아야 하므로 링크를 본 OWNER가 대신 수락할 수 없다.
- 행사 OWNER는 `GET /api/v1/operator/events/{eventId}/invitations`로 대기(`PENDING`) 초대를 본다. 항목은 id·이메일·역할·상태·만료 시각이고 토큰과 해시는 없다. 권한은 초대 command와 같다.
- 화면은 사이드바 "운영 멤버"(`/events/{eventId}/operators`)에서 운영자 목록과 함께 둔다. 링크는 생성 직후 한 번 보여 주고 브라우저 저장소에 쓰지 않는다.
- 버린 안: 응답은 그대로 두고 `local`·`test` 전용 경로로 캡처 링크 읽기(운영 환경에서는 전달할 길이 없다), SMTP 먼저 붙이기(발송 방식·도메인 결정이 먼저 필요하다), 이번 화면에서 만든 초대만 기억하기(새로고침하면 다시 보내기·취소 대상을 잃는다).

현 결정 2026-11-16.

### Follow-up (2026-11-25): 초대 링크를 메일로 바로 보낸다 (#470)

- 사용자 요청(2026-11-25): 링크를 만들어 복사·전달하는 대신 초대받는 사람의 메일로 URL을 바로 보낸다. 행사 초대와 조직 초대(DEC-076) 모두 같다.
- 서버는 SMTP(`spring.mail.*`)로 보낸다. 발송 계정은 설정값이며 특정 업체에 묶지 않는다. 시작값은 Gmail 앱 비밀번호(`smtp.gmail.com:587`)다.
- `scene.mail.enabled=true`이면 생성·재전송 응답은 `delivery: "EMAIL"`, `link: null`이다. 링크는 메일 본문에만 있고 DB·audit·로그·응답에 남지 않는다. `false`(기본, local·test)이면 2026-11-16 Follow-up대로 `delivery: "LINK"`와 링크를 한 번 돌려준다.
- 메일의 주소는 `scene.mail.link-base-url`(운영: `https://${SCENE_HOST}`) + `/operator/invitations#<token>`이다. 본문에 초대한 사람, 행사·조직 이름, 역할, 만료 시각(KST), 초대 이메일로 로그인해야 한다는 안내를 넣는다.
- 발송 실패는 `502 MAIL_SEND_FAILED`이고 트랜잭션을 되돌려 쓸 수 없는 초대를 남기지 않는다. 화면은 자동으로 다시 보내지 않고 운영자가 다시 누른다.
- 수락 조건(세션의 검증된 이메일 = 초대 이메일)은 바뀌지 않는다.

### Follow-up (2026-11-19): 협력자의 행사 목록과 초대 링크 처리 (#387)

- **행사 목록은 조직 멤버십과 따로 본다.** `GET /api/v1/operator/events`가 호출자의 `event_users` 행으로 모든 조직의 행사를 돌려준다(조직 이름, 내 행사 역할, 그 조직의 멤버인지). 조직 멤버가 아니면 행사 목록이 "협력 중인 행사"만 보이고, 멤버는 자기 조직 행사 아래에 다른 조직 행사를 "협력 중인 행사"로 본다. 접근이 취소된 사람은 행이 없어 나오지 않는다. 공간 OWNER·ADMIN의 '모든 행사 보기'는 조직 행사 목록에만 남는다. 다른 운영자·조직 멤버·연락처는 이 목록에 없다.
- **행사 상세는 그 행사의 조직(`spaceId`·`spaceName`)을 담는다.** 행사 안 화면은 첫 번째 조직이 아니라 행사의 조직 이름을 보이고, 운영 멤버 화면의 조직 멤버 추가도 행사의 조직 멤버를 고른다.
- **이미 그 행사의 운영자인 사람에게도 초대를 만들 수 있다.** 서버는 초대 이메일과 계정을 미리 이어 볼 수 없고, 만들기에서 막으면 이메일로 운영자 여부를 알아내는 길이 생긴다. 수락은 초대를 `ACCEPTED`로 소비하되 **역할은 바꾸지 않는다**(조직에서 나가며 접근을 유지한 사람 포함). 역할 변경은 Owner의 명시적 변경(`PATCH /operators/{userId}`)으로만 한다. 수락 응답이 실제 역할을 돌려주고 화면이 "이미 이 행사에서 ○○로 운영하고 있어서 역할은 그대로예요"를 안내한다.
- **링크에 든 토큰이 언제나 이긴다.** 초대 화면이 열려 있는 탭에서 새 링크를 열면 주소의 `#` 뒤만 바뀌어 화면이 다시 마운트되지 않는다. 이때도 새 토큰을 다시 읽고 화면 상태를 새로 시작한다. 미리보기 캐시는 토큰마다 따로 둔다. 사이드바 로그아웃은 저장된 토큰을 지운다(위 2026-10-02 보강의 "그 밖의 로그아웃").
- **"이미 수락" 화면은 어떤 초대인지 이름을 댄다.** 조직 초대는 "○○ 조직 초대는 이미 수락했어요", 행사 초대는 "○○ 초대는 이미 수락했어요"이고, 행사 초대는 "행사 열기"를 함께 둔다. 수락 화면도 "행사 열기"로 바로 들어간다.
- 버린 안: 이미 운영자면 초대 만들기를 막기(이메일로 운영자 여부가 드러난다), 수락이 초대 역할로 바꾸기(링크 하나로 역할이 조용히 오르내린다), 조직을 나간 사람에게 행사 초대 대신 조직 재가입 요구(DEC-039와 어긋난다).

현 결정 2026-11-19 (#387). 이미 운영자인 사람의 수락은 역할을 유지한다는 안을 사용자가 승인했다. 운영 서버 확인은 #387에 남긴다.

### Follow-up (2026-11-19): 초대 미리보기·수락에 시도 한도를 두지 않는다 (#391)

- **행사·조직 초대의 미리보기·수락에는 계정별·주소별 시도 한도가 없다.** 위 2026-10-02 보강의 rate limit과 잠정 숫자(계정·주소마다 한 시간 5회)를 없애고, 오류 코드 `RATE_LIMITED`(429)도 지운다.
- 이유: 토큰은 256비트 난수라 한도가 있어도 없어도 추측으로 맞힐 수 없다. 두 경로 모두 Google 로그인과 CSRF 검사를 먼저 받는다. 반면 같은 회선(교회 와이파이 등)의 운영진은 공인 주소 하나를 같이 써서 서로 막힐 수 있고, 로컬에서는 모든 요청이 127.0.0.1이라 #387 재현 중 "초대를 확인하지 못했어요"가 계속 났다.
- 확인한 사실: 운영 서버는 이미 실제 접속 주소를 본다(`SERVER_FORWARD_HEADERS_STRATEGY=framework`, nginx가 `CF-Connecting-IP`를 `X-Forwarded-For`로 넘김, #277). 이번 결정은 주소 처리 오류 때문이 아니다.
- 화면은 그대로다. 프록시나 Cloudflare가 돌려주는 429는 다른 응답과 같이 "초대를 확인하지 못했어요"와 다시 시도를 보이고 토큰을 유지한다.
- 버린 안: 주소 한도를 실제 주소로 유지하고 설정만 보강(같은 회선의 운영진 문제가 남는다), 주소 한도만 크게 올리기(숫자 근거가 없고 효과도 작다), 계정 한도 5회만 남기기(토큰 추측을 막는 효과가 없고 재확인을 막는다).

현 결정 2026-11-19 (사용자).

---

## DEC-061 — 보존은 정책표로, 정리·삭제·Export는 미리보기와 별도 작업으로 처리한다

**Date:** 2026-10-01

**Status:** CONFIRMED — 기술 계약 (기간 값은 미정)

### Context

DEC-054~059와 [#12 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/12#issuecomment-5906461328)으로 행사 최종 삭제는 조직 Owner만 실행하고 Event Owner는 요청하며, 참가자 개인정보 정리는 Event Owner·조직 Owner가 실행하고, Export는 다운로드 시점에도 현재 권한을 확인하도록 정했다. 교회와 SCENE의 책임 구분, 백업 복원 시 재노출 방지도 검토 요청됐다.

### Decision

- 보존 기간은 상수가 아니라 데이터 종류별 정책표(목적·종료 시점·기간·근거·종료 처리)로 관리하고 구현은 정책 키로만 참조한다.
- 참가자 데이터는 교회(조직)가 개인정보처리자, SCENE은 수탁자다. 운영자 계정 데이터는 SCENE이 처리자다. 법률 검토 결과에 따라 이 항목만 다시 열 수 있다.
- 개인정보 정리는 미리보기와 비동기 실행 작업으로 나누고 도메인 단계별 멱등 재시도를 보장한다. 범위는 식별값·개인정보 응답·자유서술·첨부·과거 revision이며 비식별 운영 기록은 유지한다.
- 행사 최종 삭제는 Event lifecycle 상태가 아니라 별도 삭제 요청·작업 레코드로 관리한다. 실행 시 재인증과 행사명 입력 확인을 받는다.
- Export는 생성 작업과 다운로드를 분리하고 다운로드마다 현재 권한·범위를 재검사한다. 민감 필드가 포함된 Export는 생성 시 재인증이 필요하다.
- 백업 복원 재노출은 삭제·익명화 대상 ID와 시각만 담은 삭제 원장을 운영 백업과 따로 보관하고 복원 후 서비스 재개 전에 다시 적용해 막는다.
- ARCHIVED에서도 개인정보 정리와 허용된 Export는 가능하다.

### Alternatives

삭제 유예를 Event 상태(DELETING 등)로 추가하는 안은 #12에서 금지했다. 백업에서 개별 레코드를 삭제하는 안은 실행·검증이 어려워 채택하지 않는다.

### Reason

기간이 정해지기 전에도 처리 구조를 고정해 구현을 시작할 수 있게 하고, DEC-059의 최종 삭제 비복구 원칙을 백업 복원에서도 지킨다.

### Consequence

데이터 종류별 보존기간, 삭제 유예기간, 백업 소멸기간, Export 파일 수명, 기기 임시 데이터 최대 보관기간과 미성년·보호자 처리 기준은 계속 미정이다. 구현 차단 범위는 실제 기간 상수와 자동 파기 스케줄러뿐이다. 상세 계약은 아키텍처 문서의 2026-10-01 절에 둔다.

### Evidence

[#12 기술 계약](https://github.com/BeomhyunPark/SCENE/issues/12#issuecomment-5922404543), [#12 사용자 답변](https://github.com/BeomhyunPark/SCENE/issues/12#issuecomment-5906461328).

---

## DEC-062 — 업무 체크는 항목별 SET으로 저장하고 완료·다시 진행은 별도 command로 처리한다

**Date:** 2026-10-02

**Status:** CONFIRMED — 기술 계약 (ARCHIVED 쓰기 차단 코드 `EVENT_ARCHIVED`는 DEC-063)

### Context

#14(D02) 화면은 완료 후 체크 읽기 전용, 명시적 '다시 진행'에서만 재개, 다시 진행 → 진행 중 2/2(체크 유지), 다시 진행 뒤 모든 항목 해제 가능(10/1 현 결정)으로 Present를 통과했지만 서버 저장은 미검증이었다. 기존 문서는 Task 상태 `TODO / DOING / DONE / CANCELLED`와 `PATCH {"status":"DONE"}` 허용만 있고 체크리스트·담당자 필드는 없었다. #31에서 업무·체크리스트 저장 계약을 정했다.

### Decision

- 체크는 `PUT /tasks/{taskId}/items/{itemId}` `{checked}`로 설정(SET)한다. 같은 값 재요청은 변경 없이 200이다. 완료는 `POST /tasks/{taskId}/complete`, 다시 진행은 `POST /tasks/{taskId}/reopen`이며 두 command는 요청 본문의 `version`을 검사한다.
- 담당자 본인은 `TASK_WRITE` 없이 자기 업무를 체크·완료·다시 진행할 수 있다. 그 밖의 운영자는 유효 `TASK_WRITE`가 필요하다. Event OWNER·MANAGER는 기본 `TASK_WRITE`를 갖고 STAFF는 갖지 않는다. 업무당 담당자는 1명이다.
- 완료는 모든 항목이 체크됐을 때만 가능하고 자동 완료는 없다. 첫 체크에서 TODO → DOING으로 바뀌고 TODO로 돌아가지 않는다. 다시 진행은 체크를 유지한 채 DOING으로 돌린다.
- PATCH로는 DONE·DOING 전환을 할 수 없다(400). DOING은 첫 체크로만, 완료·다시 진행은 command로만 한다. `CANCELLED`와 status가 아닌 필드는 PATCH에 남긴다(10/2 현, 초안 D3 추천 A 승인).
- 운영자는 #39와 같이 `event_users.user_id`로 참조한다(`assignee_user_id`, `checked_by_user_id`, `completed_by_user_id`). 운영자 제거 시 같은 transaction에서 그 사람의 담당 업무를 미배정으로 바꾸고 audit을 남기며 업무는 삭제하지 않는다. 체크·완료 기록은 `users` 기록 참조라 남는다.
- 업무 409는 `TASK_VERSION_CONFLICT`, `INVALID_TASK_STATE`이며 업무에서는 공통 `CONCURRENT_MODIFICATION`을 쓰지 않는다. 다른 도메인은 그대로다.
- 지금은 행사 ARCHIVED만 업무 쓰기를 막는다. 차단 코드는 `EVENT_ARCHIVED`다(DEC-063).
- v1에는 일괄 체크(전체 체크) endpoint가 없다.
- 체크 항목은 새 테이블 `task_checklist_items`에 둔다(새 테이블 추가 금지 원칙의 예외로 승인). `tasks`에 담당자·`version`·완료자·완료 시각을 추가한다.

### Alternatives

뒤집기(toggle) API는 동시 체크 시 서로 상쇄돼 제외했다. 항목 설정에도 version을 요구하면 다른 항목 체크만으로 409가 잦아 채택하지 않았다. 체크를 `tasks` JSONB 컬럼에 두는 안은 JSONB 제한과 충돌하고 항목별 동시 갱신·audit가 어렵다. 2/2에서 자동 완료하면 #14의 '체크리스트 완료 → 업무 완료' 2단계와 어긋난다. 업무 유형 필드(`tasks.kind`)를 지금 추가하는 안은 #30 결정 전 추측이 돼 채택하지 않았다.

### Reason

현장에서 여러 사람이 같은 업무를 동시에 체크해도 충돌 없이 같은 결과로 끝나게 하고, 완료 조건·version·audit를 우회하는 두 번째 완료 경로를 없앤다. '내 업무' 흐름이 STAFF 담당자 중심이라 권한표를 사람마다 손대지 않아도 되게 한다.

### Consequence

상세 계약(endpoint·DTO·상태 전이·판정 순서·오류·회귀 테스트)은 [API Architecture](../architecture/api-architecture-v0.1.md#2026-10-02-업무-체크리스트-저장-계약-31-dec-062) §8, 저장 구조는 [Data Model](../architecture/data-model-v0.1.md#2026-10-02-업무-체크리스트-31-dec-062) §5, 권한은 [Security / Privacy](../architecture/security-privacy-v0.1.md#2026-10-02-업무-처리-권한-31-dec-062) §1의 2026-10-02 절에 둔다. 유효 `TASK_WRITE`는 DEC-029 보강의 role 기본값 + 사람별 GRANT − REVOKE로 판정한다. ARCHIVED 차단 코드는 `EVENT_ARCHIVED`, 접근 회수 코드는 `NOT_A_MEMBER`다(DEC-063). ENDED는 업무 쓰기를 막지 않는다. 체크리스트 구조 편집은 #31 범위 밖이다. 서버 구현·검증은 후속이다.

### Evidence

[#31 계약 초안](https://github.com/BeomhyunPark/SCENE/issues/31#issuecomment-5946042935), [#31 결정 기록 (10/2 현)](https://github.com/BeomhyunPark/SCENE/issues/31#issuecomment-5946079736), [#30 정합 메모](https://github.com/BeomhyunPark/SCENE/issues/31#issuecomment-5946074503).

### Follow-up (2026-12-08): 업무 담당자는 주 담당자 한 명과 부담당자 여러 명, 지정되면 알림 (#834)

사용자 결정(2026-12-08): 처음엔 "여러 명"이었고, 같은 날 "주 담당자 1명 밑에 부담당자 여러 명"으로 정했다. 아래 네 가지는 사용자가 추천안을 골랐다.

- 저장은 `task_assignees`(업무·운영자 한 쌍에 한 행, `is_primary`로 주 담당자 표시, 업무당 주 담당자 하나). 예전 `tasks.assignee_user_id`는 주 담당자로 옮긴 뒤 지웠다. API는 요청 `primaryAssigneeUserId`·`secondaryAssigneeUserIds`, 응답 `assignees`([api.md 업무](../../backend/docs/api.md#업무)).
- 부담당자는 주 담당자가 있을 때만 둔다. 주 담당자를 비우면 부담당자도 같이 비운다.
- 주 담당자가 운영자에서 빠지거나 공간을 떠나면 주 담당자 칸만 빈다. 부담당자를 자동으로 올리지 않는다. 누구를 올릴지는 운영자가 정한다.
- 체크·완료·다시 열기의 담당자 예외는 주·부 상관없이 담당자면 된다. 탈퇴 막기(`RESPONSIBILITY`)도 주·부 상관없이 열린 업무 담당이면 막는다. 회고 초안 숫자는 업무 수라서 담당자 수와 상관없다. `TASK_ASSIGNEE_CLEARED`는 업무마다 한 줄이고 detail에 `primary`를 더했다.
- 지정 알림은 행사 운영자 알림(DEC-080 §7)의 `TASK_ASSIGNED`. "…님이 나를 주 담당자로 지정했어요" / "…부담당자로 지정했어요" · 업무 제목. 지정한 본인, 이미 담당자인 사람(주 담당자에서 부담당자로 내려간 사람 포함)에게는 없다. 부담당자에서 주 담당자로 올라간 사람은 받는다. 휴대폰 푸시·이메일은 없다. 조직 알림(DEC-102)이 아니라 행사 알림에 둔 이유: 조직 알림은 조직 `OWNER`만 받아 담당자 대부분에게 닿지 않는다.
- 목록·행사 홈은 "김하나 외 2명"(주 담당자가 빠져 부담당자만 남으면 "부담당자 2명"). 상세는 주 담당자 선택 칸과 부담당자 칩.

### Follow-up (2026-12-10): 체크 항목은 만든 뒤에도 더하고 고치고 지운다 (#998)

사용자 요청("나도 체크리스트 넣게 해줘 아니면 지라처럼 하위 업무 만들게 해주던지"). 하위 업무는 업무 구조를 크게 바꿔 하지 않고, 위 Consequence의 "체크리스트 구조 편집은 범위 밖"을 연다. 아래 두 가지는 사용자가 골랐다(2026-12-10).

- 항목 추가·이름 변경·삭제는 체크와 같은 사람이다: 유효 `TASK_WRITE` 또는 그 업무의 담당자(주·부). 추천안(`TASK_WRITE`만) 대신 담당자도 고칠 수 있게 했다.
- 완료된 업무의 항목은 잠긴다(409 `INVALID_TASK_STATE` `TASK_DONE`). 다시 진행한 뒤 고친다(추천안). 취소된 업무는 #695대로 읽기 전용(`TASK_CANCELLED`), 보관된 행사는 `EVENT_ARCHIVED`.
- 요청은 `version`을 받지 않는다(업무 `PATCH`와 같다). 추가·삭제는 진행 수를 바꾸므로 `version`을 1 올려 오래된 화면의 완료가 `TASK_VERSION_CONFLICT`가 되게 하고, 이름 변경은 올리지 않는다. 남은 항목이 모두 체크돼도 자동 완료는 없다. 업무당 20개, 1~200자(DEC-100과 같음). 감사 기록은 업무 수정처럼 남기지 않는다.
- 업무 추가 창에도 체크리스트 칸을 둔다(Figma P07-D02 "체크리스트"). 기존 `POST …/tasks`의 `checklist`로 보낸다. 경로는 [api.md 업무](../../backend/docs/api.md#업무).

### Follow-up (2026-12-11): 업무에는 중요 표시(별표) 하나만 둔다 (#1138)

사용자 결정: Jira식 단계형 중요도(높음·보통·낮음) 대신 별표 하나. 총괄 운영자가 "놓치면 행사가 안 되는 일"(숙소 계약, 버스 예약 등)에 별표를 달고, 회의 전에 그 업무부터 확인한다.

- 저장은 `tasks.starred`(불리언, 기본 꺼짐). API는 만들기·고치기 모두 `starred`(`true`·`false`), 목록·상세 응답에 `starred`([api.md 업무](../../backend/docs/api.md#업무)).
- 켜고 끄는 사람과 때는 업무 수정과 같다: 유효 `TASK_WRITE`. 담당자 예외는 없다. 취소된 업무는 읽기 전용(`TASK_CANCELLED`), 보관된 행사는 `EVENT_ARCHIVED`. 제목처럼 `version`을 올리지 않고 감사 기록도 남기지 않는다.
- 화면은 만들기 창, 목록 행, 상세 제목 옆에 같은 별 버튼 하나. 목록(그리고 "날짜 없는 업무")은 별표 업무를 위로 올리고 그 안에서는 원래 순서(날짜·시각)를 지킨다. 월 달력은 순서를 바꾸지 않고 막대 앞에 작은 별만 붙인다.
- 행사 복제는 별표도 가져온다.
- 하지 않는 것: 단계형 우선순위, 별표 알림, 별표만 모은 새 화면.

---

## DEC-063 — 행사 lifecycle command는 다섯 전이만 쓰고 보관 중 접근 추가는 막는다

**Date:** 2026-10-02

**Status:** CONFIRMED — 기술 계약 (QA·현 수락 전. 서버 구현은 #2 게이트 뒤)

### Context

종료·재개·보관의 제품 전이는 DEC-049~053에 있고, endpoint·동시성·Owner 이전·본인 이탈은 #30에 남아 있었다. L1~L9가 추천안대로 확정됐다.

### Decision

- 활성화·종료·재개·보관·보관 해제는 Event OWNER만 실행한다. `EVENT_LIFECYCLE`은 개인별 GRANT 대상이 아니다. Space OWNER는 사유·audit·Event OWNER 알림 기록이 있으면 활성화·종료·재개를 대신 실행할 수 있다. 보관과 보관 해제는 Event OWNER 또는 Space OWNER가 한다.
- 종료 확인은 `acknowledgeWarnings: true`다. 경고 건수는 실행 시점 스냅샷으로 남고, 종료를 막지 않는다.
- ARCHIVED에서는 접근을 줄이는 변경과 Owner 이전·이탈을 허용하고, 접근을 늘리는 변경은 409 `EVENT_ARCHIVED`다. 보관은 대기 초대를 회수한다. 업무 쓰기도 이 코드로 막는다.
- 수락된 인수인계 14일 중에도 넘긴 사람은 떠날 수 있고, 떠나는 순간 인수인계 권한은 끝난다. 공동 Owner가 있어도 이전 없이 떠나면 409 `OWNER_ROLE_HELD`다.
- 방치된 DRAFT는 새 전이를 만들지 않고 DEC-061 삭제 요청으로 정리한다. ENDED 이후 재제출은 409 `EVENT_ENDED`다. 참가 취소·재참가는 별도 이슈다.

### Alternatives

동시 종료의 늦은 요청에 409를 주는 안, 종료 확인을 미리보기 건수와 묶는 안, ACTIVE에서 바로 보관하는 안, DRAFT→ENDED 전이를 추가하는 안은 채택하지 않았다.

### Reason

종료는 신청 차단처럼 영향이 크고, 보관된 행사 때문에 Owner가 조직을 떠나지 못하는 상태를 막아야 한다. 서버는 조직 Owner의 "부재"를 판별할 수 없으므로 사유와 기록으로 대행을 구분한다.

### Consequence

상세 계약은 [API Architecture](../architecture/api-architecture-v0.1.md#2026-10-02-행사-lifecycle-command-30-dec-063), 저장은 [Data Model](../architecture/data-model-v0.1.md#2026-10-02-행사-lifecycle-30-dec-063), 권한은 [Security / Privacy](../architecture/security-privacy-v0.1.md#2026-10-02-개인별-권한-현-결정-dec-029-정합)의 DEC-063 항을 따른다. QA와 현이 이 계약과 DEC-062를 수락하기 전에는 lifecycle·업무 서버 코드를 시작하지 않는다. 알림 전달 채널은 OPEN이다.

### Follow-up (2026-12-10): 신청 열기와 행사 운영 시작 분리 (#917, DEC-111)

방치된 DRAFT를 삭제로만 정리한다는 전제는 DRAFT에서 신청을 받게 되며 바뀌었다. DRAFT → ENDED를 더한다(DEC-111 §4, 사용자 결정 2026-12-10). 다섯 전이는 그대로이고 END의 시작 상태만 DRAFT·ACTIVE 둘이다. REOPEN의 다음 상태는 날짜로 정한다(§5).

### Evidence

[#30 결정 기록 (10/2 현)](https://github.com/BeomhyunPark/SCENE/issues/30#issuecomment-5946089035), [#30 계약 초안](https://github.com/BeomhyunPark/SCENE/issues/30#issuecomment-5946067458).

### Follow-up (2026-12-10)

- 방치된 DRAFT를 "삭제 요청으로 정리한다"(위 Consequence)는 #888 휴지통이 ENDED·ARCHIVED만 받아 실제로는 길이 없었다. #905에서 DRAFT도 휴지통으로 보내게 했다(ACTIVE만 409 `INVALID_STATE_TRANSITION`). 되살리면 DRAFT 그대로 돌아오고, 휴지통에 든 행사는 플랜의 진행 행사 수에서 빠진다. 무료 플랜 한도에 이미 찼으면 준비 중 행사를 되살릴 때 409 `PLAN_LIMIT_REACHED`다.

---

## DEC-064 — MVP 참여자 인증은 링크 접근 키 하나로 한다

**Date:** 2026-10-06

**Status:** SUPERSEDED by DEC-078 (2026-11-19) — 참가자는 이름·전화번호·숫자 6자리로 들어온다. 아래는 2026-10-06 결정 기록이다

### Context

참여자는 SCENE 운영계정이 없고 행사별 링크로 들어온다. 기존 문서는 Participant Access를 128비트 이상 난수·`key_hash` 저장·POST body 검증으로 두었지만 "raw key URL 전달 금지"라고만 써서 링크로 키를 어떻게 건네는지가 비어 있었고, 키 재발급은 OPEN이었다. 프로토타입에는 인증번호(SMS) 화면이 있으나 서버 계약은 없었다.

### Decision

- MVP 참여자 인증은 링크에 담은 접근 키 하나다. 전화번호 OTP와 SMS vendor는 MVP에 없다.
- 키는 CSPRNG 128비트 난수다. DB에는 hash(`key_hash`)만 저장하고 raw key는 저장하지 않는다.
- 키는 링크의 fragment(`#…`)에 넣는다. fragment는 서버로 전송되지 않아 서버 로그·프록시·Referer에 남지 않는다. 클라이언트가 키를 읽어 `POST /api/v1/public/events/{eventId}/participant-sessions`의 body로 보내고, 서버는 hash를 검증한 뒤 Participant session cookie를 발급한다. 클라이언트는 키를 읽은 즉시 `history.replaceState`로 fragment를 지우며, analytics·오류 리포팅 초기화와 third-party script의 `location.hash` 접근은 그 뒤에만 가능하다(QA 조건 (#55)).
- 키는 URL path·query string, 서버·액세스 로그, analytics에 넣지 않고 응답으로 되돌려 주지 않는다. 틀린·없는·폐기된 키는 같은 401로 응답해 키 존재를 드러내지 않는다.
- 운영자는 키를 재발급할 수 있다. 재발급은 같은 transaction에서 이전 키와 그 키로 연 Participant session을 모두 즉시 폐기하고 audit에 남긴다.
- 단계: 세션 발급은 Phase 3에서 구현한다. P0-08은 participant 인증 체인을 모든 요청에 401을 돌려주는 stub으로만 둔다.

### 범위 밖

- 전화번호 OTP, SMS vendor 연동. 프로토타입의 인증번호 화면은 MVP 서버 계약이 아니다.
- 키 TTL, 세션 TTL, 키 복구, rate limit 숫자, 재발급 endpoint 경로와 Permission은 OPEN이다.

### Follow-up (2026-10-21): 참여자 세션을 MVP로 앞당김

- 위 "단계"의 Phase 3 문장을 고친다. 참여자 세션 발급(`POST /api/v1/public/events/{eventId}/participant-sessions`), `GET /api/v1/participant/me`, `POST /api/v1/participant/auth/logout`는 Phase 3보다 앞서 MVP에 넣었다(#194 화면, 서버 경로는 이미 열려 있음).
- 키·fragment·hash·401 규칙은 그대로다. 세션 쿠키 이름과 속성은 DEC-067을 따른다.
- 키 TTL, 세션 TTL, 키 복구, rate limit, 재발급 endpoint는 여전히 OPEN이다.

현 결정 2026-10-21.

### Consequence

상세 계약과 회귀 표는 [API Architecture](../architecture/api-architecture-v0.1.md#2026-10-06-mvp-참여자-인증-dec-064)(§3 포함), 보안 기준은 [Security / Privacy](../architecture/security-privacy-v0.1.md#3-participant-access) §3, 저장은 [Data Model](../architecture/data-model-v0.1.md#6-security-data) §6을 따른다. 서버 구현은 QA·현 확인 뒤다.

### Evidence

현 결정 2026-10-06 (SCENE 개발 리드 전달).

---

## DEC-065 — 업무 command 오류는 목표 상태 → version → 업무 상태 순으로 판정하고 Override 사유는 audit에 남긴다

**Date:** 2026-10-06

**Status:** CONFIRMED (현 결정 2026-10-06) — DEC-062·DEC-063 기술 계약 보강

### Context

- #31(DEC-062) 업무 계약의 판정 순서 문장 "409 업무 상태 → 409 version"이 같은 절의 회귀 #12(다른 사람이 항목을 해제한 뒤 이전 version으로 complete → 409 `TASK_VERSION_CONFLICT`)와 모순됐다. 문장대로라면 `INVALID_TASK_STATE`(`CHECKLIST_INCOMPLETE`)가 먼저 나온다.
- #30(DEC-063) `event_lifecycle_transitions.reason`은 "재개 사유 또는 Override 사유" 한 칸이라 Space OWNER가 재개를 대신 실행하면 두 사유 중 하나를 잃는다. `override.reason`을 audit 어디에 남기는지도 정해지지 않았다.

### Decision

- 업무 complete·reopen·항목 설정의 판정 순서는 404(없음) → 403(권한) → 이미 목표 상태면 200 → 409 `TASK_VERSION_CONFLICT` → 409 `INVALID_TASK_STATE`다.
  - 목표 상태 200은 `ALREADY_DONE`(DONE 업무에 complete), `ALREADY_OPEN`(TODO/DOING 업무에 reopen)이며 요청 version과 무관하고 version은 바뀌지 않는다. 항목 설정의 같은 값은 `NO_CHANGE`다.
  - 요청 version이 오래됐으면 업무 상태와 무관하게 `TASK_VERSION_CONFLICT`다(complete·reopen만. 항목 설정은 version을 받지 않는다).
  - version이 맞을 때만 `INVALID_TASK_STATE`(`reason: TASK_CANCELLED | TASK_DONE | CHECKLIST_INCOMPLETE`)를 판정한다.
  - 400 요청 값과 409 `EVENT_ARCHIVED`는 지금 문서 위치(403 뒤, 목표 상태 200 앞)를 유지한다. 보관된 행사의 재전송은 409 `EVENT_ARCHIVED`다(DEC-063).
- Space OWNER가 재개를 대신 실행하면 재개 사유는 전이 행 `reason`에, `override.reason`은 audit 항목 details(`actedAs`와 함께 `overrideReason`)에 저장한다. 모든 Override command에서 `override.reason`은 audit details에 남긴다.
- `override.reason`은 받는 모든 command에서 1~500자로 검사하고 어기면 400 `VALIDATION_FAILED`다. 재개에서만 검사하는 것이 아니다.

### Alternatives

기존 문장(업무 상태 → version)은 회귀 #12와 모순되고, 오래된 화면에서 온 요청에 현재와 다른 원인의 오류를 줄 수 있어 채택하지 않았다. 전이 행 `reason` 한 칸에 두 사유 중 하나만 남기는 안은 필수 정당화나 재개 사유 중 하나를 잃어 채택하지 않았다.

### Reason

lifecycle command(DEC-063)의 `ALREADY_IN_STATE` → `CONCURRENT_MODIFICATION` → `INVALID_STATE_TRANSITION`과 같은 방식으로 맞춰 재시도·늦은 요청을 한 가지 규칙으로 처리한다. 오래된 version이면 클라이언트는 409 본문 `task`로 현재 상태를 다시 그린다. Override 사유는 대행의 필수 정당화라 잃지 않게 한다.

### Consequence

업무 판정 순서·오류표·회귀(#12·#14·#15 수정, #40·#41 추가)는 [API Architecture](../architecture/api-architecture-v0.1.md#2026-10-02-업무-체크리스트-저장-계약-31-dec-062) §8, Override 사유 저장·검증과 회귀(#17~#19)는 [API Architecture](../architecture/api-architecture-v0.1.md#2026-10-02-행사-lifecycle-command-30-dec-063), 전이 행 `reason`은 [Data Model](../architecture/data-model-v0.1.md#2026-10-02-행사-lifecycle-30-dec-063), 권한은 [Security / Privacy](../architecture/security-privacy-v0.1.md#2026-10-02-개인별-권한-현-결정-dec-029-정합)의 DEC-063 항을 따른다. 문서만 바꿨으며 서버 코드 정합은 후속이다.

### Evidence

현 결정 2026-10-06. [#31](https://github.com/BeomhyunPark/SCENE/issues/31), [#30](https://github.com/BeomhyunPark/SCENE/issues/30).

---

## DEC-066 — SCENE은 AI 기능을 포함하고 첫 AI 범위는 C1과 C7이다

**Date:** 2026-10-15

**Status:** CONFIRMED (현 결정 2026-10-15) — §17 OPEN "AI 기능 포함 여부" 해소

### Context

§17과 [Product Definition](PRODUCT_DEFINITION.md) §10은 "AI 기능 포함 여부"를 OPEN으로 두었다. SCENE Product가 `main` @ `94be076` 기준으로 [AI 기능 제안](ai-feature-proposal.md)(후보 C1~C8, 비교, 추천 범위, 현 결정 항목)을 작성했다. 제약은 §5.5(사람의 운영 판단을 빼앗지 않고 조 편성에 Algorithmic Assignment를 전제하지 않음), DEC-025(Not Used ≠ Incomplete), DEC-060(협력자 연락처 비공개), DEC-061(참가자 데이터는 교회가 개인정보처리자, SCENE은 수탁자), DEC-064(접근 키 비노출)다.

### Decision

- SCENE은 AI 기능을 포함한다.
- 첫 AI 범위(MVP+AI)는 다음 두 기능이다.
  - **C1** 행사 작성 시 시작 업무·체크리스트 추천(운영자).
  - **C7** 신청서 빌더의 개인정보 가드레일: 신청 질문이 민감정보를 묻으면 경고한다(차단하지 않음).
- **Hard rule (C1·C7):** 참가자 개인정보(PII)를 AI 공급자에게 보내지 않는다. C1은 행사 메타데이터(유형, 코드에서 계산한 기간 구간 등)만, C7은 필드 라벨만 보낸다.
- AI는 제안하고 사람이 확정한다. AI 출력이 스스로 상태를 쓰지 않으며, 실패·지연 시 현재의 수동 화면으로 돌아간다. C1 추천은 선택 사항이며 "미완료"로 표시하지 않는다(DEC-025).
- 모델 방향: TypeSafe **Jev 우선**. 생성이 아니라 분류·typed decision(Choice/Score/Noul)으로 쓰고, 버전이 고정된 model ID(예: `jev-1.13.0`)를 쓴다. 움직이는 alias(`jev-latest`)는 쓰지 않는다.
- C2~C6, C8은 backlog다. C3(조 편성 균형 힌트)는 AI 없이 코드로만 한다(§5.5, Algorithmic Assignment 없음).

### OPEN (이 DEC에서 정하지 않음)

- 최종 공급자 선택(Jev 단독 또는 LLM과의 hybrid).
- 미국 공급자에 대한 재위탁 동의와 처리위탁 계약 변경. TypeSafe DPA에는 PIPA 조항이 없어 법률 검토가 필요하다.
- 행사·조직별 비용 상한.
- 기능별 전송 필드 allowlist와 redaction 정책.
- 조직별 AI on/off(제안: 기본 off).
- 한국어 평가 기준. Jev 문서가 영어 외 품질이 낮을 수 있다고 하므로 도입 확정 전에 한국어 test set이 필요하다.
- 의존성: C1은 체크 항목 추가 HTTP route가 필요하며 아직 API에 없다(설계는 후속).

### Follow-up (2026-10-20): Laya 나중에 검토

- 나중에 검토할 후보 모델은 [Laya](https://laya.convaiinnovations.com/)다(Apache 2.0, 자체 호스팅, [모델](https://huggingface.co/convaiinnovations/laya)). 주 대상은 C7이다.
- 지금은 C1을 고정 템플릿으로, C7을 로컬 규칙으로 출시한다. 교체 지점은 `suggestTasks` / `checkFieldPrivacy` 인터페이스다.
- 나중 검토의 전제: 한국어 gold set(라벨 약 200개), 파인튜닝, 규칙 대비 PoC.
- 제안 기준: 규칙 대비 재현율 +10%p 이상, 오탐률 ≤10%, 높은 신뢰도 오답 ≤3%, p95 ≤300ms, CPU 전용 호스트에서 RAM ≤3GB.
- 붙인다면 Spring만 호출하는 sidecar로 두고, provider adapter 뒤에 둔다.

### Follow-up (2026-12-03): 공지 다듬기는 Claude API

- 첫 실제 AI 기능은 사용자가 승인한 "공지 초안 다듬기"다. 글을 만들어야 해 Jev로는 할 수 없으므로 이 기능에 한해 공급자를 Anthropic Claude API로 정했다. 보내는 것·상한·키 없을 때·로그는 [DEC-099](#dec-099--공지-다듬기는-운영자가-쓴-제목본문을-claude-api로-한-번-보내-공지문과-단체-대화방-공유-문구-초안을-받고-운영자가-고쳐서-발행한다). 위 OPEN의 재위탁 법률 검토는 그대로 남는다.
- 같은 공급자·키를 쓰는 "일정표 붙여넣기"도 있다([DEC-104](#dec-104--일정표-붙여넣기는-운영자가-붙여-넣은-일정표-글을-claude-api로-한-번-보내-일차별-항목-초안을-받고-코드가-시각일차를-검사한-표에서-운영자가-골라-작업본에-더한다)). 보내는 것은 붙여 넣은 일정표 글과 행사 이름·기간이고 참가자 정보는 없다.

### Follow-up (2026-12-04): 조 자동 편성(C3)은 AI 초안으로 바뀐다

- 위 "C3는 AI 없이 코드로만"을 사용자가 바꿨다. 조장은 사람이 정하고, 미배정 참가자의 첫 배치를 AI가 가명 속성(임시 번호·성별·또래 코드·새가족·참석 구간)만 받아 작업본에 만들며, 실패하면 코드 분배를 쓴다. [DEC-103](#dec-103--조-자동-편성은-운영자가-조장을-먼저-정한-뒤-ai가-미배정-참가자를-성별은-고르게또래는-섞어-작업본에-나누고-코드가-결과를-검사보정하며-사람이-고쳐-공개한다). 재위탁 OPEN은 그대로이며 DEC-103에 가명 속성 전송을 더해 적었다.

### Alternatives

AI 없이 출시하는 안은 시장 기대에 맞지 않아 채택하지 않았다. 제안서의 3순위 C8(참가자 질문 라우터)은 참가자 데이터가 공급자로 가 재위탁 결정이 먼저 필요해 backlog로 두었다. C3의 AI 편성은 §5.5와 충돌해 채택하지 않았다.

### Reason

시장이 AI 기능을 기대하며, AI가 없으면 사용자가 도입하지 않는다(현). C1·C7은 참가자 PII 없이 기존 API 위에서 첫날 가치("AI가 시작을 돕는다")와 교회 관리자의 신뢰를 함께 만든다.

### Consequence

후보·비교·근거는 [AI 기능 제안](ai-feature-proposal.md)에 둔다. 위 OPEN과 C1의 체크 항목 추가 route는 후속 결정·설계다. 문서만 바꿨으며 코드는 없다.

### Evidence

현 결정 2026-10-15. [AI 기능 제안](ai-feature-proposal.md)(SCENE Product, `main` @ `94be076`).

---

## DEC-067 — 개발용 로그인은 Spring profile로만 열고 세션 쿠키 이름을 `SCENE_SESSION`·`SCENE_PSESSION`으로 정한다

**Date:** 2026-10-21

**Status:** CONFIRMED (현 결정 2026-10-21)

### Context

2026-10-21 구현 리뷰(`main` @ `db67aba`)가 다음을 찾았다.

- `POST /api/v1/operator/auth/login`은 아무 `userId`나 받아 그 사용자로 로그인시키고, `permitAll`이며 profile·flag 제한이 없다. 모든 profile에서 UUID만 알면 그 계정이 된다.
- 같은 요청의 `email`을 세션에 두고 초대 수락이 이 값과 초대 이메일을 비교한다. 토큰을 가진 사람이 초대받은 이메일을 보내면 초대를 수락할 수 있다.
- 로그인을 수동으로 처리해 session id가 바뀌지 않는다(session fixation).
- 프론트엔드는 `VITE_DEV_LOGIN=1`이면 어떤 build에서도 개발용 로그인을 켜고, 개발용 패널이 seed fixture를 import해 production bundle에 seed 사용자와 UUID가 들어간다.
- 세션 쿠키 이름이 `placeholder-operator-session`·`placeholder-participant-session`이고 prod가 덮어쓰지 않는다.
- 회고 GET/PUT은 서버에 없고 MSW mock(`unverified`)뿐이다.

### Decision

- **개발용 로그인은 Spring profile로만 연다.** `local`·`test` profile에서만 개발용 로그인 경로가 존재한다. 다른 모든 profile(stg, prod 등)에서는 경로 자체가 없어 404다. 켜는 환경 변수나 property flag는 두지 않는다.
  - 로그인 body의 `email`도 개발용 로그인과 함께 `local`·`test`에서만 의미가 있다. 다른 profile에서는 클라이언트가 보낸 이메일을 믿지 않으며, 검증된 이메일이 없으면 초대 수락은 `EMAIL_NOT_VERIFIED`다.
  - 프론트엔드는 `VITE_DEV_LOGIN` production 경로를 없애고 `import.meta.env.DEV`일 때만 개발용 패널을 켠다. 개발용 패널과 seed 데이터는 dev build에서만 lazy-load해 production bundle에 들어가지 않는다.
  - 실제 인증(비밀번호 로그인 등)과 검증된 이메일은 외부 사용자에게 열기 직전에 넣는다. 그 전까지 서버는 공개 노출하지 않는다.
- **세션 쿠키:** 운영자 세션은 `SCENE_SESSION`, 참여자 세션은 `SCENE_PSESSION`이다. 둘 다 `SameSite=Lax`, `Secure`, `HttpOnly`다. 로그인 성공 시 `request.changeSessionId()`로 session id를 바꾼다.
- **회고:** 지금은 draft 전용(mock, `unverified` 표시)으로 둔다. 회고 저장 API는 아직 만들지 않는다.
- **다음 slice 순서:** (a) 개발용 로그인 gate와 세션 수정 → (b) 신청 목록 → (c) 초대 생성 → (d) 회고 API(나중).

### 범위 밖

- 문구 정리(초대, 나가기, 종료, 회고, 신청, 개인정보 경고)는 진행 중인 UI/UX 리뷰 뒤에 한다. 이 DEC에 넣지 않는다.
- 비밀번호 로그인·이메일 검증의 방식은 OPEN이다. 운영자 세션 만료는 아래 Follow-up (2026-11-02)에서 정했다.

### Alternatives

`scene.dev-login.enabled` 같은 property flag로 켜는 안은 stg·prod 설정 실수 하나로 사칭이 열리므로 채택하지 않았다. `__Host-` 접두 이름은 참여자 쿠키 경로가 `/api/v1/participant`라 `Path=/` 조건과 맞지 않아 쓰지 않았다.

### Reason

실제 인증이 들어오기 전까지 사칭 경로가 운영 환경에 존재하지 않게 하는 가장 단순한 방법이 profile gate다. 쿠키 이름·속성을 지금 정해 자리표시자가 운영에 남지 않게 한다.

### Consequence

서버 구현(profile gate, 404 IT, 이메일 spoof 차단 테스트, 쿠키 이름, `changeSessionId`)과 프론트엔드 정리는 slice (a) PR에서 한다. 그 전까지 [backend/docs/api.md](../../backend/docs/api.md)는 "결정 문서와 다른 점"에 차이를 적는다. 참여자 세션의 단계 변경은 DEC-064 Follow-up (2026-10-21)에 있다. 문서만 바꿨으며 코드는 없다.

### Follow-up (2026-11-02): 운영자 세션 만료 60분

- 운영자 세션(`SCENE_SESSION`)은 마지막 요청 뒤 60분 동안 요청이 없으면 만료된다. `spring.session.timeout: 60m`이다.
- 참여자 세션(`SCENE_PSESSION`) TTL, 접근 키 TTL은 DEC-064대로 여전히 OPEN이다.

현 결정 2026-11-02.

### Follow-up (2026-11-16): 회고 저장 API (#237)

slice (d)를 연다. 위 Decision의 "회고는 draft 전용, 저장 API는 아직 만들지 않는다"는 이 Follow-up으로 대체한다.

- 행사당 회고 글 하나를 서버에 저장한다. `GET`·`PUT /api/v1/operator/events/{eventId}/retrospective`. 응답은 `{ text, version, updatedAt, updatedByDisplayName }`다.
- 쓰기는 effective `EVENT_UPDATE`(행사 OWNER 기본, 개인별 GRANT 가능)다. (2026-11-20 → [DEC-079 Follow-up 2026-11-20](#follow-up-2026-11-20-manager는-owner-전용-둘만-빼고-전부를-기본으로-갖는다-i2): MANAGER도 기본으로 쓴다.) 읽기는 effective `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`이다. 회고 전용 권한 키는 만들지 않는다.
- 쓰기는 `ENDED`에서만 한다(DEC-051). `ARCHIVED`는 `409 EVENT_ARCHIVED`, `DRAFT`·`ACTIVE`는 `409 INVALID_STATE_TRANSITION`이다. 읽기는 모든 상태에서 된다.
- `PUT`은 `{ text, expectedVersion }`를 받고 저장된 version과 다르면 `409 CONCURRENT_MODIFICATION`이다. `text`는 0~10,000자(잠정)다.
- 아직 없는 회고는 `200 { text: "", version: 0, updatedAt: null, updatedByDisplayName: null }`이다.
- 저장마다 audit `EVENT_RETROSPECTIVE_UPDATED`를 남기고 details에는 새 version만 둔다. 본문은 audit·로그·오류 응답에 넣지 않는다.
- 버린 안: OWNER만 쓰기(GRANT로 넓힐 수 없음), MANAGER 기본 쓰기(RoleDefaults 변경 — 2026-11-20 [DEC-079 Follow-up 2026-11-20](#follow-up-2026-11-20-manager는-owner-전용-둘만-빼고-전부를-기본으로-갖는다-i2)에서 채택), `ACTIVE`에서도 쓰기(DEC-051 범위 확대), 운영자별 여러 글·섹션 구조, 없는 회고 `404`, audit 없음.

현 결정 2026-11-16.

### Evidence

현 결정 2026-10-21. SCENE 구현 리뷰 2026-10-21(S1~S6, S8).

---

## DEC-068 — 신청서 질문은 유형 9종과 조건부 표시를 갖고 신청 접수 후 유형 변경·보기 삭제·표시 조건 변경을 잠근다

**Date:** 2026-11-16

**Status:** CONFIRMED (현 결정 2026-11-16)

### Context

2027년 1월 하순 수련회를 SCENE으로 운영하고 12월 15일쯤 신청을 연다([#230](https://github.com/BeomhyunPark/SCENE/issues/230)). 지금 신청서는 SYSTEM 이름·전화와 CUSTOM 자유 텍스트 질문 1개뿐이다. `V3__forms.sql`의 `fields_one_custom`이 CUSTOM을 1개로 막고, 답은 `answers.value` jsonb에 `{"text": "…"}`로 저장된다.

참고한 실제 수련회 신청서는 질문 약 35개 중 7개만 모두에게 보이고, 나머지는 참석 방식 → 교통편 → 동승 순서로 앞 답에 따라 열린다. 교통편 보기도 참석 방식에 따라 바뀐다([#223 댓글](https://github.com/BeomhyunPark/SCENE/issues/223#issuecomment-6905714860)). 처음에는 조건부 질문을 다음 단계로 미뤘지만, 이 분석을 보고 사용자가 1차 범위로 옮겼다([#223 댓글](https://github.com/BeomhyunPark/SCENE/issues/223#issuecomment-6905749109), [#229](https://github.com/BeomhyunPark/SCENE/issues/229)). [#224](https://github.com/BeomhyunPark/SCENE/issues/224) 본문의 "조건부 질문 보류"는 이 결정 전 내용이라 따르지 않는다.

### Decision

- **질문 유형은 9종이다.** 단답형, 서술형, 단수선택, 복수선택, 드롭다운, 날짜, 기간, 숫자, 예/아니오. 신청서당 CUSTOM 1개 제한을 없앤다.
- **참고 사례에서 나온 요구는 새 유형 없이 설정으로 처리한다.** 도착·출발 시각은 `includeTime`, 개인정보 동의는 예/아니오의 `style: CONSENT`, 일자별 프로그램·식사는 보기 `group`, 전화·숫자만 입력은 단답형 `format`, 보기 2~3개 버튼 표시는 `display: BUTTONS`.
- **보기는 서버가 준 고정 `optionId`(`opt_…`)를 갖고 답은 id로 저장한다.** 보기 문구를 고쳐도 받은 답이 유지된다.
- **조건부 표시를 1차에 넣는다.** 질문과 보기 모두 `showWhen`을 가질 수 있다. 서버가 제출된 답으로 조건을 다시 계산하고, 숨겨진 질문은 검증하지 않으며 그 답은 거절하지 않고 저장하지 않는다.
- **잠금 기준은 그 신청서에 `SUBMITTED` 신청이 1건 이상 있는지다.** 잠기면 유형 변경, 있던 보기 삭제, 질문·보기의 `showWhen` 변경, 질문 삭제를 `409 FIELD_LOCKED`로 거부한다. 질문 삭제 대신 숨기기를 쓴다. 제목·설명·필수·순서, 보기 추가·문구 수정·숨기기는 허용한다.
- **C7 개인정보 경고(DEC-066)는 질문 제목·설명과 보기 문구에 적용한다.** 경고만 하고 저장을 막지 않는다. 확인에는 운영자가 쓴 문구만 보내고 행사·참가자 답은 보내지 않는다.

#### 1. 유형별 config와 답 값

모든 질문 공통: `label`(1–200자, 앞뒤 공백 제거), `description`(0–500자, 빈 값은 `null`), `required`(기본 `false`), `position`, `hidden`(기본 `false`), `showWhen`(기본 `null`).

| `answerType` | 이름 | `config` 키 (기본값) | 답 `value` |
|---|---|---|---|
| `SHORT_TEXT` | 단답형 | `maxLength` 1–200 (200), `format` `NONE`·`PHONE`·`DIGITS` (`NONE`), `placeholder` ≤100자 (`null`) | `{"text"}` |
| `LONG_TEXT` | 서술형 | `maxLength` 1–2000 (1000), `placeholder` | `{"text"}` |
| `SINGLE_CHOICE` | 단수선택 | `options`, `allowOther` (`false`), `display` `LIST`·`BUTTONS` (`LIST`) | `{"optionId"}` 또는 `{"other"}` |
| `MULTI_CHOICE` | 복수선택 | `options`, `allowOther` (`false`), `minSelect` 0–보기 수 (0), `maxSelect` (`null` = 제한 없음, `minSelect` 이상) | `{"optionIds": [...], "other"?}` |
| `DROPDOWN` | 드롭다운 | `options` | `{"optionId"}` |
| `DATE` | 날짜 | `includeTime` (`false`), `min`·`max` (`null`, `min ≤ max`) | `{"date"}` 또는 `includeTime`이면 `{"dateTime"}` |
| `DATE_RANGE` | 기간 | `includeTime` (`false`), `min`·`max` (`null`) | `{"start", "end"}`, `start ≤ end` |
| `NUMBER` | 숫자 | `min`·`max` (`null`, 절댓값 ≤ 10억), `unit` ≤10자 (`null`) | `{"number"}` 정수만 |
| `YES_NO` | 예/아니오 | `style` `YES_NO`·`CONSENT` (`YES_NO`), `yesLabel`·`noLabel` ≤20자 (`null`) | `{"value": true/false}` |

- 보기: `{ "optionId", "label"(1–100자), "group"(≤50자, `null`), "hidden"(`false`), "showWhen"(`null`) }`, 질문당 1–50개. 새 보기는 `optionId` 없이 보내면 서버가 발급한다. 모르는 `optionId`는 `400`이다.
- `allowOther`의 직접 입력 글은 1–200자다.
- 날짜·시간은 행사 현지 시각(Asia/Seoul)이다. `date`는 `YYYY-MM-DD`, `dateTime`은 `YYYY-MM-DDTHH:mm`이고 offset이 없다.
- 날짜 범위 기본값 = 행사 기간: 서버는 `min`·`max`를 채우지 않는다. 운영자 빌더(#226)가 질문을 만들 때 행사 기간을 기본값으로 넣는다.
- 숫자는 정수만 받는다. 소수 설정은 두지 않는다.
- `config`에 유형과 맞지 않는 키가 있으면 `400`이다. 유형을 바꾸면(잠기기 전) config는 새 유형 기본값으로 다시 만든다.
- 한도: 신청서당 질문 최대 100개(SYSTEM 포함).

**기존 답과 SYSTEM 질문:** 기존 CUSTOM 질문은 `SHORT_TEXT`, `required=false`로 옮기고 답 값은 바꾸지 않는다. SYSTEM 이름은 `SHORT_TEXT`(`maxLength` 200, `format NONE`), 전화는 `SHORT_TEXT`(`maxLength` 50, `format PHONE`, 숫자 4개 이상)이고 둘 다 늘 `required`다. 둘 다 `{"text"}` 그대로라 신청 목록의 `name`(`value.text`)과 한 건 조회가 바뀌지 않는다. SYSTEM은 제목만 고칠 수 있고 유형·필수·조건·숨김·삭제는 안 된다(→ [DEC-070](#dec-070--운영자는-신청서-설정으로-질문을-자동으로-만들고-기본항목은-이름전화또래다)이 설명·안내 문구 수정과 순서 변경, 또래 항목을 더했다). 제출 요청은 예전 `{fieldId, text}`도 계속 받는다.

#### 2. 필수·설명·순서

- 필수와 설명은 언제든 바꿀 수 있다. 바뀐 필수는 새 제출부터 적용하고, 받은 답은 다시 검사하지 않는다. 글자 수·선택 수·범위를 좁혀도 같다.
- 순서는 SYSTEM 이름·전화를 맨 앞에 두고 CUSTOM끼리 바꾼다(→ DEC-070: 기본항목도 순서를 바꾼다). 순서를 바꾼 뒤에도 모든 조건은 앞 질문을 가리켜야 하며, 아니면 `400`이다.

#### 3. 조건부 표시

```json
"showWhen": { "fieldId": "…", "optionIds": ["opt_partial", "opt_worship"] }
"showWhen": { "fieldId": "…", "equals": true }
```

- 조건을 걸 수 있는 대상: `SINGLE_CHOICE`·`MULTI_CHOICE`·`DROPDOWN`·`YES_NO`. 텍스트·날짜·숫자 답에는 걸 수 없다.
- 형태: "질문 X의 답이 보기 A 중 하나"(보기 OR 한 단계) 또는 예/아니오 `equals`. 조건은 하나만이고 AND는 두지 않는다. 참고 사례는 조건을 이어 붙여(참석 방식 → 교통편 → 동승) 만들 수 있다.
- 복수선택 대상은 고른 보기 중 하나라도 `optionIds`에 있으면 참이다. 기타(직접 입력)는 조건에 쓰지 않는다.
- 대상은 순서상 앞 질문만 고를 수 있어서 순환이 생기지 않는다. 대상이 숨겨지거나 답이 없으면 조건은 거짓이다(연쇄로 숨김).
- **보기 단위 조건을 둔다.** 참석 방식별로 교통편 보기가 바뀌는 경우에 같은 질문 하나로 만든다. 질문을 나눠 만들면 명단·CSV의 교통편 열이 셋으로 갈라진다.
- 서버는 position 순서로 조건을 다시 계산하고 화면이 보낸 표시 여부를 믿지 않는다. 숨겨진 질문(숨김이거나 조건이 거짓)은 필수·범위 검사를 하지 않고 그 답을 버린다. 숨겨진 보기를 고른 답은 그 보기를 빼고 본다. 참가자 화면은 앞 답이 바뀌면 숨겨진 입력을 비운다.
- 다른 질문·보기의 `showWhen`이 가리키는 질문은 삭제할 수 없다(`409 CONFLICT`).

#### 4. 제출 검증 순서

1. 모르는 `fieldId`, 겹친 `fieldId`, 유형과 다른 값 모양 → 거절
2. 조건을 계산해 보이는 질문만 남긴다
3. 보이는 필수 질문에 답이 없으면 → 거절 (빈 글은 답 없음)
4. 유형별 범위: 글자 수, `format`, 보기 존재·숨김, 선택 수, 날짜·숫자 범위, `start ≤ end`, 필수 동의 체크

실패는 지금처럼 `400 APPLICATION_VALIDATION_FAILED`이고 `errors`는 없다. 질문별 오류 위치는 참가자 화면(#227)이 같은 규칙으로 먼저 보여 준다.

#### 5. 신청 접수 후 편집 (잠금 표)

잠금 = 그 신청서에 `SUBMITTED` 신청이 1건 이상. 운영자 신청서 상세는 `locked`로 알려 주고, 빌더(#226)는 잠긴 동작을 끄고 이유를 보여 준다.

| 동작 | 잠기기 전 | 잠긴 뒤 |
|---|---|---|
| 질문 제목·설명 수정 | 허용 | 허용 |
| 필수 여부 변경 | 허용 | 허용 (새 제출부터) |
| 질문 추가, 순서 변경 | 허용 | 허용 (조건은 앞 질문 유지) |
| 질문 숨기기·다시 보이기 | 허용 | 허용 |
| 보기 추가, 보기 문구 수정 | 허용 | 허용 |
| 보기 숨기기·다시 보이기 | 허용 | 허용 |
| 글자 수·선택 수·범위 변경 | 허용 | 허용 (받은 답은 다시 검사 안 함) |
| 질문 유형 변경 | 허용 | **`409 FIELD_LOCKED`** |
| 있던 보기 삭제 | 허용 | **`409 FIELD_LOCKED`** (숨기기 안내) |
| 질문·보기의 `showWhen` 변경 | 허용 | **`409 FIELD_LOCKED`** |
| CUSTOM 질문 삭제 | 허용 (실제 삭제) | **`409 FIELD_LOCKED`** (숨기기 안내) |
| SYSTEM 질문 삭제·유형 변경 | `409 CONFLICT` | `409 CONFLICT` |

ErrorCode는 `FIELD_LOCKED`(409) 하나다(#225가 추가한다). 동작별 코드는 두지 않는다.

#### 6. 숨긴 질문·보기와 받은 답

- 접수 후에는 질문을 지울 수 없으므로 받은 답이 없어지지 않는다. 잠기기 전에는 받은 답이 없어 실제로 지운다.
- 숨긴 질문은 공개 신청서에서 빠지고 새 답을 받지 않는다. 신청 원본 조회(#228)와 CSV(#233)에는 계속 열로 나오고 제목 뒤에 "(숨김)"을 붙인다.
- 숨긴 보기는 새 참가자에게 보이지 않는다. 이미 그 보기를 고른 답은 원본 조회·CSV에서 보기 문구 뒤에 "(숨김)"을 붙여 보인다.
- 원본 조회·CSV는 `optionId`를 현재 보기 문구로 바꿔 보여 준다. 날짜·기간은 읽기 좋은 형식으로 보인다.

### 범위 밖

- AND·NOT 조건, 텍스트·날짜·숫자 답에 거는 조건, 페이지 나누기·건너뛰기
- 파일 첨부, 서명, 표(그리드) 질문, 소수 숫자
- 답에 따른 자동 계산(참가비 등). 이번 수련회 참가비는 SCENE 밖에서 한다(#230).
- 제출 실패 응답에 질문별 `errors[].fieldId`를 넣는 것

### Alternatives

- 기본 4종(단답·서술·단수·복수) 또는 6종: 날짜·숫자를 자유 텍스트로 받아 명단 정리가 어렵다.
- 시각·동의 체크·일자 묶음 복수선택을 별도 유형으로 추가: 빌더와 검증 코드가 함께 커진다. 9종의 설정으로 충분하다.
- 조건부 질문 보류: 참고 사례 신청서를 만들 수 없다.
- 보기 단위 조건 없이 질문을 나눠 만들기: 같은 질문을 참석 방식별로 세 번 만들고 CSV 열이 갈라진다.
- 숨겨진 질문에 온 답을 거절: 참가자가 앞 답을 바꾼 뒤 남은 값만으로 제출이 실패한다.
- 접수 후 모든 편집 허용 + 경고: 받은 답이 새 질문과 맞지 않는다. 접수 후 모든 편집 잠금: 오타도 못 고친다.
- 선택 3종 모두 `{"optionIds": [...]}`, 예/아니오 `{"bool"}`, 날짜 하나의 키로 통일: 조건·CSV 처리는 단순해지지만 이미 구현·테스트된 서버(`AnswerEvaluator`)와 화면(`answerModel`)을 다시 고쳐야 해서 12/10 일정에 맞지 않는다.
- 숨긴 질문을 CSV에서 빼고 원본 조회에만: 받은 답이 CSV에서 사라진다.
- 동작별 ErrorCode(`FIELD_TYPE_LOCKED` 등 3개): 화면이 잠긴 동작을 미리 끄므로 코드 하나로 충분하다.

### Reason

운영자가 수련회마다 필요한 질문과 분기를 직접 구성해야 SCENE이 실제 신청 접수를 대신할 수 있다. 이미 받은 답의 뜻을 바꾸는 동작만 잠가 운영 중 오타·안내 수정의 자유를 남긴다.

### Consequence

구현은 [#225](https://github.com/BeomhyunPark/SCENE/issues/225)(백엔드, 마이그레이션 **V9** — V8은 회고 저장이 썼다), [#226](https://github.com/BeomhyunPark/SCENE/issues/226)(운영자 빌더), [#227](https://github.com/BeomhyunPark/SCENE/issues/227)(참가자 입력), [#229](https://github.com/BeomhyunPark/SCENE/issues/229)(조건부), [#228](https://github.com/BeomhyunPark/SCENE/issues/228)(원본 조회·실제 클릭), [#233](https://github.com/BeomhyunPark/SCENE/issues/233)(CSV)에서 한다. 저장 구조는 `fields`에 `answer_type`, `required`, `description`, `config jsonb`, `show_when jsonb`, `hidden`을 더하고 `fields_one_custom`을 지운다. 보기는 `config.options`에 둔다. API 계약은 #225가 [backend/docs/api.md](../../backend/docs/api.md)에 반영한다. 이 DEC는 문서만 바꿨으며 코드는 없다.

### Evidence

현 결정 2026-11-16. 사용자 결정: 1차 유형 9종·조건부 질문 1차 포함·접수 후 편집 정책([#223](https://github.com/BeomhyunPark/SCENE/issues/223), [#229](https://github.com/BeomhyunPark/SCENE/issues/229)), 참고 사례 요구는 설정으로·보기 단위 조건·숨겨진 답은 버림·접수 후 질문 삭제는 숨기기·조건 변경 잠금, 이미 구현된 답 값 모양 유지, 숨긴 질문은 CSV에 "(숨김)" 열로 유지, ErrorCode `FIELD_LOCKED` 하나(2026-11-16 #224 확인). 참고 사례 분석([#223 댓글](https://github.com/BeomhyunPark/SCENE/issues/223#issuecomment-6905714860)).

---

### Follow-up 2026-12-30 — 보기 아래에서 이어질 질문을 바로 추가한다

지인 테스트에서 "구글 폼처럼 고른 답에 따라 다음 질문이 달라지면 좋겠다"는 의견이 나왔다. 조건부 표시는 있었지만 앞 질문을 열어도 뒤 질문을 붙이는 곳이 없었다. 사용자가 두 방식을 비교하고 정했다([#1484](https://github.com/BeomhyunPark/SCENE/issues/1484)).

1. **보기 아래 "이어질 질문 추가".** 누르면 그 보기를 표시 조건으로 가진 새 질문을 쓰고, 저장하면 보기 순서대로 그 질문 바로 뒤에 들어간다. 저장 구조(`showWhen`)는 그대로다.
2. **목록은 들여쓰기로 보여 준다.** 바로 뒤에 붙은 질문만 들여쓰고, 고른 답을 이름 앞에 쓴다. 떨어져 있거나 숨기기·여러 조건인 질문은 "조건" 표시로 남긴다.
3. **드물게 쓰는 보기 설정은 ⋯ 안에 둔다.** 묶음, 여기서 끝, 숨기기, 지우기, 표시 조건이다. 쓰고 있는 설정이 있으면 펼친 채로 연다.
4. **섹션 이동은 만들지 않는다.** 섹션 만들기, 보기 연결, 끝난 뒤 갈 곳까지 정해야 해서 몇 개만 더 묻는 신청서에는 번거롭다.

## DEC-069 — 운영자는 Google로 로그인하고, 가입은 초대 기반이며, 첫 관리자는 서버 설정으로 정한다

**Date:** 2026-11-16

**Status:** CONFIRMED (현 결정 2026-11-16)

### Context

2027년 1월 수련회를 운영 서버(홈서버, [home-server.md](../devops/home-server.md))에서 연다([#230](https://github.com/BeomhyunPark/SCENE/issues/230)). DEC-067에 따라 개발용 로그인은 `local`·`test`에만 있어서, 운영 서버에서는 운영자가 로그인할 방법이 없다. 서버에는 사용자 계정을 만드는 기능과 조직을 만드는 API도 없다.

### Decision

- **운영자 로그인은 Google(OIDC)이다.** 이메일·비밀번호 로그인은 이번에 만들지 않는다.
- **Google 계정이면 누구나 로그인할 수 있다.** 첫 로그인 때 사용자를 만든다. 무엇을 볼 수 있는지는 지금처럼 조직 멤버십과 행사 초대로만 정해진다.
- **Google이 확인한 이메일(`email_verified`)만 받는다.** 그 이메일을 세션의 초대 확인용 이메일로 쓴다(DEC-067의 `EMAIL_NOT_VERIFIED` 규칙을 그대로 따른다).
- **첫 관리자는 서버 설정으로 정한다.** `SCENE_BOOTSTRAP_OWNER_EMAIL`의 계정이 로그인할 때 조직이 하나도 없으면 `SCENE_BOOTSTRAP_SPACE_NAME` 조직을 만들고 OWNER로 넣는다. 한 번만 일어난다.
- Google의 access·refresh token은 저장하지 않는다. 확인된 신원만 쓴다.

### 범위 밖

- 이메일·비밀번호 로그인, 비밀번호 재설정 메일
- 누구나 조직을 만드는 공개 가입·조직 생성 API와 화면
- 한 사용자에 여러 로그인 수단을 연결하는 기능

### Alternatives

- 허용 목록 로그인: 서버 설정에 적은 이메일만 로그인한다. 운영진이 바뀔 때마다 서버 설정을 고쳐야 해서 채택하지 않았다.
- 공개 가입과 조직 생성: 조직 생성 API와 화면이 함께 필요해 1월 일정에 무겁다.

### Reason

Google 로그인은 비밀번호 보관과 재설정 메일이 필요 없고, 이메일 확인을 Google이 해 준다. 접근 권한은 이미 있는 멤버십·초대 규칙이 지키므로, 로그인 자체는 열어 두고 첫 조직만 서버 설정으로 만든다.

### Consequence

서버는 `identity/GoogleLoginSecurity`, `GoogleAccountService`, `GoogleSignInHandler`, Flyway V10 `user_google_identities`이고, 계약은 [backend/docs/api.md](../../backend/docs/api.md) "Google 로그인"에 있다. 로그인 화면의 Google 버튼은 실제 로그인으로 바뀌고, 이메일 로그인은 준비 중 안내를 유지한다. 구현은 [#232](https://github.com/BeomhyunPark/SCENE/issues/232)다.

### Evidence

현 결정 2026-11-16. 사용자 답변(가입 방식: 초대 기반 + 첫 관리자 지정).

> 2026-11-18: DEC-076으로 초대 기반 조직 가입(조직 OWNER·ADMIN이 보내는 조직 초대)이 범위 안에 들어왔다. 공개 가입·공개 조직 생성·조직 가입 요청은 계속 범위 밖이다.

> 2026-12-03: DEC-097([#584](https://github.com/BeomhyunPark/SCENE/issues/584))로 조직이 없는 사람이 Google 로그인 뒤 조직을 하나 만들고 첫 OWNER가 되는 길이 범위 안에 들어왔다. 첫 관리자 지정은 그대로 남는다. 공개 가입(이메일·비밀번호)과 조직 가입 요청은 계속 범위 밖이다.

---

## DEC-070 — 운영자는 신청서 설정으로 질문을 자동으로 만들고, 기본항목은 이름·전화·또래다

**Date:** 2026-11-16

**Status:** CONFIRMED (현 결정 2026-11-16)

### Context

DEC-068로 운영자가 질문 9종과 조건을 직접 구성할 수 있게 됐다. 그런데 수련회 신청서는 질문 약 35개에 조건이 여러 겹이라, 처음 맡은 사람이 하나씩 만들기 어렵다. 참고한 수련회 운영 앱은 이름 → 성별 → 또래 → 전화 → 참석 방식(전체·부분·집회만) → 분기 → 이동 → 동의의 흐름이 코드에 고정돼 있고, 시간표에서 고른 식사·집회만 자동으로 체크 목록이 된다. 같은 규칙이 신청·본인 수정·서버 세 곳에 중복돼 있기도 했다. 신청 답은 뒤에 조 배정(성별·또래·참석 방식), 식수 집계, 차량 준비의 입력이 되므로 자유 문장이 아니라 찾을 수 있는 값이어야 한다.

SYSTEM 이름·전화는 제목만 고칠 수 있었고 늘 맨 앞에 고정이었다. 이 공동체는 참가자를 "94 또래"처럼 출생연도 두 자리로 나눈다.

### Decision

- **기본항목(SYSTEM)은 이름·전화·또래 세 개다.** 셋 다 삭제할 수 없다. 질문 문구(`label`), 설명(`description`), 안내 문구(`config.placeholder`)를 고치거나 비울 수 있고, 다른 질문과 같이 순서를 바꿀 수 있다. 유형·형식·길이·필수·조건은 고정이다.
- **또래(`COHORT`)는 출생연도 뒤 두 자리다.** 정확히 숫자 두 자리(00–99)만 받고 나이 범위는 검사하지 않는다. 행사마다 켜고 끌 수 있고(`hidden`), 켜져 있으면 필수다. 이름·전화는 끌 수 없다. 답은 `{"text": "94"}`로 저장하고 참가자 정보에는 넣지 않는다. 이미 있는 신청서에도 전화 다음 자리에 켜진 상태로 넣는다.
- **운영자는 신청서 설정(setup)에 답하고, 서버가 질문·보기·조건을 만든다.** 설정 항목은 받을 기본정보(성별·중그룹·셀), 참석 방식(부분 참석 받기·집회만 받기), 일차별 식사·집회 표, 운영하는 이동 수단(단체 차량·집회 차량·자차·대중교통·이동 지원)이다. 개인정보 동의는 항상 들어간다. 만든 질문은 DEC-068의 9종 유형·보기·`showWhen`만 쓴다. 규칙은 서버 한 곳에만 둔다.
- **일차는 행사 기간에서 계산한다.** 숙박 보기는 N박만큼, 집회 차량 회차는 집회가 있는 날만큼 생긴다. 행사에 날짜가 없으면 설정을 저장할 수 없다. 기간에는 따로 한도가 없고(#1336, 2026-12-22), 자동 질문 하나가 보기 50개를 넘게 되면 저장할 수 없다(`400 slots`). 칸이 50개를 넘는 긴 행사는 부분 참석을 날짜 고르기로 묻는다.
- **자동 질문은 고정 키(`presetKey`)를, 보기는 뜻에서 계산한 고정 `optionId`를 갖는다.** 운영자가 문구를 바꿔도 집계와 조 배정이 답을 찾는다.
- **자동 질문은 문구만 고친다.** 제목·설명·안내 문구·보기 문구·필수 여부를 바꾸고 끄고 켤 수 있다. 유형·조건·보기 구성 변경과 삭제는 `409 CONFLICT`다. 구성은 설정에서 바꾼다.
- **성별은 기본항목이 아니라 기본으로 켜진 자동 질문(`GENDER`)이다.**
- **가는 길이 자차면 오는 길을 묻지 않는다.** 오는 길 보기에 자차가 없다.
- **차량의 출발 장소·시간은 설정에서 받지 않는다.** 운영자가 만들어진 질문의 설명에 쓴다.
- **직접 질문 만들기(DEC-068)는 그대로 두고 화면 아래 "직접 질문 추가"로 접는다.**

#### 1. 자동 질문

질문 순서는 아래 표 순서다. 조건의 `opt_…`는 그 질문의 보기 id다.

| `presetKey` | 유형 | 생기는 조건 | 표시 조건 |
|---|---|---|---|
| `GENDER` | 단수선택(버튼) `opt_female`·`opt_male`, 필수 | 성별 켬 | — |
| `MIDDLE_GROUP`, `CELL` | 단답형, 선택 | 각각 켬 | — |
| `NEWCOMER` (Follow-up 2026-11-17) | 예/아니오, 필수 | 새가족 켬 | — |
| `ATTENDANCE` | 단수선택(버튼) `opt_full`·`opt_partial`·`opt_worship`, 필수 | 부분 또는 집회만 켬 | — |
| `ARRIVAL_AT`, `DEPARTURE_AT` | 날짜+시간(행사 기간 안), 필수 | 부분 켬 | 참석 방식 = 부분 |
| `LODGING` | 복수선택 `opt_n1`…(N박), 선택 | 부분 켬, 2일 이상 | 참석 방식 = 부분 |
| `MEALS` | 복수선택 `opt_d{일차}_{breakfast\|lunch\|dinner\|worship}`, 날짜 `group`, 필수 | 참석 방식 질문이 있고 체크한 칸이 있음 | 참석 방식 = 부분·집회만 |
| `PARTIAL_NOTE` | 서술형, 선택 | 부분 켬 | 참석 방식 = 부분 |
| `TRANSPORT_IN` | 단수선택 `opt_group`·`opt_shuttle`·`opt_car`·`opt_public`·`opt_support`, 필수 | 이동 수단 하나 이상 | — |
| `SHUTTLE_IN` | 복수선택 `opt_d{일차}`(집회 전), 필수 | 집회 차량이 보기에 있음 | 가는 길 = 집회 차량 |
| `CARPOOL_OFFER` | 예/아니오, 필수 | 자차 켬 | 가는 길 = 자차 |
| `CARPOOL_SEATS`(1–10명)·`CARPOOL_AREA`·`CARPOOL_NOTE` | 숫자·단답형(필수), 서술형(선택) | 자차 켬 | 동승 = 예 |
| `MOBILITY_IN` | 단답형, 필수. 매칭이 보장되지 않는다는 안내 | 이동 지원 켬 | 가는 길 = 이동 지원 |
| `TRANSPORT_OUT` | 단수선택, 자차 없는 네 보기, 필수 | 자차 외 수단 하나 이상 | 가는 길 ≠ 자차 |
| `SHUTTLE_OUT` | 복수선택 `opt_d{일차}`(집회 후), 필수 | 집회 차량이 보기에 있음 | 오는 길 = 집회 차량 |
| `MOBILITY_OUT` | 단답형, 필수 | 이동 지원 켬 | 오는 길 = 이동 지원 |
| `CONSENT` | 예/아니오 `CONSENT`, 필수 | 항상 | — |

- 이동 보기는 참석 방식에 따라 다르다(보기 단위 `showWhen`). 단체 차량은 전체·부분, 집회 차량은 부분·집회만, 나머지는 모두에게 보인다. 참석 방식 질문이 없으면 모두 전체 참석이라 단체 차량에 조건이 없고 집회 차량은 숨긴다.
- **참석 방식과 이동 질문은 보기를 늘 전부 갖고, 꺼진 보기는 숨긴다.** 이 질문을 가리키는 조건이 설정과 상관없이 같아서, 신청 접수 후에도 "집회만 받기" 같은 스위치를 켜고 끌 수 있다.
- 참고 앱이 두 번 묻던 카풀 경유 지역·메모는 `CARPOOL_NOTE` 하나로 합쳤다. 집회 차량 회차는 여러 날 탈 수 있어 복수선택이다.
- 중그룹·셀은 1차에 자유 입력이다. 목록에서 고르게 하는 것은 조 배정(#234) 때 정한다.

#### 2. 설정을 바꿀 때(재생성)

- 새로 필요한 질문은 추가한다. 자리는 표 순서에서 바로 앞에 있는 자동 질문의 뒤다. 운영자가 바꾼 순서는 유지한다.
- 더는 필요 없는 질문은, 신청이 없고 운영자가 손대지 않았고 다른 질문이 가리키지 않으면 삭제한다. 아니면 숨기고 꺼진 상태(`presetActive: false`)로 둔다. 다시 켜면 같은 질문이 운영자 문구 그대로 돌아온다.
- 문구는 "지난번에 만든 문구와 같으면 새 문구로, 다르면 운영자 문구 유지"다. 제목·설명·안내 문구·보기 문구·필수 여부에 적용한다.
- 운영자가 끈 자동 질문은 설정을 다시 저장해도 꺼진 채다. 설정이 끈 질문은 설정으로만 켠다.
- **DEC-068 잠금은 그대로다.** 신청 접수 후에는 없어진 보기를 삭제하지 않고 숨긴다. 이미 있는 질문·보기의 `showWhen`이 바뀌는 설정은 `409 FIELD_LOCKED`로 거부하고 아무것도 저장하지 않는다. 지금 구조에서는 참석 방식 질문이 통째로 생기거나 없어지는 변경(둘 다 끔 ↔ 하나 이상 켬)이 단체 차량이 있을 때 여기에 해당한다.
- 직접 만든 질문이 이 설정으로 없어지는 질문·보기를 가리키면 `409 CONFLICT`다.

#### 3. 집계할 때의 해석

숨겨진 질문의 답은 저장하지 않으므로(DEC-068), 답이 없는 경우를 다음과 같이 센다. 집계 기능(#251)과 조 배정(#234)이 이 규칙을 따른다.

- **전체 참석자는 `MEALS`·`LODGING` 답이 없다. 모든 식사·집회 참석, 모든 밤 숙박으로 센다.** 참석 방식 질문이 없는 신청서는 모두 전체 참석이다.
- 집회만 참석자는 `LODGING` 답이 없다. 숙박하지 않는 것으로 센다.
- **가는 길이 자차면 `TRANSPORT_OUT` 답이 없다. 오는 길도 자차로 센다.**

### 범위 밖

- 참가자 화면을 한 번에 한 질문씩 보여 주기([#250](https://github.com/BeomhyunPark/SCENE/issues/250))
- 식수·숙박·차량 회차 집계 화면, 카풀 매칭([#251](https://github.com/BeomhyunPark/SCENE/issues/251)). 2026-11-17 집계는 1차 범위로 옮겼다(DEC-073). 카풀 자동 매칭은 여전히 범위 밖이다.
- 신청 원본 조회가 유형별 답을 읽기 좋게 보여 주기([#228](https://github.com/BeomhyunPark/SCENE/issues/228)). 1차 직후 순서다.
- 행사를 만든 뒤 기간 고치기. 지금은 행사를 만들 때만 날짜를 정할 수 있어, 날짜 없는 행사는 설정을 쓸 수 없다([#252](https://github.com/BeomhyunPark/SCENE/issues/252)). → 2026-12-03 DEC-092가 신청이 없을 때의 기간 수정과 설정 카드 따라오기를 더했다.
- 시간표와 설정 표의 연결, 차량 출발 장소·시간의 구조화된 입력

### Alternatives

- 추천 신청서로 자동 시작한 뒤 켜고 끄기만: 사용자가 "더 스마트하고 유연하게"를 요청했다. N박·집회 날짜처럼 행사마다 다른 값을 반영하지 못한다.
- 참고 앱처럼 흐름을 코드에 고정: 수련회가 아닌 행사에 쓸 수 없고 운영자가 문구를 고칠 수 없다.
- 성별을 기본항목으로: 성별을 받지 않는 행사를 위해 끄는 스위치가 따로 필요하다. 조 배정은 `GENDER` 키로 찾으면 된다.
- 또래를 켜지 않은 채 기존 신청서에 넣기: 아직 배포된 신청서가 없어 켠 상태로 넣어도 영향이 없다.
- 오는 길을 늘 따로 묻기: 자차 참가자가 같은 답을 두 번 고르고, "갈 때 자차·올 때 단체 차량" 같은 모순된 답이 들어온다.
- 차량 출발 장소·시간을 설정에서 받기: 입력 칸이 늘고, 운영자가 고친 문구를 유지하는 규칙과 겹친다. 설명란은 신청 접수 후에도 고칠 수 있다.
- 꺼진 보기를 삭제하고 조건도 그에 맞게 줄이기: 신청 접수 후 스위치를 다시 켤 때 조건이 바뀌어 잠금에 걸린다.
- 또래 두 자리 검사를 단답형의 새 설정(`minLength`)으로: 모든 단답형의 설정 모양과 화면이 함께 바뀐다. 또래 전용 검사로 충분하다.
- 답을 자동으로 채우는 기능(전체 참석 = 모두 참석을 저장): 새 저장 규칙이 필요하다. 집계 해석으로 정한다.

### Reason

운영자는 자기 행사에 대해 아는 것(며칠인지, 어떤 식사와 차량이 있는지)만 답하고, 질문과 분기는 서버가 일관되게 만든다. 고정 키가 있어야 문구를 자유롭게 고치게 하면서도 뒤 기능이 답을 찾을 수 있다.

### Consequence

서버는 Flyway V11(`forms.setup`, `fields.preset_key`·`preset_state`, `system_key`에 `COHORT`, `fields_system_shape` 완화), `event/form/FormSetup`·`FormPreset`·`FormSetupPlan`, `PUT …/forms/{formId}/setup`이고 계약은 [backend/docs/api.md](../../backend/docs/api.md) "신청서"에 있다. 운영자 화면은 `EventRegistrationSetup`의 설정 카드·질문 목록·참가자 화면 미리보기다. 상위 이슈는 [#244](https://github.com/BeomhyunPark/SCENE/issues/244)이고 [#245](https://github.com/BeomhyunPark/SCENE/issues/245)(이 문서), [#246](https://github.com/BeomhyunPark/SCENE/issues/246)·[#247](https://github.com/BeomhyunPark/SCENE/issues/247)(백엔드), [#248](https://github.com/BeomhyunPark/SCENE/issues/248)(화면), [#249](https://github.com/BeomhyunPark/SCENE/issues/249)(실제 클릭)로 나눴다.

### Evidence

현 결정 2026-11-16. 사용자 결정: 기본항목 이름·전화·또래와 수정 범위, 또래 규칙, "설정 카드 → 자동 생성 → 미리보기 → 살짝 수정" 방향, 직접 질문 추가 유지([#244](https://github.com/BeomhyunPark/SCENE/issues/244)). 같은 날 확인 4건 모두 추천안: 또래를 기존 신청서에 켠 상태로 넣기, 성별은 자동 질문, 가는 길 자차면 오는 길 숨김, 차량 안내는 질문 설명란. 참고 앱 분석은 #244에 있다.

### Follow-up 2026-11-17 — 새가족 질문(`NEWCOMER`)

**Status:** CONFIRMED (사용자 위임 2026-11-17, 추천안 채택). 질문·선택지·추천안은 [#311](https://github.com/BeomhyunPark/SCENE/issues/311)에 있다.

사용자가 조를 짤 때 새가족 여부가 필요하다고 했다. 참고 앱은 새가족을 신청서에서 묻지 않고 운영자가 참가자 관리 화면에서 표시했고(기본 아니오), 조 편성 화면은 "새가족만"으로 걸렀다. SCENE에는 운영자가 참가자 정보를 고치는 화면이 없어 1차는 참가자 자기 응답으로 받는다.

- 설정 카드의 기본정보에 **새가족** 스위치(`newcomer`)를 더한다. 새 설정 카드에서는 켜져 있다. 이미 저장된 설정에는 키가 없고 `false`로 읽는다(요청에서도 선택 키). 다시 저장해도 질문이 몰래 생기지 않는다.
- 질문은 `NEWCOMER`, 예/아니오(`YES_NO`, style `YES_NO`), 필수, 조건 없음이다. 자리는 `CELL` 다음·`ATTENDANCE` 앞이다. 답은 `{"value": true|false}`다.
- 문구(초안): 제목 "새가족이신가요?", 설명 "교회에 처음 오셨거나 새가족 과정을 듣고 있다면 '예'를 골라주세요. 조 편성에서 더 잘 챙겨 드리려고 여쭤봐요." 새가족 기준은 교회마다 달라 운영자가 설명을 고친다.
- 신청 접수 뒤에도 켜고 끌 수 있다. 조건이 없는 새 질문이라 DEC-068 잠금에 걸리지 않는다. 켜기 전 신청자는 답이 없다(편성판 `null`, "응답 없음"). 끄면 숨기고 답은 남긴다. 필수라서 켠 뒤 다시 제출하는 신청자는 답해야 한다.
- 보는 사람은 다른 자동 질문 답과 같다(신청 읽기, 신청자 CSV, 편성판). 돌봄 관련 정보라 **참가자 쪽(내 조, 조장의 조원 명단)과 운영자 공개본 조회에는 넣지 않는다.** DEC-072 §3의 필터용 답에 `newcomer`(`true`·`false`·`null`)를 더한다.
- 범위 밖: 운영자가 참가자별로 새가족 표시를 고치기(참고 앱 방식), 돌봄 대상 표시, 새가족 공지·일정 대상.

### Follow-up 2026-11-17 — 새가족은 중그룹·셀 보기 "새가족 (등반X)"로 받는다(`NEWCOMER` 질문 대체)

**Status:** CONFIRMED. 방향은 사용자 결정(2026-11-17, 직접), 세부는 사용자 위임(2026-11-17), 추천안 채택. 질문·선택지·추천안은 [#333](https://github.com/BeomhyunPark/SCENE/issues/333)에 있다. 위 "새가족 질문(`NEWCOMER`)" Follow-up을 대체한다.

사용자: "새가족 같은 경우는 중그룹과 셀이 배정되어 있지 않음. 따라서 새가족인 경우는 중그룹이나 셀 선택하는 곳에 '새가족 (등반X)'을 선택하게 하고, 그걸 선택했으면 새가족으로 분류해 표시하면 됨."

- **중그룹·셀은 설정 카드의 이름 목록(`middleGroups`·`cells`)이 있으면 고르는 질문이다.** `DROPDOWN`·필수, 보기는 목록 순서, 보기 id는 이름에서 계산(`opt_mg_…`, `opt_cell_…`). 목록이 없으면 지금처럼 자유 입력(§1 "중그룹·셀은 1차에 자유 입력"을 이것으로 바꾼다). 셀이 중그룹에 딸린 2단 목록은 범위 밖이다.
- **첫 번째 목록 질문(중그룹, 없으면 셀)의 마지막 보기가 `opt_newcomer` "새가족 (등반X)"이다.** 문구는 고칠 수 있고 판정은 id로 한다. 끄는 스위치는 없다. 중그룹이 목록이면 셀은 목록 중그룹을 고른 사람에게만 보인다.
- **판정은 서버 한곳(`FormPreset.newcomer`)이다.** 그 보기를 골랐으면 `true`, 다른 보기면 `false`, 답이 없거나 그런 질문이 없으면 `null`. DEC-072 §3의 `newcomer` 값이 이 규칙을 따르고, 편성판의 중그룹·셀 값은 자유 입력이면 글자, 목록이면 고른 보기 문구다. 참가자 쪽에는 여전히 나가지 않는다.
- `newcomer` 스위치와 `NEWCOMER` 질문은 더 만들지 않는다. 저장된 `newcomer` 키는 읽고 무시하며 다음 저장 때 빠진다. 저장된 `NEWCOMER` 질문은 §2대로 없어지거나 숨는다. 마이그레이션·새 오류 코드는 없다.
- **접수 뒤:** 목록에 이름을 더하고 빼고 문구를 고칠 수 있다(뺀 보기는 숨김). 셀 조건은 이전 보기 id를 남긴 채 넓어지기만 한다(DEC-068 잠금의 예외, `CELL`에 한함). **뒤집기 어렵다:** 자유 입력 ↔ 목록 전환과 중그룹 스위치 켜고 끄기는 `409 FIELD_LOCKED`다. 목록은 접수 전에 정한다.
- 1차 범위 밖: 신청 집계에 새가족 수, 운영자가 참가자별로 새가족 표시 고치기.

> **2026-11-19 메모:** 위 두 Follow-up의 "참가자 쪽(내 조, 조장의 조원 명단)에는 넣지 않는다"는 DEC-083이 바꿨다. 조장은 조원 상세의 신청 답으로 새가족 보기를 고른 답을 본다. 일반 조원의 명단과 운영자 공개본 조회에는 여전히 없다. 별도 `newcomer` 값을 참가자 응답에 더하지는 않는다.

### Follow-up 2026-11-17 — 참석 방식과 도착·출발 시점에 따른 이동 수단 보기

**Status:** CONFIRMED (사용자 위임 2026-11-17, 추천안 채택). 이미 되던 것/부족한 것 표와 질문·선택지·추천안은 [#324 결정 댓글](https://github.com/BeomhyunPark/SCENE/issues/324#issuecomment-6939298692)에 있다. 관련 #322·#323, 상위 #244.

사용자의 지인(서비스디자인 전공)이 "교회 차량도 필요하다. 전체 참석자 > 교회 차량 / 자차(운전 or 합승), 부분 참석자 > 집회 in인지 중간 in인지에 따라 교회 차 / 자차 or 대중교통"이라고 제안했고 "수련회는 변수가 너무 많다"고 했다. 사용자는 교회마다 운영자가 껐다 켰다 할 수 있어야 한다고 했다. 교회 차량(`opt_group`)·집회 차량(`opt_shuttle`)·대중교통과 각 스위치, 가는 길 자차면 오는 길 숨김은 이미 있었다. 없던 것은 합승 보기와, 부분 참석자의 도착·출발 시점에 따른 분기다.

- **합승 보기 `opt_ride`**("자차 합승 (다른 사람 차를 타요)")를 `opt_car` 다음에 더한다. `opt_car` 문구는 "자차 (직접 운전)"다. 둘 다 `transport.car`로 켜고 끈다. 합승은 동승 질문을 묻지 않고, 오는 길도 묻지 않고 같은 합승으로 센다(§3 자차와 같다). 누구 차인지는 묻지 않는다.
- **새 스위치 `transport.partialByTime`**: 켜면 부분 참석자는 교회 차량과 같이 오갈 때만 그 차량 보기를 본다. 없으면 저장된 값, 저장된 값이 없으면 `false`라서 기존 설정과 기존 화면의 동작이 바뀌지 않는다. 새 설정 카드에서 켤지는 화면이 정한다(추천: 켬).
  - `RANGE`: 단체 차량 = 전체 참석 또는 도착 칸이 행사 첫 칸. 집회 차량 = 집회만 참석 또는 도착 칸이 집회 칸("집회 in"). 오는 길은 출발 칸과 마지막 칸·집회 칸으로 대칭이다. 중간에 오는 사람에게는 자차·합승·대중교통·이동 지원만 보인다. 이동 지원은 도움이 필요한 사람을 위한 것이라 남긴다.
  - `SLOTS`: 단체 차량만 바뀐다. `MEALS`에 첫 칸(오는 길은 마지막 칸)이 있으면 보인다. "고른 첫 칸이 집회"는 조건으로 표현할 수 없어 집회 차량은 그대로 부분·집회만에게 보인다. 집회만 참석자가 첫 칸(집회)을 고르면 단체 차량도 보이는데, 같이 가는 차라 그대로 둔다.
- **DEC-068 조건 확장: `showWhen`에 `{"anyOf": [조건, …]}`(2–5개, 한 단계 OR, 중첩·AND 없음)**를 더한다. "전체 참석 또는 첫 칸 도착"은 서로 다른 두 질문에 걸친 OR이라 질문 하나만 가리키는 기존 조건으로 표현할 수 없다(도착 질문은 부분 참석자에게만 보인다). 같은 뜻의 보기 두 개는 집계가 합쳐야 하고, 부정 조건은 집회만 참석자를 거르려면 AND가 필요해 둘 다 더 크다. 새 질문 유형은 없다. 직접 질문 편집기는 `anyOf`를 만들지 않는다. 참가자 화면·미리보기는 `anyOf`를 읽어야 한다(화면 후속 이슈).
- **접수 뒤 변경은 DEC-068 잠금 그대로다.** 차량 보기 조건이 바뀌는 저장(`partialByTime` 켜고 끄기, 켠 상태에서 부분 참석 켜고 끄기, 첫·마지막·집회 칸이 바뀌는 일정 변경)은 `409 FIELD_LOCKED`다. 합승 보기 추가, 문구 변경, 보기 켜고 끄기는 된다. **뒤집기 어렵다: 접수가 시작되면 이 분기를 켜거나 끌 수 없고 첫·마지막·집회 칸도 바꿀 수 없다.** 1월 수련회는 접수 전에 정한다.
- 집계(DEC-073)는 저장된 답을 그대로 센다. 숨겨진 보기는 제출 때 거부되고 숨겨진 질문의 답은 저장되지 않으므로 교회 차량 인원은 조건을 따른 답만 들어 있다. 오는 길 행에서 `opt_ride`는 `opt_car`처럼 자기 자신으로 센다. 마이그레이션·새 오류 코드는 없다(`forms.setup` jsonb).
- 문구는 모두 초안이다.
- 1차 범위 밖: 운영자가 칸마다 운행 차량을 지정, 합승 상대 입력·카풀 매칭, `SLOTS`의 집회 차량 도착 시점 분기, 여러 구간 참석, 조건식 직접 편집(AND·중첩), 직접 질문 편집기에서 `anyOf` 만들기.

### Follow-up 2026-11-19 — 신청 완료 안내 문구

**Status:** CONFIRMED (사용자 로드맵 승인 2026-11-19, A8 추천안 채택). 작업과 검증은 [#406](https://github.com/BeomhyunPark/SCENE/issues/406)(상위 [#378](https://github.com/BeomhyunPark/SCENE/issues/378))에 있다.

참가비를 SCENE 밖에서 받으므로(#230) 신청을 마친 사람에게 계좌·문의처·다음 할 일을 알려 줄 자리가 필요하다.

- 신청서마다 **완료 안내** 한 개(`forms.completion_notice`, 없으면 `null`)를 둔다. 운영자가 신청서 화면에서 `FORM_WRITE`로 쓰고 고친다. 미리보기의 "신청을 마친 화면"에 저장 전 문구가 보인다.
- **글자 그대로의 텍스트다.** 줄바꿈은 지키고, HTML·마크다운은 해석하지 않으며 링크도 글자로 보인다. 앞뒤 공백을 자른 뒤 1000자까지다. 비우면 안내 없음이다.
- **잠그지 않는다.** 신청이 들어온 뒤에도, 신청을 닫은 뒤에도 고칠 수 있다(DEC-068 잠금은 답의 모양을 지키려는 것이고 안내는 답과 무관하다).
- 참가자에게는 **신청 완료 응답**에 싣고 공개 신청서 조회에는 싣지 않는다. 참가자 홈(B2)은 세션으로 지금 문구를 읽는다. 제출 뒤 운영자가 고치면 참가자 홈은 새 문구를, 이미 띄운 완료 화면은 제출 때 문구를 보인다.
- 1차 범위 밖: 서식(굵게·링크 누르기), 안내 변경 알림, 행사별이 아닌 조직 공통 안내, 신청 기간(A13).

### Follow-up 2026-12-24 — 신청 시작 안내, 안내는 보이는 자리에서 쓴다

**Status:** CONFIRMED (사용자 2026-12-24 "시작 안내, 완료 안내 순으로 해주고 완료안내는 … 아예 맨아래로"). 작업은 [#1374](https://github.com/BeomhyunPark/SCENE/issues/1374)에 있다.

**누가 언제 쓰는가:** 운영자가 신청 링크를 돌리기 전에 회비·마감·준비물을 적고, 참가자는 신청을 시작하기 전에 읽는다.

- 신청서마다 **시작 안내** 한 개(`forms.start_notice`, V79, 없으면 `null`)를 둔다. 신청 화면의 행사 이름 아래, 첫 질문 위(카카오로 신청하기 화면 포함)에 보이고 비우면 아무것도 안 보인다. 글자·길이·권한·잠금 규칙은 완료 안내와 같다. 신청 전에 읽는 글이라 공개 신청서 조회에 싣는다.
- 신청서 설정에서 시작 안내는 미리보기 위, 완료 안내는 미리보기 아래에서 쓴다. 쓰는 칸이 화면 밖이면 그 자리로 움직인다.
- 행사 복사(DEC-115)는 시작 안내도 가져온다.

## DEC-071 — 체크인은 참가자의 행사당 한 번 도착이고, QR은 서명한 고정 값이며, STAFF도 기본으로 체크인한다

**Date:** 2026-11-17

**Status:** CONFIRMED (사용자 위임 2026-11-17, 추천안 채택)

### Context

2027년 1월 수련회([#230](https://github.com/BeomhyunPark/SCENE/issues/230))는 현장 도착 체크인까지 SCENE으로 운영한다([#235](https://github.com/BeomhyunPark/SCENE/issues/235)). 지난 수련회에서는 접수가 한 사람에게 몰리고 예외 한 건이 줄 전체를 멈췄다(RES-006). 이미 권한 키 `CHECKIN_WRITE`(OWNER만 기본), 참가자 접근 링크와 참가자 세션, `participants.phone_last4`, API 초안 §14(`checkins` 현재 상태 + `checkin_logs` 이력, `Idempotency-Key`)가 있다. ENDED·ARCHIVED에서 새 체크인과 취소를 막는다는 기준은 [event-lifecycle-review](event-lifecycle-review.md)에 있다. QR 값의 구조, 대상, 기본 권한, 중복 처리, 수동 검색에 보일 정보는 정해지지 않았다.

질문·선택지·추천안은 [#235 결정 대기 댓글](https://github.com/BeomhyunPark/SCENE/issues/235#issuecomment-6934891087)에 있다. 사용자가 이 결정을 맡겨서 추천안을 그대로 채택했다. 뒤집을 때는 아래 Alternatives와 Consequence를 본다.

### Decision

1. **QR에는 서버가 서명한 참가자별 고정 값만 담는다.** 형식은 `SCENE-CI1.` + base64url(참가자 id 16바이트 ‖ HMAC-SHA256(서버 비밀값, 행사 id·참가자 id·세대 0) 앞 16바이트)이다. 이름·전화 등 개인정보와 접근 키는 넣지 않는다. 값은 저장하지 않고 요청 때마다 같은 값을 다시 계산한다. URL이 아니라서 기본 카메라 앱이 링크로 열지 않는다.
   - 유효 기간은 따로 없다. ~~체크인은 행사가 `ACTIVE`인 동안만 된다.~~ → 체크인은 행사가 `ACTIVE`이고 행사 기간(첫날–마지막 날) 안에서만 된다([Follow-up 2026-12-09](#follow-up-2026-12-09-체크인은-행사-첫날부터-901), #901).
   - 화면 캡처로 다른 사람이 대신 쓰는 경우는 막지 않는다. 스캔 결과에 이름·또래를 크게 보여 운영자가 눈으로 확인하고, 이미 체크인된 값이면 "이미 체크인됨"이 드러난다. 잘못된 체크인은 취소로 되돌린다.
   - 재발급은 1차 범위 밖이다. 서명 입력의 세대 값(지금 0)으로 나중에 재발급을 더한다.
2. **체크인 대상은 참가자(participant)이고 행사당 한 번(도착)이다.** 그 행사에 `SUBMITTED` 신청이 있는 참가자만 대상이다. 신청을 철회한 참가자는 막고 화면에 이유를 보여 준다. 일차별 출석(식사·집회)은 범위 밖이다.
3. **권한.** 현황·명단 조회는 `EVENT_READ`(또는 활성 공간 `OWNER`·`ADMIN`, 신청 읽기와 같음), 체크인·취소·한 사람의 이력은 `CHECKIN_WRITE`다. 취소용 키는 따로 만들지 않는다. **OWNER·MANAGER·STAFF 모두 기본으로 `CHECKIN_WRITE`를 갖는다.** OWNER는 개별 설정으로 뺄 수 있다.
4. **취소는 현재 상태만 바꾸고 이력은 쌓는다.** `checkins`는 참가자당 한 행으로 `CHECKED_IN` 또는 `CANCELLED`다. `checkin_logs`에 `CHECKED_IN`/`CANCELLED`, 처리자, 시각, 방식(`QR`/`MANUAL`), 취소 사유(선택, 200자)를 남기고 `audit_logs`도 같은 transaction에 남긴다. 취소한 뒤 다시 체크인할 수 있다.
   - **같은 사람을 다시 스캔하면 오류가 아니다.** `200`, `result: ALREADY_CHECKED_IN`과 처음 체크인 시각·처리자 이름을 돌려준다. 이력·audit는 더하지 않는다. 이미 취소된 체크인을 다시 취소해도 `200 ALREADY_CANCELLED`다.
   - 체크인·취소는 `Idempotency-Key`가 필수다. 같은 키 재전송은 같은 결과를 돌려준다.
5. **수동 검색**은 이름 일부 또는 전화 끝 4자리로 찾는다. 명단에는 이름·또래·체크인 상태를 보여 주고, **전화 끝 4자리는 `CHECKIN_WRITE`가 있을 때만** 동명이인 구분용으로 보여 준다. 끝 4자리는 연락처 조회가 아니라서 `CONTACT_VIEW`를 남기지 않는다. 전체 전화번호는 체크인 화면에 없고 기존 연락처 경로(`PARTICIPANT_CONTACT_READ`)로만 본다.
6. **행사 상태별 동작.**

| 상태 | 현황·명단·이력 | 체크인·취소 | 참가자 QR 화면 |
|---|---|---|---|
| DRAFT | 조회 | `409 INVALID_STATE_TRANSITION` | "행사가 시작되면 열립니다" (값 없음) |
| ACTIVE | 조회 | 가능 → 행사 기간 안에서만(Follow-up 2026-12-09) | QR 표시 |
| ENDED | 조회 | `409 EVENT_ENDED` | "행사가 끝났습니다" (값 없음) |
| ARCHIVED | 읽기 전용 조회 | `409 EVENT_ARCHIVED` | "행사가 끝났습니다" (값 없음) |

- 리허설은 별도 리허설 행사를 활성화해서 하고, 신청을 열기 전에 지운다. 접수 봉사자의 연습은 행사를 따로 만들지 않고 접수 연습(DEC-192)으로 한다.
- 새 ErrorCode는 만들지 않는다. 없는·틀린 QR은 `404 RESOURCE_NOT_FOUND`, 신청 철회는 `409 INVALID_STATE_TRANSITION`과 `reason`이다. `EVENT_ENDED`의 `detail` 문장은 신청 전용("이 신청을 받을 수 없습니다")이라 일반 문장으로 바꾼다.
- ENDED에서의 기록 정정은 event-lifecycle-review대로 별도 정정 경계로 남긴다.

### 범위 밖

- 일차별 출석, 식사·집회 체크
- QR 재발급, 참가자 사진 대조
- 완전 오프라인 체크인 대기열. 1월에는 같은 `Idempotency-Key`로 짧게 재시도한다([#287](https://github.com/BeomhyunPark/SCENE/issues/287)).
- ENDED 기록 정정

### Follow-up (2026-12-10): 신청 열기와 행사 운영 시작 분리 (#917, DEC-111)

§6 표의 DRAFT 행 "참가자 QR 화면"은 "신청이 있으면 QR 표시"로 읽는다(`NOT_STARTED` 없음). 체크인·취소는 여전히 `ACTIVE`에서만이고, ACTIVE는 행사 첫날부터만 될 수 있으므로 2026-12-09 Follow-up(#901)의 날짜 조건은 안전장치로 남는다(DEC-111 §6).

### Alternatives

- 접근 키를 QR에 그대로: 캡처한 사람이 참가자 세션까지 열 수 있다.
- 30–60초마다 바뀌는 QR: 캡처 재사용은 막지만 현장에서 참가자 폰이 온라인이어야 하고 시계 오차가 생긴다. 수련회 규모에서 대리 체크인의 피해(도착 표시 1건)는 작고 취소로 되돌릴 수 있다.
- 무작위 값을 만들어 해시로 저장: 다시 보여 주려면 원문을 따로 보관해야 한다. 서명 방식은 저장 없이 같은 값을 다시 만든다.
- 신청(application) 기준: 다시 제출하면 `SUPERSEDED`가 되어 체크인이 옛 신청에 남는다. 도착하는 사람은 참가자다.
- 일차별 출석: 1월 범위는 도착 확인이고, 부분 참석자도 한 번 도착한다. 표와 화면이 커진다.
- STAFF 제외: 현장 접수는 보통 STAFF 봉사자가 맡는다. 한 사람에게 몰린 접수가 RES-006의 병목이었다.
- 중복 스캔을 `409`로: 현장에서 빨간 오류로 보이지만 실제로는 정상 상황이다. 업무 체크의 `NO_CHANGE`와 같게 둔다.
- 끝 4자리를 `PARTICIPANT_CONTACT_READ`에 묶기: 현장 봉사자에게 연락처 권한까지 줘야 동명이인을 구분할 수 있다.
- DRAFT에서 체크인 허용: 준비 중 행사에 기록이 쌓이고, 활성화 전 데이터와 섞인다.

### Reason

현장에서는 빨리, 여러 사람이 동시에, 네트워크가 약해도 처리돼야 한다. 고정 서명 값은 한 번 받은 QR을 오프라인으로 보여 줄 수 있고 저장할 비밀이 없다. 중복·재시도를 오류가 아닌 결과로 돌려줘 예외 한 건이 줄을 멈추지 않게 한다. 개인정보는 동명이인 구분에 필요한 끝 4자리까지만 현장 권한자에게 보인다.

### Consequence

- 계약은 [backend/docs/api.md](../../backend/docs/api.md) "체크인"에 있다. 서버 구현은 [#282](https://github.com/BeomhyunPark/SCENE/issues/282)이고 `checkins`·`checkin_logs` Flyway, `RoleDefaults`의 MANAGER·STAFF `CHECKIN_WRITE`, `EVENT_ENDED` 문장 변경, 서명용 서버 비밀값 설정을 포함한다. MANAGER·STAFF 기본값 중 `CHECKIN_WRITE`가 `TASK_WRITE` 다음으로 승인된 항목이다. 기본값은 저장하지 않고 계산하므로 배포 즉시 기존 행사의 STAFF에게도 적용된다.
- 서버 비밀값이 바뀌면 이미 보여 준 QR이 모두 무효가 된다. 행사 기간에 바꾸지 않는다.
- 하위 이슈: [#283](https://github.com/BeomhyunPark/SCENE/issues/283) QR 값 발급, [#284](https://github.com/BeomhyunPark/SCENE/issues/284) 참가자 QR 화면, [#285](https://github.com/BeomhyunPark/SCENE/issues/285) 운영자 현황·수동 체크인, [#286](https://github.com/BeomhyunPark/SCENE/issues/286) 카메라 스캔, [#287](https://github.com/BeomhyunPark/SCENE/issues/287) 재시도, [#288](https://github.com/BeomhyunPark/SCENE/issues/288) 조별 보기(#234 뒤), [#289](https://github.com/BeomhyunPark/SCENE/issues/289) 실제 휴대폰 확인.

### Evidence

사용자 위임 2026-11-17: #235 질문에 답하는 일을 "알아서" 맡겼고, 6개 질문 모두 추천안을 채택했다. 근거 자료는 RES-006, event-lifecycle-review "종료 후 허용 행동", API Architecture §14, DEC-060(연락처 숨김), DEC-062(업무 체크 `NO_CHANGE`)다.

### Follow-up (2026-12-09): 체크인은 행사 첫날부터 (#901)

**Status:** CONFIRMED (사용자 결정 2026-12-09, 종료일 쪽은 2026-12-10 추가)

**Context.** 행사일이 오지 않았는데 현장 운영에서 체크인이 됐다(사용자 발견). §1·§6은 `ACTIVE`만 봤는데, `ACTIVE`는 신청을 열려면 먼저 누르는 "행사 시작"이라 신청을 받는 몇 주 내내 체크인이 열려 있었다. 행사 날짜(`events.start_date`)는 체크인에서 보지 않았다.

**Decision.**

1. 체크인·체크인 취소는 행사가 `ACTIVE`이고 **오늘(Asia/Seoul)이 행사 시작일 이상, 종료일 이하**일 때만 받는다. 시작일 자정(행사 시간대)부터 열리고 종료일 다음 날 자정에 닫힌다(`RegistrationWindow.pastEndDate`와 같은 경계). 종료일이 없으면 종료 쪽 제한은 없다.
2. 그 전에는 `409 INVALID_STATE_TRANSITION`, 확장 필드 `reason: BEFORE_START_DATE`와 `startDate`(`"2027-01-22"`)다. 새 ErrorCode는 만들지 않는다(§6, 철회자 차단과 같은 모양).
3. 시작일이 없는 `ACTIVE` 행사는 행사일이 됐다고 볼 수 없어 체크인을 받지 않는다. `409 INVALID_STATE_TRANSITION`, `reason: NO_START_DATE`다. 화면은 행사 날짜를 먼저 정하라고 안내한다.
   - (2026-12-10 사용자 결정) 종료일이 지난 뒤에는 `409 INVALID_STATE_TRANSITION`, `reason: AFTER_END_DATE`와 `endDate`다. 행사 상태가 `ACTIVE`여도 막는다. 화면은 "행사 기간이 끝나 체크인할 수 없어요." 한 줄이다.
4. 판정 순서는 그대로다(404 → 403 → 400 → 409 행사 상태 → 대상). 날짜는 "행사 상태" 자리에서 상태 다음에 본다. `DRAFT`·`ENDED`·`ARCHIVED`는 지금 답(`eventStatus`·`EVENT_ENDED`·`EVENT_ARCHIVED`)이 먼저다.
5. 판정은 서버 한 곳(`CheckInDay`)에서 한다. 현황 응답(`GET …/check-ins/summary`)이 같은 값을 `dateBlock`·`startDate`로 내려 주고, 현장 운영 화면은 날짜를 따로 계산하지 않는다. 자정 경계에서 서버와 화면이 어긋나지 않는다.
6. 현장 운영 화면과 행사 홈의 현장 운영 칸: 행사일 전에는 체크인 버튼·QR 스캔이 준비 중 행사와 같은 자리에서 막히고 "○월 ○일부터 체크인할 수 있어요" 한 줄만 보인다. 시작일이 없으면 날짜를 정하라는 한 줄, 종료일이 지났으면 기간이 끝났다는 한 줄이다. 명단·현황 조회는 그대로다.
7. **참가자 도착 QR은 그대로다.** `ACTIVE`면 행사일 전에도 QR을 보여 준다. 미리 받아 두어 현장에서 연결이 끊겨도 보여 줄 수 있어야 한다([#549](https://github.com/BeomhyunPark/SCENE/issues/549)). 찍는 쪽에서 막는다.

§6 표의 `ACTIVE` 행은 "행사 기간 안에서만 가능, 그 밖 `409 INVALID_STATE_TRANSITION`(`reason`)"으로 읽는다.

**범위 밖.** 행사 상태를 "신청 받는 중 / 현장 운영 중"으로 나누는 구조 변경.

**Alternatives.**

- 행사 상태를 둘로 나누기: 정확하지만 상태 전환·화면·권한 전부에 닿는다. 날짜 하나로 같은 문제를 막는다.
- 시작일이 없으면 지금처럼 열어 두기: 날짜를 안 정한 행사에서 같은 모순이 그대로 남는다.
- 새 ErrorCode(`CHECKIN_NOT_OPEN` 등): DEC-071은 새 코드를 만들지 않고 `reason`으로 나눴다. 화면은 `reason`으로 두 경우를 구분한다.
- 화면이 날짜를 직접 계산: 기기 시계·시간대가 서버와 다르면 자정 무렵 버튼과 서버 답이 어긋난다.

**Consequence.** 계약은 [backend/docs/api.md](../../backend/docs/api.md) "체크인"이다. 리허설은 시작일이 지난(또는 오늘인) 리허설 행사로 한다. 행사일 전에 체크인으로 확인하던 테스트는 시계를 행사일로 옮기거나 지난 시작일을 준다. 종료일이 지난 행사의 기록 정정은 ENDED와 같이 별도 정정 경계로 남는다.

### Follow-up 2026-12-10 — 신청 취소에 따른 체크인 취소 (#915)

운영자가 도착 체크인한 사람의 신청을 취소하면 체크인도 같은 transaction에서 취소한다([DEC-084 Follow-up 2026-12-10](#follow-up-2026-12-10--운영자가-취소하면-도착-체크인도-함께-취소한다-915)). §4의 기록을 그대로 쓴다: `checkins` `CANCELLED`, `checkin_logs` `CANCELLED`(방식 `null`), audit `CHECKIN_CANCELLED`. 처리자는 취소한 운영자, 사유는 고정 문장 "신청 취소로 함께 취소", `Idempotency-Key` 자리에는 서버가 만든 `withdraw:<uuid>`가 들어간다. §6의 행사 상태 표는 데스크 체크인·취소 경로의 것이고, 이 동반 취소는 신청 취소가 되는 상태(`DRAFT`·`ACTIVE`)를 따른다(`event/checkin/WithdrawnCheckIns`). 되살려도 체크인은 돌아오지 않고 다시 체크인한다.

## DEC-072 — 조 편성은 작업본과 공개 스냅샷으로 나누고, 조장은 참가자이며, 참가자는 조 이름과 조장 이름만 본다

**Date:** 2026-11-17

**Status:** CONFIRMED (사용자 위임 2026-11-17, 추천안 채택)

### Context

2027년 1월 수련회([#230](https://github.com/BeomhyunPark/SCENE/issues/230))는 조 편성과 공개까지 SCENE으로 한다([#234](https://github.com/BeomhyunPark/SCENE/issues/234), 마감 1/15). 제품 정책은 DEC-040~048에서 정했다: 저장과 공개 분리, 부분 배정 공개와 미배정 경고, 공개본만 참가자에게, 준비 중 편성은 `GROUP_WRITE`, 철회자 즉시 제외, 오래된 저장의 덮어쓰기 금지, 재시도 중복 금지, 변경 기록. 그런데 저장 구조, 버전 단위, 조장의 신원, 필터에 쓰는 답, 공개 API, 참가자에게 보이는 정보, 기본 권한, 행사 상태별 동작은 정해지지 않았다. API 초안 §11과 데이터 모델 초안(`groups`·`group_members`·`group_leaders`)은 조장 identity와 공개 endpoint를 OPEN으로 둔다. 지금 서버에는 신청을 철회하는 경로가 없다(`WITHDRAWN`은 값만 있다).

질문·선택지·추천안은 [#234 결정 대기 댓글](https://github.com/BeomhyunPark/SCENE/issues/234#issuecomment-6936684799)에 있다. 사용자가 이 결정을 맡겨서 추천안을 그대로 채택했다. 🔒는 나중에 뒤집기 어려운 결정이다. 뒤집을 때는 아래 Alternatives와 Consequence를 본다.

> **2026-11-19 메모:** §6(참가자에게 보이는 범위)과 범위 밖의 "조장 화면의 조원 연락처"는 DEC-083([#403](https://github.com/BeomhyunPark/SCENE/issues/403))이 사용자 결정으로 바꿨다. 조원은 같은 조의 이름·또래·성별을 보고(행사별 스위치, 기본 켬), 조장은 조원의 신청 답·전화번호·도착 여부·참석 구간·방을 보며 전화번호 열람은 `privacy_logs`에 남는다. 공개본만 본다(§1)와 취소자 제외(§5)는 그대로다. 아래 본문은 바꾸지 않았다.

### Decision

1. 🔒 **작업본은 테이블, 공개본은 스냅샷이다.** `groups`(조)와 `group_assignments`(참가자당 한 행, `group_id`, `leader`)가 작업본이다. 공개하면 `group_publications`에 그 순간의 조 이름·순서·조원·조장을 **참가자 id만** 담은 JSON 한 행을 더한다. 참가자 조회는 가장 최근 공개 행만 읽는다. 이름·또래는 읽을 때 지금 값으로 붙인다.
   - 버전은 행사당 하나인 `boardVersion`(작업본이 실제로 바뀔 때마다 +1, 공개는 올리지 않음)과 조마다 `version`(이름·삭제·조장)이다.
   - 변경 기록은 1차부터 `group_assignment_logs`에 남긴다(참가자, 이전·새 조, 조장 전후, 처리자, 시각). 공개는 `audit_logs`에 남긴다.
2. 🔒 **조장은 그 행사의 참가자이고, 배정 행의 표시다.** 조장은 그 조의 조원이어야 하고, 다른 조로 옮기거나 미배정이 되면 표시가 풀린다. 조당 0–3명(잠정) → 조당 최대 1명(Follow-up 2026-11-17, #343). 조장은 자기 참가자 링크로 들어온다. 같은 사람이 운영자이기도 하면 두 신원은 연결하지 않는다.
3. **필터는 자동 질문의 고정 키로 찾는다.** `GENDER`(보기 id와 지금 문구), `COHORT`, `ATTENDANCE`(`FULL`·`PARTIAL`·`WORSHIP_ONLY`), `MIDDLE_GROUP`·`CELL`(자유 입력은 그대로, 목록이면 고른 보기 문구), `newcomer`(중그룹·셀의 `opt_newcomer` 보기, DEC-070 Follow-up 2026-11-17 "새가족 (등반X)")이다. 답이 없거나 질문이 꺼져 있으면 `null`이고 화면은 "응답 없음"으로 묶는다. 참석 방식은 DEC-070 §3대로 질문이 없거나 꺼졌으면 `FULL`이다. 필터는 화면에서 하고, 서버는 편성판에 `SUBMITTED` 신청자 전원과 이 값을 준다. 중그룹·셀은 1차에 자유 입력을 같은 글자끼리 묶는다(목록화는 하지 않는다).
4. **동시 수정.** 배정 변경은 사람마다 `fromGroupId`(내가 본 지금 조)를 보낸다. 하나라도 다르면 아무것도 저장하지 않고 `409 CONCURRENT_MODIFICATION`과 `conflicts[]`를 돌려준다. 지금 값이 이미 목적지면 반영된 것으로 본다. 서로 다른 사람을 옮기는 두 운영자는 충돌하지 않는다(DEC-046의 비충돌 병합). 조 이름·삭제·조장은 조의 `expectedVersion`, 공개는 `expectedBoardVersion`이다. 공개 버전이 다르면 최신 내용을 다시 확인하게 한다.
   - `Idempotency-Key`는 쓰지 않는다. 배정은 "이미 목적지면 성공", 공개는 "직전 공개본과 같으면 `ALREADY_PUBLISHED`"라서 같은 요청을 다시 보내도 두 번 반영되지 않는다(DEC-047).
   - 미배정 활성 참가자가 있으면 공개에 `confirmUnassigned: true`가 필요하다. 없으면 `409 CONFIRMATION_REQUIRED`와 `unassignedCount`(DEC-041).
5. **철회자는 읽을 때 뺀다.** `SUBMITTED` 신청이 없는 참가자는 편성판의 활성 명단·미배정 수, 공개본 조회, 조장 명단에서 빠진다(DEC-044). 편성판은 "철회됨 · 이전 조"를 참고로 따로 보여 준다. 신청 철회 경로를 열 때는 그 transaction에서 배정을 지우고 이력에 남겨, 복귀할 때 옛 조가 자동으로 돌아오지 않게 한다.
6. 🔒 **참가자에게 보이는 범위.** 일반 참가자는 내 조 이름, 조장 이름, 공개 시각만 본다. 조원 명단은 보지 않는다. 조장은 여기에 자기 조원의 이름·또래를 더 본다. 조장의 조원 연락처(DEC-030)는 1차에 보여 주지 않는다. 참가자 상태는 `NOT_PUBLISHED`(준비 중)·`UNASSIGNED`(공개됐지만 미배정)·`ASSIGNED`·`NOT_ELIGIBLE`(신청 없음)이다.
7. 🔒 **편성과 공개 모두 `GROUP_WRITE`이고, 기본값은 OWNER만이다.** 공개 전용 키는 만들지 않는다. MANAGER·STAFF 기본값에 `GROUP_WRITE`를 넣지 않고, OWNER가 편성 담당에게 개별로 GRANT한다. 작업본 조회는 `GROUP_WRITE` 또는 활성 공간 `OWNER`·`ADMIN`이다. 공개본 조회(운영자)는 `EVENT_READ`다.
   - (2026-11-20 → [DEC-079 Follow-up 2026-11-20](#follow-up-2026-11-20-manager는-owner-전용-둘만-빼고-전부를-기본으로-갖는다-i2)) 기본값이 OWNER·MANAGER로 바뀌었다(사용자 결정). STAFF는 그대로 개별 GRANT로 받고, MANAGER에게서 막으려면 개별 `REVOKE`한다. 키 하나로 편성·공개를 함께 여는 규칙은 그대로다.
8. **행사 상태별 동작.**

| 상태 | 편성판·공개본 조회 | 편집·공개 | 참가자 내 조 |
|---|---|---|---|
| DRAFT | 조회 | 가능 | 공개본 |
| ACTIVE | 조회 | 가능 | 공개본 |
| ENDED | 조회 | `409 EVENT_ENDED` | 마지막 공개본 |
| ARCHIVED | 읽기 전용 조회 | `409 EVENT_ARCHIVED` | 마지막 공개본 |

- 새 ErrorCode는 만들지 않는다. 계약은 [backend/docs/api.md](../../backend/docs/api.md) "조 편성"이다.

### 범위 밖

- 자동 배정, 조 사이 균형 추천. 화면은 조별 인원·성별·또래 분포만 보여 준다.
  - (2026-12-04 → DEC-103) 조장을 사람이 정한 뒤 미배정 참가자를 작업본에 나누는 "자동 편성"이 들어왔다. 공개·조장·기존 배정은 그대로 사람이 한다.
- 방·차량 배정과 조 이동의 의존 안내(DEC-045)
- 공개 알림 전달(DEC-042). 공개 때 영향받은 참가자 수만 센다. 참가자는 자기 링크에서 확인한다.
- 조장 화면의 조원 연락처, 조장과 운영자 신원 연결
- 되돌리기 화면과 이력 조회 화면(DEC-048). 이력 저장은 1차에 한다.
- 신청 정보가 바뀐 참가자의 "배정 검토 필요" 표시(DEC-044). 편성판이 늘 지금 답을 보여 준다.
- 공개 취소, 조 안내문·집합 장소, 직접 만든 질문으로 거르기, 중그룹·셀 목록화

### Alternatives

- 작업본·공개본 테이블 두 벌: 공개 때 행을 복사하고 조 삭제·이름 변경이 공개본 FK와 얽힌다. 스냅샷은 공개 기록(DEC-048)을 따로 만들 필요가 없다.
- 스냅샷에 이름까지 넣기: 철회자 제외와 보존 정리(DEC-056)를 지난 공개 행마다 고쳐야 한다.
- 별도 `group_leaders` 테이블(초안): 조원이 아닌 조장, 다른 조로 간 조장이 생길 수 있다. 1차는 "조장은 그 조의 조원"이면 충분하다.
- 조장을 운영자로: 조장마다 Google 계정과 초대가 필요하고, 운영자 권한 모델에 조 단위 범위를 새로 넣어야 한다.
- 편성판 전체에 `expectedBoardVersion` 하나: 두 운영자가 서로 다른 사람을 옮겨도 매번 충돌한다.
- 배정마다 `Idempotency-Key`: 체크인처럼 키 저장이 필요하다. 목적지 비교로 같은 효과가 난다.
- 서버에서 필터: 수련회 규모(수백 명)에서는 한 번에 받아 화면에서 거르는 게 빠르고 API가 작다.
- 일반 참가자에게 조원 이름 공개: DEC-043은 다른 사람 정보를 자동으로 주지 않는다. 범위는 나중에 넓히기 쉽고 줄이기 어렵다.
- 조장에게 조원 연락처(DEC-030 그대로): 참가자 링크가 새면 조원 연락처가 같이 새고, 참가자 세션의 연락처 조회 기록이 아직 없다. 연락처는 운영자가 전달한다([#233](https://github.com/BeomhyunPark/SCENE/issues/233)).
- 공개 전용 키(`GROUP_PUBLISH`): 편성하는 사람이 보통 공개한다. 확인 창과 미배정 경고가 안전장치다. 나중에 키를 나눌 수 있다.
- ~~MANAGER 기본 `GROUP_WRITE`: 편성은 보통 1–2명이 맡는다. 체크인(STAFF 전원)과 달리 넓게 줄 이유가 없다.~~ → [DEC-079 Follow-up 2026-11-20](#follow-up-2026-11-20-manager는-owner-전용-둘만-빼고-전부를-기본으로-갖는다-i2)에서 채택했다(운영팀이 서로 아는 몇 명이라 사람마다 켜는 일이 번거롭다).
- DRAFT에서 편성 막기: 신청을 행사 시작 전에 받으므로 행사 전에 편성·공개해야 한다.

### Reason

1월에 꼭 필요한 것은 "운영자 몇 명이 동시에 사람을 조에 넣고, 확인하고 공개하면, 참가자가 자기 링크에서 내 조와 조장을 본다"이다. 작업본 + 스냅샷은 DEC-040의 "한 번에 반영"과 DEC-048의 기록을 테이블 하나로 해결한다. 사람 단위 비교는 여러 운영자의 동시 작업을 막지 않으면서 덮어쓰기를 막는다. 참가자에게는 찾아갈 사람(조장)까지만 보여 주고, 개인정보 범위를 넓히는 일은 실제 사용 뒤로 미룬다.

### Consequence

- 서버: Flyway로 `groups`·`group_assignments`·`group_boards`(행사당 `version`)·`group_assignment_logs`·`group_publications`. 쓰기는 행사 행을 잠그고 처리한다. audit `GROUPS_PUBLISHED`. `RoleDefaults`는 바꾸지 않는다.
- 조장 신원이 참가자라는 점은 [데이터 모델 초안](../architecture/data-model-v0.1.md)의 OPEN(Group Leader identity)을 닫는다. 조장 겸 운영자가 조장 화면을 운영자 계정으로 보려면 나중에 신원 연결이 필요하다.
- 조장 연락처를 열 때는 참가자 세션 actor의 연락처 조회 기록과 링크 유출 대응을 먼저 정한다.
- 신청 철회 경로를 여는 이슈는 배정 정리(5번)를 완료 조건에 넣는다.
- [#288](https://github.com/BeomhyunPark/SCENE/issues/288) 조별 체크인 현황은 공개본(`GET …/groups/published`)을 기준으로 한다. 조장이 자기 조 미도착자를 참가자 링크에서 보는 것은 #288에서 이 범위(이름·또래) 안에서 정한다.
- 하위 이슈(순서대로): [#299](https://github.com/BeomhyunPark/SCENE/issues/299) 서버 조·배정 저장, [#300](https://github.com/BeomhyunPark/SCENE/issues/300) 서버 공개와 참가자 조회, [#301](https://github.com/BeomhyunPark/SCENE/issues/301) 운영자 편성 화면, [#302](https://github.com/BeomhyunPark/SCENE/issues/302) 운영자 공개 흐름, [#303](https://github.com/BeomhyunPark/SCENE/issues/303) 참가자 내 조 화면, [#304](https://github.com/BeomhyunPark/SCENE/issues/304) 실제 명단 확인. #288은 #300 뒤다.

### Evidence

사용자 위임 2026-11-17: #234 질문에 답하는 일을 "알아서" 맡겼고, 9개 질문 모두 추천안을 채택했다. 근거 자료는 DEC-030·040~048, DEC-070 §3, DEC-071, [group-publication-review](group-publication-review.md), [group-change-recovery-review](group-change-recovery-review.md), event-lifecycle-review "종료 후 허용 행동", API Architecture §11.

### Follow-up (2026-11-17): 편성판 참석 칸 (#315)

사용자는 2026-11-17 Figma 조 편성 디자인의 오전/오후/저녁 막대를 보고 "부분 참석 저 부분은 틀렸다"고 했고, 예전에 준 retreat 소스(church-retreat-ops `AdminRetreatGroupsPage.tsx`, [retreat-v0.9-product-audit](../research/retreat-v0.9-product-audit.md) §3.5·FINDING-03)를 기준으로 짚었다. 그 소스는 행사에 설정된 참여 칸(날짜별 프로그램·식사)과 사람마다 고른 칸으로 연속 구간 막대를 그리고 조마다 칸별 인원을 센다. 코드는 옮기지 않고 기준만 따른다.

- 칸은 시간대(오전/오후/저녁)가 아니라 **신청서 설정의 일차별 식사·집회 칸**(DEC-070, 자동 질문 `MEALS`)이다. 신청 집계(DEC-073)의 식수 칸과 같은 칸·id·규칙이고, 서버는 같은 코드로 읽는다.
- 편성판(`GET …/group-board`)에 칸 정의 `slots`와 참가자별 `slotIds`를 더한다. 전체 참석은 모든 칸, 부분·집회만 참석은 고른 칸, 답이 없으면 `null`("모름")이다. 설정이 없거나 칸이 하나도 없으면 `slots`가 `null`이다.
- 조별 칸 인원은 화면이 `groupId`와 `slotIds`로 센다. 서버가 따로 주지 않는다.
- 참가자용 내 조 응답(§6)에는 넣지 않는다. 운영자 편성판 권한(`GROUP_WRITE`) 안에서만 보이고, 같은 답은 신청 원본 조회에서 이미 보이므로 새로 열리는 정보가 없다.
- 응답 모양은 [api.md "조 편성"](../../backend/docs/api.md)에 있다. 기존 필드는 그대로이고 더하기만 했다.

### Follow-up (2026-11-17): 조장 1명, 조원 순서 (#343)

사용자는 2026-11-17 "조원 순서도 바꿀 수 있게 해 줄래? 그거 중요해.", "조장은 1명입니다. 무조건요."라고 했다. 예전 앱(church-retreat-ops `AdminRetreatGroupsPage.tsx`)의 끌어 놓기·♥ 조장 토글도 근거로 짚었다. 조장 1명과 조원 순서 자체는 사용자 결정이고, 아래 세부는 [#343](https://github.com/BeomhyunPark/SCENE/issues/343)에 질문·선택지·추천안을 적고 추천안을 채택했다(사용자 위임 2026-11-17, 추천안 채택).

- (2026-12-10 → [DEC-112](#dec-112--조장은-조-편성의-조장-정하기에서-여러-명을-한-번에-임명하고-임명된-조장마다-조가-하나씩-생긴다-부조장은-선택이다)) 조장 지정은 편성판 ♥ 대신 "조장 정하기" 창에서 하고, 여러 명을 임명하면 조가 생긴다. 조마다 부조장 0–1명을 더했다. 조장 1명은 그대로다.
- **§2의 "조당 0–3명(잠정)"을 "조당 최대 1명"으로 바꾼다.** 지정 전에는 0명일 수 있다. `PUT …/leaders`는 0–1명만 받고, 다른 사람 한 명을 보내면 기존 조장이 같은 요청에서 풀린다. 응답의 `leaders[]`·`leaderIds` 배열 모양은 그대로 둔다(0–1개). 편성판·공개본·참가자 내 조·참가 현황 표·체크인 조별 보기가 그대로 동작하고 지난 공개본도 읽힌다.
- 이미 2명 이상 저장된 조는 마이그레이션(`V16`)에서 활성 조장 먼저, 이름, 참가자 id 순으로 첫 사람만 남긴다. 처리자가 없어 이력은 남기지 않는다. 그 뒤 DB 색인이 조당 1명을 지킨다.
- **조원 순서는 운영자가 정하고 저장한다**(`group_assignments.position`). 기존 행은 그때 보이던 순서(조장 먼저, 이름)로 채운다. 새로 들어온 사람은 맨 뒤, 또는 배정 요청의 `beforeParticipantId` 앞이다. 조 안 순서만 바꾸는 `PUT …/groups/{groupId}/members/order`를 더한다. 충돌은 §4처럼 사람 단위로 보고, 하나라도 다르면 아무것도 저장하지 않는다. 새 ErrorCode는 없다.
- **순서가 쓰이는 곳:** 편성판, 공개 스냅샷, 운영자 공개본 조회, 조장의 조원 명단, 체크인 조별 보기 모두 운영자 순서다(조장 먼저로 다시 정렬하지 않는다).
- **공개 비교에 순서를 넣는다.** 순서만 바꿔도 그 조가 `groupChanges`에 들어가 "미공개 변경"이다. 넣지 않으면 순서만 바꾼 뒤 공개가 `ALREADY_PUBLISHED`가 되어 바뀐 순서를 공개할 수 없다.
- 계약은 [api.md "조 편성"](../../backend/docs/api.md)이다.

## DEC-073 — 신청 집계는 신청 읽기 권한으로 보고, 지금 신청서 설정을 기준으로 읽을 때마다 센다

**Date:** 2026-11-17

**Status:** CONFIRMED (사용자 위임 2026-11-17, 추천안 채택)

### Context

사용자는 2026-11-17 신청자 CSV(#233)를 직접 써 본 뒤 "매번 받아서 시트에 넣는 건 의미가 없다"고 했다. 구글 시트 자동 연동은 "흩어진 정보를 한곳에 모은다"는 SCENE의 장점을 없애므로 하지 않는다. 그래서 운영자가 시트를 열 이유가 없도록 SCENE 안에서 집계를 보여 준다. 이에 따라 [#251](https://github.com/BeomhyunPark/SCENE/issues/251)을 1차 범위로 옮겼다. 상위 이슈는 [#244](https://github.com/BeomhyunPark/SCENE/issues/244)와 [#230](https://github.com/BeomhyunPark/SCENE/issues/230)이다.

집계 규칙 자체는 이미 정해져 있다. 답은 자동 질문의 고정 키와 보기 id로 찾는다(DEC-070). 답이 없는 경우의 해석은 DEC-070 §3을 따르고, 꺼진 질문은 DEC-072 §3처럼 답이 없는 것으로 본다. 정해지지 않은 것은 다음 다섯 가지였다.

- 누가 보는가
- 설정 없이 만든 신청서와 꺼진 묶음을 어떻게 처리하는가
- 어떤 신청을 세는가
- 행사 상태에 따라 조회가 달라지는가
- 응답을 어떤 모양으로 내는가

질문·선택지·추천안은 [#251 결정 댓글](https://github.com/BeomhyunPark/SCENE/issues/251#issuecomment-6937659333)에 있다. 사용자가 이 결정을 맡겨서 추천안을 그대로 채택했다.

### Decision

1. **보는 사람은 신청 읽기와 같다.** 행사의 유효한 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN`이다.
   - 숫자 집계와 카풀·이동 지원 목록 모두 이 권한으로 본다.
   - 카풀 목록에 나오는 이름·또래·좌석·동네·메모는 같은 권한으로 신청 원본 조회에서 이미 볼 수 있다. 그래서 새로 열리는 정보가 없다.
2. **전화번호와 접근 키는 집계 응답에 넣지 않는다.**
   - 여러 사람의 전화를 한 화면에 모으는 일은 반출(DEC-054, `DATA_EXPORT`)에 가깝다.
   - `PARTICIPANT_CONTACT_READ`는 아직 어떤 경로에서도 확인하지 않는다. 이 키를 집계에서 처음 쓰기 시작하면 권한 설계가 넓어진다.
   - 연락이 필요하면 목록의 `applicationId`로 신청 원본을 연다.
   - DEC-060은 협력자(운영자) 연락처를 다루며, 이 결정과 겹치지 않는다.
3. **`SUBMITTED` 신청만 센다.** CSV(#233), 조 편성판(DEC-072), 체크인(DEC-071)과 같다.
4. **행사 상태로 조회를 막지 않는다.** `ARCHIVED`도 읽는다. 읽기 전용이라 audit를 남기지 않는다(신청 읽기·체크인 현황과 같다).
5. **집계는 저장하지 않고 요청마다 센다.** 마이그레이션은 없다.
   - 일차·식사 칸·밤의 구성은 저장된 신청서 설정(`forms.setup`의 `schedule`·`generatedFor`)에서 만든다. 문구는 질문의 현재 보기 문구를 쓴다.
   - 그래서 참석 방식 질문이 없어 식사 질문이 만들어지지 않은 신청서도 식수를 센다. 이때는 모두 전체 참석이다.
6. **꺼진 질문은 묻지 않은 것으로 본다.** `hidden`인 질문은 운영자가 껐든 설정이 껐든 같다. 그 질문의 영역은 `null`이고, 그 질문에 저장된 답은 세지 않는다.
   - 참석 방식이 꺼지면 모두 전체 참석이다(DEC-072와 같다).
   - 식사가 꺼지면 부분·집회만 참석자를 `unanswered`로 따로 센다.
   - 부분 참석인데 숙박 질문이 보이지 않으면 그 사람들을 `unanswered`로 센다.
   - 질문은 살아 있고 **보기만 꺼진 경우**(예: 집회 차량을 끈 뒤의 이동 수단 보기)는 그 보기를 `hidden: true`로 그대로 두고 이미 고른 사람을 센다. 화면은 숫자가 0이 아닌 꺼진 보기만 "(꺼짐)"으로 보여 준다.
7. **설정 없이 만든 신청서**(`fromSetup: false`)는 총 신청 수·또래·참석 방식(모두 전체 참석)만 낸다. 나머지 영역은 `null`이다. 신청서가 없으면 `formId: null`이고 숫자는 0이다.
8. **기본 분포를 같이 낸다.**
   - 총 신청 수
   - 성별: 보기별 인원과 무응답
   - 또래: 두 자리 글자 오름차순. `00`이 `94`보다 앞이다. 세기(1900년대·2000년대)를 추측하지 않는다.
   - 참석 방식: 전체·부분·집회만
9. **카풀과 이동 지원은 나란히 보여 주고 맞추지 않는다.**
   - 카풀: 동승을 "예"라고 답한 운전자의 이름·또래·좌석·동네·메모와 좌석 합계
   - 이동 지원: 가는 길·오는 길 요청자의 이름·또래·동네
   - 자동 매칭은 하지 않는다.
10. **오는 길 자차.** 가는 길이 자차면 오는 길 행에서도 자차로 센다(DEC-070 §3). 오는 길 행은 가는 길 보기 순서를 따른다.

뒤집기 어려운 결정은 없다. 읽기 전용이고 저장하는 값이 없기 때문이다. 다만 응답 모양(아래 Consequence의 계약)은 화면이 의존하므로, 바꾸면 화면도 같이 바꾼다.

### 범위 밖

- 카풀 자동 매칭, 운전자와 요청자의 연결 저장
- 집계 화면 안의 전화번호 표시(필요하면 `PARTICIPANT_CONTACT_READ` 설계와 함께 따로 정한다)
- 숫자를 눌러 해당 신청자 목록 보기(화면 세션에서 필요하면 같은 권한 안에서 정한다)
- 중그룹·셀 분포

### Alternatives

- **카풀 목록을 `PARTICIPANT_READ`나 `GROUP_WRITE` 같은 새 키로만 열기:** 같은 정보가 `EVENT_READ`로 신청 원본에서 이미 보인다. 막아도 보호되는 것이 없고, MANAGER·STAFF가 차량을 준비하지 못한다.
- **카풀 목록에 전화번호 넣기:** 연락이 바로 된다. 하지만 전화 일괄 조회가 반출 권한 밖에서 열린다.
- **식사 칸을 식사 질문의 보기에서 만들기:** 참석 방식 질문이 없는 신청서는 식사 질문이 없어 식수를 셀 수 없다.
- **꺼진 질문의 저장된 답도 세기:** 조 편성판(DEC-072)과 숫자가 달라지고, 운영자가 끈 이유와 어긋난다.
- **설정 없는 신청서는 `404`나 빈 응답:** 화면이 분기를 두 번 만들어야 한다. 같은 모양에 `null` 영역이 더 단순하다.
- **집계 결과 저장·캐시:** 수련회 규모(수백 건)에서는 요청마다 세도 충분하다. 저장하면 신청·설정 변경 때마다 다시 계산해야 한다.

### Reason

운영자가 시트에서 세던 숫자를 같은 신청 읽기 권한 안에서 한 번의 요청으로 보여 주고, 새로 열리는 개인정보는 없게 한다. 해석 규칙은 DEC-070 §3과 DEC-072에 이미 있는 것만 써서, 조 편성판과 집계의 숫자가 어긋나지 않게 한다.

### Consequence

- 서버는 `GET /api/v1/operator/events/{eventId}/applications/summary`다. 위치는 `event/application/ApplicationSummaryService`·`ApplicationSummary`다.
- 계약은 [backend/docs/api.md](../../backend/docs/api.md) "신청 집계"에 있다.
- 새 오류 코드와 마이그레이션은 없다.
- 화면은 다음 작업에서 만든다.

### Evidence

사용자 위임 2026-11-17: #251의 결정을 "알아서" 맡겼고, 추천안을 채택했다. 근거 자료는 DEC-054, DEC-060, DEC-068 §6, DEC-070 §1·§3, DEC-071, DEC-072 §3, 신청자 CSV(#233) 사용 피드백(2026-11-17)이다.

## DEC-074 — 부분 참석은 기본으로 도착 칸과 출발 칸만 받고, 그 사이 모든 식사·집회에 참석한 것으로 센다

**Date:** 2026-11-17

**Status:** CONFIRMED (원칙·기본값·전환 가능 여부는 사용자 결정 2026-11-17, 세부는 사용자 위임 2026-11-17, 추천안 채택)

### Context

DEC-070은 부분·집회만 참석자가 `MEALS`에서 식사·집회 칸을 하나씩 고르게 했다. 사용자의 지인(서비스디자인 전공)이 "도착부터 출발까지는 모든 식사와 프로그램에 참석한다"는 원칙으로 도착·출발만 받자고 제안했고, 사용자가 이를 기본으로 삼되 교회마다 룰이 달라 설정 카드에서 지금 방식으로 돌아갈 수 있게 하라고 정했다. 질문·선택지·추천안은 [#322](https://github.com/BeomhyunPark/SCENE/issues/322)에 있다. 상위는 #244, 관련은 #230. 화면은 #323, 같은 제안의 이동 수단 분기는 #324다.

### Decision

1. **원칙.** 수련회장 도착부터 출발까지의 모든 식사와 프로그램에 참석한다. 누구는 먹고 누구는 안 먹는 식으로 세지 않는다.
2. **방식은 설정 카드의 `attendance.mode`다.** `RANGE`(도착~출발만 받기)와 `SLOTS`(칸마다 고르기, DEC-070 그대로).
   - 새 설정 카드의 기본은 `RANGE`다. PUT에서 키를 빼면 저장된 방식을 유지하고, 처음 저장이면 `RANGE`다.
   - 키가 없는 기존 설정은 `SLOTS`로 읽는다. 지금 동작이 바뀌지 않는다. 저장 위치는 `forms.setup` jsonb라 마이그레이션이 없다.
3. **`RANGE`의 질문.** `ARRIVAL_SLOT`("수련회장에 언제 도착하나요?")·`DEPARTURE_SLOT`("수련회장에서 언제 출발하나요?"). 둘 다 `SINGLE_CHOICE`, 필수, 부분 참석일 때만 보인다. 보기는 일정표의 칸을 칸 순서로 펼친 것이고 보기 id는 칸 id(`opt_d<일차>_<칸>`)다. 문구는 `1월 22일 (금) 저녁부터`/`…까지`다. 새 질문 유형은 만들지 않는다.
   - 도착 칸부터 출발 칸까지 모두 참석이다. 같은 칸이면 그 칸 하나다. 출발이 도착보다 앞이면 제출이 `400 APPLICATION_VALIDATION_FAILED`다.
   - `ARRIVAL_AT`·`DEPARTURE_AT`(날짜·시각)과 `LODGING`, 부분 참석용 `MEALS`는 만들지 않는다. 일차별 식사·집회 표는 칸 정의로 계속 쓴다.
4. **집회만 참석은 지금처럼 집회를 고른다.** 띄엄띄엄 오는 경우가 많아 구간으로 표현할 수 없다. `RANGE`에서 `MEALS`는 "참석할 집회를 선택해주세요"이고 집회만 참석일 때만 보이며, 식사 보기는 숨기고 집회 보기만 보인다. 보기 id가 같아 두 방식의 집계 코드가 같다.
5. **숙박은 구간에서 계산한다.** 도착 칸의 일차가 N 이하, 출발 칸의 일차가 N+1 이상이면 N번째 밤에 잔다. 숙박 질문은 따로 두지 않는다. 통근(구간 안이지만 자지 않음)은 있을 수 있으나 드물어 `PARTIAL_NOTE`에 적게 하고 운영자가 챙긴다.
6. **방식 전환.** 제출 신청이 없으면 자유롭다. 제출 신청이 1건이라도 있으면 다른 방식으로 바꾸는 저장은 `409 FIELD_LOCKED`다(DEC-068 잠금과 같은 코드). **뒤집기 어렵다: 접수가 시작되면 방식을 바꿀 수 없다.**
7. **참석 칸 계산은 한곳이다.** `MealSlots.attended`가 두 방식 모두 "참석 칸 id 목록, 모름은 `null`"을 내고, 집계(DEC-073)·조 편성판(DEC-072)·참가 현황 표·CSV가 같은 값을 쓴다. 참가 현황 표에 `slots`·`rows[].slotIds`를 더하고, CSV는 `RANGE`일 때 마지막에 `참석 일정` 열을 더한다. 편성판 응답 모양은 바꾸지 않는다.
8. **`SLOTS`의 `MEALS` 설명 기본 문구**는 "참석하는 일정에 포함되는 식사와 프로그램을 모두 선택해 주세요. ※ 식사는 실제 식사 여부와 관계없이 참석 일정에 포함된 경우 신청 인원에 반영됩니다."다. 문구는 모두 초안이다.

### 나중에 고칠 것

- 중간에 나갔다가 다시 오는 참석(구간 여러 개)은 지금 표현하지 않는다. 운영자가 `PARTIAL_NOTE`를 보고 챙긴다.
- 구간 안의 통근 참석자는 숙박 수에 들어간다.

### Follow-up 2026-11-17 — 통근자 "수련회장에서 숙박하지 않아요"(`NO_LODGING`)

**Status:** CONFIRMED. 넣는 것은 사용자 결정(2026-11-17), 세부는 사용자 위임(2026-11-17), 추천안 채택. 질문·선택지·추천안은 [#341](https://github.com/BeomhyunPark/SCENE/issues/341)에 있다.

`RANGE`는 숙박을 구간에서 계산하므로(§5), 구간 안에 있지만 집에서 자는 통근자가 숙박 인원에 들어갔다.

- **설정 카드 `attendance.noLodging`(기본: 새 설정 카드에서 켬).** 요청에서 없으면 저장된 값, 저장된 값이 없으면 `false`라서 이미 있는 신청서는 바뀌지 않는다.
- **질문 `NO_LODGING`**: 복수선택 보기 하나 `opt_no_lodging` "수련회장에서 숙박하지 않아요", 선택, 제목 "숙박", 설명 "집에서 오가며 참석한다면 체크해 주세요."(초안). 행사가 이틀 이상이고 `RANGE`이거나 참석 방식 질문이 없을 때 생긴다. 참석 방식 질문이 있으면 `ATTENDANCE ∈ {전체, 부분}`일 때 보인다. **전체 참석자에게도 보인다**(전체 참석 통근자가 있다). 집회만 참석자는 이미 숙박하지 않는다. 구간이 밤을 포함할 때만 보이게 하는 조건은 표현할 수 없어 부분 참석자 모두에게 보인다. 밤마다 고르기는 범위 밖이다(필요하면 `SLOTS`). `SLOTS`에서는 부분 참석자가 `LODGING`으로 밤을 고르므로 생기지 않는다(회귀 없음).
- **체크한 사람은 모든 밤 숙박에서 빠진다.** 집계(DEC-073) `lodging`이 반영하고, 부분 참석자는 구간을 몰라도 `unanswered`로 세지 않는다. 식사·집회 칸은 그대로 구간을 따른다. CSV·참가 현황 표에는 질문 열로 나온다.
- 접수 뒤에도 켜고 끌 수 있다. 조건이 바뀌지 않는 새 질문이고 끄면 숨기고 답은 남긴다(숨긴 질문의 답은 세지 않는다). 부분·집회만 스위치 변경으로 조건이 생기거나 없어지면 DEC-068 잠금(`409 FIELD_LOCKED`)이다. 새 오류 코드·마이그레이션은 없다.

### Follow-up 2026-12-21 — 종류별 참석 방식, 날짜만 받기(`DAYS`), 집회만 받기 제거

**Status:** CONFIRMED. 사용자 결정(2026-12-21, "없애고 그냥 일자만 받자", 종류별 판단 위임), 설계 표는 [#1328](https://github.com/BeomhyunPark/SCENE/issues/1328).

- **종류가 첫 방식을 정한다(DEC-003).** 수련회·캠프·종류 없는 행사는 `RANGE`, 성경학교·워크숍·기타는 `DAYS`, 비전트립·단기선교·아웃리치는 부분 참석을 받지 않아 설정 카드에 '참석 방식'이 없다. 새 설정과, 신청 전에 부분 참석을 처음 켤 때만 종류의 방식을 넣는다. 서버는 종류로 갈라지지 않는다.
- **`DAYS`**: `attendance.mode: "DAYS"`. 부분 참석자에게 `MEALS` 키의 복수선택 "참석하는 날짜를 모두 골라 주세요"를 묻고, 보기는 칸이 있는 날마다 `opt_d<day>`(칸 id `opt_d<day>_<열>`과 겹치지 않음). 고른 날의 모든 칸에 참석한 것으로 센다(`MealSlots` 한 곳). 부분 참석자는 숙박 0박, `NO_LODGING`은 전체 참석자에게만 보인다. 도착·출발·`LODGING` 질문은 없다. 집회만 참석은 함께 저장할 수 없다(400).
- **새 설정 카드에서 '집회만 받기'와 방식 고르기(`SLOTS`)를 없앤다.** 이미 저장된 `SLOTS`·`worshipOnly`와 받은 답은 그대로 읽고 센다. 켜져 있는 '집회만 받기'는 끌 수만 있다. 부분 참석 사정은 이미 있는 `PARTIAL_NOTE`(선택, 문구 수정 가능)로 받는다.
- 식수 요약의 안내는 방식과 상관없이 "참석 일정 답이 없는 N명은 위 숫자에 들어가지 않았어요."다. 마이그레이션은 없다.
- **일차별 식사·집회 표(2026-12-22)**: 부분 참석(옛 집회만 포함)을 받지 않고 식수 기능도 꺼져 있으면 설정 카드에서 숨긴다. 모두 전체 참석이라 칸을 읽는 곳이 없기 때문이다. 판단은 화면 `asksDayTable`과 서버 `MealSlots.dayTableAsked`가 같은 규칙으로 한다. 숨긴 동안 표 값은 그대로 저장하고, 설정 저장은 일정표에 식사·집회 항목을 넣지도 빼지도 않는다(DEC-090 채움을 건너뜀). 숙박·숙소는 행사 기간을 따르므로 바뀌지 않는다. 식수를 켠 뒤 설정을 저장하면 그때 채운다.
---

## DEC-075 — 운영자는 신청마다 운영 정보를 따로 저장하고, 1차는 운영 메모 하나이며, 원본 응답은 바꾸지 않는다

**Date:** 2026-11-17

**Status:** CONFIRMED (만든다는 것은 사용자 결정 2026-11-17, 범위·권한·모양은 사용자 위임 2026-11-17, 추천안 채택)

### Context

사용자는 스프레드시트에서 하던 메모·직접 고치기를 SCENE 안에서 하길 원한다(시트 연동은 하지 않는다). DEC-074의 도착~출발 방식은 중간 이탈·통근 같은 예외를 운영자가 챙기게 했는데 챙긴 결과를 적을 곳이 없다. 참가 현황 표(#308)에 "운영자 메모 열"이 제안으로만 있었다. 디자인은 Figma `RreFdEVMiwgHrV7teaCEOm` 1325:5517(서랍 1325:5552, 확인 창 1325:5581)이다. 질문·선택지·추천안·영향은 [#335](https://github.com/BeomhyunPark/SCENE/issues/335)에 있다. 상위는 #230, 관련은 #308. 화면은 #337이다.

### Decision

1. **원본은 바꾸지 않는다.** 참가자가 낸 답(`answers`)은 그대로 두고, 운영 값은 새 테이블 `application_operations`(신청당 한 행, `space_id`·`event_id` 테넌트 키, `version`, `updated_by`·`updated_at`)에 따로 저장한다. 읽는 쪽은 "운영 값이 있으면 운영 값, 없으면 원본"을 쓴다. **뒤집기 어렵다: 데이터 모양.**
2. **1차는 운영 메모 하나다.** 신청마다 글 하나, 0~2,000자(잠정), `expectedVersion`으로 동시 수정을 막는다(회고 저장 DEC-067 Follow-up과 같은 방식). `PUT …/applications/{applicationId}/operation`. 신청 상세와 참가 현황 표가 `operation`으로 함께 준다. 표의 열·거르기는 화면이 한다.
3. **권한.** 쓰기는 effective `PARTICIPANT_WRITE`(행사 OWNER 기본, 다른 운영자는 개인별 GRANT). **역할 기본값(RoleDefaults)은 바꾸지 않는다** — 바꾸면 배포 즉시 모든 기존 행사에 적용된다. (2026-11-20 → [DEC-079 Follow-up 2026-11-20](#follow-up-2026-11-20-manager는-owner-전용-둘만-빼고-전부를-기본으로-갖는다-i2): 사용자가 이 경고를 알고 MANAGER 기본값에 `PARTICIPANT_WRITE`를 넣었다. STAFF는 그대로 개별 GRANT다.) 읽기는 신청 상세·표를 읽을 수 있는 사람(`EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`)이다. 현장 STAFF도 예외 메모를 봐야 해서 연락처 권한으로 좁히지 않는다. 참가자 경로와 CSV에는 나가지 않는다.
4. **행사 상태.** `DRAFT`·`ACTIVE`·`ENDED`에서 쓴다(ENDED는 기록 정정, DEC-051). `ARCHIVED`는 `409 EVENT_ARCHIVED`. `SUBMITTED`가 아닌 신청은 `409 INVALID_STATE_TRANSITION`.
5. **이력.** 저장마다 audit `APPLICATION_OPERATION_UPDATED`(`applicationId`·`version`·`fields`)를 남긴다. 메모에는 개인정보가 들어갈 수 있어 본문은 audit·로그·오류 응답에 넣지 않는다.
6. **조 배정**은 서버에 새 쓰기를 만들지 않는다. 서랍은 기존 `POST …/group-assignments`(DEC-072)를 부른다. 이를 위해 참가 현황 표 행에 `participantId`를 더한다.
7. 새 ErrorCode는 없다.

### 1차 범위 밖

- **참석 범위·참석 칸의 운영 수정**(중간 이탈, 실제 도착 변경, 통근 숙박 안 함): 식수·숙박 집계, 편성판 참석 막대, CSV, 표가 모두 읽어 영향이 크고, 같은 시각 다른 작업이 숙박 계산·`event/form`을 고치고 있다. 1차에서는 메모로 적고 숫자는 원본 답 기준이다. 넣을 때는 이 테이블에 열을 더하고 `AttendedSlots`·`MealSlots` 한곳에서 운영 값을 먼저 읽는다. **계산에 영향**을 주므로 따로 결정한다(#339).
- **현재 참가 상태(운영자 취소)**: 디자인의 상태 대부분은 없는 기능(회비·변경 요청)에 딸려 있다. 운영자 취소는 필요하지만 집계·편성판(DEC-072: 같은 transaction에서 조 배정 삭제)·체크인·공개 스냅샷·참가자 링크를 함께 정해야 한다. 신청 접수(12월 중순) 전까지 #338에서 다룬다. 그때까지 서랍은 상태를 읽기 전용으로 보인다.
- CSV에 메모 열: 반출 범위(DEC-054)를 넓히므로 넣지 않는다.

### Alternatives

메모 여러 개(스레드), MANAGER 기본 쓰기(RoleDefaults 변경 — 2026-11-20 [DEC-079 Follow-up 2026-11-20](#follow-up-2026-11-20-manager는-owner-전용-둘만-빼고-전부를-기본으로-갖는다-i2)에서 채택), 메모 전용 권한 키, 메모 읽기를 연락처 권한으로 제한, 원본 답을 직접 고치기, 1차에 참석 범위까지 넣기를 버렸다.

---

## DEC-076 — 조직 역할은 OWNER·ADMIN·MEMBER이고, 조직 초대는 행사 초대와 같은 계약으로 MEMBER를 만든다

**Date:** 2026-11-18

**Status:** CONFIRMED (현 결정 2026-11-18)

### Context

2027년 1월 수련회 운영진이 조직 멤버로 들어와 행사를 만들고 Event Owner를 맡아야 한다([#358](https://github.com/BeomhyunPark/SCENE/issues/358)). 운영 서버에서 조직에 들어가는 길은 첫 관리자 지정(DEC-069) 하나뿐이다. 행사 생성과 Event Owner는 활성 조직 멤버만 할 수 있어서(DEC-060) 첫 관리자 한 명이 모든 행사를 만들고 Owner를 맡아야 하며, Owner를 넘겨줄 사람도 없다. `members.role`에는 `ADMIN`이 있지만 부여 방법도 결정 문서의 정의도 없고, 서버 여러 서비스에 "공간 OWNER 또는 ADMIN이면 모든 행사 조회" 판정이 있다. 운영 멤버 화면은 초대 링크 만들기만 있고, 기존 멤버를 바로 추가하는 API(`POST /api/v1/operator/events/{eventId}/operators`)는 화면에서 부르지 않는다.

> **2026-11-19 메모:** 위 Context의 "조직 멤버가 행사를 만들고 Event Owner를 맡는다" 전제는 DEC-077([#370](https://github.com/BeomhyunPark/SCENE/issues/370))이 좁혔다. 행사는 활성 조직 `OWNER`·`ADMIN`만 만들고, `MEMBER`는 운영자로 추가돼 행사에 들어온다. 아래 본문은 바꾸지 않았다.

### Decision

- **조직 역할은 `OWNER` / `ADMIN` / `MEMBER` 세 가지다.** `ADMIN`은 수련회 이후 확장을 위해 지금 정의하지만, 1월에는 아무에게도 부여하지 않는다.
- **`ADMIN`은 공간의 모든 행사를 조회하고, 조직 초대를 `MEMBER`로 보낼 수 있다.** 조회는 현재 코드의 "OWNER 또는 ADMIN이면 모든 행사 조회" 동작을 그대로 정의로 삼는다. 멤버 역할 변경과 멤버 제거는 `OWNER`만 하며 이번 범위 밖이다.
- **`ADMIN`으로 초대하는 것은 `OWNER`만 한다.** `ADMIN`이 `ADMIN`을 늘리지 못하게 한다. 1월 화면에는 역할 선택지가 없고 `MEMBER`로만 초대한다.
- **초대로 `OWNER`를 만들지 않는다.** Owner 추가는 기존 위임·인수인계 흐름(DEC-032, DEC-033)을 따른다.
- **조직 초대 계약은 행사 초대(DEC-060과 2026-11-16 Follow-up)와 같다.**
  - 1회용 토큰은 해시만 저장한다. 수락은 세션의 검증된 이메일이 초대 이메일과 같을 때만 된다.
  - TTL은 7일 서버 상수다. 재전송은 새 행을 만들고 이전 행을 `SUPERSEDED`로 남긴다.
  - 저장 상태는 `PENDING / ACCEPTED / REVOKED / SUPERSEDED`이고, 같은 공간·이메일의 `PENDING`은 하나만 허용한다.
  - SMTP가 없는 동안 생성·재전송 응답이 링크(`/operator/invitations#<token>`)를 한 번만 돌려준다. 메일 발송은 DEC-060 Follow-up 2026-11-25(#470)를 따른다.
- **이미 활성 멤버인 사람이 수락하면 성공으로 보고 `outcome: ALREADY_MEMBER`를 돌려준다.** 행사 초대의 `ALREADY_ACCEPTED`와 같은 방식이다.
- **탈퇴(`LEFT`)한 사람이 수락하면 같은 Membership을 다시 `ACTIVE`로 바꾼다.** 재가입을 허용한다(DEC-037).
- **행사 전용 협력자가 조직에 들어와도 기존 `event_users` 행은 그대로 둔다**(DEC-039).
- **멤버 목록은 활성 멤버 모두가 이름·역할을 본다. 이메일은 `OWNER`·`ADMIN`만 본다.** DEC-060의 연락처 숨김과 맞춘다.
- **행사에 조직 멤버를 넣을 때는 Event Owner가 멤버 목록에서 골라 바로 추가한다**(기존 `POST /api/v1/operator/events/{eventId}/operators`). 외부인은 계속 행사 초대로 들어온다. 행사 초대는 Event Owner만 보낸다(DEC-060 그대로).
- DEC-037의 "초기 승인권은 조직 Owner에게만"은 가입 요청 승인에 대한 규칙으로 남는다. 조직 초대를 보내는 권한만 `ADMIN`까지 넓힌다.

### 범위 밖

- 멤버 역할 변경, 멤버 제거, `ADMIN` 부여 화면
- 공개 가입, 누구나 조직을 만드는 공개 조직 생성, 조직 가입 요청(DEC-069 범위 밖 유지) — 2026-12-03 조직 생성은 DEC-097로 범위 안에 들어왔다. 공개 가입과 가입 요청은 계속 범위 밖이다.
- ~~초대 메일 발송(SMTP)~~ → DEC-060 Follow-up 2026-11-25(#470)에서 추가

### Alternatives

- `ADMIN`을 지금 만들지 않고 `OWNER`·`MEMBER`만 두기: 코드에 이미 `ADMIN` 판정이 퍼져 있어 정의 없이 남게 된다. 수련회 이후 다시 정해야 해서 채택하지 않았다.
- `ADMIN`도 `ADMIN`으로 초대하기: 관리자가 통제 없이 늘어나 채택하지 않았다.
- 초대로 `OWNER` 만들기: 위임·인수인계(DEC-033)를 건너뛰게 돼 채택하지 않았다.
- 조직 초대만의 새 토큰·상태 규칙: 검증된 행사 초대 흐름을 다시 만들 이유가 없어 채택하지 않았다.
- 조직 멤버도 행사 초대 링크로 넣기: 이미 신원이 확인된 멤버에게 링크 전달을 요구해 번거롭다.

### Reason

조직 멤버를 늘릴 길이 생겨야 1월 운영진이 행사를 만들고 Owner를 나눠 맡을 수 있다. 역할은 코드에 이미 있는 세 가지로 정의하고, 초대는 검증된 행사 초대 계약을 그대로 써서 새 위험을 줄인다. 조직 멤버는 바로 추가하고 외부인만 초대해 조직 소속과 행사 접근의 두 층(DEC-039, DEC-060)을 유지한다.

### Consequence

서버는 조직 역할 판정을 한 곳으로 모은 뒤(동작 변화 없음) 조직 초대 생성·재전송·취소·목록·미리보기·수락을 만든다. 화면은 조직 설정의 멤버 목록·초대, 조직 초대도 처리하는 초대 수락 화면, 운영 멤버 화면의 조직 멤버 바로 추가를 만든다. 하위 작업은 [#358](https://github.com/BeomhyunPark/SCENE/issues/358)에 있다. 이 결정은 DEC-069의 "범위 밖" 중 초대 기반 조직 가입을 범위 안으로 가져온다. [organization-entry-review](organization-entry-review.md) "현재 범위 (2026-11-18)"에 적었다.

### Evidence

현 결정 2026-11-18. [#358](https://github.com/BeomhyunPark/SCENE/issues/358) 사용자 결정, [#359](https://github.com/BeomhyunPark/SCENE/issues/359) 추천 기본값 모두 확인. 근거 결정은 DEC-032, DEC-033, DEC-037, DEC-039, DEC-060, DEC-069이다.

---

## DEC-077 — 행사는 활성 조직 OWNER·ADMIN만 만들고, MEMBER는 운영자로 추가돼 행사에 들어온다

**Date:** 2026-11-19

**Status:** CONFIRMED (현 결정 2026-11-19)

### Context

지금은 활성 조직 멤버라면 누구나 행사를 만들 수 있고, 만든 사람이 그 행사의 Event Owner가 된다(`OperatorEventCommandService#create`, DEC-060). 이 규칙은 결정 문서에 명시된 적이 없고, DEC-076은 "멤버가 행사를 만든다"를 전제로만 썼다. 조직 초대(DEC-076, [#358](https://github.com/BeomhyunPark/SCENE/issues/358))로 `MEMBER`가 생기면서 초대받은 누구나 조직 이름으로 행사를 만들 수 있게 됐다([#370](https://github.com/BeomhyunPark/SCENE/issues/370)).

### Decision

- **행사 생성은 활성 조직 `OWNER`·`ADMIN`만 한다.** 활성 `MEMBER`의 생성 요청은 `403 FORBIDDEN`이고 행사를 만들지 않는다. 멤버 행이 없으면 `404 RESOURCE_NOT_FOUND`, 탈퇴(`LEFT`)면 `403 NOT_A_MEMBER`인 기존 순서는 그대로 두고, 역할 판정은 그 뒤, 본문 검사보다 앞에 둔다.
- **`MEMBER`는 관리자가 만든 행사에 운영자로 추가돼서 들어온다.** Event Owner가 운영 멤버 화면에서 조직 멤버를 골라 바로 추가한다(DEC-076, `POST /api/v1/operator/events/{eventId}/operators`).
- **만든 사람이 그 행사의 Event Owner가 되는 규칙은 그대로다.** `ADMIN`이 만든 행사의 Owner도 그 `ADMIN`이다.
- **화면은 `MEMBER`에게 행사 만들기 진입점을 보이지 않는다.** "새 행사" 버튼과 빈 목록의 행사 만들기 안내를 숨기고, "관리자가 만든 행사에 운영자로 추가되면 여기에 보여요"를 안내한다. `/events/new`로 직접 들어와도 양식 대신 안내를 보인다. 서버 판정이 기준이고 화면은 그와 맞춘다(DEC-031).
- `EVENT_CREATE` 권한 키는 여전히 없다. 판정은 조직 역할(`SpaceMembership#mayCreateEvents`) 하나다.

### 범위 밖

- `MEMBER`가 행사 생성을 요청하고 관리자가 승인하는 흐름
- 행사별 생성 권한 위임, `ADMIN` 부여 화면(DEC-076 범위 밖 유지)

### Alternatives

- 지금처럼 활성 멤버 누구나 만들기: 초대받은 운영진 누구나 조직 이름으로 행사를 열 수 있어 채택하지 않았다.
- `OWNER`만 만들기: 수련회 이후 `ADMIN`에게 맡길 일을 다시 막게 되고, `ADMIN`이 이미 모든 행사를 보는 정의(DEC-076)와 어긋나 채택하지 않았다.
- 화면에서만 숨기기: 서버와 화면 판정이 달라져(DEC-031) 채택하지 않았다.

### Reason

조직 이름으로 행사를 여는 일은 조직을 관리하는 사람이 정한다. 운영진은 관리자가 만든 행사에 운영자로 들어와 일하면 충분하고, 그 길(조직 멤버 바로 추가)은 DEC-076에서 이미 만들었다.

### Consequence

서버는 `SpaceMembership`에 `mayCreateEvents()`(활성 `OWNER`·`ADMIN`)를 두고 행사 생성에서 검사한다. [backend/docs/api.md](../../backend/docs/api.md)의 행사 생성 계약을 갱신한다. 화면은 조직 역할을 보고 `MEMBER`에게 행사 만들기 진입점을 숨긴다. #358의 완료 조건 "그 MEMBER가 행사를 만들 수 있고 Event Owner를 맡을 수 있다"와 #364의 확인 흐름 "조직 초대 → 수락 → 행사 생성 → 운영자 추가"는 "OWNER가 행사를 만들고 그 MEMBER를 운영자로 추가한다"로 바뀐다.

### Evidence

현 결정 2026-11-19. [#370](https://github.com/BeomhyunPark/SCENE/issues/370) 사용자 결정. 근거 결정은 DEC-031, DEC-060, DEC-076이다.

---

## DEC-078 — 참가자는 이름·전화번호·본인이 정한 숫자 6자리로 들어오고, 신청 수정은 revision으로 저장한다

**Date:** 2026-11-19

**Status:** CONFIRMED (들어오는 방식·재신청·직접 수정·6자리 안은 사용자 결정 2026-11-19, 함께 정할 (a)~(e)는 추천안 채택) — DEC-064를 잇는다

> 2026-12-08: 숫자 6자리·임시 번호·6자리 바꾸기는 [DEC-121](#dec-121--참가자는-카카오-로그인으로-신청하고-들어오며-카카오를-못-쓰는-사람은-이름전화번호생년월일로-들어온다)로 바뀌었다. 참가자는 카카오 로그인으로, 예외는 이름·전화번호·생년월일로 들어온다. 세션·revision·잠금 숫자·전화번호 하나 = 참가자 한 명은 그대로다.

### Context

DEC-064는 참가자가 신청 완료 화면에 한 번 나오는 링크(fragment 접근 키)로만 다시 들어오게 했다. 2027년 1월 수련회는 12월 중순에 신청을 받고 1월에 다시 열어 보는 구조라 링크를 잃는 사람이 반드시 생긴다. 같은 전화로 다시 신청하면 참가자가 하나 더 생기고, 참가자는 낸 신청을 보거나 고칠 수 없다. 사용자는 링크에 기대지 않고 이름과 전화번호로 들어오게 하되, 교회 안에서는 이름과 전화번호를 서로 알기 때문에 본인만 아는 숫자 6자리를 함께 검증하기로 했다(로드맵 `retreat-2027-roadmap.md` 6.3절, [#378](https://github.com/BeomhyunPark/SCENE/issues/378) 댓글). 작업 단위는 [#397](https://github.com/BeomhyunPark/SCENE/issues/397)(이 결정), #399·#401·#402·#404·#405다.

### Decision

**1. 신원.** 행사 안에서 전화번호 하나가 참가자 한 명이다. 전화번호의 숫자만 모은 값의 해시(`participants.phone_key`)에 행사별 유일 제약을 둔다. **뒤집기 어렵다: 데이터 모양.** 이 제약이 들어가기 전에 같은 전화로 여러 번 신청한 기록(리허설 데이터)은 가장 최근 참가자만 키를 갖고, 나머지는 키가 비어 들어오지 못한다(리허설 데이터는 신청을 열기 전에 지운다).

**2. 숫자 6자리(PIN).**

| 항목 | 규칙 |
|---|---|
| 정하는 때 | 신청서 끝에서 두 번 넣는다(화면이 두 값을 비교하고 서버는 한 값을 받는다). 첫 신청에 필수다 |
| 받지 않는 번호 | 숫자 6개가 아닌 값, 같은 숫자 반복(`000000`), 1씩 오르거나 내리는 숫자(`123456`, `654321`), 자기 전화번호 숫자에 들어 있는 6자리. `400 PARTICIPANT_PIN_WEAK` |
| 저장 | bcrypt 해시(`participants.pin_hash`)만 저장한다. 요청 본문·응답·로그·audit·CSV·운영자 화면 어디에도 나오지 않는다 |
| 틀렸을 때 | 이름·전화번호·6자리 중 무엇이 틀렸는지, 그 전화의 신청이 있는지 구분하지 않고 같은 `401 PARTICIPANT_LOGIN_FAILED`다 |
| 잠금 | **추측 방지의 주된 수단이다.** 전화번호별로 연속 5번 틀리면 잠근다(`429 PARTICIPANT_LOGIN_LOCKED`, `retryAfterSeconds`). 24시간 안에서 첫 잠금은 5분, 두 번째는 30분, 세 번째부터는 24시간이다. 신청이 없는 전화번호도 똑같이 센다(잠금으로 신청 여부가 드러나지 않게). 맞히거나 운영자가 6자리를 초기화하면 실패 횟수와 단계가 처음으로 돌아간다. 세 번째 단계에 들어간 번호와 IP 한도 초과는 서버 로그에 경고 한 줄(행사 id와 건수만)을 남긴다. 운영자 알림(I3)은 이 지점에 붙인다 |
| IP 제한 | **넉넉한 남용 방지선일 뿐이다.** 같은 IP의 들어오기 실패가 10분에 300번, 공개 신청이 10분에 1,000번을 넘으면 `429 RATE_LIMITED`. 들어오기 성공은 세지 않는다 |
| 잊었을 때 | 운영자가 참가 현황에서 초기화하면(`PARTICIPANT_WRITE`, audit `PARTICIPANT_PIN_RESET`) 서버가 만든 임시 번호가 응답에 한 번 나온다. 그 참가자의 세션은 모두 끊기고 잠금도 풀린다. 임시 번호로 들어온 세션은 새 번호를 정하기 전에는 `GET /participant/me`·번호 정하기·로그아웃만 된다(`403 PARTICIPANT_PIN_CHANGE_REQUIRED`) |
| 도착 체크인 | 6자리와 상관없다(DEC-071 그대로) |

숫자의 근거(2026-11-19, 상위 세션 검토 반영 — #393에서 같은 회선의 운영진이 IP 한도에 서로 막힌 일):
- 수련회장에서는 최대 200명이 같은 와이파이(같은 공인 IP)로 들어오고, 신청 기간에도 교회 와이파이에서 여럿이 같이 신청한다. 200명이 몇 분 안에 한두 번씩 잘못 넣어도(실패 수백 번 미만), 같은 사람이 신청을 두세 번 다시 보내도(1,000번 미만) IP 한도에 걸리지 않게 잡았다.
- 추측 방지는 전화번호별 잠금이 맡는다. 잠금을 5분 하나로만 두면 번호 하나에 하루 1,440번이고, 이름·전화번호 명단을 가진 사람이 200명을 돌리면 하루 약 4%, 60일이면 누군가는 뚫린다. 그래서 단계적으로 늘린다(5분 → 30분 → 24시간): 번호 하나에 하루 약 15번, 200명 전체로도 하루 0.3% 수준이다. IP 한도 300번/10분은 여러 번호를 한꺼번에 노리는 시도를 하루 약 4만 번으로 묶는 남용 방지선이다.
- **잠금은 남을 괴롭히는 수단이 될 수 있다**(남의 전화번호로 일부러 틀리기). 첫 잠금은 5분이라 잊어버린 정상 사용자는 잠깐만 기다리면 되고, 더 길어진 잠금은 운영자 초기화로 바로 풀린다. 쿠키가 세션 끝까지 남으므로(§3) 잠금은 새로 들어오는 시도만 막고, 이미 들어와 있는 사람은 영향이 없다. 반복해서 잠그는 사람이 있으면 운영자가 초기화로 풀고, 서버 로그(IP)와 Cloudflare 이벤트로 찾는다.

한계: 시도 횟수·잠금·단계는 서버 메모리에만 있어 배포·재시작 때 사라진다. 남길 것이 없어진 항목(잠금이 끝나고 마지막 잠금·실패가 24시간 지난 번호, 창이 지난 IP)은 재시작 없이도 지운다(아래 Follow-up, #418). 숫자는 설정 `scene.participant.*`(`lock-durations`, `lock-escalation-window` 포함)이고 홈서버 `.env`의 `SCENE_PARTICIPANT_*`로 바꾼다. 수련회 당일은 코드 배포를 동결하므로, 와이파이에서 정상 사용자가 `429`를 보면 설정만 올리고 백엔드를 다시 띄운다(카운터·잠금도 풀린다).

시도 횟수와 잠금은 프로세스 메모리에 둔다(`common/ratelimit`, #393에서 초대용으로는 지운 제한기를 이 용도로 다시 둔다). 서버가 다시 뜨면 0부터 센다. 숫자는 잠정이며 설정으로 바꾼다.

**3. 참가자 세션.** `POST /api/v1/public/events/{eventId}/participant-sessions`가 `{ name, phone, pin }`을 받는다. 이름은 앞뒤 공백을 자르고 가운데 공백을 하나로 모아 비교한다. 첫 신청이 성공하면 같은 응답에서 세션 쿠키가 바로 나온다(신청 직후 들어간 상태). 세션은 로그아웃하거나, 6자리가 초기화되거나, **행사 끝 날짜 다음 날부터 7일이 지나면(끝 날짜+8일 0시, Asia/Seoul)** 끝난다. 끝 날짜가 없는 행사는 로그아웃까지다(잠정 (c)). 쿠키에는 그 시각까지의 `Max-Age`를 준다(끝 날짜가 없으면 180일). 휴대폰 브라우저는 앱을 닫거나 정리하면 `Max-Age` 없는 세션 쿠키를 버리므로, 12월에 신청한 휴대폰이 1월에 다시 열어도 들어가 있게 하려는 것이다. 끝났는지는 늘 서버가 판정하고, 로그아웃은 `Max-Age=0`으로 쿠키를 지운다.

**4. 신청 수정은 revision이다 (a).** 고친 답은 새 `applications` 행(`SUBMITTED`, `revision` +1, `previous_application_id`)으로 저장하고 이전 행은 `SUPERSEDED`로 남긴다. 참가자당 `SUBMITTED`는 하나다(부분 유일 제약). revision은 고친 사람(`revised_by`: `PARTICIPANT` 또는 `OPERATOR`, 운영자면 `revised_by_user_id`)과 바뀐 질문 목록(`changes`: 질문 id와 그때의 질문 제목, 이름이 바뀌었으면 `NAME`)을 가진다. 답 값은 `changes`에 넣지 않는다(변경 전후는 두 revision의 답에서 읽는다).
- 조 배정·체크인·조장 표시는 참가자에 붙어 있어 그대로다. 운영 메모(`application_operations`, DEC-075)는 새 revision으로 옮긴다. 운영 메모는 revision과 따로 둔다.
- 집계·편성판·CSV·참가 현황 표·체크인 명단은 이미 `SUBMITTED`만 읽으므로 새 답을 쓴다.
- 운영자가 숨긴 질문(`hidden`)의 이전 답은 참가자가 볼 수도 고칠 수도 없으므로 새 revision으로 그대로 옮긴다. 조건이 거짓이 된 질문의 답은 첫 신청처럼 버린다(DEC-068).
- 전화번호는 수정으로 바꾸지 않는다(신원이므로). 바꾸려면 운영자가 처리한다(A12).
- 바뀐 것이 없으면 revision을 만들지 않고 지금 신청을 돌려준다.
- **#339(운영자의 참석 범위 수정)도 이 revision으로 푼다(추천안).** 운영자가 고치면 `revised_by: OPERATOR`. 참가자가 다시 고치면 마지막 revision이 이긴다. 구현은 A12에서 한다. DEC-075의 "운영 값 열을 더한다"는 안은 참석 범위에 쓰지 않는다.

**5. 같은 전화의 재신청 (b).** 공개 신청 POST에 이미 그 행사에 있는 전화번호가 오면, 6자리가 맞을 때만 수정(새 revision)으로 처리하고 `200`을 돌려준다(첫 신청은 `201`). 이름이 달라도 수정으로 처리하고 `changes`에 `NAME`을 남긴다. 6자리가 틀리면 `409 APPLICATION_ALREADY_EXISTS`("이미 신청이 있어요")만 돌려주고 이전 답은 넣지 않는다. 이 실패도 그 전화의 잠금 횟수에 들어간다.

**6. "신청 수정 받기" 스위치 (d).** 신청서에 `acceptingEdits`를 신청 받기(`acceptingApplications`)와 따로 둔다. 기본은 켜짐이다. 수정(참가자 세션의 수정, 같은 전화의 재신청)은 행사가 `ACTIVE`이고 `acceptingEdits`일 때만 된다. 아니면 `409 EDITS_CLOSED`. 행사가 끝나면(`ENDED`·`ARCHIVED`) 스위치와 상관없이 닫힌다(DEC-063). 신청을 닫은 뒤에도 수정은 받을 수 있다. 끄면 참가자는 읽기만 한다.

**7. 접근 키와 링크 (e).** 첫 신청 응답에 `accessKey`가 없다. 화면의 일회용 링크·fragment 처리는 뺀다. 서버의 접근 키 세션 경로(`{ accessKey }` 본문)도 지운다: 실제 신청 전이고 키를 가진 사람은 리허설 참가자뿐이며, 두 입구를 두면 잠금·시도 제한을 두 번 지켜야 한다. `participant_access` 테이블은 기록으로 두고 새 행을 만들지 않는다(세션의 `participant_access_id`는 비울 수 있게 한다). 키로 들어오던 참가자는 운영자가 6자리를 초기화해 준다.

**8. 참가자 주소.** 행사마다 하나인 `/participate/{eventId}`다. 운영자는 참가 현황에서 이 주소와 QR을 복사해 단체 대화방에 올린다. 신청 주소(`/apply/{eventId}/{formId}`)는 그대로다. → 2026-12-03 DEC-096이 운영자가 공유하는 주소를 짧은 주소 하나(`/e/{code}`)로 바꿨다. 이 두 주소는 그 뒤에서 그대로 열린다.

**9. 본인 확인 방식은 갈아 끼울 수 있게 둔다.** 세션 발급 본문을 방식별로 나눌 수 있게 두고, 나중에 문자 인증이나 참가자 계정으로 바꿔도 세션·revision 계약은 그대로다.

### 바뀌는 점 (DEC-064 대비)

- 링크 접근 키 하나 → 이름·전화번호·6자리. security-privacy §3의 "6자리 숫자·전화번호·PIN을 credential로 쓰지 않는다"를 고친다.
- DEC-064에서 OPEN이던 세션 TTL·rate limit 숫자·키 복구는 위 2·3절로 정한다. 키 재발급은 6자리 초기화로 바뀐다.
- 쿠키 이름·속성(DEC-067), 세션 토큰 해시 저장, 운영자 세션과의 분리는 그대로다.

### 범위 밖

- 참가자 "내 정보" 화면의 수정(A5, 트랙 B의 참가자 홈 뒤), 운영자 알림 화면(A6·I3: `changes`를 읽는다), 신청 취소(A7, #338), 운영자 대리 수정·직접 추가(A12, #339).
- 문자 인증, 참가자 계정.

### Alternatives

- 이름·전화번호만: 아는 사람이 남의 신청을 볼 수 있어 사용자가 버렸다(결정 10).
- 숫자 4자리: 경우의 수가 1만이라 잠금이 있어도 약하다.
- 수정을 같은 행 덮어쓰기: 이전 답이 사라져 되돌릴 수 없고 운영자 알림이 무엇이 바뀌었는지 보일 수 없다.
- #339를 `application_operations` 열로: 참가자가 다시 고쳤을 때 어느 값이 이기는지 헷갈린다.
- 빡빡한 IP 한도(처음 안: 실패 10분 30번, 신청 10분 100번): 수련회장·교회 와이파이에서 정상 사용자가 서로 막힌다(#393과 같은 문제).
- 처음부터 긴 잠금(15분 이상): 잊어버린 정상 사용자가 오래 기다린다. 5분 하나로만 두기: 번호당 하루 1,440번이라 명단을 가진 사람이 60일 동안 돌리면 누군가는 뚫린다.
- 잠금을 DB에 두기: 신청이 없는 전화번호에는 행이 없어 잠금으로 신청 여부가 드러난다. 집 서버 한 대라 메모리로 충분하다.
- 접근 키 경로 유지: 입구가 둘이 되어 시도 제한을 두 번 지켜야 한다.

### Consequence

계약은 [backend/docs/api.md](../../backend/docs/api.md)의 공개 신청서·참가자 세션·참가자 신청 절, 보안 기준은 [Security / Privacy](../architecture/security-privacy-v0.1.md#3-participant-access) §3을 따른다. 남는 위험: 6자리를 남에게 알려 준 경우는 막지 못하고, 수정 이력(`changes`)과 운영자 알림(A6)으로 되돌린다.

### Evidence

사용자 결정 2026-11-19(로드맵 6.1절 결정 2·6·9·10, 6.3절). [#378](https://github.com/BeomhyunPark/SCENE/issues/378), [#397](https://github.com/BeomhyunPark/SCENE/issues/397).

### Follow-up (2026-11-20, #418)

잠금·시도 기록은 남길 것이 없어지면 메모리에서 지운다. 재시작하면 사라진다는 성질과 잠금 규칙(연속 5번, 24시간 안 5분·30분·24시간, 맞히거나 초기화하면 처음으로)은 그대로다.

- 전화번호 항목은 잠금이 끝났고, 마지막 잠금이 24시간(`lock-escalation-window`)보다 오래됐고, 마지막 실패도 24시간보다 오래됐을 때 지운다. 잠금 중이거나 단계 기록이 남은 항목은 지우지 않으므로 단계가 처음으로 돌아가지 않는다.
- 하나 달라지는 점: 잠금까지 가지 않은 실패(1~4번)는 24시간 동안 실패가 없으면 세지 않는다. 그 사이 시도는 4번 이하라 단계 잠금이 허용하는 하루 약 15번보다 적고, 추측 방지는 약해지지 않는다.
- IP 항목(들어오기 실패, 공개 신청)도 마지막 기록이 창(10분)을 지나면 지운다. 그때는 이미 0으로 세므로 한도는 달라지지 않는다.
- 지우기는 실패·IP 기록 요청 안에서 1분에 한 번 맵을 훑는다(20만 항목에 수 ms). 항목 수 상한은 두지 않는다. 상한을 넘을 때 오래된 항목을 밀어내면 남의 번호를 공격자가 밀어내 잠금 단계를 되돌릴 수 있고, 새 항목을 거절하면 정상 사용자가 막힌다. IP 한도 때문에 한 IP가 남기는 항목은 하루 4만 남짓(약 13 MB)이고 24시간 뒤 지워지므로 메모리는 늘어나기만 하지 않는다.

### Follow-up (2026-12-10, #1021)

생년월일 예외 로그인에서 번호 하나에 날마다 약 15번이 기한 없이 허용됐다(24시간 잠금이 끝나면 다시 5분부터, 잠금에 못 미친 실패는 하루 뒤 잊힘, 맞히면 전부 지움). 신청 시작부터 수련회 끝까지 약 45일이면 660번으로 후보 365개를 넘는다. 새 화면 없이 아래처럼 바꾼다.

- **실패는 누적해서 센다.** 전화번호가 가진 실패 5번마다 한 단계씩 잠근다: 5분·30분·24시간·72시간·7일(마지막 반복).
- **14일(`lock-escalation-window`) 동안 실패도 잠금도 없어야 잊는다.** 천천히 틀려도 빨리 틀린 것과 똑같이 쌓인다.
- **맞히면 최근 10분 안의 실패만 지운다.** 방금 맞힌 사람의 오타로 본다. 그보다 오래된 실패와 단계는 남겨서, 주인의 로그인이 다른 사람의 추측을 지우지 않는다. 운영자의 "생년월일로 들어오게 하기"는 전처럼 모두 지운다.
- 경고 로그는 전처럼 세 번째 단계(24시간)부터 남긴다.

45일 동안 한 번호에 대한 추측 수(기본값, `ParticipantGuardTest`로 잰 값): 가능한 한 빨리 50번, 하루 1~4번씩 31~45번, 주인이 매일 로그인한 뒤에 틀리기 31~45번, 몰아서 틀리고 14일 쉬기를 반복하는 경우 최대 72번(후보의 약 20%).

정상 참가자: 몇 번 틀리고 10분 안에 맞히면 남는 것이 없다. 맞히지 못하고 떠난 실패는 14일 동안 남아, 그 사이 다시 틀리면 5분 잠금이 조금 일찍 올 수 있다. 72시간 이상은 실패가 20번 넘게 쌓여야 걸리고, 그때는 운영자가 "생년월일로 들어오게 하기"로 바로 푼다(이미 있는 기능). 들어와 있는 사람은 쿠키가 남아 영향이 없다.

한계: 주인이 로그인하기 직전 10분 안에 틀리면 그 실패는 지워진다(주인의 로그인 시각을 알아야 한다). 재시작하면 0부터인 성질은 그대로다. 실패 기록을 14일 두므로 없는 번호로 계속 틀리는 요청이 오면 메모리가 한 IP당 최대 14일치(약 180 MB)까지 늘 수 있다.

### Follow-up (2026-11-20, #427)

A5 화면(내 정보 탭)을 만들었다. 낸 답 보기, 수정이 열려 있을 때 고치기(`expectedRevision`), 전화번호는 읽기만, `409 EDITS_CLOSED`(읽기 전용으로 돌아감)·`409 CONCURRENT_MODIFICATION`(새 revision을 다시 읽어 그 값에서 다시 고치게)·`400`·`404`(신청 없음)를 처리한다. 숫자 6자리 바꾸기와 로그아웃도 이 탭에 있다. 질문 입력·조건부 표시·검사는 신청 화면과 같은 부품(`useAnswerDraft`)을 쓴다.

운영자 쪽 "신청 수정 받기" 스위치(§6 (d))는 신청서 화면(`EventRegistrationSetup`)의 신청 열기·닫기 아래에 따로 둔다(`EditsSwitch`). 신청을 닫아도 수정은 그대로이고, 수정을 닫으면 참가자 내 정보는 탭을 다시 열 때 읽기 전용이 된다. 켜기는 진행 중인 행사에서만 되고(시작 전에는 버튼이 비활성), 끝난 행사는 상태만 보이며, `FORM_WRITE`가 없으면 상태만 보이고 버튼이 없다.

---

## DEC-079 — 역할 기본 권한은 MANAGER가 일정·공지 쓰기까지, STAFF는 체크인까지이고, 나머지는 행사 OWNER가 운영 멤버 화면에서 사람별로 준다

**Date:** 2026-11-19

**Status:** CONFIRMED (기본값은 사용자 결정 2026-11-19 로드맵 결정 7, 권한 화면의 묶음·문구는 추천안으로 진행 [#395](https://github.com/BeomhyunPark/SCENE/issues/395))

### Context

DEC-029는 운영자마다 권한을 달리 준다고 정했고, 2026-10-02 보강으로 계산 방식(역할 기본값 + 사람별 `GRANT`·`REVOKE`)과 서버 경로(`PUT …/operators/{userId}/permissions`)를 만들었다. MANAGER·STAFF 기본값은 그 뒤 `TASK_WRITE`(DEC-062)와 `CHECKIN_WRITE`(DEC-071)만 승인됐고, 권한 설정 화면은 정하지 않았다. 그래서 2027년 1월 수련회([#230](https://github.com/BeomhyunPark/SCENE/issues/230))에 필요한 조 편성(`GROUP_WRITE`, DEC-072), 운영 메모(`PARTICIPANT_WRITE`, DEC-075), 연락처 보기(`PARTICIPANT_CONTACT_READ`), 명단 CSV(`DATA_EXPORT`, DEC-054)를 행사 OWNER 한 사람만 할 수 있었다. 로드맵 트랙 I([#385](https://github.com/BeomhyunPark/SCENE/issues/385)) I1·I2다.

### Decision

1. **역할 기본 권한 표.** `RoleDefaults`가 이 표를 따른다.

   | 행사 역할 | 기본 권한 |
   | --- | --- |
   | `OWNER` | 등록된 행사 키 전부(바뀌지 않음) |
   | `MANAGER` | ~~`EVENT_READ`, `TASK_WRITE`(DEC-062), `CHECKIN_WRITE`(DEC-071), **`SCHEDULE_WRITE`, `NOTICE_WRITE`**(이번에 더함)~~ → 등록된 행사 키 전부에서 OWNER 전용 키(`EVENT_LIFECYCLE`·`EVENT_USER_MANAGE`)만 뺀 것(아래 Follow-up 2026-11-20) |
   | `STAFF` | `EVENT_READ`, `CHECKIN_WRITE`(DEC-071) |

   ~~그 밖의 키(조 편성, 참가자 정보 수정, 연락처 보기, 명단 내려받기, 숙소 배정, 신청서·행사 정보 고치기 등)는 기본으로 주지 않는다. 행사 OWNER가 사람별 `GRANT`로 준다.~~ → Follow-up 2026-11-20: 그 밖의 키는 MANAGER가 기본으로 갖고, STAFF에게는 행사 OWNER가 사람별 `GRANT`로 준다.
2. **바로 적용된다.** 기본값은 저장하지 않고 요청마다 계산한다(DEC-075가 경고한 성질). 배포하는 순간 **모든 행사의 기존 MANAGER**가 `SCHEDULE_WRITE`·`NOTICE_WRITE`를 갖는다. 일정·공지 API는 아직 없으므로(로드맵 트랙 C·D) 지금 열리는 쓰기 경로는 없다. 그 API가 열리면 기존 MANAGER가 바로 쓴다. 이 둘을 이미 개별 `GRANT`로 받은 MANAGER의 행은 그대로 남지만 결과는 같다. 다음 저장 때 서버가 기본값과 겹치는 `GRANT`를 정리한다(`normalize`). 특정 MANAGER에게 막으려면 OWNER가 개별로 뺀다(`REVOKE`).
3. **권한 화면.** 행사 OWNER는 운영 멤버 화면의 운영자 행에서 "권한"을 눌러 그 사람의 권한을 켜고 끈다. 수련회에 쓰는 키만 사람이 읽는 말로 묶어 보인다.

   | 묶음 | 항목 | 키 |
   | --- | --- | --- |
   | 참가자 | 연락처 보기 | `PARTICIPANT_CONTACT_READ` |
   | | 참가자 정보 수정 | `PARTICIPANT_WRITE` |
   | | 명단 내려받기 | `DATA_EXPORT` |
   | 현장 운영 | 조 편성 | `GROUP_WRITE` |
   | | 숙소 배정 | `ROOM_WRITE` |
   | | 체크인 | `CHECKIN_WRITE` |
   | | 준비 업무 | `TASK_WRITE` |
   | 안내 | 일정 쓰기 | `SCHEDULE_WRITE` |
   | | 공지 쓰기 | `NOTICE_WRITE` |
   | 행사 설정 | 신청서 고치기 | `FORM_WRITE` |
   | | 행사 정보 고치기 | `EVENT_UPDATE` |

   - 항목마다 "역할 기본", "개별로 더함", "개별로 뺌"을 구분해 보인다. 운영자 행에는 개별로 더하거나 뺀 수를 보인다.
   - 저장은 지금 overrides를 바탕으로 보이는 항목만 바꿔 `PUT`한다. 화면에 없는 키의 기존 override는 그대로 보낸다.
   - OWNER 행에는 권한 편집이 없다(OWNER는 override하지 않는다). OWNER 전용 키(`EVENT_LIFECYCLE`·`EVENT_USER_MANAGE`)와 뺄 수 없는 `EVENT_READ`는 목록에 넣지 않고 "항상 켜짐/행사 OWNER만"으로 안내한다. 서버 판정(`422`)이 기준이고 화면은 그와 맞춘다(DEC-031).
   - 보관된 행사에서는 켜기(넓히기)를 막고 끄기만 둔다(서버 `409 EVENT_ARCHIVED`와 같은 규칙, DEC-063).
   - 역할을 바꾸면 개별 권한이 초기화된다는 기존 확인 문구는 그대로다.
4. 새 권한 키, 새 ErrorCode, DB 변경은 없다.

### 범위 밖

- 여러 사람에게 한 번에 권한 주기, 권한 묶음(프리셋) 저장
- 운영자 본인이 자기 권한을 보는 화면(서버 경로는 있다)
- 회비·차량·반·미션·보호자 키의 화면 노출(그 기능이 생길 때 같은 표에 더한다)

### Alternatives

- STAFF에도 조 편성 기본: 조 편성은 작업본을 바꾸는 일이라 담당만 하도록 개인별로 둔다.
- ~~MANAGER에 연락처·CSV 기본: 반출·개인정보 범위가 모든 기존 행사에서 바로 넓어져(DEC-054, DEC-075 경고) 채택하지 않았다.~~ → 아래 Follow-up 2026-11-20에서 사용자가 이 영향을 알고 채택했다.
- 권한 키를 모두 보이기: 아직 기능이 없는 키(회비·차량 등)가 섞여 판단이 어렵다. 쓰는 키만 보이고 나머지는 보존한다.

### Reason

수련회 운영진은 사람마다 맡은 일이 다르다(DEC-029). 모두에게 필요한 체크인과, 진행자가 쓰는 일정·공지만 역할로 주고, 개인정보와 작업본을 바꾸는 일은 OWNER가 담당자에게만 준다.

### Consequence

서버 `RoleDefaults`의 MANAGER에 `SCHEDULE_WRITE`·`NOTICE_WRITE`를 더한다. [backend/docs/api.md](../../backend/docs/api.md) "운영자"와 [source-guide](../../backend/docs/source-guide.md#접근과-권한)의 권한 표를 맞춘다. 화면은 `EventOperators`에 권한 편집을 더한다. 확인은 #394(I2), #395(I1).

### Evidence

사용자 결정 2026-11-19(로드맵 결정 7, [#385](https://github.com/BeomhyunPark/SCENE/issues/385)). 근거 결정은 DEC-029, DEC-031, DEC-054, DEC-062, DEC-071, DEC-072, DEC-075다.

### Follow-up (2026-11-20): MANAGER는 OWNER 전용 둘만 빼고 전부를 기본으로 갖는다 (I2)

사용자 결정(2026-11-20): "운영자가 모든 권한을 가져야 편하다. MANAGER에게 전부 준다." 로드맵 트랙 I([#385](https://github.com/BeomhyunPark/SCENE/issues/385)) I2의 Follow-up이다. 위 Decision §1의 표와 "그 밖의 키는 기본으로 주지 않는다", Alternatives의 "MANAGER에 연락처·CSV 기본: 채택하지 않았다"를 바꾼다.

| 행사 역할 | 기본 권한 |
| --- | --- |
| `OWNER` | 등록된 행사 키 전부(바뀌지 않음) |
| `MANAGER` | **등록된 행사 키 전부에서 OWNER 전용 키(`EVENT_LIFECYCLE`, `EVENT_USER_MANAGE`)만 뺀 것** |
| `STAFF` | `EVENT_READ`, `CHECKIN_WRITE`(바뀌지 않음) |

- **이유.** 지금은 조 편성·참가자 수정·취소·연락처 보기·명단 내려받기를 OWNER 한 사람만 할 수 있고, 맡기려면 사람마다 권한 창에서 하나씩 켜야 한다. 교회 운영팀은 서로 아는 몇 명이라 이 구분이 번거롭기만 하다. 믿고 맡길 사람은 MANAGER로 넣으면 끝난다.
- **MANAGER가 못 하는 것.** 행사 시작·종료(`EVENT_LIFECYCLE`)와 운영 멤버 추가·역할 변경·제거·권한 편집(`EVENT_USER_MANAGE`)이다. OWNER 전용 키는 `GRANT`해도 MANAGER에게 적용되지 않는다는 기존 규칙(`422 PERMISSION_OWNER_ONLY`)은 그대로다. Owner 넘기기도 그대로 OWNER만이다.
- **STAFF**는 당일 접수 봉사자처럼 체크인만 하는 사람용으로 그대로 둔다. 사람별 권한 창(§3, #395)은 예외 처리용으로 남는다(예: STAFF 한 명에게 조 편성만 켜기, 특정 MANAGER에게서 명단 내려받기 빼기).
- **계산값이다.** `RoleDefaults`는 MANAGER를 "전체 키 − OWNER 전용 키"로 계산한다. 기본값은 저장하지 않으므로 **배포 즉시 모든 행사의 기존 MANAGER에게 적용된다**(DEC-075가 경고한 성질을 알고 정했다). 앞으로 새 권한 키를 더하면 MANAGER가 자동으로 갖는다. OWNER 전용으로 둘 키라면 `Permission.ownerOnly()`에 함께 더한다.
- **기존 override.** 개별 `REVOKE`가 걸려 있던 MANAGER는 그 `REVOKE`가 그대로 유지된다(그 키는 계속 못 한다). 개별 `GRANT`로 받아 둔 키는 이제 기본값과 겹친다. 행은 남지만 결과는 같고, 다음 저장 때 서버가 정리한다(`normalize`).
- **바뀌는 다른 결정.** DEC-054(`DATA_EXPORT`·`PARTICIPANT_CONTACT_READ`가 MANAGER 기본, #308·#332의 연락처 열람 포함), DEC-072 §7(`GROUP_WRITE`), DEC-075 §3(`PARTICIPANT_WRITE`), DEC-080 결정 대기 1번(신청 변경 알림을 `PARTICIPANT_READ` 보유자가 받으므로 MANAGER도 기본으로 받는다). 각 자리에 메모를 달았다.
- 새 권한 키, 새 ErrorCode, DB 변경은 없다. 확인은 [#385](https://github.com/BeomhyunPark/SCENE/issues/385)의 I2 하위 이슈다.
- (2026-12-11 → [DEC-125](#dec-125--조-자동-편성은-권한자가-정한-같은-조에-두지-않을-두-사람-짝을-피하고-짝은-사유-없이-저장하며-행사-owner와-owner가-권한을-준-사람만-본다)) 예외: 부여 전용 키(`Permission.grantOnly()`, 지금은 `GROUP_SEPARATION_MANAGE`)는 MANAGER 기본값에 들어가지 않는다. OWNER만 기본으로 갖고 다른 운영자는 OWNER의 사람별 `GRANT`로만 받는다. `ownerOnly()`(누구에게도 줄 수 없음)와는 다른 개념이다.

---

## DEC-080 — 참가자 홈은 다섯 탭과 카드이고, 화면은 가벼운 `updates`로 30초마다 바뀐 카드만 다시 읽으며, 알림은 참가자·운영자가 같은 받는 사람별 목록을 쓴다

**Date:** 2026-11-19

**Status:** CONFIRMED (방향은 사용자 결정 2026-11-19 — 로드맵 6.1 결정 5·9, 시간표 실시간 공개. 세부는 로드맵 하위 세션의 추천안이고 PR 검토에서 확인받는다. 결정 대기는 아래에 따로 적었다)

### Context

참가자 화면은 이름, 도착 QR, 내 조, 로그아웃뿐이다(`ParticipantEnter`). 2027년 1월 수련회([#230](https://github.com/BeomhyunPark/SCENE/issues/230))는 일정표(#278)·공지(#380)·조원 명단(#382)·숙소(#383)·식사 순서(#384)를 참가자에게 보여야 하고, 운영자가 고치고 공개하면 참가자 화면이 곧 바뀌어야 한다(사용자 2026-11-19 "시간표 실시간 수정, 배포 가능해야 함"). 지금 갱신은 창을 다시 볼 때 새로 읽기뿐이고 SSE·WebSocket이 없다. 운영자 알림은 `operator_notices` 테이블만 있고 읽는 경로가 없어, 참가자가 신청을 고쳐도 운영자가 알 길이 없다(#385 I3). 홈서버 한 대로 참가자 200명을 받는다.

로드맵(`docs/product/retreat-2027-roadmap.md`, 아직 main에 없음) 3절의 공통 구조 5(카드 단위 조회와 갱신 확인)·6(받는 사람별 알림)·8(기능 영역)을 이 결정이 계약으로 만든다. 2주차(11/26~)에 여러 세션이 이 계약으로 서버(B2)·화면(B3·B4)·운영자 알림(I3)을 동시에 만든다. 하위 이슈는 [#396](https://github.com/BeomhyunPark/SCENE/issues/396)이다.

### Decision

1. **하단 탭은 홈·일정·공지·내 조·내 정보 다섯 개다.** 홈 카드는 행사 머리(이름·기간·장소·완료 안내), 지금·다음 일정, 최신 공지, 도착 QR, 내 조, 숙소, 다음 식사 순이다. 알림함은 탭이 아니라 위쪽 버튼이다.
2. **행사가 켠 영역만 탭·카드로 보인다.** 영역은 `schedule`·`notices`·`groups`·`rooms`·`mealOrder`다. 도착 QR과 내 정보는 늘 있다. 켬 여부는 서버가 정한다: 운영자가 저장한 값(I5) → 없으면 행사 유형 기본값(`RETREAT`·`CAMP`는 모두, 나머지는 일정·공지) → 공개본이 있는 영역은 늘 켬. 켰지만 공개된 것이 없으면 빈 상태 문구를 보인다.
3. **카드마다 조회 경로가 따로 있다.** `GET /participant/home`은 행사 정보·`features`·처음 `updates` 값만 주고 카드 내용은 각 경로(`schedule`, `notices`, `check-in`, `group`, 숙소·식사 순서는 G1·H1)가 준다.
4. **`GET /participant/updates`는 카드별 값만 준다.** 행사 범위 값(`home`·`schedule`·`notices`·`group`·`rooms`·`mealOrder`)은 행사당 한 행인 `participant_feed_versions`에서, 참가자 범위 값(`checkIn`·`application`·알림 최신 `seq`·읽지 않은 수)은 색인 한 번씩으로 읽는다. 공개본이나 목록을 읽지 않는다. 각 공개 경로는 같은 트랜잭션에서 해당 값을 올린다. 화면은 값이 **다르면** 그 카드만 다시 읽는다.
5. **갱신은 화면이 보일 때만, 30초 안팎이다.** 서버가 `pollAfterSeconds`(시작 30, 설정으로 10–300)를 주고 화면은 ±20% 무작위로 부른다. 숨겨지면 멈추고 다시 보이면 바로 부른다. 실패하면 간격을 두 배로(최대 300초) 늘리고 마지막 갱신 시각을 보인다. `401`이면 들어오기 화면으로 간다.
6. **알림은 받는 사람별 목록이고 참가자·운영자가 한 테이블(`notifications`)·한 모양(종류, 가리키는 대상, 제목·짧은 본문, 시각, 읽음, 합친 수)을 쓴다.** 받는 사람은 만드는 순간 정하고, 만든 사람 자신은 빼고, 같은 종류·대상의 읽지 않은 알림은 한 줄로 합친다. 알림 문구에는 받는 사람이 그 화면에서 볼 수 있는 정보만 넣는다(참가자 알림에 다른 참가자의 이름·전화·답이 없다. 운영자 알림은 이름과 바뀐 질문 제목까지).
7. **`operator_notices`는 `notifications`로 옮기고 지운다.** 기존 행은 읽은 상태로 옮긴다. I3가 신청 수정·재신청·취소 알림을 같은 테이블에 쌓는다.
8. **대상(audience)은 `[{type, ids?}]` 목록이다.** 1월에는 한 항목에 `ALL`·`LEADERS`·`STAFF`만 쓴다. 조장 판정은 가장 최근 조 편성 공개본으로 읽을 때마다 한다. 공지(DEC-082)와 일정 항목(DEC-081)이 같은 모양과 같은 판정 함수를 쓴다.
9. 1차에는 SSE·WebSocket·웹 푸시·`ETag`를 쓰지 않는다. 새 ErrorCode는 없다.

경로·응답 예시·테이블 초안·시험 조건은 [참가자 홈·갱신 확인·알림 계약 초안](../architecture/participant-home-contract.md)에 있다.

### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 1 | 신청 수정·재신청·취소 알림을 누가 받나 | 유효한 `PARTICIPANT_READ` 보유자 / 행사 운영자 전원 / 행사 OWNER만 | `PARTICIPANT_READ` 보유자(#385 추천안). 1월 기본값으로는 OWNER이고 개인별 GRANT로 넓힌다 | 기본값만으로는 OWNER만 받는다. MANAGER도 받게 하려면 I2에서 MANAGER 기본값에 `PARTICIPANT_READ`를 넣거나 개별 GRANT한다. (2026-11-20 → [DEC-079 Follow-up 2026-11-20](#follow-up-2026-11-20-manager는-owner-전용-둘만-빼고-전부를-기본으로-갖는다-i2): MANAGER 기본값에 `PARTICIPANT_READ`가 들어가 OWNER와 MANAGER가 기본으로 받는다. STAFF는 개별 GRANT로 받고, MANAGER도 개별 `REVOKE`하면 받지 않는다) |
| 2 | 행사 유형 기본 영역 | 유형별 기본값 / 모든 행사에 다섯 영역 / 운영자가 켤 때까지 모두 끔 | 유형별 기본값(`RETREAT`·`CAMP`는 모두) | 수련회 행사는 공개 전에도 탭과 빈 카드가 보인다 |

### 범위 밖

- SSE·WebSocket·웹 푸시(D7, P2)·알림톡·문자. 전달 기록 테이블은 만들지 않는다.
- 오프라인 보기와 홈 화면 추가(B6, P1)
- 여러 행사를 모은 운영자 알림 목록, 공간 단위 알림(초대 수락·Owner 넘기기, #279)
- 알림 설정(종류별로 끄기)

### Alternatives

- **홈 한 경로가 모든 카드 내용을 준다:** 한 카드만 바뀌어도 전부 다시 읽고, 카드가 늘 때마다 홈 응답이 커진다. 카드별 경로는 이미 `check-in`·`group`이 쓰는 방식이다.
- **SSE·WebSocket:** 홈서버·Cloudflare Tunnel에서 연결 200개를 오래 붙잡고, 휴대폰이 잠들면 끊긴다. 30초 확인으로 사용자 요구("30초 안")를 채운다. `updates` 계약이 바뀐 카드를 알려 주는 신호이므로 나중에 SSE로 바꿔도 카드 계약은 그대로다.
- **`updates`가 공개본·목록의 최신 시각을 매번 계산:** 테이블마다 집계해 요청이 비싸진다. 공개할 때 한 행을 올리는 편이 읽기 비용이 상수다.
- **대상별로 나눈 공지 값(조장 공지는 조장에게만 오름):** 요청마다 조장 여부를 공개본에서 읽어야 한다. 모두에게 올라도 새 항목이 없을 뿐이라 드러나는 정보가 없다.
- **알림을 행사 단위 한 줄 + 사람별 읽음 표:** 조 공개처럼 일부 사람에게만 가는 알림을 표현하기 어렵다. 200명 × 수십 건은 받는 사람별 행으로 충분히 작다.
- **운영자 알림과 참가자 알림을 다른 테이블로:** 모양이 같은데 코드와 전달 채널을 두 번 만든다.
- **화면을 매 30초 전체 새로 읽기:** 카드 6개 × 200명 = 초당 40건이고, 공개본 조회가 매번 일어난다.

### Reason

"운영자가 공개하면 30초 안에 참가자 화면이 바뀐다"를 가장 싼 요청 하나와 기존 카드 경로로 채운다. 신호(`updates`)와 내용(카드 경로)을 나눠서, 나중에 신호만 SSE·웹 푸시로 바꿀 수 있다. 알림은 받는 사람별 목록 하나로 두어 참가자 알림함(B5)과 운영자 알림(I3)을 같은 코드로 만들고, 전달 채널은 그 행에 붙인다.

### Consequence

- 서버(B2): `GET /participant/home`, `GET /participant/updates`, `participant_feed_versions`, `ParticipantAudience`. 조 편성 공개(`GroupPublicationService`)가 같은 트랜잭션에서 `groups` 값을 올리고, 공개로 조·조장이 바뀐 참가자에게 `GROUP_PUBLISHED` 알림을 만든다(B5에서). 체크인은 `checkin_logs.seq`를 그대로 쓰므로 바뀌지 않는다.
- 서버(I3): `notifications` 테이블과 `operator_notices` 이전, 운영자 알림 목록·읽음·`GET …/events/{eventId}/updates`. 신청 수정(A4)·취소(A7) 경로가 알림을 만든다.
- 화면(B3·B4): 하단 탭과 카드, 보일 때만 도는 확인 주기. 화면은 `features`와 `updates`만 보고 탭·카드를 정한다.
- DEC-072 범위 밖의 "공개 알림 전달(DEC-042)"은 이 결정으로 화면 안 알림까지 범위에 들어온다. 문자·알림톡은 여전히 밖이다.
- 부하 확인(J6)은 `updates`를 초당 7건 이상으로 걸어 응답 시간과 `pollAfterSeconds`를 정한다.
- **확장 지점:** (1) `updates`의 값을 SSE 이벤트나 웹 푸시의 "다시 읽어라" 신호로 보낸다. 카드 경로와 값의 뜻은 바뀌지 않는다. (2) 전달 채널은 `notification_deliveries(notification_id, channel, status, attempts, sent_at)`를 알림 행에 붙여 더한다. 공지·일정 쪽은 바꾸지 않는다. (3) 새 카드는 `features`와 `updates`에 키 하나씩, 새 알림은 `kind` 하나씩 더한다. 화면은 모르는 키·종류를 무시한다. (4) 대상에 `GROUP`·`ROOM`·`ROLE`을 `ids`와 함께 더한다. 모르는 `type`은 "보이지 않음"이다. (5) 행사 유형 기본값은 I5의 `event_features`가 덮어쓴다. 다른 유형의 행사도 필요한 영역만 켠다. (6) 행사 시간대 열이 생기면 `event.timeZone`이 그 값을 낸다.

### Evidence

사용자 결정 2026-11-19(로드맵 6.1 결정 5 "참가자가 화면 안에서 알림을 본다", 결정 9 "고치면 운영자에게 알림", 시간표 실시간 공개). 근거 자료는 로드맵(`docs/product/retreat-2027-roadmap.md`) 3절·트랙 B·I, #379, #385, DEC-011(참가자 경험), DEC-042·043, DEC-071(참가자 QR), DEC-072(공개본), api.md "체크인"·"조 편성"·"`operator_notices`", 마이그레이션 V1(`operator_notices`)·V12·V14.


### Follow-up (2026-11-20, #423)

B2 서버를 만들며 계약 초안과 다르게 정하거나 초안이 열어 둔 것을 정했다. 계약은 [api.md "참가자 홈·갱신 확인·알림"](../../backend/docs/api.md#참가자-홈갱신-확인알림)으로 옮겼다.

1. **완료 안내는 `completionNotice` 문자열(또는 `null`)이다.** 초안 §3의 `completionMessage: { text, updatedAt }`가 아니다. `forms.completion_notice`는 `text` 열 하나이고 수정 시각 열이 없으며, 행사당 신청서는 하나다(`forms_one_per_event`). 이미 구현·화면에서 쓰는 #413(A8) 모양을 따른다. 바뀌면 `updates.home`이 오른다.
2. **`applicationStatus: NONE`은 지금 `SUBMITTED` 신청이 없다는 뜻이다.** 신청 취소(A7)가 세션을 끊으면 `401`이 먼저다. 끊지 않아도 취소된 사람은 활성 참가자가 아니므로 `ALL`·`LEADERS` 대상 항목을 보지 못하고 받는 사람에서도 빠진다(`ParticipantAudience`는 `ALL`도 활성 참가자로 판정한다). 활성의 기준은 조 편성·체크인 명단과 같은 "`SUBMITTED` 신청이 있음"이라, A7이 상태를 `WITHDRAWN`으로 바꾸면 저절로 빠진다.
3. **`features` 3번(공개본이 있으면 켬)은 `participant_feed_versions`의 값이 0보다 큰지로 본다.** 테이블마다 공개본을 세지 않는다. 일정·공지·숙소·식사가 값을 올리기만 하면 저절로 켜지고, `home` 요청이 영역 수만큼 늘지 않는다. 그래서 V20은 이미 조 편성 공개본이 있는 행사의 `groups`를 공개본 수로 채운다. 한계: 공지는 발행 뒤 보관해도 값이 0으로 돌아가지 않으므로 영역이 켜진 채로 남는다(초안의 "공개한 내용이 사라지지 않게"와 같은 방향).
4. **`home`이 오르는 때는 지금 서버에서 이름 변경·상태 전이·완료 안내 저장이다.** 행사 기간·장소를 고치는 경로가 아직 없다(`PATCH`는 이름만). 그 경로를 만들 때 같은 `bump(…, HOME)`를 부른다. 같은 이름으로 다시 저장해도 오른다(화면이 한 번 더 읽을 뿐이다). `ALREADY_IN_STATE`는 오르지 않는다.
5. **`updates` 한 요청은 SQL 네 문장이다**(세션 확인, `participant_feed_versions` 기본 키, 알림 요약 한 문장, 내 체크인 최대 `seq`·최대 신청 `revision` 한 문장). `application` 값은 그 참가자의 최대 `revision`이다.
6. **`scene.participant.poll-after-seconds`가 10–300 밖이면 가까운 끝으로 맞춘다.** 배포 동결 중 `.env` 오타로 서버가 뜨지 못하는 것보다 낫다고 봤다.
7. **읽음 처리 본문에 키가 없거나 둘 이상이면 필드 `body`다.** 다른 키나 잘못된 값은 그 키가 필드다.
8. **알림 문구 길이:** 서버가 만드는 문구라 `title` 80자·`body` 200자를 넘으면 오류 대신 잘라 넣는다(긴 공지 제목이 발행을 실패시키지 않게). 같은 받는 사람·종류·대상에 두 공개가 같은 순간 겹치면 읽지 않은 행이 둘 남을 수 있다. 공개 경로는 행사 행을 잠그므로 실제로는 일어나지 않는다.
9. **알림·갱신 값은 모두 DB에 있다.** 서버 메모리에 두는 상태가 없어 재시작으로 사라지는 것이 없다. 참가자 조회 경로에는 IP 제한을 두지 않았다(서버·nginx·Cloudflare 규칙 모두 참가자 GET을 세지 않는다).

### Follow-up (2026-11-20, 식사 순서 보류)

사용자가 식사 순서를 2027년 1월 범위에서 뺐다(DEC-086 Follow-up, 로드맵 6.1 결정 14). 이 절에서 바뀌는 것만 적는다.

1. **홈 카드에 "다음 식사"를 만들지 않는다**(Decision 1). 1월 홈 카드는 행사 머리, 지금·다음 일정, 최신 공지, 도착 QR, 내 조, 숙소다.
2. **`features.mealOrder`는 행사 유형 기본값으로 켜지지 않는다**(Decision 2). `RETREAT`·`CAMP`의 기본값은 `groups`·`rooms`까지다. "값이 0보다 크면 켬"(Follow-up #423의 3번)은 남지만 1월에는 올리는 경로가 없어 늘 `false`다. 서버 `ParticipantFeatures.of`를 이렇게 고쳤다.
3. **응답 키는 그대로다.** `features.mealOrder`·`updates.mealOrder`와 `participant_feed_versions.meal_order` 열을 지우지 않는다(추가만 하는 원칙, 화면 호환). 화면은 1월에 이 키를 쓰지 않는다.

### Follow-up (2026-11-20, #425)

B3·B4 화면(하위 세션)을 만들며 정하거나 덧붙인 점이다. 경로 계약은 위 #423 Follow-up과 api.md를 따른다.

- **완료 안내 모양:** 위 #423 1번대로 `completionNotice` 문자열만 읽는다(`api/participantHome.ts`의 `completionText` 한곳).
- **다음 식사 카드는 없다.** 위 "식사 순서 보류" Follow-up대로다. 화면은 `features.mealOrder`와 `updates.mealOrder`를 서버가 보내도 무시한다. 숙소 카드는 빈 상태("숙소가 정해지면 여기에 보여요", 그때의 숙소 계약 §10.1, 지금은 [참가자 홈 계약](../architecture/participant-home-contract.md))로 남고, `updates.rooms`가 바뀌면 조장 화면의 방 때문에 `group`도 다시 읽는다(api.md "숙소").
- **세션이 끊긴 뒤:** 카드나 `updates`가 `401`(또는 `403 PARTICIPANT_PIN_CHANGE_REQUIRED`)이면 참가자 읽기를 모두 지우고, 다시 들어올 때까지 들어오기 화면에 머문다. `/participant/me`가 아직 열려 있다고 답해도 홈으로 돌아가지 않는다(카드 `401`과 `me` 성공이 엇갈리면 홈과 들어오기를 끝없이 오가던 문제를 막는다).
- **포커스 다시 읽기를 뺐다:** 도착 QR·내 조·`home`·`/participant/me`는 창 포커스·재연결로 다시 읽지 않는다. 다시 보일 때의 `updates` 한 번이 그 일을 맡는다(같은 경로를 두 번 부르지 않기). 카드 쿼리는 `staleTime: Infinity`이고 `updates`가 바뀐 키만 무효화한다.
- **갱신 주기 기본값은 25초다(정함, 조율 세션 검토 2026-11-20).** 사용자 기준이 "공개하고 30초 안에 바뀐다"이고 화면은 ±20%로 부르므로, 30초면 확인 간격이 24–36초가 되어 30초를 넘을 수 있다(로컬 실제 서버 클릭에서 조 공개가 한 번 32.6초 뒤에 보였다). 25초면 20–30초다. 요청은 200명 기준 초당 8건 안팎으로 약 20% 늘고, J6 부하 확인에서 함께 본다. 서버 기본값(`ParticipantProperties`), 화면의 없을 때 값(`DEFAULT_POLL_SECONDS`), mock을 25로 바꿨다. 범위 10–300과 `.env`(`SCENE_PARTICIPANT_POLLAFTERSECONDS`)로 바꾸는 방식은 그대로다. 위 Decision 5와 #423 6번의 "시작 30"은 이 값으로 바뀐다.
- **"신청 수정 받기"를 끄는 것은 `updates` 값을 올리지 않는다(계약 §4 표에 없음).** 화면은 내 정보 탭을 열 때마다 `GET /participant/application`을 다시 읽어 메운다(사람이 누르는 때만이라 부하가 작다). 열린 고치기 화면에서는 저장 때 `409 EDITS_CLOSED`로 읽기 전용이 된다. 결정 대기 3은 추천안(올리지 않음)대로 둔다(조율 세션 검토 2026-11-20).

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 3 | 신청서의 `acceptingEdits`가 바뀔 때 `updates`의 어느 값을 올리나 | 올리지 않음(탭을 열 때 다시 읽기) / `home`을 올림 / `application`을 행사 범위로도 올림 | 올리지 않음(지금 구현). 탭을 열 때 다시 읽으므로 30초 반영이 필요 없다 | 이미 내 정보 탭을 열어 둔 사람은 탭을 다시 열거나 저장할 때 닫힘을 안다 |


### Follow-up (2026-11-20, #436)

I3 운영자 알림과 A6 "수정됨"·변경 전후([#437](https://github.com/BeomhyunPark/SCENE/issues/437))를 만들며 정하거나 계약 초안과 다르게 만든 점이다. 경로 계약은 [api.md "운영자 알림·갱신 확인"](../../backend/docs/api.md#운영자-알림갱신-확인)으로 옮겼다.

1. **받는 사람(결정 대기 1의 추천안대로):** 알림을 만드는 순간 그 행사의 `event_users` 행이 있고 `PermissionEvaluator`로 계산한 유효 `PARTICIPANT_READ`가 있는 사람이다(역할 기본값 + 사람별 `GRANT` − `REVOKE`, 넘긴 OWNER는 저장된 GRANT만). 운영자 제거·공간 탈퇴는 `event_users` 행을 지우므로(`MembershipLeaveService.revokeEventAccess`) 빠지고, 탈퇴하며 남긴 행사는 행이 있어 접근이 남으므로 받는다(`EventAccessGate`와 같은 기준). 운영자 행이 없는 공간 OWNER·ADMIN은 받지 않는다. 계산은 운영자 수와 상관없이 SQL 한 문장(`EventUserRepository.findAuthorities`)이다(`event/notification/OperatorRecipients`).
2. **`target.id`는 지금 신청 id이고, 새 revision마다 옛 알림을 옮긴다.** revision마다 `applications` 행이 새로 생기므로, 새 알림을 넣기 전에 그 참가자의 모든 revision을 가리키던 알림(읽은 것 포함)의 `target_id`를 새 행으로 바꾼다(`Notifications.retarget`, 같은 트랜잭션). 그래서 읽지 않은 같은 종류는 한 줄로 합쳐지고(다섯 번 고치면 `count` 5), 어느 알림을 눌러도 화면 경로 `/events/:eventId/participants/:applicationId`가 그대로 지금 신청을 연다. 참가자 id를 대상으로 쓰는 안은 화면이 참가자 id → 신청 id를 한 번 더 찾아야 하고, 첫 신청 id를 쓰는 안은 누르면 옛 revision이 열린다. 옮기기는 공용 코드에 메서드 하나를 더한 것이다(공용 코드의 다른 동작은 바꾸지 않았다).
3. **문구:** 제목은 "김OO님이 신청 내역을 수정했어요"(2026-11-25 사용자 결정으로 "신청을 고쳤어요"에서 바꿈, DEC-088 Follow-up. 재신청은 "…님이 다시 신청해 내용을 바꿨어요"), 본문은 바뀐 질문 제목을 `, `로 이은 것이다(`changes`의 그때 제목). 답·전화번호·6자리·취소 사유는 넣지 않는다. 이름이 바뀌면 새 이름을 쓴다.
4. **취소·복귀(DEC-084 §7):** `ApplicationStatusChanged`를 같은 트랜잭션의 `@EventListener`로 받아 `APPLICATION_CANCELLED`("…님의 신청이 취소됐어요", `important`)와 `APPLICATION_RESTORED`(운영자 되돌리기 "…님의 신청 취소를 되돌렸어요" / 다시 신청 "…님이 취소된 신청으로 다시 신청했어요")를 만든다. 처리한 운영자는 뺀다. 취소된 사람의 다시 신청은 답이 바뀌어도 `RESUBMITTED`가 아니라 `RESTORED` 하나다.
5. **`LIFECYCLE_OVERRIDE`의 본문**은 "행사를 종료했어요"처럼 바뀐 동작을 적고 `important`다. 받는 사람은 옛 `operator_notices`와 같다(넘긴 권한이 끝나지 않은 OWNER).
6. **운영자 경로의 판정:** `EventAccessGate` 순서 뒤에 그 행사의 운영자(`event_users` 행)가 아니면 `403 NOT_A_MEMBER`다. 받는 사람별 목록이라 운영자 행이 없는 공간 OWNER·ADMIN에게는 목록이 없다. 화면은 `401`·`403`·`404`를 받으면 주기 확인을 멈추고 배지를 보이지 않는다.
7. **운영자 `updates`:** `notices`는 D2의 `NoticeBoardVersions.read`, `checkIns`는 그 행사 `checkin_logs` 최대 `seq`, `schedule`은 C2의 `ScheduleBoards.boardVersion`이다. 한 요청은 SQL 열두 문장이다(Spring Session 셋, 운영자 경로 공통 판정 다섯, 값 넷). `scene.operator.poll-after-seconds`는 기본 15, 10–300 밖은 끝으로 맞춘다(`SCENE_OPERATOR_POLLAFTERSECONDS`).
8. **`operator_notices`는 이번에 지우지 않는다.** V24가 행을 읽은 상태로 옮기고 코드는 `notifications`에만 쓴다. 배포가 실패해 옛 코드로 되돌려지면 옛 코드가 그 테이블에 쓰므로 수련회 뒤 마이그레이션에서 남은 행을 한 번 더 옮기고 지운다. 결정 7의 "옮기고 지운다"는 두 단계로 나뉜다.
9. **화면:** 행사 안 메뉴에 "알림"(`/events/:eventId/notifications`)을 행사 홈 아래에 두고, 사이드바와 휴대폰 하단 막대의 알림에 그 행사의 읽지 않은 수를 붙인다("99+"). 행사 밖 조직 메뉴의 "알림"(`/notifications`, #376 구조 유지)은 "알림은 행사 안에서 봐요" 안내와 행사 목록 링크이고 배지가 없다. 주기 확인은 운영자 화면 틀(`OperatorShell`)이 행사 안에서만 돈다(±20%, 숨기면 멈춤, 보이면 바로, 실패하면 두 배·최대 300초). 종류 → 화면 경로 표는 `components/notificationHref.ts` 한곳이고, 공지 종류(`STAFF_NOTICE_PUBLISHED`·`STAFF_NOTICE_UPDATED`)는 운영자 공지 화면(D3)이 한 줄을 더할 때까지 누를 수 없다.
10. **A6:** 참가 현황 표 행에 `revisedBy`를 더했다(`revision`은 이미 있었다). 표는 이름 옆에 "수정됨" 표시, "수정됨" 칩(거르기), 숨겨 둔 "수정" 열(거르기·세기·정렬)을 둔다. 신청 상세는 변경 이력(몇 번째, 고친 주체, 시각, 바뀐 질문)을 보이고 "변경 전후 보기"를 누르면 그 revision과 앞 revision을 한 건 조회로 읽어 질문마다 이전 → 이후를 보인다. 한 건 조회의 연락처 규칙이 옛 revision에도 같아(`OperatorNotificationHttpIT`), 연락처 권한이 없으면 전후 모두 가려진다. 옛 revision을 열면 "지금 신청 열기" 링크가 있다.

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 4 | 열어 둔 운영자 화면의 15초 확인이 운영자 세션(60분 유휴 만료)을 계속 늘려도 되나 | 그대로 둠 / `updates`는 세션 시각을 늘리지 않음 / 화면이 보일 때만 도니 그대로 두되 보안 문서에 적음 | 그대로 두고 적는다(화면이 숨겨지면 멈추므로 열어 둔 채 자리를 뜬 탭만 해당) | 바꾸려면 Spring Session 필터 앞에서 이 경로만 만료 시각 갱신을 빼야 한다 |
| 5 | 운영자 행이 없는 공간 OWNER·ADMIN도 신청 변경 알림을 받나 | 받지 않음 / `seesEveryEvent`면 받음 | 받지 않음(지금 운영자 경로가 모두 그렇다) | 받게 하려면 받는 사람 계산과 운영자 경로 판정을 함께 바꾼다 |

후속(이번 범위 밖): 들어오기 잠금 경고(DEC-078 표 "잠금")를 운영자 알림으로 보내기, `operator_notices` 삭제 마이그레이션, 여러 행사를 모은 알림 목록.

### Follow-up (2026-11-25, #463)

B5 참가자 알림함을 만들며 정한 점이다. 경로 계약은 api.md "참가자 알림"(`GET /participant/notifications`, `POST …/read`)을 그대로 쓴다.

1. **진입점은 머리글 오른쪽의 종 아이콘이다(정함).** 하단 탭은 다섯 개(홈·일정·공지·내 조·내 정보)로 고정이라 알림함을 탭으로 넣지 않는다. 홈 화면 위에만 두면 공지·일정 탭을 보다가 새 알림을 알려면 홈으로 돌아가야 하므로, B3가 비워 둔 머리글 자리(`participant-shell__actions`)에 두어 **모든 탭에서** 읽지 않은 수를 보이고 한 번에 연다. 운영자 화면(I3)도 머리글·하단 막대의 배지로 같은 수를 보인다. 숫자는 운영자와 같이 99를 넘으면 "99+"다. 알림함 주소는 `/participate/{eventId}/inbox`이고 숙소 화면처럼 **홈 탭 아래**에 있다(현재 탭 "홈").
2. **새 폴링을 만들지 않는다.** 목록은 `participantNotifications` 쿼리 키에 두어, 기존 `updates`의 `notifications`(`latestSeq`·`unreadCount`)가 바뀌면 그 확인이 다시 읽게 한다(`updateTargets.ts`). 그래서 공개 뒤 한 번의 확인(20–30초) 안에 열린 알림함에 한 줄이 생긴다. 종의 숫자는 `updates` 값이고, 읽음 처리의 응답(`unreadCount`)을 다음 `updates`까지 바로 보인다(공지 상세에서 읽을 때도).
3. **읽음:** 목록을 여는 것만으로는 읽지 않는다(api.md). 한 줄을 누르면 그 한 건(`notificationIds`)을 읽고 그 화면으로 간다. "모두 읽음"은 맨 위 `seq`까지(`upToSeq`). 공지 상세는 지금처럼 그 공지를 가리키는 알림을 모두 읽는다(`target`).
4. **누르면 가는 곳(`inboxRoutes.ts` 한곳):** `NOTICE_PUBLISHED`·`NOTICE_UPDATED` → 공지 상세, `SCHEDULE_PUBLISHED`·`SCHEDULE_CHANGED` → 일정 탭, `GROUP_PUBLISHED` → 내 조, `ROOM_PUBLISHED` → `/participate/{eventId}/rooms`(G4 숙소 화면), `APPLICATION_UPDATED_BY_OPERATOR`(A12 #462가 서버에서 쌓음) → 내 정보. 표에 없는 종류(`MEAL_ORDER_PUBLISHED` 포함), `id`가 없는 공지, `home.features`에서 꺼진 영역은 제목·본문만 보이고 누를 수 없다.
5. **`GROUP_PUBLISHED`를 서버가 만든다(위 Consequence의 "B5에서").** 조 편성 공개의 트랜잭션에서 직전 공개본과 조·조장 표시가 다른 활성 참가자(첫 공개는 배정된 전원)에게 만든다. `target`은 그 사람의 조(빠졌으면 `null`), 문구는 내 조 이름까지다(계약 §7.2·api.md). 같은 문구의 사람은 한 번에 넣는다.
6. **대상 필터는 만들 때 정해진다.** 조장 대상 공지는 공개본의 조장에게만, 운영진 대상 공지는 운영자 알림으로만 가므로 일반 참가자의 목록에 없다. `ParticipantInboxHttpIT`(통합 테스트)와 로컬 실제 서버 클릭으로 확인했다.
7. **mock:** 참가자 알림을 `participantNotificationStore` 한곳에 모았다. 공지·일정 공개·조 공개·숙소 공개(`publishParticipantRooms`) mock이 서버와 같은 문구로 여기에 쓴다.

범위 밖(이번에 만들지 않음): 웹 푸시·문자, 읽음 수 통계, 오래된 알림 지우기, 알림 설정.
---

## DEC-081 — 일정표는 조 편성과 같은 작업본·공개본 계약을 쓰고, 운영자는 항목 하나를 "저장하고 바로 공개"하며, 참가자는 24시간 동안 "변경됨"을 본다

**Date:** 2026-11-19

**Status:** CONFIRMED (실시간 수정·공개는 사용자 결정 2026-11-19. 세부는 로드맵 하위 세션의 추천안이고 PR 검토에서 확인받는다)

### Context

메뉴 "일정"은 "준비 중"이고 서버에 일정 테이블·API가 없다. 권한 키 `SCHEDULE_WRITE`와 Figma P06 프레임, API 초안 §9(`/schedules` + publish/cancel, 상태 `DRAFT/PUBLISHED/CANCELLED`)만 있다. #269는 행사 일정표를 1차 범위 밖으로 뒀지만, 사용자가 2026-11-19 수련회에서 중요한 일로 "시간표(실시간 수정, 배포 가능해야 함)"를 꼽아 범위에 들어왔다([#278](https://github.com/BeomhyunPark/SCENE/issues/278) 2026-11-19 댓글). 로드맵은 "실시간"을 "운영자가 휴대폰에서 고쳐 '저장하고 바로 공개'하면 참가자 화면이 30초 안에 바뀐다"로 잡았다(DEC-080 `updates`). 현장에서는 시각·장소가 자주 바뀌고, 여러 운영자가 같은 일정표를 만진다. 하위 이슈는 [#398](https://github.com/BeomhyunPark/SCENE/issues/398)이다.

### Decision

1. 🔒 **항목 단위 작업본과 행사 단위 공개 스냅샷이다(DEC-072와 같은 계약 모양).** 작업본은 `schedule_items`(항목 행)이고, 공개하면 `schedule_publications`에 작업본 전체를 JSON 한 행으로 찍는다. 참가자는 가장 최근 공개본만 본다. API 초안 §9의 항목별 publish/cancel과 항목 상태는 쓰지 않는다. 지우기는 작업본에서 지우고 다음 공개에 반영한다.
2. **항목 필드:** 일차(`day`, 1부터, 저장 기준), 시작 시각(필수)·끝 시각(선택, 시작보다 이르면 다음 날 끝남), 제목, 장소, 설명(일반 글), 분류(`WORSHIP`·`MEAL`·`PROGRAM`·`GROUP`·`FREE`·`MOVE`·`OTHER`), 대상(DEC-080 공통 모양, `ALL`·`LEADERS`·`STAFF`), 칸 id(`opt_d{일차}_{breakfast|lunch|dinner|worship}`, 일차·분류가 맞아야 하고 한 일정표에 한 항목). 순서는 일차 → 시작 시각 → 같은 시각 안의 `sortOrder`다.
3. **시간대는 Asia/Seoul이다.** 시각은 `HH:mm` 현지 값으로 저장하고, 응답에 `+09:00` 시각(`startsAt`·`endsAt`)을 함께 준다(DEC-068 날짜·시간과 같다). 행사에 기간이 없으면 일정을 만들 수 없다.
4. **버전.** 행사당 `boardVersion`(작업본이 바뀔 때 +1, 공개는 올리지 않음)과 항목 `version`. 고치기·지우기는 `expectedVersion`, 공개는 `expectedBoardVersion`이고 다르면 `409 CONCURRENT_MODIFICATION`과 지금 값이다. 서로 다른 항목은 충돌하지 않는다. 같은 공개를 다시 보내면 `ALREADY_PUBLISHED`이고 `Idempotency-Key`는 쓰지 않는다(DEC-046·047).
5. **저장하고 바로 공개.** 항목 만들기·고치기·지우기에 `publish: true`를 붙이면 저장과 공개를 한 트랜잭션에서 한다. 이 저장을 뺀 다른 미공개 변경이 있으면 `409 CONFIRMATION_REQUIRED`와 그 목록을 돌려주고, 운영자가 확인(`confirmOtherChanges: true`)해야 함께 공개한다. 항목 하나만 공개하는 길은 두지 않는다.
6. **공개 결과에 바뀐 항목 요약**(추가·변경(바뀐 필드)·삭제)을 담는다. 공개 때 항목마다 `change`(종류, 공개 시각, 바뀐 필드, 일차·시각·장소의 이전 값)를 스냅샷에 저장한다. **참가자 화면은 `changedAt`이 24시간 안인 항목에 "변경됨"과 이전 값을, 24시간 안에 지워진 항목을 "취소됨"으로 보인다.** 첫 공개는 표시하지 않는다.
7. **알림.** 첫 공개는 참가자 전원에게 "일정표가 올라왔어요". 그 뒤 공개는 기본으로 바뀐 항목을 볼 수 있는 참가자에게 `SCHEDULE_CHANGED` 한 줄(합침)을 만들고, 운영자가 공개할 때 `notify: false`로 끌 수 있다(오타 수정 등). 알림을 꺼도 화면은 30초 안에 바뀌고 "변경됨"도 붙는다.
8. **권한.** 쓰기·공개는 `SCHEDULE_WRITE`(OWNER 기본, I2가 MANAGER에 더한다). 작업본·공개본 조회는 `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`이다. 작업본에 개인정보가 없어 조 편성처럼 업무 권한으로 좁히지 않는다. 새 권한 키는 없다.
9. **행사 상태.** `DRAFT`·`ACTIVE`에서 쓰고 공개한다. `ENDED`는 `409 EVENT_ENDED`(DEC-051 현장 일정 운영 차단), `ARCHIVED`는 `409 EVENT_ARCHIVED`. 참가자는 어느 상태에서나 마지막 공개본을 본다.
10. **기록.** 공개마다 audit `SCHEDULE_PUBLISHED`(개수만). 항목 편집은 audit·이력을 남기지 않고 공개 스냅샷이 기록이다. 새 ErrorCode는 없다.

경로·요청·응답·오류·테이블 초안·시험 조건은 [일정표 계약 초안](../architecture/schedule-contract.md)에 있다.

### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 1 | 일정 변경 공개 때 참가자 알림 기본값 | 켬(끌 수 있음) / 끔(켤 수 있음) / 늘 켬 | 켬, 공개할 때 끌 수 있음 | 시간 변경이 알림함에 남는다. 잦은 공개는 읽지 않은 한 줄로 합쳐진다 |
| 2 | "변경됨" 표시 기간 | 24시간 / 다음 공개까지 / 참가자가 볼 때까지 | 24시간 | 서버가 사람별 읽음을 저장하지 않아도 된다. 하루 지난 변경은 표시가 사라진다 |

### 범위 밖

- 신청서 설정의 칸으로 초안 채우기(C6, P1), 공개 때 공지 초안 만들기(C7, P2), 운영진 전용 항목의 담당자·준비물 칸(C8, P2. 대상 `STAFF`는 지금 받는다)
- 조직 달력(여러 행사), 반복 일정, 일정 첨부 파일
- 항목 하나만 공개하기, 예약 공개, 공개 취소
- 작업본 편집 이력과 되돌리기 화면

### Alternatives

- **항목마다 publish/cancel(API 초안 §9):** 여러 항목을 바꾸는 동안 중간 상태가 참가자에게 보이고(DEC-040과 어긋난다), 공개 기록과 "바뀐 것 요약"을 항목마다 따로 모아야 한다.
- **저장이 곧 공개:** 가장 빠르지만 여러 줄을 정리하는 동안 반쯤 고친 일정이 나간다. 저장하고 바로 공개로 같은 속도를 얻고 큰 정리는 작업본에서 한다.
- **저장하고 바로 공개가 다른 사람의 미공개 변경을 조용히 함께 공개:** 다른 운영자의 정리 중인 변경이 모르게 나간다. 확인을 받는다.
- **날짜(`date`)를 저장 기준으로:** 행사 기간을 옮기면 항목이 기간 밖으로 밀린다. 칸 id(`opt_d{일차}`)도 일차 기준이라 맞춘다.
- **변경 표시를 사람별 "읽음"으로:** 정확하지만 참가자별 저장이 필요하고 1월 규모에서 24시간 규칙으로 충분하다.
- **작업본 조회를 `SCHEDULE_WRITE`로 제한:** 일정에는 개인정보가 없고, 현장 STAFF가 곧 바뀔 일정을 미리 봐야 한다.

### Reason

현장에서 "휴대폰으로 고쳐 바로 내보내기"와 "여러 사람이 정리하는 동안 참가자에게 중간 상태를 보이지 않기"를 함께 채운다. 조 편성과 같은 계약 모양이라 서버·화면 코드와 운영자의 이해를 다시 쓸 수 있다. 칸 id로 신청서·식수·식사 순서와 잇는다.

### Consequence

- 서버(C2·C3): Flyway `schedule_boards`·`schedule_items`·`schedule_publications`, `ScheduleController`·`ParticipantScheduleController`. 공개는 같은 트랜잭션에서 DEC-080 `participant_feed_versions.schedule`을 올리고 알림을 만든다. 칸 정의는 편성판의 `MealSlots`를 쓴다.
- 화면(C4·C5): 운영자 일차별 편집과 휴대폰 "저장하고 바로 공개"(다른 미공개 변경 확인 창 포함), 참가자 일차 탭·지금·다음·변경됨·취소됨·마지막 갱신. 홈의 "지금·다음 일정"은 DEC-080 §6대로 화면이 계산한다.
- API 초안 §9의 Schedule 부분은 이 결정으로 대신한다(상태 `DRAFT/PUBLISHED/CANCELLED`, 항목별 publish/cancel을 쓰지 않는다).
- #269와 [operator-sidebar-menus-review](operator-sidebar-menus-review.md)의 "일정은 1차 범위 밖"은 이 결정으로 바뀐다. 메뉴 연결은 I5다.
- **확장 지점:** (1) 조직 달력은 여러 행사의 공개본을 읽는 다른 화면이다. 항목 모양은 그대로다. (2) 칸 id로 식수 현황(E3)·식사 순서(H1, 다음 식사 카드)·나중의 끼니별 체크(구조 7)가 항목의 시각·장소를 찾는다. 선택 강의 같은 새 칸은 칸 id 규칙만 늘린다. (3) 대상에 `GROUP`·`ROOM`(조별 모임 장소 등)을 더한다. (4) 공개 때 공지 초안(C7)과 웹 푸시는 공개 결과의 `changes`를 그대로 쓴다. (5) 행사 시간대 열이 생기면 `Asia/Seoul` 자리에 그 값을 쓴다. (6) 담당자·준비물(C8)은 항목에 운영진 전용 열을 더하고 참가자 응답에는 넣지 않는다.

### Evidence

사용자 결정 2026-11-19([#278 댓글](https://github.com/BeomhyunPark/SCENE/issues/278#issuecomment-7000830891), 로드맵 트랙 C). 근거 자료는 DEC-040·043·046·047·048·051, DEC-068(날짜·시간), DEC-070·073·074(칸 id), DEC-072(작업본·공개본 계약), DEC-080, API 초안 §9, api.md "조 편성", 마이그레이션 V13·V14.


### Follow-up (2026-11-20, #435)

C2·C3 서버를 만들며 계약 초안과 다르게 정하거나 초안이 열어 둔 것을 정했다. 경로·응답은 [api.md "일정표"](../../backend/docs/api.md#일정표)로 옮겼고, [계약 초안](../architecture/schedule-contract.md)에는 화면 규칙만 남겼다. 새 ErrorCode·권한 키는 없다. 마이그레이션은 `V23__schedule.sql`(추가만, 병합 때 번호를 맞춘다).

1. **신청이 없는(취소된) 참가자는 일정을 보지 않는다.** 초안 §8의 "신청 상태는 보지 않는다"를 바꾼다. `ParticipantAudience`는 `ALL`도 활성 참가자(`SUBMITTED` 신청이 있음)로 판정하고(DEC-080 Follow-up 2번), 사용자 기준도 "취소된 사람은 새 기능에서 빠진다"다. DEC-084 §4로 취소된 사람의 세션은 조회에서 끊겨 `401`이 먼저다. 그래도 신청을 먼저 보는 안전장치로 `status: NOT_ELIGIBLE`, `items: []`를 두었다(내 조 `GET /participant/group`의 `NOT_ELIGIBLE`과 같은 모양). 알림 받는 사람에서도 빠진다.
2. **알림의 `target`은 `{ "type": "SCHEDULE", "id": null }`이다.** 일정은 행사에 하나라 id가 없다. 합치기는 `target_id IS NOT DISTINCT FROM`이라 그대로 된다. 대상으로 읽음 처리하도록 `POST …/notifications/read`의 `target.id`에 명시적 `null`을 받게 했다(공용 코드 `NotificationReadRequest`·`NotificationMapper.markRead`의 작은 변경. `id` 키가 빠지면 지금처럼 `400`).
3. **받는 사람.** 첫 공개(`SCHEDULE_PUBLISHED`)는 초안의 "활성 참가자 전원"이 아니라 **항목을 하나라도 볼 수 있는** 활성 참가자다(`ALL` 항목이 있으면 전원, `LEADERS` 항목만 있으면 조장, `STAFF`만 있으면 없음). 그 뒤 공개(`SCHEDULE_CHANGED`)는 추가·변경·삭제된 항목을 **바뀌기 전이나 뒤에** 볼 수 있던 활성 참가자다(대상이 `ALL`→`STAFF`로 바뀐 항목도 참가자에게는 사라진 것이라 알린다).
4. **`notify: false`는 첫 공개의 알림도 끈다.** 초안은 첫 공개 알림을 `notify`와 상관없이 적었다. 운영자가 "알리지 않음"을 고르면 그대로 따른다(결정 대기 1).
5. **문구.** 제목 "일정표가 올라왔어요"(본문 없음) / "일정이 바뀌었어요", 본문은 바뀐 항목 제목 최대 셋을 쉼표로 잇고 넘치면 " 외 N건"(예: "오전 집회, 레크리에이션, 산책 외 2건"). 일정 제목만 넣는다. 조장의 본문에는 `LEADERS` 항목 제목도 들어가므로 공개 한 번에 알림 문장이 많아야 두 개(조장, 나머지)다. 200명도 문장 두 개다.
6. **변경 표시를 24시간 안에서 합친다.** 초안은 "직전 공개본과 비교해 저장"만 적었다. 그러면 10분 간격 두 번의 공개에서 첫 변경(시각)이 사라진다. 그래서 24시간 안의 표시가 있으면 `fields`를 합치고 `previous`는 처음 값을 지키며, 처음 값으로 되돌아간 `day`·`startTime`·`endTime`·`place`는 빠진다(모두 빠지면 표시 없음). `ADDED` 항목은 24시간 안에 고쳐도 `ADDED`이고 `changedAt`이 새 공개 시각이 된다. `ADDED`의 `fields`는 `[]`, `previous`는 `null`이다.
7. **24시간 판정은 서버가 한다.** 참가자·운영자 공개본 응답은 24시간이 지난 `change`를 `null`로, 지난 `removedItems`를 빼고 준다. 화면은 받은 대로 보이면 된다. 응답에 `serverTime`을 더했다.
8. **응답에 더한 키.** 운영자 작업본: `startDate`·`endDate`·`timeZone`, 항목 `leadersOnly`, `slots[]`의 `date`·`dayLabel`·`sortOrder`(편성판 `slots`와 같은 모양에 `linkedItemId`). 공개본 조회: `status`·`publishedByDisplayName`·`boardVersion`·`serverTime`, 항목 `leadersOnly`·`change`, `removedItems[].audience`·`date`. 참가자: `serverTime`, `removedItems[].date`, 항목 `sortOrder`.
9. **작은 규칙.** 공개한 적이 없으면 `hasUnpublishedChanges: true`다(첫 공개는 항목이 없어도 된다). `PATCH`로 일차·시작 시각을 바꾸고 `sortOrder`를 보내지 않으면 새 시각의 맨 뒤로 간다. 행사 기간이 없어도 `PATCH`(일차를 보내지 않을 때)·`DELETE`는 된다. 공개의 기간 확인은 `ALREADY_PUBLISHED` 다음이다. 일차 범위처럼 행사를 봐야 아는 `400`은 행사 상태 `409` 뒤에 나온다. `DELETE`의 `publish`·`confirmOtherChanges`·`notify` 쿼리는 `true`·`false`만 받는다.
10. **한계.** 대상이 `ALL`→`STAFF`로 바뀐 항목은 참가자 목록에서 그냥 사라지고 "취소됨"으로 보이지 않는다(알림은 간다, 3번).
11. **비용.** 참가자 `GET /participant/schedule` 한 요청은 SQL 세 문장(세션, 활성·조장 판정, 행사 기간과 최근 공개 한 행)이고 작업본을 읽지 않는다. 200명 × 60항목에서 공개는 수십 ms, 200명이 한꺼번에 읽어도 1초 안이었다(`ParticipantScheduleCostIT`, 로컬 Testcontainers). 상태는 모두 DB에 있고 서버 메모리에 두는 것이 없다. 참가자 조회 경로에는 IP 제한이 없다.

#### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 1 | 첫 공개에서 `notify: false`를 따르나 | 따른다 / 첫 공개는 늘 알린다 | 따른다 | 운영자가 끄면 "일정표가 올라왔어요"도 없다. 참가자 화면은 그래도 30초 안에 바뀐다 |
| 2 | 24시간 안의 연속 변경 표시 | 합친다 / 마지막 공개만 | 합친다 | "09:00 → 10:00"처럼 처음 값이 남는다. 되돌리면 표시가 사라진다 |


### Follow-up (2026-11-20, #446 #447)

C4(운영자 일정표, #446)·C5(참가자 일정 탭·홈 카드, #447) 화면을 만들며 화면에서 정한 것이다. 서버 계약은 그대로다(api.md "일정표").

1. **들어가는 길.** 행사 메뉴 "행사 운영"에 "일정"(`/events/{eventId}/schedule`)을 더했다. 조직 메뉴의 "일정"(`/schedule`, 조직 달력)은 범위 밖이라 "준비 중" 그대로다. 휴대폰 하단 막대는 바꾸지 않았고, 대신 행사 홈에 "일정표" 바로가기(현장 운영 바로가기와 같은 모양)를 두고 "일정 정리" 카드를 일정표로 이었다. 현장에서 고치는 길은 행사 홈 → 일정표 → 항목 → 고치기 → "저장하고 바로 공개"다.
2. **항목 편집은 따로 된 주소다**(`/events/{eventId}/schedule/{itemId}`, 새 항목은 `new?day=N`). 휴대폰에서 한 화면에 한 일을 하고, 저장 버튼이 화면 아래에 붙어 있다. 시각은 휴대폰 기본 시각 선택기(`input type=time`)와 "10분 당기기·미루기"(시작·끝을 함께 옮김)로 넣는다.
3. **알림 스위치는 기본 켬이고 화면마다 다시 켜진다**(결정 대기 1 추천안). 항목 편집의 "공개할 때 참가자에게 알림 보내기"와 일정표 공개 확인 창의 "참가자에게 알림 보내기"가 같은 `notify`다. 끈 값은 저장하지 않는다.
4. **분류·일차를 바꿔 칸이 맞지 않으면 화면이 칸 연결을 비운다.** 서버의 `400 slotId`를 보내기 전에 막는다. 다른 항목이 가진 칸은 목록에서 고를 수 없게 하고 "다른 일정에 연결됨"으로 보인다(그래도 오면 `SLOT_ALREADY_LINKED` 안내).
5. **동시 수정은 "지금 값 / 내 수정" 표에서 고른다**(DEC-046). "내 수정으로 저장(하고 공개)"는 지금 값을 기준으로 다시 비교해 보낸다. 지금 값이 내가 보낸 값과 같으면 성공으로 본다.
6. **참가자 일정 탭의 "마지막 갱신"은 `publishedAt`**(마지막 공개 시각)이다. 취소된 항목은 그날 목록에서 그 시작 시각 자리에 줄을 그어 끼운다. 이전 값은 "시간 17:30–19:00 → 18:00–19:00", "장소 식당 → 본관 식당", "날짜 … → …" 줄로 보인다(끝 시각만 이전 값이 없으면 지금 끝 시각으로 채운다).
7. **지금·다음 카드는 화면 안 시계로 넘어간다.** 다음 시작·끝 시각에 맞춰(길어도 1분마다) 다시 계산하고 서버를 부르지 않는다. 행사 기간 전 판정은 1일차 00:00(+09:00)이다. 끝 시각 없는 일정은 다음 일정 시작(없으면 +60분)까지 "지금"이지만 그 날 자정(+09:00)을 넘기지 않는다. 그래서 자정이 지나면 일정 탭은 달력 날짜 일차를 연다(2026-11-30 결정, #544). 일정 탭을 열 때와 새 공개를 받았을 때 일정 알림을 읽음으로 한다.
8. **운영자 화면 갱신.** 일정표와 항목 편집은 들어올 때·창을 다시 볼 때·내 동작 뒤에 다시 읽고, 운영자 `updates.schedule`(작업본 `boardVersion`, I3 #445의 셸 주기 확인)이 바뀌면 다시 읽는다. 항목 편집은 다시 읽어도 고치던 값을 지우지 않는다(충돌은 저장할 때 DEC-046으로 고른다).


### Follow-up (2026-12-03, C8 #551)

운영진 전용 항목을 새 칸·DB 변경 없이 기존 칸으로 다룬다. 서버·참가자 화면·mock 계약은 그대로다.

1. **담당자·준비물은 설명 칸에 적는다.** 범위 밖에 적었던 "운영진 전용 열"(확장 지점 6)은 만들지 않는다. 대상 `STAFF` 항목은 참가자 응답·알림에 나오지 않으므로(`ScheduleHttpIT`) 설명도 참가자에게 가지 않는다. 대상 "운영진"을 고르면 안내가 "운영진 일정은 참가자에게 보이지 않아요. 담당자·준비물은 설명에 적어요."다.
2. **시간표 칸의 대상 표시("운영진만"·"조장만")는 시각 줄에 둔다.** 아래 태그 줄은 1시간짜리 칸에서 잘려 운영진 항목이 다른 일정과 똑같아 보였다.
3. **쓰기 권한이 없는 운영자도 칸을 눌러 항목을 연다.** 읽기 전용이고 제목은 "일정 보기", 칸의 이름은 "… 보기"다. 수련회 중 STAFF가 설명(담당자·준비물)을 보는 길이다. 데스크톱 칸의 툴팁에도 설명을 더했다.
4. 식수 현황·신청서 자동 반영(DEC-090)은 칸 항목만 보고 자동 항목은 대상 전체라 바뀌지 않는다.
5. **사용자 확인(2026-12-03, PR #554):** 담당자·준비물은 설명 칸으로 충분하다(별도 열 없음). 쓰기 권한 없는 운영자에게 "일정 보기"를 연다. 운영진 항목만 바꿔 공개해도 참가자 "마지막 갱신" 시각이 바뀌는 것은 그대로 둔다(알림은 없다).

### Follow-up (2026-12-03, C7 #572)

일정을 다시 공개할 때 바뀐 내용으로 공지 초안을 채운다. 서버·DB 변경 없이 화면이 기존 경로 둘(`GET …/schedule/published`, 공지 쓰기 화면)로 만든다. 확장 지점 4의 "공개 결과의 `changes`를 그대로 쓴다"는 바꾼다: `changes`에는 이전 값과 대상이 없어 "09:30 → 10:00"과 운영진 항목 거르기를 할 수 없다.

1. **고르는 곳은 두 군데, 기본 끔.** 일정표 "공개" 확인 창과 항목 편집의 "저장하고 바로 공개"(알림 보내기 아래)에 "공지도 올리기" 하나를 둔다. `NOTICE_WRITE`가 없거나 첫 공개(공개한 적 없음)면 보이지 않는다.
2. **무엇이 바뀌었는지는 공개 직전·직후의 운영자 공개본을 비교한다.** 공개하기 전에 `GET …/schedule/published`를 읽고, 공개가 `PUBLISHED`이면 다시 읽는다. 대상이 **전체**인 항목만 본다. 운영진·조장 항목의 변경은 넣지 않는다(조장 항목은 전체 대상 공지에 맞지 않는다). 운영진→전체는 추가, 전체→운영진·조장은 취소로 적는다.
3. **초안 모양.** 제목 "일정 변경 안내", 대상 전체, 중요·고정 끔. 본문은 "일정이 바뀌었어요." 다음 빈 줄, 그리고 시간순 한 줄씩: `· [변경] 1월 23일 (토) 오전 집회: 시각 09:30 → 10:00, 장소 소강당 → 대강당`, `· [추가] 1월 23일 (토) 14:00 레크리에이션, 대강당`, `· [취소] 1월 23일 (토) 16:00 산책`. 변경 줄에는 날짜·시각(시작–끝)·장소·제목 중 바뀐 것만 적는다. 설명·분류·순서만 바뀐 항목은 넣지 않는다. 본문 5,000자를 넘으면 뒤를 "외 N건"으로 줄인다.
4. **자동 발행하지 않는다.** 공개가 끝나면 공지 쓰기 화면이 초안이 채워진 채로 열리고, 맨 위에 공개 결과 한 줄과 "공지는 아직 올리지 않았어요"를 보인다. 운영자가 고쳐 "발행"하거나 "초안 저장"한다. 서버에 초안을 미리 만들지 않는다(버려진 초안이 공지 목록에 쌓이지 않게).
5. **알릴 것이 없으면 공지 화면으로 가지 않는다.** 이미 공개된 내용과 같거나(`ALREADY_PUBLISHED`), 전체 대상 항목의 날짜·시각·장소·제목이 바뀌지 않았으면 일정표에 남고 공개 결과에 "참가자에게 알릴 변경이 없어 공지는 만들지 않았어요."를 붙인다. 공개본을 읽지 못해도 공개는 그대로 하고 "공지 초안을 만들지 못했어요. 공지에서 직접 써 주세요."를 붙인다.
6. 일정 변경 알림(B5, `SCHEDULE_CHANGED`)은 그대로다. 공지를 발행하면 공지 알림이 따로 간다. 두 알림이 겹치는 것을 줄이려면 확인 창에서 "알림 보내기"를 끄면 된다.

#### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

- 첫 공개에도 "공지도 올리기"를 둘지. 추천: 두지 않는다("일정표가 올라왔어요" 알림이 이미 가고, 바뀐 것이 없다).
- 초안을 서버 `DRAFT`로 바로 저장할지. 추천: 저장하지 않고 화면에만 채운다.
- 공지를 올리기로 했을 때 일정 알림("알림 보내기")을 저절로 끌지. 추천: 그대로 둔다(운영자가 고른다).

---

## DEC-082 — 공지는 DRAFT·PUBLISHED·ARCHIVED이고, 대상은 전체·조장·운영진이며, 참가자는 화면 안 알림으로 받고 전달 채널은 알림 행에 나중에 붙인다

**Date:** 2026-11-19

**Status:** CONFIRMED (화면 안 알림·대상 셋·문자 범위 밖·웹 푸시 P2는 사용자 결정 2026-11-19. 세부는 로드맵 하위 세션의 추천안이고 PR 검토에서 확인받는다)

### Context

공지는 권한 키 `NOTICE_WRITE`만 있고 테이블·API·화면이 없다. 메뉴 "안내"·"알림"은 "준비 중"이다(#270, #271). API 초안 §9는 Notice 상태를 `DRAFT / PUBLISHED / ARCHIVED`로 적었지만 대상 모델(Role/Group)은 "선행 설계하지 않는다"고 남겼고, DEC-030은 "공지 대상의 접근 경계"를 따로 검토한다고 했다. 사용자는 2026-11-19 "행사 운영자 공지"를 수련회의 중요한 일로 꼽았고, 전달은 참가자가 화면 안에서 알림을 보는 것으로 정했다([#380 댓글](https://github.com/BeomhyunPark/SCENE/issues/380#issuecomment-7002382622)). 대상은 전체·조장·운영진이고 문자·알림톡은 범위 밖, 웹 푸시는 P2다. 하위 이슈는 [#400](https://github.com/BeomhyunPark/SCENE/issues/400)이다.

### Decision

1. **필드는 제목(1–100자), 본문(1–5,000자 일반 글), 중요, 고정, 대상이다.** 본문은 HTML·마크다운을 해석하지 않는다.
2. **상태는 `DRAFT`·`PUBLISHED`·`ARCHIVED`이고 명령은 발행·보관·보관 해제다.** `DRAFT`만 지운다. 보관 해제는 한 번이라도 발행했으면 `PUBLISHED`, 아니면 `DRAFT`로 돌아간다. 같은 상태로 가는 명령은 `200 ALREADY_…`다. 동시 수정은 공지 `expectedVersion`이다.
3. **발행 뒤에도 고친다.** 내용을 고치면 `editedAt`이 남고 참가자에게 "수정됨"이 보인다. 순서 기준(`publishedAt`)은 그대로다. 다시 알림은 운영자가 고를 때만(`notify: true`) 보낸다. 이전 본문은 저장하지 않는다.
4. **대상은 DEC-080의 공통 모양(`[{type, ids?}]`, `jsonb`)이다.** 1월에는 `ALL`·`LEADERS`·`STAFF` 중 하나다. 참가자 쪽 판정은 읽을 때마다 조 편성 공개본으로 한다. 보이지 않는 공지의 상세는 모두 `404`다.
5. **운영진 공지는 운영자 화면에서 본다.** 운영자 행사 홈의 "운영진 공지" 카드(대상 `STAFF`인 발행 공지 3건)와 운영자 알림 `STAFF_NOTICE_PUBLISHED`(작성자 뺀 활성 운영자)다. 참가자 경로에는 어떤 방식으로도 나오지 않는다.
6. **참가자 조회는 `GET /participant/notices`(목록, 고정 먼저)와 상세다.** 목록의 "새 공지"는 그 공지를 가리키는 내 알림이 읽지 않은 상태인지로 정한다. 상세를 열면 화면이 그 대상의 알림을 읽음으로 한다.
7. **갱신과 알림.** 참가자에게 보이는 공지가 발행·수정·보관·고정 변경되면 같은 트랜잭션에서 `participant_feed_versions.notices`를 올리고, 발행이면 대상의 활성 참가자에게 `NOTICE_PUBLISHED`를 만든다. 받는 사람은 발행 순간에 정한다.
8. **고정 공지는 행사당 3개까지**(잠정)이고 넘으면 `409 CONFLICT PIN_LIMIT`이다. 보관하면 고정이 풀린다.
9. **전달 기록은 공지가 아니라 알림 행에 붙인다.** 1월의 기록은 `notifications` 행 자체다. 웹 푸시·알림톡·문자는 DEC-080의 `notification_deliveries`로 더한다. 공지에는 전달 열을 두지 않는다.
10. **권한.** 쓰기는 `NOTICE_WRITE`(OWNER 기본, I2가 MANAGER에 더한다), 운영자 조회는 `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`이다. 새 키는 없다.
11. **행사 상태.** `DRAFT`·`ACTIVE`·`ENDED`에서 쓴다(ENDED의 후속 공지, DEC-051). `ARCHIVED`는 `409 EVENT_ARCHIVED`. 참가자는 어느 상태에서나 발행본을 본다.
12. **기록.** audit `NOTICE_PUBLISHED`·`NOTICE_UPDATED`(발행된 공지 수정)·`NOTICE_ARCHIVED`·`NOTICE_UNARCHIVED`. 제목·본문은 audit·로그에 넣지 않는다. 새 ErrorCode는 없다.

경로·요청·응답·오류·테이블 초안·시험 조건은 [공지 계약 초안](../architecture/notice-contract.md)에 있다.

### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 1 | 발행된 공지를 고칠 때 다시 알림 | 운영자가 고를 때만 / 늘 / 안 함 | 운영자가 고를 때만(기본 끔) | 오타 수정이 알림을 만들지 않는다. 중요한 정정은 다시 알린다 |
| 2 | 고정 공지 수 | 3개 / 1개 / 제한 없음 | 3개(잠정) | 홈 카드와 목록 위쪽이 고정 공지로 가득 차지 않는다 |

### 범위 밖

- 참가자별 읽음 수(D6, P2. 알림 행의 `read_at`을 세면 된다), 웹 푸시(D7, P2), 알림톡·문자
- 특정 조·방·역할 대상, 예약 발행, 첨부 파일·이미지, 댓글·반응
- 공지 수정 이력(이전 본문)
- 참가자 행사 안내 페이지(#270의 "안내 페이지 편집")

### Alternatives

- **대상을 열 여러 개(`for_leaders` 같은 불리언)로:** 특정 조·방을 더할 때마다 열과 판정이 늘어난다. 종류+참조 id 목록은 같은 열에서 늘린다.
- **대상을 연결 테이블(`notice_audiences`)로:** 1월에는 한 항목이라 과하다. 조·방 대상이 늘어 조회 조건이 필요해지면 그때 옮긴다.
- **발행 뒤 수정 금지(보관하고 새로 쓰기):** 현장에서 시간 하나 고치려고 공지를 둘로 만들고, 알림도 두 번 간다.
- **발행 뒤 수정마다 다시 알림:** 오타 수정이 200명에게 알림을 만든다.
- **공지에 전달 기록 열:** 일정 변경·조 공개 같은 다른 알림의 전달을 따로 만들어야 한다. 알림 행에 붙이면 한 곳이다.
- **운영진 공지를 별도 기능(운영자 게시판)으로:** 같은 작성 화면과 상태를 두 번 만든다. 대상 하나로 충분하다.

### Reason

현장에서 휴대폰으로 빨리 쓰고, 틀리면 고치고, 끝나면 치우는 세 가지가 공지의 일이다. 상태 셋과 발행 뒤 수정으로 그 흐름을 채우고, 대상과 전달은 DEC-080의 공통 구조에 맡겨 일정·조 공개와 같은 방식으로 늘린다.

### Consequence

- 서버(D2): Flyway `notices`, `NoticeController`·`ParticipantNoticeController`, audit 네 가지. 발행 경로가 DEC-080 `participant_feed_versions.notices`와 `notifications`를 같은 트랜잭션에서 쓴다.
- 화면(D3·D4): 운영자 휴대폰 작성(만들며 발행, 세 번 안쪽), 고정·보관, 운영자 행사 홈의 운영진 공지 카드. 참가자 공지 탭·홈 최신 공지 카드·새 공지 표시·중요 강조·"수정됨".
- API 초안 §9의 Notice 부분은 이 결정으로 대신한다. DEC-030 Consequence의 "Notice targeting 기술 방식은 별도 검토"는 이 결정과 DEC-080 §8로 닫는다.
- #270의 "안내" 메뉴는 공지 목록으로 연결한다(I5). 안내 페이지 편집은 여전히 범위 밖이다.
- **확장 지점:** (1) 대상에 `GROUP`·`ROOM`·`ROLE`을 `ids`와 함께 더한다. 저장 모양과 판정 함수(`ParticipantAudience`)는 그대로다. (2) 웹 푸시·알림톡·문자는 알림 행의 `notification_deliveries`로 붙이고, 발행 요청에 `channels`를 더한다. (3) 참가자별 읽음 수(D6)는 그 공지를 가리키는 알림의 `read_at`을 센다. (4) 예약 발행은 `publishAt` 열과 예약 작업을 더한다. 상태는 늘리지 않는다. (5) 일정 공개의 변경 공지 초안(C7)은 이 경로의 `DRAFT` 만들기를 쓴다.

### Evidence

사용자 결정 2026-11-19([#380 댓글](https://github.com/BeomhyunPark/SCENE/issues/380#issuecomment-7002382622), 로드맵 6.1 결정 5). 근거 자료는 DEC-030(공지 대상 경계), DEC-042(공개와 안내 전달 구분), DEC-051(종료 후 후속 공지), DEC-080, API 초안 §9, operator-sidebar-menus-review(#270·#271).

### Follow-up (2026-11-20, #434)

D2 서버를 만들며 [계약 초안](../architecture/notice-contract.md)과 다르게 정하거나 초안이 열어 둔 것을 정했다. 경로는 [api.md "공지"](../../backend/docs/api.md#공지)로 옮겼다.

1. **운영자 범위 값은 `notice_boards.version`이다.** 행사당 한 행이고 대상·상태와 상관없이 공지 쓰기(만들기, 실제로 바뀐 고치기, `DRAFT` 지우기, 발행·보관·보관 해제)마다 같은 트랜잭션에서 1 오른다. 읽는 곳은 `NoticeBoardVersions.read` 하나다. 운영자 `GET …/events/{eventId}/updates`(I3)의 `notices`가 이 값을 쓰고, 그 경로를 먼저 만들지 않았으므로 나중에 병합되는 쪽이 잇는다.
2. **신청이 취소된 참가자는 `ALL` 공지도 보지 못한다.** 초안 §5는 "`ALL`은 모두"였다. 지금은 두 겹으로 빠진다: DEC-084(A7) 뒤로 취소된 사람의 남은 쿠키는 참가자 경로 전체에서 `401 AUTHENTICATION_REQUIRED`이고, 세션이 있더라도 `ParticipantAudience`가 `ALL`도 활성 참가자(`SUBMITTED` 신청이 있음)로 판정한다(DEC-080 Follow-up 2번). 발행 알림의 받는 사람에서도 빠진다. 다시 신청해 들어오면 다음 읽기부터 보인다(그 사이 발행된 공지의 알림은 없다).
3. **상태 명령은 "이미 그 상태"를 버전보다 먼저 본다.** 초안 §3 순서(버전 → 상태)대로면 발행을 두 번 누른 두 번째 요청이 `409 CONCURRENT_MODIFICATION`이 된다. 그래서 `publish`·`archive`는 이미 `PUBLISHED`·`ARCHIVED`면 버전과 상관없이 `200 ALREADY_…`이고 아무것도 쓰지 않는다. 그 밖의 판정은 초안 순서다. `unarchive`는 같은 상태 결과가 없어 보관되지 않은 공지는 `409 INVALID_STATE_TRANSITION`이다.
4. **`409 CONCURRENT_MODIFICATION`의 `notice`는 요약이다**(`noticeId`·`status`·`version`·`updatedAt`·`updatedByDisplayName`). 초안 §8은 "지금 값"이었지만 §9의 "제목·본문은 오류 응답에 넣지 않는다"를 따랐다. 화면은 상세를 다시 읽는다.
5. **다시 알림(`notify: true`)은 발행된 공지의 내용(제목·본문·중요·대상)이 바뀔 때만 만든다.** 고정만 바꾸면 알리지 않고 audit도 남기지 않는다(초안 §9). 대상이 `STAFF`인 공지를 다시 알리면 운영자 알림 종류는 `STAFF_NOTICE_UPDATED`다(초안 §6 "같은 종류"를 새 종류로 정했다. 결정 대기 1).
6. **알림 문구.** 참가자: 발행 "새 공지"/"중요 공지", 다시 알림 "공지 수정"/"중요 공지 수정". 운영자: 발행 "운영진 공지"/"중요 운영진 공지", 다시 알림 "공지 수정"/"중요 공지 수정". `body`는 공지 제목이다.
7. **활성 운영자**(운영진 공지 알림 받는 사람)는 그 행사의 `event_users` 행이 있는 사람에서 인수인계로 소유 권한이 끝난 OWNER(개별 `EVENT_READ` GRANT가 없는)를 뺀 사람이다. 운영자 제거·공간 탈퇴가 행을 지우므로 빠지고, 탈퇴에서 유지한 행사의 운영자는 남는다(`EventAccessGate`와 같은 기준). 작성자는 뺀다.
8. **목록 페이지.** `before`·`nextBefore`는 해석하지 않는 문자열(순서 키)이다. 순서의 마지막 기준은 `noticeId` 내림차순이다. 참가자 목록은 대상으로 거른 **뒤에** 잘라 페이지가 모자라지 않는다. 운영자 목록에서 발행한 적 없는 보관 공지는 `updatedAt`으로 줄 선다. `pinnedCount`는 거르기와 상관없는 행사 전체 값이다.
9. **`DRAFT` 보관도 `NOTICE_ARCHIVED`를 남긴다**(초안 §9 "보관이 실제로 일어날 때"). 참가자 갱신 값은 발행됐던 공지일 때만 오른다.
10. **본문 앞뒤 공백은 자른다.** `bodyPreview`는 줄바꿈(앞뒤 공백 포함)을 공백 하나로 바꾼 앞 80자이고 잘렸으면 `…`를 붙인다. 요청의 모르는 키는 무시한다(나중의 `channels`).
11. **읽기 비용.** 참가자 목록·상세 한 요청은 SQL 네 문장이다(세션, 대상 판정, 공지, `unread`). 참가자 목록은 본문 앞 81자만 읽는다. 200명이 발행 직후 한 번씩 읽어도 요청마다 네 문장이다(`NoticeCostIT`). 공지·갱신 값·알림은 모두 DB에 있고 서버 메모리에 두는 상태는 없다.

결정 대기 (추천안으로 진행, PR 검토에서 확인):

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 1 | 운영진 공지를 다시 알릴 때 운영자 알림 종류 | `STAFF_NOTICE_UPDATED` / `STAFF_NOTICE_PUBLISHED`로 합치기 / 운영자에게는 다시 알림 없음 | `STAFF_NOTICE_UPDATED` | I3 운영자 알림 화면이 이 종류를 알아야 누를 수 있다(모르는 종류는 제목·본문만 보이고 누를 수 없다) |
| 2 | 운영자 공지 목록의 페이지 | 지금처럼 `before`·`limit`(기본 30) / 페이지 없이 전체 | `before`·`limit` | 행사당 공지가 수십 건이라 화면은 첫 페이지면 충분하다. 보관 공지가 쌓여도 응답이 커지지 않는다 |


### Follow-up (2026-11-20, #442 #443)

D3 운영자 공지 화면과 D4 참가자 공지 화면을 만들며 화면에서 정했다. 경로·응답은 [api.md "공지"](../../backend/docs/api.md#공지) 그대로이고 서버는 바꾸지 않았다. 확인 기록은 [docs/test_results/442-notices](../test_results/442-notices/README.md)다.

1. **들어가는 길은 행사 안 메뉴 "공지"다.** 행사 사이드바·전체 메뉴의 "행사 운영" 묶음에 조 편성 다음으로 둔다(`/events/{eventId}/notices`). 휴대폰 하단 막대는 바꾸지 않았다. 조직 메뉴 "안내"(`/guides`)는 행사 밖이라 그대로 "준비 중"이다(Consequence의 "안내 → 공지 목록"은 행사 안 "공지"로 대신한다). 운영자 행사 홈의 "운영진 공지" 카드의 "공지 전체"도 목록으로 간다.
2. **발행까지 두 번이다.** 목록의 "공지 쓰기" → (제목·내용) → "발행"이 `POST …/notices`의 `publish: true` 한 번이다. 대상은 전체가 기본이고, 고르면 누가 보는지 한 줄로 보인다. "초안으로 저장"은 `publish`를 빼고 보낸다. 초안 상세의 "발행"은 상태 명령이다.
3. **고치기.** 발행된 공지는 "고친 내용은 참가자에게 '수정됨'으로 보여요"를 늘 보이고, 제목·내용·중요·대상이 바뀔 때만 "다시 알림"(기본 끔)을 보인다. 고정만 바꿀 때는 보이지 않는다. 보관된 공지는 고칠 수 없고 "보관 해제"만 있다.
4. **동시 수정은 지금 값을 다시 읽어 폼에 채운다.** `409`의 요약으로 "OO님이 먼저 고쳤어요"를 보이고 상세를 다시 읽어 폼을 그 값으로 바꾼다. 내가 쓴 제목·내용은 "내가 쓴 내용 보기"로 펼쳐 볼 수 있게 남긴다(서버에는 보내지 않는다).
5. **고정은 서버 응답으로 막는다.** 쓰기 화면의 고정 스위치는 `pinnedCount`가 3이면 꺼 두고, 상세의 "고정"은 누르게 둔 뒤 `409 PIN_LIMIT`이면 "고정은 3개까지예요. 다른 고정을 풀어 주세요."와 `pinnedNoticeIds`의 공지를 링크로 보인다. 목록 위에 "고정 n/3"을 보인다.
6. **권한 판정은 다른 운영자 화면과 같다**(내 `effective` 권한 키). `NOTICE_WRITE`가 없으면 쓰기·상태 단추가 없고 "공지를 쓸 권한이 없어 읽기만 할 수 있어요."를 보인다. `ARCHIVED` 행사는 "보관된 행사라 공지를 읽기만 할 수 있어요.", `ENDED`는 쓴다. 서버의 `403`·`409 EVENT_ARCHIVED`도 문구로 받는다.
7. **보관과 초안 지우기는 확인 창을 거친다.** 보관은 "참가자 목록과 행사 홈에서 사라져요. 보관 목록에서 다시 꺼낼 수 있어요.", 지우기는 "지운 초안은 되돌릴 수 없어요."
8. **운영자 화면의 갱신.** 들어올 때·창을 다시 볼 때·내 동작 뒤에 다시 읽고, 운영자 `updates.notices`(I3, `notice_boards.version`)가 바뀌면 목록·상세·운영진 공지 카드를 다시 읽는다. 운영자 알림 `STAFF_NOTICE_PUBLISHED`·`STAFF_NOTICE_UPDATED`는 그 공지 상세(`/events/{eventId}/notices/{noticeId}`)로 연다.
9. **참가자 홈의 최신 공지 카드는 고정 공지 전부와 그 밖의 최신 2건이다**(계약 §1 "고정 공지와 최신 공지 최대 2건"을 이렇게 읽었다. 고정은 3개까지라 많아야 5건). 공지 탭의 첫 페이지를 같이 써 요청이 하나다.
10. **참가자 화면은 공지 경로를 주기적으로 부르지 않는다.** 목록·카드·상세는 `participantNotices(eventId)` 아래 키라 `updates.notices`·`updates.group`이 바뀔 때만 다시 읽는다. 상세를 열면 그 공지의 알림을 한 번 읽음으로 하고(`target: NOTICE`), 목록 캐시의 "새 공지"를 다시 읽지 않고 지운다.
11. **본문은 글자 그대로 그린다.** 줄바꿈을 살리고 `http://`·`https://` 주소만 새 창 링크(`rel="noopener noreferrer"`)로 만든다. 주소 끝의 문장 부호(`.`, `)` 등)는 링크에서 뺀다. 다른 scheme은 글자다.
12. **휴대폰 쓰기 화면의 버튼 줄은 하단 막대 자리 위에 붙는다.** 입력칸 초점으로 숨은 막대가 돌아오는 자리를 눌러 탭이 막대로 가는 일을 막는다(로컬 실제 클릭에서 발견).

결정 대기 (추천안으로 진행, PR 검토에서 확인):

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 1 | 운영자 메뉴에서 공지 자리 | 행사 안 "공지"(행사 운영 묶음) / 조직 메뉴 "안내"를 공지로 바꾸기 / 둘 다 | 행사 안 "공지" | 공지는 행사마다라 행사 밖 "안내"는 행사를 고르는 화면이 따로 필요하다. "안내"는 참가자 안내 페이지 편집(범위 밖)의 자리로 남는다 |
| 2 | 참가자 홈 최신 공지 카드의 수 | 고정 전부 + 최신 2건 / 고정 포함 최대 2건 / 고정 포함 최대 3건 | 고정 전부 + 최신 2건 | 고정 3개가 있으면 카드가 5건까지 길어진다. 고정 포함 2건이면 새 공지가 고정에 밀려 홈에 안 보일 수 있다 |
| 3 | 휴대폰 하단 막대에 "공지" 넣기 | 넣지 않음(전체 메뉴) / "현장 운영" 자리와 바꾸기 | 넣지 않음 | 현장에서 공지를 쓰려면 전체 메뉴를 한 번 더 누른다(발행까지 횟수에는 들지 않는다) |

### Follow-up (2026-12-03, D6 #552)

D6 "참가자별 읽음과 운영자의 읽음 수"를 정했다. 중요한 공지(집합 장소 변경 등)를 발행한 운영자가 수련회 중 운영자 공지 화면에서 "읽음 M/N"을 보고 단체 대화방에 한 번 더 알릴지(D5 공유 문구) 판단할 때 쓴다. 범위 밖에 적었던 "알림 행의 `read_at`을 센다"(확장 지점 3) 그대로다. 경로는 [api.md "공지"](../../backend/docs/api.md#공지)의 `reads`다.

1. **새 테이블·새 쓰기가 없다.** 읽음은 이미 있는 받는 사람별 알림(`notifications`, DEC-080 §6)의 `read_at`이다. 참가자 알림함(B5)과 공지 상세(D4)가 지금처럼 그 행을 읽음으로 바꾸고, 운영자 화면은 그것을 센다. 마이그레이션이 없다. 참가자 200명의 25초 확인(`updates`)과 공지 읽기는 바뀌지 않는다.
2. **읽음의 뜻:** 그 공지를 가리키는 내 알림(`NOTICE_PUBLISHED`·`NOTICE_UPDATED`) 가운데 안 읽은 것이 하나도 없는 사람이다. 곧 참가자 화면의 "새 공지" 표시(`unread`)가 꺼진 사람이다. 공지 상세를 열거나 알림함에서 그 줄을 누르면 읽음이다. 공지 탭·홈 카드에 보이기만 한 것은 읽음이 아니다.
3. **분모(N):** 그 공지의 알림을 받은 참가자 중 지금 신청이 살아 있는(`SUBMITTED`) 사람이다. 취소된 사람은 빠진다. 발행 뒤 들어온 사람(늦은 신청, 나중에 조장이 된 사람)은 알림이 없어 세지 않는다. 받는 사람은 발행 순간에 정해지므로(§7) 분모도 그 사람들이다.
4. **고친 공지:** "다시 알림"(`notify: true`)으로 고치면 새 `NOTICE_UPDATED`가 생겨 모두 다시 안 읽은 것으로 센다(참가자에게도 "새 공지"가 다시 붙는다). 다시 알림 없이 고치면(오타 수정) 그대로다.
5. **어느 공지에 보이나:** 발행된(`PUBLISHED`) 전체·조장 공지만이다. 초안·보관 공지와 운영진(`STAFF`) 공지는 `reads`가 `null`이고 화면에 숫자가 없다. 보관하면 그 공지의 알림이 모두 읽음이 되므로(§6) 보관 공지의 수는 뜻이 없다.
6. **화면:** 운영자 공지 목록의 줄과 상세에 "읽음 M/N" 숫자 하나만 보인다. 누가 안 읽었는지 명단은 만들지 않는다. 숫자는 목록·상세를 열 때·창을 다시 볼 때·내 동작 뒤에 다시 읽고, 상세는 화면이 보이는 동안 30초마다 다시 읽는다(운영자 몇 명이 보는 화면이라 요청이 적다). 참가자 화면에는 아무것도 더하지 않는다.
7. **읽기 비용:** 운영자 목록·상세 한 요청에 SQL 한 문장을 더한다(색인 `notifications_target`, 페이지의 공지를 한 번에). 쓰기 응답(만들기·고치기·상태 명령)에도 같은 값이 있다.

결정(2026-12-03 사용자가 PR #560에서 다섯 건 모두 추천안대로 확정):

| # | 질문 | 선택지 | 정함 | 영향 |
|---|---|---|---|---|
| 1 | "읽음"의 뜻 | 상세를 엶(알림을 읽음) / 공지 탭에 보임 | 상세를 엶. 참가자의 "새 공지" 표시와 같은 값이다 | 제목만 보고 넘긴 사람은 안 읽은 것으로 센다. 바꾸려면 목록 조회가 쓰기를 하게 되어(200명 × 25초) 하지 않는다 |
| 2 | 분모 | 알림을 받은 사람 중 지금 신청이 살아 있는 사람 / 지금 대상 전체 | 알림을 받은 사람 | 발행 뒤 신청한 사람·새 조장은 세지 않는다. 지금 대상 전체로 바꾸면 그 사람들은 알림이 없어 늘 안 읽음으로 남는다 |
| 3 | 다시 알림으로 고친 공지 | 다시 안 읽음 / 처음 읽음을 그대로 | 다시 안 읽음 | 정정 공지를 다시 봤는지 센다. 다시 알림 없는 수정은 숫자를 바꾸지 않는다 |
| 4 | 안 읽은 사람 명단 | 만들지 않음 / 운영자 상세에 이름 목록 | 만들지 않음 | 필요하면 같은 질의에 이름을 붙여 상세 아래 "안 읽은 사람 보기"로 더한다(조장에게 전달 부탁할 때). 개인정보 범위를 함께 정한다 |
| 5 | 운영진 공지의 읽음 수 | 없음 / 운영자 알림으로 센다 | 없음 | 운영자 공지 상세는 운영자 알림을 읽음으로 바꾸지 않아 지금은 셀 수 없다 |

~~한계: 보관했다가 되돌린 공지는 보관 때 읽음이 된 사람까지 읽음으로 센다(5번). 수련회 중 보관 해제는 드물어 따로 기록하지 않았다.~~

고침(2026-12-07, #712): 로컬 확인에서 보관 해제한 공지가 아무도 안 읽었는데 "읽음 7/7"로 보였다. 보관이 알림을 읽음으로 바꿀 때 그 행에 `read_on_archive`를 표시하고(`V38__notification_read_on_archive.sql`, 더하기만), 읽음 수는 그 행을 안 읽은 것으로 센다. 참가자 화면의 읽음 상태(§6)는 그대로다. 그 참가자가 나중에 상세를 열거나 알림함에서 읽음으로 하면 표시가 지워져 읽음으로 센다.

### Follow-up (2026-12-08, #802)

종료 뒤 쓰기 기준: ENDED에서는 공지(위 11번)와 회고만 쓰고, 질문·설정·행사 정보·응답 수정·메모·명단 시트·참가자 설정·PIN 초기화는 409 `EVENT_ENDED`다. ARCHIVED는 공지를 포함해 모두 409 `EVENT_ARCHIVED`다. 할 일·초대·Owner 이전은 운영 관리라 ARCHIVED만 막는다(DEC-063).

---

## DEC-083 — 조원은 같은 조의 이름·또래·성별을 보고, 조장은 조원의 신청 답·전화번호·도착·참석 구간·방을 보며, 조장의 전화번호 열람은 `privacy_logs`에 남는다

**Date:** 2026-11-19

**Status:** CONFIRMED (보는 범위는 사용자 결정 2026-11-19 — 로드맵 6.1 결정 3·11. 스위치·응답 모양·기록 방식은 로드맵 하위 세션의 추천안이고 PR 검토에서 확인받는다)

### Context

DEC-072 §6은 일반 참가자에게 조원 명단을 주지 않고 조장에게 자기 조원의 이름·또래만 줬다. 조장의 조원 연락처는 "참가자 링크가 새면 함께 새고 참가자 세션의 연락처 조회 기록이 없다"는 이유로 미뤘다(DEC-072 Alternatives·Consequence). DEC-030은 처음부터 조장이 자기 조원의 연락처·신청 정보를 본다고 정했다. DEC-070 Follow-up은 새가족 답을 참가자 쪽에 넣지 않았다.

사용자는 2026-11-19 이렇게 정했다(로드맵 6.1 결정 3·11, [#382 댓글](https://github.com/BeomhyunPark/SCENE/issues/382#issuecomment-7002472651)). 조원은 같은 조의 이름·또래·성별처럼 마주치면 알 수 있는 정보만 보고 연락처는 보지 않는다. 조장은 조원의 모든 정보(운영자가 고친 값 포함한 신청 답, 전화번호, 도착 여부, 참석 구간, 방)를 보고, 운영자끼리 적는 운영 메모는 보지 않는다. 조장의 전화번호 열람은 기록을 남긴다. 참가자는 이름·전화번호·숫자 6자리로 들어오므로(DEC-078) 링크 유출로 세션이 열리는 위험은 줄었다. 하위 이슈는 [#403](https://github.com/BeomhyunPark/SCENE/issues/403)이다.

### Decision

1. **조원이 보는 것:** 같은 조 활성 조원의 이름·또래·성별·조장 표시와 "나" 표시. 참가자 id·연락처·신청 답·도착·참석 칸·방은 없다.
2. **조원 명단은 행사별 스위치 `groupRosterVisibleToMembers`(기본 켬)로 둔다.** 끄면 일반 조원은 DEC-072 §6처럼 조 이름·조장 이름만 본다. 조장은 스위치와 상관없이 본다. 스위치는 `event_participant_settings`에 두고 `EVENT_UPDATE`로 바꾸며, 바꾸면 `updates.group`이 오른다. 숙소 방 배정표 공개 스위치(G1)도 같은 곳에 둔다.
3. **조장이 보는 것은 두 단계다.** 내 조 응답의 `leaderView`(조원별 도착 여부·시각, 참석 방식·구간·칸·숙박 밤, 방, 최근 수정 시각, 조 도착 수)와 조원 상세 `GET /participant/group/members/{participantId}`(전화번호, 보이는 질문의 신청 답 전부와 읽기용 글자, 운영자가 고친 값 표시). 운영 메모·숨긴 질문의 답·동의 답·숫자 6자리는 어디에도 없다. 운영자가 고친 값(A12, #339)이 있으면 그 값이 먼저다(DEC-075 §1).
4. **전화번호는 조원 상세에서만 나오고, 나올 때마다 `privacy_logs`에 `CONTACT_VIEW` 한 줄을 같은 트랜잭션에서 남긴다**(누가, 누구의, 어떤 필드, 어느 공개본. 번호·이름은 넣지 않는다). 전화 형식(`format: PHONE`) 답도 같이 센다. `audit_logs`는 운영자 행위자만 받으므로 별도 테이블이다. 기록이 실패하면 응답도 실패한다.
5. **새가족:** 조장은 조원 상세의 중그룹·셀 답으로 새가족 보기를 본다. 일반 조원 명단에는 없다. DEC-070 Follow-up의 "참가자 쪽에 넣지 않는다"를 이렇게 바꾼다.
6. **유지하는 것:** 가장 최근 공개본만 본다(DEC-043, DEC-072 §1). 취소한 사람은 다음 요청부터 빠진다(DEC-044, DEC-072 §5). 조장은 공개본에서 그 조의 조장이고 활성 참가자인 사람이다(조당 최대 1명). 조장과 운영자 신원은 연결하지 않는다.
7. **성별 질문이 꺼진 행사**(질문 없음, 꺼짐, 답 없음, 보기 꺼짐)는 `gender: null`이고 화면은 빈칸으로 둔다. 명단은 이름·또래만 보인다.
8. **응답은 더하기만 한다.** 지금 `GET /participant/group`의 키와 뜻은 그대로다. 일반 조원에게도 `members`가 생기고(스위치 켬), 항목에 `gender`·`me`가 더해지고, `rosterVisible`·`leaderView`가 새로 생긴다.
9. **다른 조 사람에게는 어떤 경로로도 나가지 않는다.** 조원 상세의 실패는 모두 `404`로 구분하지 않고, 일반 조원은 다른 사람의 id를 받지 않는다. 계약 초안 §6의 열두 가지 시험 조건을 F2 서버 PR의 통합 테스트로 둔다.
10. 새 ErrorCode와 새 권한 키는 없다. 조회는 audit을 남기지 않는다(전화 열람은 `privacy_logs`).

응답 예시·판정·테이블 초안·시험 조건은 내 조 계약 초안에 있었다. F2(#452)에서 서버를 만들고 그 내용을 [api.md "조 편성"](../../backend/docs/api.md#get-apiv1participantgroup)으로 옮긴 뒤 초안을 지웠다. 시험 조건 12가지는 `ParticipantGroupRosterHttpIT`에 있다.

### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 1 | 조원 명단 스위치 기본값 | 켬 / 끔 | 켬(사용자 결정 3이 "조원은 본다") | 이미 있는 행사도 배포하면 일반 조원에게 명단이 보인다. 원하지 않는 행사는 운영자가 끈다 |
| 2 | 조장이 받는 전화번호의 범위 | 신청 전화와 전화 형식 답 모두 / 신청 전화만 | 모두(사용자 결정 "모든 정보") | 보호자 연락처 같은 직접 만든 전화 질문도 조장에게 보인다. 둘 다 열람 기록에 남는다 |

### 범위 밖

- 조장 화면 자체(F3)와 조장 화면의 숙소·식사 순서(F4, G1·H1 뒤. 식사 순서는 1월 범위 밖으로 보류, DEC-086 Follow-up 2026-11-20)
- 조장이 조원 정보를 고치기, 조장의 내려받기
- `privacy_logs`를 보는 운영자 화면, 운영자 연락처 열람 기록의 이전
- 조원끼리 연락처 보기, 다른 조 명단
- 조장 겸 운영자의 신원 연결

### Alternatives

- **조장 응답 하나에 전화번호까지 넣기:** 조장 화면을 열 때마다(그리고 갱신 때마다) 조원 전원의 전화가 나가고 열람 기록이 의미를 잃는다. 누를 때 한 사람씩 여는 편이 기록이 실제 열람과 맞는다.
- **조원 명단을 늘 공개(스위치 없음):** 사용자 결정의 기본 동작이지만, 범위는 넓히기 쉽고 줄이기 어렵다(DEC-072). 행사마다 끌 수 있게 둔다(로드맵 구조 10).
- **열람 기록을 `audit_logs`에 넣기:** `actor_user_id`가 운영자만 받는다. 참가자 행위자를 넣으려고 audit 모양을 바꾸면 모든 audit 경로가 흔들린다. 데이터 모델 초안의 `privacy_logs`(`CONTACT_VIEW`)를 이 기회에 만든다.
- **열람 기록을 합치기(같은 사람·하루 한 번):** 행 수는 줄지만 "언제 몇 번 봤는지"가 사라진다. 조원 수가 적어 행이 많지 않다.
- **새가족을 별도 `newcomer` 값으로 조장에게:** 신청 답에 이미 있는 정보를 다른 이름으로 한 번 더 내는 것이다. 답 그대로 보이면 충분하다.
- **조원 상세 실패를 `403`으로:** 다른 조 사람의 존재가 드러난다.

### Reason

조장이 조원을 챙기는 데 필요한 것을 모두 주되, 가장 민감한 전화번호는 한 사람씩 열고 그때마다 남긴다. 조원끼리는 현장에서 이미 마주치는 정보까지만 열어 "아는 얼굴" 이상을 주지 않는다. 공개본·취소자 규칙은 DEC-072 그대로라 운영자가 공개하기 전에는 아무것도 바뀌지 않는다.

### Consequence

- 서버(F2): `ParticipantGroupService` 확장(`members` 일반 조원 공개, `gender`·`me`, `leaderView`), 조원 상세 경로, `privacy_logs`·`event_participant_settings` Flyway, 운영자 `participant-settings` 경로와 audit `EVENT_PARTICIPANT_SETTINGS_UPDATED`. 참석 칸·숙박 계산은 `MealSlots`·집계와 같은 코드를 쓴다. 스위치 변경은 DEC-080 `participant_feed_versions.groups`를 올린다.
- 화면(F3): 참가자 "내 조"의 조원 명단, 조장 "조원 현황"(도착·미도착, 오늘 오는·가는 사람, 끼니별 인원은 `slots`·`slotIds`로 화면이 센다), 조원 상세.
- DEC-072 §6·범위 밖과 DEC-070 새가족 Follow-up에 갱신 메모를 붙였다. DEC-030의 "자기 그룹원의 연락처·신청 정보를 포함한 전체 조회"가 이 결정으로 처음 구현된다.
- security-privacy §5의 `CONTACT_VIEW` privacy log가 참가자 행위자부터 생긴다.
- **확장 지점:** (1) `event_participant_settings`에 방 배정표 공개(G1)·조원 연락처 범위 같은 스위치를 더한다. (2) `privacy_logs`에 운영자 연락처 열람(`APPLICANT_CONTACTS_VIEWED`의 이전)과 `SENSITIVE_VIEW`·`EXPORT`를 더하고 `PRIVACY_LOG_READ`로 보는 화면을 만든다. (3) `leaderView.members[]`에 식사 순서(H1, 1월 범위 밖으로 보류)·차량(`RIDE_WRITE`)을 키 하나씩 더한다. (4) 조장 외에 "부조장"·"조 담당 운영자" 같은 범위는 같은 판정 함수에 역할을 더해 넓힌다. (5) 같은 범위 규칙을 숙소의 "같은 방 사람"(G1)이 쓴다.

### Evidence

사용자 결정 2026-11-19(로드맵 6.1 결정 3·11, [#382 댓글](https://github.com/BeomhyunPark/SCENE/issues/382#issuecomment-7002472651)). 근거 자료는 DEC-030, DEC-043, DEC-044, DEC-070 Follow-up(새가족), DEC-072 §1·§5·§6과 Alternatives·Consequence, DEC-073 §6(숨긴 보기), DEC-075(운영 메모), api.md "조 편성"(`GET /participant/group`), security-privacy §5, 데이터 모델 초안(privacy action), 마이그레이션 V1(`audit_logs`)·V5·V14.


### Follow-up 2026-11-24 — F2 서버 구현에서 계약 초안과 다르게 정한 것 (#452)

**Status:** 구현 세션의 판단(추천안). PR 검토에서 사용자가 확인한다. 서버는 작업 브랜치 `claude/f2-participant-group-roster`에 있고(작업 때 V25, main의 `V25__task_dates`와 겹쳐 병합 때 V26), 계약 내용은 [api.md "조 편성"](../../backend/docs/api.md#get-apiv1participantgroup)으로 옮기고 초안을 지웠다. 시험 조건 12가지는 통합 테스트 `ParticipantGroupRosterHttpIT`이고, 조장 보기의 칸·숙박 밤이 편성판·신청 집계와 같은지는 `AttendanceRangeHttpIT`가 본다. 운영 서버 확인과 실제 클릭은 하지 않았다.

결정 대기 두 건은 추천안대로 만들었다: 스위치 기본 켬(행이 없으면 켬), 조장이 받는 전화는 신청 전화와 `format: PHONE` 단답 답 모두(둘 다 `privacy_logs.detail.fields`에 남는다).

계약 초안과 다르게, 또는 초안이 정하지 않은 것을 이렇게 정했다.

1. **조원 상세 `display`는 운영자 참가 현황 표·CSV와 같은 글자(`AnswerText`)다.** 초안은 날짜 `1월 22일 (금) 19:00`, 숨긴 보기 `(꺼짐)`, 숫자 그대로였다. 구현은 날짜 `2027. 1. 22. 19:00`, 숨긴 보기 ` (숨김)`, 기타 `기타: …`, 숫자에 단위다. 같은 답을 운영자와 조장이 다른 글자로 보지 않고, 글자 규칙을 한 곳에서 고치기 위해서다. → 결정 대기 3.
2. **`applicationRevisedAt`·`application.revisedAt`은 처음 제출 그대로(revision 1)면 `null`이다.** 초안의 "지금 revision이 생긴 시각"은 처음 제출에도 값이 생겨 화면의 "최근 수정" 표시가 모든 사람에게 붙는다. `submittedAt`은 처음 제출 시각이다.
3. **운영자가 고친 값(A12)은 아직 서버에 없다.** `operatorEdited`는 그 질문을 마지막으로 바꾼 revision의 `revised_by`가 `OPERATOR`인지, `revisedByOperator`는 지금 revision의 `revised_by`로 계산한다. 지금은 운영자가 revision을 만드는 경로가 없어 실제 값은 늘 `false`다. A12가 revision 밖의 운영 값(DEC-075 §1)을 만들면 `attendance`·`answers`가 그 값을 먼저 읽도록 이 판정을 고친다.
4. **취소한 조장은 `NOT_ELIGIBLE` 대신 `401`을 받는다.** 신청을 취소하면 세션이 끝나므로(DEC-084 §4) 내 조 읽기에 닿지 않는다. 시험 조건 7은 "조원은 다음 요청부터 명단·`leaderView`·상세에서 빠지고, 조장은 `401`"로 확인한다. `NOT_ELIGIBLE` 판정은 서비스에 그대로 남는다.
5. **설정 저장에서 값이 같으면 아무것도 쓰지 않는다.** 버전·갱신 시각·audit·`updates.group` 모두 그대로이고 지금 설정을 돌려준다(버전이 다르면 그 전에 `409`).
6. **사람별 숙박 밤을 `MealSlots.lodgingNights` 한 함수로 꺼냈고(DEC-085 §6), 신청 집계도 이 함수를 쓴다.** 한 경계에서 집계 숫자가 바뀐다: `SLOTS` 모드에서 `LODGING` 질문이 꺼졌을 때 `NO_LODGING`을 고른 부분 참석자는 전에는 `unanswered`에 들어갔고 이제는 "숙박 없음"이다(집계 코드 주석의 "a partial one is not unanswered either"와 맞춘 것). 기존 집계 테스트는 모두 그대로 통과한다.
7. **숨긴 보기를 고른 답:** 명단·상세의 `gender`는 `null`이다(DEC-073 §6). 상세의 다른 선택 답은 1의 `display`(보기 문구 + ` (숨김)`)와 원본 `value`(보기 id)를 그대로 준다. 초안 §1 표의 "숨긴 보기만 남은 답의 원래 값 ✘"는 성별에만 적용했다.
8. **조원 상세 `answers`에 또래(SYSTEM `COHORT`)도 들어간다.** 빼는 것은 SYSTEM 이름·전화, 숨긴 질문, 동의 답뿐이다. 신청 전화가 비어 있으면 `phone: null`이고, 전화 값이 하나도 없으면 기록을 남기지 않는다.

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 3 | 조장 화면의 답 읽기 글자 | 운영자 표·CSV와 같게(`2027. 1. 22.`, ` (숨김)`) / 초안대로 참가자용(`1월 22일 (금)`, `(꺼짐)`) | 운영자와 같게(지금 구현) | 참가자용으로 바꾸면 서버에 글자 규칙이 두 벌 생긴다. F3 화면은 `display`를 그대로 그리므로 어느 쪽이든 화면 코드는 같다 |


### Follow-up 2026-11-25 — F3 화면에서 정한 것 (#453)

**Status:** 구현 세션의 판단(추천안). PR 검토에서 사용자가 확인한다. 화면은 작업 브랜치 `claude/f3-participant-group-screen`(F2 위)에 있다. 서버는 고치지 않았다(F2 계약 그대로).

1. **결정 대기 3은 "운영자 표·CSV와 같게"로 진행한다.** 조원 상세는 서버 `display`를 글자 그대로 그리고 화면에서 형식을 바꾸지 않는다(조율 세션 추천). 사용자가 PR에서 확인한다.
2. **조원 명단 공개 스위치는 운영자 "조 편성" 화면의 공개 안내 줄 바로 아래에 둔다.** 이 스위치는 공개된 조 편성을 참가자가 어디까지 보는지 정하므로 "참가자에게 공개" 버튼 옆이 맞다. 권한은 `EVENT_UPDATE`라 조 편성 권한(`GROUP_WRITE`)만 있는 사람에게는 상태만 보이고 버튼은 없다. 공개 확인 창의 "참가자가 보는 것" 문장도 DEC-083에 맞게 고쳤다.
3. **조장 화면 순서:** 조 요약 → "도착 n / 전체" → 미도착 목록 → 오늘 오는·가는 사람 → 조원 전체 → 끼니별 인원. 미도착이 휴대폰(390×664) 첫 화면에 들어온다. 조장 줄이 "나"다(조당 조장 1명).
4. **화면 계산:** 도착·출발 칸은 `arrivalSlotId`·`departureSlotId`가 있으면 그것, 없으면 참석 칸의 처음·끝이다. "오늘"은 서버 시각으로 맞춘 한국 날짜이고 행사 칸이 없는 날은 그 칸을 숨긴다. 끼니별 인원은 신청 기준(도착 여부와 무관)이고, 참석 칸을 모르는 조원은 세지 않고 수를 따로 적는다.
5. **다시 읽기:** 내 조는 조원 현황이 보이는 동안(탭이 보일 때만) 60초마다, 그리고 `updates.group`이 바뀔 때 읽는다. 홈 카드는 주기적으로 읽지 않는다. 조원 상세는 열 때 한 번만 읽고 주기·포커스·`updates`로 다시 읽지 않으며, 닫으면 캐시에 남기지 않는다(전화번호가 남지 않고, 서버 열람 기록이 실제로 연 횟수와 맞는다). 다시 열면 다시 읽고 다시 기록된다.
6. 조원 상세의 실패는 `404` 하나로 "볼 수 없어요."다. 일반 조원 명단에는 누를 수 있는 항목이 없다. 방은 값이 있을 때만 보인다(F4).

---

## DEC-084 — 운영자는 신청을 취소하고 되돌리며, 취소하면 같은 트랜잭션에서 조 배정과 참가자 세션이 빠지고, 취소된 사람은 6자리가 맞으면 다시 신청해 돌아온다

**Date:** 2026-11-19

**Status:** CONFIRMED (로드맵 A7 하위 세션의 추천안. 아래 "결정 대기" 다섯 가지는 추천안으로 진행했고 PR 검토에서 사용자 확인을 받는다) — DEC-044·DEC-072 §5·DEC-078을 잇는다

> 2026-12-08: "6자리가 맞으면 다시 신청해 돌아온다"는 [DEC-121](#dec-121--참가자는-카카오-로그인으로-신청하고-들어오며-카카오를-못-쓰는-사람은-이름전화번호생년월일로-들어온다)로 "같은 카카오(또는 같은 전화·생년월일)면"이 됐다. "다시 신청 막기"는 카카오 연결과 생년월일을 지우고, 임시 번호 대신 운영자가 "생년월일로 들어오게 하기"를 한다.

### Context

`applications.status`에는 처음부터 `WITHDRAWN`이 있지만 그 상태로 가는 경로가 없다. 운영자는 못 오게 된 사람, 잘못 낸 신청, 장난 신청을 명단에서 뺄 수 없다. DEC-044는 취소자를 재공개를 기다리지 않고 활성 편성·공개 명단·조장 조회에서 바로 빼고, 복귀 때 옛 조를 자동으로 되살리지 않고 참고로 보여 주라고 했다. DEC-072 §5는 "철회 경로를 열 때 같은 transaction에서 배정을 지우고 이력에 남긴다"고 미리 정했다. DEC-078은 전화번호 하나가 참가자 한 명이고(부분 유일 색인 `applications_one_submitted_per_participant`), 같은 전화의 재신청은 6자리가 맞을 때만 수정이 된다고 정했다. 집계(DEC-073)·편성판·체크인(DEC-071)·CSV·참가 현황 표·참가자 들어오기는 `SUBMITTED` 신청만 읽는다. 질문은 [#338](https://github.com/BeomhyunPark/SCENE/issues/338)의 "함께 정할 것", 작업 단위는 [#419](https://github.com/BeomhyunPark/SCENE/issues/419)(이 결정)·[#420](https://github.com/BeomhyunPark/SCENE/issues/420)(서버)·[#421](https://github.com/BeomhyunPark/SCENE/issues/421)(화면)이다.

### Decision

**1. 취소는 지금 revision의 상태만 바꾼다.** 참가자의 지금(`SUBMITTED`) 신청 행을 `WITHDRAWN`으로 바꾼다. 새 revision을 만들지 않는다(답이 바뀌지 않았으므로). 그 참가자에게는 `SUBMITTED`가 없어지므로 `SUBMITTED`만 읽는 모든 곳에서 바로 빠진다. 신청 행·답·이전 revision·운영 메모(DEC-075)·체크인 기록은 지우지 않는다.

**2. 사유·처리자·시각은 새 기록 테이블에 쌓는다.** `application_status_logs`(추가만 하는 이력: 참가자, 신청, `WITHDRAWN`/`RESTORED`, 사유, 처리자 종류 `OPERATOR`/`PARTICIPANT`와 운영자 id, "다시 신청 막기", 시각)다. 사유는 **선택**이고 200자까지다(체크인 취소 사유와 같다). 사유는 운영 메모처럼 운영자 화면에만 보이고 audit·로그·오류 본문·CSV·참가자 경로에 넣지 않는다. 이 테이블이 운영자 알림(I3)이 읽을 "누가, 누구를, 언제"다(아래 7).

**3. 되돌리기는 같은 행을 다시 `SUBMITTED`로 바꾼다.**
- 되돌릴 수 있는 것은 그 참가자의 **마지막 revision이 `WITHDRAWN`일 때**뿐이다. 그 사이 다른 `SUBMITTED`가 생길 수는 없다: 전화번호 하나가 참가자 한 명이라 같은 전화의 새 신청은 같은 참가자에게 가고(5), 운영자 직접 추가(A12)도 같은 전화면 같은 참가자를 쓴다. DB의 부분 유일 색인이 마지막 방어선이다(어기면 `409 CONFLICT`).
- **조 배정은 돌아오지 않는다**(취소 때 지웠으므로, DEC-044). 되돌린 사람은 미배정이고, 응답과 화면이 "이전 조"를 참고로 보여 준다(그 조가 지워졌으면 없다). 조장 표시도 돌아오지 않는다.
- **공개본에서도 돌아오지 않는다.** 공개 스냅샷에는 취소 전의 조·조장 표시가 그대로 남아 있으므로, 공개본을 읽을 때 "그 공개 뒤에 신청이 취소된 사람"을 스냅샷에서 뺀다. 되돌린 사람은 다음 공개 전까지 공개본에서 미배정이고, 참가자 내 조도 `UNASSIGNED`다. 저장된 스냅샷 행은 바꾸지 않는다. (2026-11-20 실제 클릭에서 찾음: 이 규칙이 없으면 되돌린 조장이 공개본에서 예전 조의 조장으로 다시 보였다.)
- **판정 기준은 한 곳이다 (2026-12-08, [#805](https://github.com/BeomhyunPark/SCENE/issues/805)).** "그 공개 시각 이후 `application_status_logs`에 `WITHDRAWN`이 있는 사람"(`ApplicationStatusChanges.withdrawnSince`)을 조·방 공개본 모두에서 빼고, 참가자 조·방 카드, 조원 상세 권한, 데스크 방 안내, 운영자 공개 조·방 보기, 다음 공개 비교·알림, `LEADERS` 조장 판정(`ParticipantAudience`)이 모두 이 공개본을 읽는다. 처음에는 배정 이력(`group_assignment_logs`/`room_assignment_logs` cause `WITHDRAWN`)을 봤는데, 공개 뒤 작업본에서 미배정으로 옮겼거나 조·방을 지운 다음 취소하면 그 행이 없어 되돌리기·다시 신청 때 옛 조·방·조장 표시가 돌아왔고, `LEADERS` 판정은 스냅샷을 직접 읽어 규칙이 없었다. 되돌리기·다시 신청은 공개본이 있는 `GROUPS`/`ROOMS` 갱신 값도 올린다. 다음 공개에서 계속 미배정이면 그 사람에게 알림이 없고, 새로 배정됐으면 "정해졌어요" 알림이 간다.
- 체크인 기록은 지우지 않았으므로 도착 체크인한 사람을 되돌리면 도착이 다시 보인다. → 2026-12-10 Follow-up(#915)부터는 취소 때 체크인도 취소되므로 되돌려도 미도착이다.
- 세션은 돌아오지 않는다. 참가자는 이름·전화번호·6자리로 다시 들어온다. "다시 신청 막기"로 취소했으면 6자리가 무효라 운영자가 6자리를 초기화해 줘야 들어온다(응답 `reapplyBlocked`).

**4. 취소의 부수 효과는 한 트랜잭션이다.** 행사 행을 잠그고(조 편성 쓰기와 같은 잠금), 참가자 행을 잠근 뒤(신청 수정과 같은 잠금):
- **조 배정**: 작업본 배정 행을 지우고 `group_assignment_logs`에 cause `WITHDRAWN`(이전 조, 조장 전후, 처리자, 시각)을 남긴다. `boardVersion`이 오르고, 조장이었으면 그 조의 `version`도 오른다(조장 표시가 바뀌었으므로). 그 조는 조장이 없는 조가 된다. 그 사람이 가장 최근 공개본에 있었으면 참가자 갱신 값 `GROUPS`(DEC-080 §4)도 올려 다른 조원 화면이 조를 다시 읽게 한다. 화면은 확인 창에서 "○조 조장 표시가 풀려요"를 보여 준다.
- **공개본**: 공개된 스냅샷은 그대로 둔다(DEC-072 §1). 참가자 내 조·조장 이름·조원 명단·운영자 공개본 조회는 읽을 때 `SUBMITTED`가 없는 사람을 이미 빼므로(DEC-072 §5, DEC-044) 재공개 없이 바로 빠진다. 다음 공개 비교에는 "빠짐"으로 들어간다.
- **편성판의 "철회됨 · 이전 조"**: 배정 행을 지우므로 이전 조는 `group_assignment_logs`의 마지막 `WITHDRAWN` 기록에서 읽는다.
- **참가자 세션**: 그 참가자의 세션을 모두 지운다. 그리고 세션 조회 자체가 "그 참가자에게 `SUBMITTED` 신청이 있다"를 함께 본다. 참가자 경로가 쓰는 판정(`ParticipantSessionCookie.require()`)이 한곳에서 읽으므로, 다른 경로(B2·I3)가 따로 확인하지 않아도 취소된 사람의 남은 쿠키는 `401 AUTHENTICATION_REQUIRED`다.
- **6자리·잠금**: 6자리 해시와 그 전화의 잠금 상태는 그대로 둔다(5의 재신청에 쓴다). "다시 신청 막기"를 고르면 6자리를 아무도 모르는 값으로 바꾼다(운영자에게도 보이지 않는다).
- **체크인**: 이미 도착 체크인한 사람도 취소할 수 있다. 체크인 행·이력은 그대로이고 현황 숫자·명단·QR·수동 체크인에서는 빠진다(DEC-071 §2: `SUBMITTED`가 없으면 대상이 아니다). 확인 창이 "도착 체크인 기록은 남고 현황에서 빠져요"를 보여 준다. → 2026-12-10 [Follow-up](#follow-up-2026-12-10--운영자가-취소하면-도착-체크인도-함께-취소한다-915)으로 바뀌었다: 체크인도 같은 transaction에서 취소한다.
- **신청서 잠금(DEC-068)**: "신청이 들어온 신청서"는 `SUBMITTED`와 `WITHDRAWN`을 함께 센다. 모두 취소돼도 되돌릴 답이 남아 있으므로 질문 유형을 바꿀 수 없다.

**5. 취소된 사람의 재신청 (결정 대기 1).** 같은 전화로 공개 신청서에 다시 내면:
- 6자리가 맞으면 **다시 신청한 것으로 돌아온다.** 답이 바뀌었으면 새 revision(`SUBMITTED`, `revised_by: PARTICIPANT`)을 만들고 취소된 행은 `SUPERSEDED`가 된다. 답이 같으면 취소된 행을 다시 `SUBMITTED`로 바꾼다. 기록 테이블에 `RESTORED`(처리자 `PARTICIPANT`)를 남기고 운영자 알림(I3) 대상이다. 응답은 `200`, `revised: true`, `restored: true`이고 세션이 열린다. 신청서가 닫혀 있으면(`acceptingApplications: false`) 첫 신청처럼 `409 FORM_CLOSED`다(신청 수정 스위치가 아니라 신청 받기 스위치를 본다: 다시 신청하는 것이므로). 조 배정은 돌아오지 않는다.
- 6자리가 틀리면 지금처럼 `409 APPLICATION_ALREADY_EXISTS`이고 잠금 횟수에 들어간다. 취소 여부는 드러나지 않는다.
- **장난 신청**은 운영자가 취소할 때 **"다시 신청 막기"**(`blockReapply`)를 고른다. 6자리가 무효가 되어 낸 사람이 다시 살릴 수 없다. 남의 전화번호로 장난 신청이 들어와 진짜 주인이 신청하지 못하면, 운영자가 6자리를 초기화해 임시 번호를 주고 주인이 그 번호로 신청서를 다시 낸다(위 첫 항목대로 주인의 답으로 돌아오고, 들어오면 새 번호를 정한다).
- 운영 부담: 못 오게 됐다가 다시 오게 된 사람은 운영자를 거치지 않고 돌아온다. 운영자는 알림(I3)으로 안다.

**6. 들어오기.** 취소된 사람의 이름·전화번호·6자리 들어오기는 다른 실패와 같은 `401 PARTICIPANT_LOGIN_FAILED`다(신청이 없는 전화와 구분하지 않는다, DEC-078 §2). 화면 문구 "이름, 전화번호, 숫자 6자리를 다시 확인해 주세요"에 "신청이 취소되었으면 운영진에게 문의해 주세요"를 덧붙인다(결정 대기 4).

**7. 운영자 알림이 붙을 자리 (I3).** `notifications`는 아직 없다(DEC-080, 2주차 I3). 취소·되돌리기·재신청 복귀는 모두 `ApplicationStatusChanges.record(...)` 한 곳을 지나고, 그곳이 `application_status_logs` 한 행과 Spring 이벤트 `ApplicationStatusChanged`(행사, 참가자, 신청, 동작, 처리자 종류·id, 시각)를 같은 트랜잭션에서 낸다. I3는 이 이벤트를 받아(`@TransactionalEventListener`가 아니라 같은 트랜잭션의 리스너로) `APPLICATION_CANCELLED`·`APPLICATION_RESTORED` 알림 행을 만든다. 알림 본문은 이름까지이고 사유는 넣지 않는다(사유는 신청 상세에서 본다). 처리한 운영자 본인에게는 만들지 않는다(DEC-080 §6). 참가자 `updates`(B2)도 없다. 취소는 세션을 끊으므로 참가자 화면은 다음 요청에서 `401`로 끝난다.

**8. 권한·행사 상태·audit·동시 수정.**
- 권한은 effective `PARTICIPANT_WRITE`다(운영 메모·6자리 초기화와 같다. 행사 OWNER 기본, 다른 사람은 개별 GRANT). 조 배정을 지우지만 `GROUP_WRITE`는 보지 않는다: 취소는 참가 자격의 일이고 배정 정리는 그 결과다(DEC-044).
- 행사 상태: `DRAFT`·`ACTIVE`에서 된다. `ENDED`는 `409 EVENT_ENDED`, `ARCHIVED`는 `409 EVENT_ARCHIVED`다. 끝난 행사의 참가 기록 정정은 event-lifecycle-review의 별도 정정 경계로 남긴다(조 편성·체크인과 같다).
- 판정 순서: 404(행사·신청) → 403 → 400 → 409 행사 상태 → 409 신청 상태.
- audit: `APPLICATION_WITHDRAWN`(detail `{ applicationId, participantId, groupRemoved, reasonGiven, blockReapply }`)·`APPLICATION_RESTORED`(`{ applicationId, participantId }`). **사유 본문은 audit에 넣지 않는다**(운영 메모와 같은 이유: 건강·가정 사정 같은 민감한 글이 들어갈 수 있다). 참가자의 재신청 복귀는 공개 신청처럼 audit를 쓰지 않고 기록 테이블에만 남는다.
- 동시 수정: 경로의 `applicationId`가 곧 기대값이다(revision마다 id가 다르다). 이미 그 상태면 `200`과 `result: ALREADY_WITHDRAWN`/`ALREADY_SUBMITTED`이고 기록·audit를 더하지 않는다(체크인 취소의 `ALREADY_CANCELLED`와 같다). 그 사이 참가자가 고쳐 그 행이 `SUPERSEDED`면 `409 CONCURRENT_MODIFICATION`이고 확장 필드로 지금 `applicationId`·`status`·`revision`을 준다. `Idempotency-Key`는 쓰지 않는다(같은 요청을 다시 보내도 "이미 그 상태"라 두 번 반영되지 않는다, DEC-047).

**9. 운영자가 취소된 신청을 보는 곳.**
- 참가 현황 표는 지금처럼 `SUBMITTED`만 `rows`에 두고, 취소된 사람은 따로 `withdrawn[]`(이름, 취소 시각·처리자·사유, 다시 신청 막기, 이전 조, 도착 시각)에 준다. 화면은 기본으로 숨기고 "취소 N" 칩을 누르면 목록과 되돌리기 버튼이 열린다. 표의 숫자(전체·도착·미배정·세기)에는 들어가지 않는다.
- 신청 상세는 `status`와 `withdrawal`(취소 시각·처리자·사유·다시 신청 막기)을 준다. 화면은 맨 위에 "취소된 신청"을 표시한다.
- CSV는 지금처럼 `SUBMITTED`만이다. 취소된 사람을 CSV에 넣는 "취소 포함" 선택은 실제 요구가 생기면 더한다.

**10. 참가자 스스로의 취소는 이번 범위 밖이다 (결정 대기 2).** → 2026-12-08 [Follow-up](#follow-up-2026-12-08--참가자가-내-정보에서-신청을-직접-취소한다-10을-연다-817)으로 열었다. 사용자 결정은 "참가자가 신청을 직접 고친다"까지다. 1월에는 참가자가 운영진에게 연락하고 운영자가 취소한다. 나중에 열면 같은 기록 테이블(처리자 `PARTICIPANT`)과 같은 부수 효과 함수를 쓴다.

### 결정 대기 (추천안으로 진행함)

| # | 질문 | 선택지 | 추천안(적용) | 영향 |
|---|---|---|---|---|
| 1 | 취소된 사람이 같은 전화로 다시 신청하면 | 6자리가 맞으면 돌아온다 / 운영자 되돌리기만 | 6자리가 맞으면 돌아오고 운영자가 알림으로 안다. 장난 신청은 취소 때 "다시 신청 막기" | 운영자 되돌리기만이면 다시 오게 된 사람마다 운영자에게 연락해야 하고, 남의 번호로 들어온 장난 신청의 진짜 주인이 신청할 길이 없다 |
| 2 | 참가자 스스로의 취소 | 지금 연다 / 운영자에게 요청 | 운영자에게 요청(범위 밖) | 참가자 화면에 취소 버튼이 없다. 운영진 연락처는 신청 완료 안내(A8)에 적는다 |
| 3 | 도착 체크인한 사람의 취소 | 허용하고 기록은 남김 / 막음 / 체크인도 함께 취소 | 허용하고 체크인 기록은 남김(현황에서는 빠짐, 되돌리면 도착이 돌아온다). → 2026-12-10 사용자 결정으로 "체크인도 함께 취소"(Follow-up #915) | 중간에 떠난 사람도 뺄 수 있다. 체크인 이력은 정확하다 |
| 4 | 취소된 사람이 들어오기를 시도할 때 | 같은 실패 응답 / "취소된 신청" 안내 | 같은 실패 응답 + 실패 문구에 "취소되었으면 운영진에게 문의" | 신청 여부가 드러나지 않는다. 대신 본인도 이유를 화면에서 바로 모른다 |
| 5 | 취소 사유 | 선택 / 필수 | 선택(200자) | 현장에서 빨리 뺄 수 있다. 사유가 없는 취소는 상세에 "사유 없음" |

### 범위 밖

- 참가자 스스로의 취소(10), 운영자 대리 수정·직접 추가(A12, #339), 알림 화면·알림 행(I3), 참가자 `updates`(B2), 숙소 배정과의 관계(G 트랙이 생긴 뒤: 취소 때 방 배정도 같은 함수에서 정리한다).
- CSV "취소 포함", 취소된 사람의 일괄 정리(보존 정책 DEC-056의 일).

### Alternatives

- **취소를 새 revision으로:** 답이 같은 행이 하나 더 생기고, `changes`가 빈 revision이 "수정"처럼 보인다. 상태만 바꾸면 revision은 답의 이력으로 남는다.
- **사유·처리자를 `applications` 열로:** 되돌린 뒤 다시 취소하면 이전 기록을 덮어쓴다. 알림(I3)이 읽을 "언제 무엇이 일어났나"가 남지 않는다.
- **배정 행을 남기고 읽을 때만 빼기(지금 편성판 방식):** 되돌리면 옛 조가 저절로 돌아온다(DEC-044·DEC-072 §5가 막은 일). 조장 표시가 남아 조당 조장 1명 색인과 얽힌다.
- **취소 때 공개본을 다시 만들기:** 공개는 운영자가 확인하고 하는 일이다(DEC-040). 읽을 때 빼면 같은 효과가 재공개 없이 난다.
- **취소 때 세션만 지우고 세션 조회는 그대로:** 지우는 것을 빠뜨린 경로(나중의 대리 취소, 참가자 스스로의 취소)가 생기면 취소된 사람이 계속 들어와 있다. 조회에서 함께 보면 한곳에서 지켜진다.
- **6자리를 취소 때 늘 무효로:** 다시 오게 된 사람이 늘 운영자를 거쳐야 한다. 장난 신청에만 고르게 했다.
- **새 ErrorCode(`APPLICATION_WITHDRAWN`):** 같은 전화의 재신청·들어오기에서 취소 여부를 드러낸다. 운영자 경로는 기존 코드(`INVALID_STATE_TRANSITION`, `CONCURRENT_MODIFICATION`)와 `result`로 충분하다.

### Consequence

- 서버: Flyway `V21`이 `application_status_logs`를 만들고 `group_assignment_logs.cause`에 `WITHDRAWN`을 더한다(추가만 하는 모양이라 옛 코드로 되돌려도 동작한다). 경로 `POST …/applications/{applicationId}/withdraw`·`…/restore`, 참가 현황 표의 `withdrawn[]`, 신청 상세의 `withdrawal`, 공개 신청 응답의 `restored`. 계약은 [backend/docs/api.md](../../backend/docs/api.md) "신청 취소와 되돌리기"다.
- 집계·편성판(작업본·공개본·조장)·체크인(현황·명단·QR·수동)·CSV·참가 현황 표·참가자 들어오기가 같은 결과를 내는지는 통합 테스트 하나(`ApplicationWithdrawalHttpIT`)가 함께 묶는다. 새 읽기 경로를 만들 때 "`SUBMITTED`만 읽는다"를 지키고 이 테스트에 한 줄을 더한다.
- 참가자 판정 "`SUBMITTED` 신청이 있는 참가자"는 세션 조회(`ParticipantSessionQueryMapper.findByTokenHash`)에도 들어간다. 2주차 참가자 경로는 `ParticipantSessionCookie.require()`만 쓰면 된다.
- 숙소(DEC-085, G2)는 `ApplicationWithdrawalService.withdraw`의 같은 트랜잭션에서 방 배정 행을 지우고 `room_assignment_logs`에 `WITHDRAWN`을 남긴다(조 배정의 `GroupService.removeWithdrawn`과 같은 모양). 방 공개본을 읽을 때도 §3의 공개본 규칙(공개 뒤 신청이 취소된 사람은 스냅샷에서 뺀다)을 따른다.
- 운영자 알림(I3)은 `ApplicationStatusChanged` 이벤트를 받는다. [참가자 홈 계약](../architecture/participant-home-contract.md) §7.2 운영자 알림 표에 `APPLICATION_RESTORED`를 더한다.

### Evidence

로드맵 A7(`docs/product/retreat-2027-roadmap.md` 4절, 3절 구조 1·6), [#338](https://github.com/BeomhyunPark/SCENE/issues/338), [#378](https://github.com/BeomhyunPark/SCENE/issues/378). 근거 자료는 DEC-044, DEC-047, DEC-063, DEC-068, DEC-071 §2·§4, DEC-072 §1·§5, DEC-073, DEC-075, DEC-078 §1·§2·§4·§5, DEC-080 §6과 참가자 홈 계약 §7.2, 마이그레이션 V4·V13·V15·V19.

### Follow-up 2026-12-08 — 참가자가 내 정보에서 신청을 직접 취소한다 (§10을 연다, #817)

사용자 결정(2026-12-08) 세 가지와, 그 밖의 것은 §10대로 운영자 취소와 같은 함수·같은 기록 테이블을 쓴다.

1. **기간은 "신청 수정 받기"가 켜져 있는 동안이다.** 참가자 신청 고치기(DEC-078 §4)와 같은 판정(`RegistrationWindow.editsOpen`: 행사 `ACTIVE`, 종료일 전, 신청서 `acceptingEdits`)을 쓴다. 닫혀 있으면 `409 EDITS_CLOSED`이고 화면에는 버튼 대신 "운영진에게 말해 주세요" 안내만 있다. 끝난·보관된 행사도 같은 `EDITS_CLOSED`다(§8의 운영자 경로처럼 `EVENT_ENDED`로 나누지 않는다: 참가자에게는 "지금은 안 된다" 하나면 된다).
2. **도착 체크인을 한 사람은 직접 취소할 수 없다.** `409 INVALID_STATE_TRANSITION`, `reason: CHECKED_IN`. 운영자는 §4대로 여전히 취소할 수 있다. 화면은 버튼 대신 "운영진에게 말해 주세요"를 보인다. 그래서 참가자 신청 읽기(`GET /participant/application`)에 `checkedIn`을 더한다.
3. **사유는 선택(200자)이다.** 운영자 취소와 같은 검사이고 같은 `application_status_logs.reason`에 들어간다. §2대로 운영자 신청 상세·참가 현황의 취소 목록에서만 보이고 audit·로그·CSV·알림·참가자 응답에는 없다.
4. **경로는 `POST /api/v1/participant/application/withdraw`이다.** 참가자 세션 쿠키·CSRF. 본문 `{ "reason"?: string }`. 판정 순서는 401(세션) → 400(사유) → 409 `EDITS_CLOSED` → 409 `CHECKED_IN`. 성공은 `204`와 쿠키를 지우는 `Set-Cookie`다(로그아웃과 같다). 같은 요청을 다시 보내면 세션이 없으므로 `401`이다.
5. **부수 효과는 운영자 취소와 한 함수다**(`ApplicationWithdrawalService`의 같은 트랜잭션): 행사 행 잠금 → 참가자 행 잠금 → `WITHDRAWN` → 조 배정 삭제(`group_assignment_logs` cause `WITHDRAWN`)·방 배정 삭제(`room_assignment_logs` `WITHDRAWN`) → 세션 모두 삭제 → `application_status_logs`(처리자 `PARTICIPANT`, 운영자 id 없음) → `ApplicationStatusChanged`. 참가자에게는 "다시 신청 막기"가 없다(6자리는 그대로라 §5대로 같은 전화·6자리로 다시 신청해 돌아온다). 조 배정 이력은 처리 운영자를 필수로 받았으므로 `V39`가 숙소 이력(`V27`)과 같이 "`WITHDRAWN`일 때만 처리자 없음"을 허용한다.
6. **audit은 쓰지 않는다.** 참가자의 신청·고치기·재신청 복귀처럼 참가자 행동은 audit 대상이 아니고 기록 테이블과 행사 기록(DEC-094, 처리자 "참가자")에 남는다.
7. **알림.** `APPLICATION_CANCELLED`("…님의 신청이 취소됐어요")가 받는 사람 전원(effective `PARTICIPANT_READ`가 있는 운영자, I3)에게 간다. 처리한 운영자가 없으므로 빠지는 사람이 없다.
8. **운영자가 보는 처리자.** `withdrawal`에 `withdrawnBy`(`OPERATOR`/`PARTICIPANT`)를 더한다. 참가자가 취소했으면 `withdrawnByDisplayName`은 `null`이고 화면은 행사 기록(DEC-094)과 같은 말 "본인"을 쓴다.
9. **취소 뒤 참가자 화면**은 세션이 끝났으므로 들어오기 화면으로 가고 제목이 "신청을 취소했어요"다. 다시 오려면 지금처럼 신청서를 같은 전화·6자리로 다시 낸다(§5, 신청 받기 스위치를 본다).

#### 결정 대기 (추천안으로 진행)

| # | 질문 | 추천안(적용) | 다른 안 |
|---|---|---|---|
| 1 | 끝난·보관된 행사의 오류 코드 | `EDITS_CLOSED` 하나(참가자 고치기와 같음) | 운영자처럼 `EVENT_ENDED`/`EVENT_ARCHIVED` |
| 2 | 참가자 취소의 audit | 쓰지 않음(기록 테이블·행사 기록에 남음) | audit `APPLICATION_WITHDRAWN`을 처리자 없이 |
| 3 | 운영자 화면의 처리자 표시 | "본인"(행사 기록과 같은 말) | "참가자 본인", "참가자", 이름 |
| 4 | 취소 뒤 들어오기 화면 | 제목 "신청을 취소했어요", 나머지는 들어오기 그대로 | 별도 완료 화면 |

### Follow-up 2026-12-10 — 운영자가 취소하면 도착 체크인도 함께 취소한다 (#915)

2026-12-09 모순 점검에서 §4의 "체크인 기록은 남김"이 문제로 드러났다. 체크인 명단은 `SUBMITTED` 신청이 있는 사람만 보여서 취소된 사람의 체크인은 아무도 취소할 수 없고, 되돌리면 "이미 도착"으로 돌아온다. 참가자 본인은 체크인 뒤 취소가 막혀 있어(Follow-up 2026-12-08 §2) 운영자 경로만 기준이 달랐다. 사용자 결정(2026-12-10, [#915](https://github.com/BeomhyunPark/SCENE/issues/915)):

1. **운영자 취소는 도착 체크인도 같은 transaction에서 취소한다.** 조·방 배정을 지우고 이력에 남기는 것(§4)과 같은 방식이다. `checkins`를 `CANCELLED`로 바꾸고 `checkin_logs` `CANCELLED`와 audit `CHECKIN_CANCELLED`를 남긴다(DEC-071 §4의 기록 그대로). 처리자는 취소한 운영자, 사유는 고정 문장 "신청 취소로 함께 취소"다. 신청 취소 사유(운영자 글)는 옮기지 않는다(§2: 사유는 audit에 넣지 않는다). 기존 스키마 안에서 표현하므로 새 enum 값은 없다. 서버가 만든 키 `withdraw:<uuid>`로 데스크 취소와 구분된다.
2. **행사 상태·날짜는 취소가 정한다.** 체크인 취소 경로(DEC-071 §5, `ACTIVE`만)를 거치지 않는다. 신청 취소가 되는 `DRAFT`·`ACTIVE`에서 함께 처리된다.
3. **되돌려도 체크인은 돌아오지 않는다**(조·방과 같다, DEC-044). 다시 도착하면 데스크가 다시 체크인한다(같은 `checkInId`가 다시 `CHECKED_IN`). 그때까지 내 조·숙소는 `BEFORE_CHECK_IN`이다(DEC-110).
4. **현황 숫자와 화면은 즉시 같은 값이다.** 체크인 현황·명단은 원래 `SUBMITTED`만 읽고, 새 `checkin_logs` 행이 운영자 갱신 값 `checkIns`를 올린다. 조장 화면·참가자 화면에서는 취소된 사람이 이미 빠진다.
5. **확인 창**은 체크인된 사람일 때만 "도착 확인도 함께 취소돼요." 한 줄을 보인다(전에는 "기록은 남지만 현황 숫자에서 빠져요").
6. **이미 남은 데이터**는 `V46`이 같은 기록(키 `migration-915:<checkin id>`, 처리자는 마지막 운영자 취소의 운영자)으로 정리한다. `SUBMITTED` 신청이 없고 마지막 취소가 운영자 취소인 사람의 `CHECKED_IN`만 바꾼다.
7. **응답.** 취소 응답의 `checkedInAt`은 이 요청이 함께 취소한 도착 시각이다(없었으면 `null`). 취소 목록·되돌리기 응답의 `checkedInAt`은 지금 살아 있는 체크인이라 운영자 취소 뒤에는 `null`이다. 모양은 그대로다.

---

## DEC-085 — 숙소는 조 편성과 같은 작업본·공개본 계약으로 사람마다 방 하나를 배정하고, 정원·성별은 막지 않고 경고하며, 참가자는 기본으로 같은 방 사람과 전체 방 배정표를 본다

**Date:** 2026-11-20

**Status:** CONFIRMED (SCENE에서 방 배정·정원·성별 경고, 같은 방 사람과 전체 방 배정표 공개, 참가자끼리 보는 범위, 조와 도메인 분리, "다시 볼 것", 자동 편성 없음은 사용자 결정 2026-11-19 — 로드맵 6.1 결정 4, 구조 2·10. 숙박하지 않는 사람은 방에 넣지 않는다는 사용자 결정 2026-11-20 — 결정 대기 3, Follow-up. 세부는 로드맵 하위 세션의 추천안이고 PR 검토에서 확인받는다. 결정 대기는 아래에 따로 적었다)

### Context

숙소는 신청 집계(DEC-073)가 밤별 숙박 인원만 센다. 방과 배정이 없고 권한 키 `ROOM_WRITE`와 API 초안 §12(`rooms`, `room_members`, `GET /participant/room`)만 있다. 사용자는 2026-11-19 "SCENE에서 방을 배정한다(방·정원·성별 경고). 같은 방 사람과 다른 방 배정까지 참가자가 봐도 된다"고 정했다(로드맵 결정 4, [#383](https://github.com/BeomhyunPark/SCENE/issues/383)). 지켜야 하는 것은 조 편성과 도메인을 합치지 않기(`participants.room_id` 없음), 신청·조가 바뀌어도 자동으로 바꾸지 않고 "다시 볼 것"으로 표시하기(DEC-045, A11), 자동 편성 안 하기, 참가자끼리는 이름·또래·성별·조·방까지(구조 10)다. 3주차(12/3~)에 서버(G2)·운영자 화면(G3)·참가자 화면(G4)·표·CSV·현장 명단(G5)을 다른 세션이 문서만 보고 만든다. 하위 이슈는 [#424](https://github.com/BeomhyunPark/SCENE/issues/424)다.

### Decision

1. 🔒 **작업본은 테이블, 공개본은 스냅샷이다(DEC-072와 같은 계약 모양).** 작업본은 `rooms`(방)와 `room_assignments`(배정된 참가자당 한 행), 공개하면 `room_publications`에 방 목록(이름·위치·정원·성별·순서)과 방마다 **활성 참가자 id만** 담은 JSON 한 행을 더한다. 참가자·조장·참가 현황 표·현장 명단은 가장 최근 공개본만 본다. 테이블은 조 편성과 따로 둔다.
2. **방 필드:** 이름(1–50자, 행사 안에서 유일), 위치 메모(0–100자, 참가자에게 보임), 정원(1–50 또는 없음), 성별 구분(`GENDER` 질문의 보기 id 또는 구분 없음), 순서. 방은 행사당 200개(잠정). 방을 지우면 배정된 사람이 미배정이 되고 이력이 남으며, 다시 공개하기 전까지 참가자는 지난 공개본을 본다.
3. 🔒 **배정은 1월에 행사 전체에 참가자당 방 하나다.** 배정 행에 `night` 열(0 = 행사 전체)을 1월부터 두어 밤별 배정(G6)을 열만 쓰면 더하게 한다. 방 안 순서는 저장하지 않는다(이름 순).
4. **버전과 동시 수정은 조 편성과 같다.** 행사당 `boardVersion`과 방 `version`(`expectedVersion`). 배정은 사람마다 `fromRoomId`를 보내 하나라도 다르면 아무것도 저장하지 않고 `409 CONCURRENT_MODIFICATION`과 `conflicts[]`, 이미 목적지면 반영된 것으로 본다. 공개는 `expectedBoardVersion`, 같으면 `ALREADY_PUBLISHED`, 미배정 대상이 있으면 `confirmUnassigned`(DEC-041). `Idempotency-Key`는 쓰지 않는다. 배정·이동은 한 트랜잭션이다.
5. **걸러서 보내기·끌어 놓기·조 단위 일괄 배정은 모두 `POST …/room-assignments`의 `changes[]` 하나다.** 조 단위 일괄 배정은 화면이 그 조의 활성 참가자로 `changes`를 만드는 동작이고, 서버에는 조를 받는 경로가 없다. 조가 바뀌어도 방은 그대로다. 배정판의 조는 **조 편성 공개본**의 조이고, 요청한 운영자에게 `GROUP_WRITE`가 있을 때만 작업본 조 id(`draftGroupId`)를 더 준다.
6. **배정 대상은 활성 참가자(`SUBMITTED`)이고 숙박 상태를 함께 준다.** 숙박 계산은 신청 집계와 같은 코드다(사람별 판정을 한 함수로 꺼내 집계·DEC-083 `lodgingNights`·숙소가 같이 쓴다). `LODGING`·`UNKNOWN`(판단 불가, 숙박 질문이 없는 행사 포함)은 미배정 수에 들고, `NOT_LODGING`(집회만, 통근 체크, 같은 날 오가기)은 들지 않고 **방에 넣을 수 없다**(사용자 결정 2026-11-20. 넣으려 하면 아무것도 저장하지 않고 `409 INVALID_STATE_TRANSITION`, `reason: NOT_LODGING`, `participantIds`. 미배정으로 빼는 것은 된다). `UNKNOWN`은 막지 않는다. 취소자는 읽을 때 빠지고, 신청 취소 트랜잭션(A7, DEC-084)이 배정 행을 지우고 이력에 남긴다.
7. **정원 초과·성별 불일치·성별 답 없음은 막지 않고 경고한다.** (2026-12-25 DEC-167로 바뀜: 정원을 넘는 배정은 저장하지 않는다. 성별은 그대로 경고만) 배정판의 방마다, 그리고 배정 응답에서 이번에 사람이 드나든 방마다 `warnings[{code}]`(`OVER_CAPACITY`, `GENDER_MISMATCH`, `GENDER_UNKNOWN`, `NOT_LODGING`)를 준다. `NOT_LODGING` 경고는 새로 넣을 때는 생기지 않고(거절된다), 배정한 뒤 신청을 고쳐 숙박을 뺀 사람이 방에 남았을 때만 생긴다. 성별은 보기 id로 비교한다. 공개는 정원·성별 경고로 막거나 확인받지 않는다. 방에 남은 숙박하지 않는 사람이 있으면 미배정처럼 공개할 때 확인을 받는다(`confirmNotLodging`, 결정 대기 7).
8. **"다시 볼 것"(A11).** 배정할 때 판단 근거(성별 보기 id, 자는 밤, 참석 칸)를 배정 행에 찍고, 배정판을 읽을 때 지금 값과 달라진 사람에게 `review.reasons`(`NOT_LODGING`, `LODGING_CHANGED`, `ATTENDANCE_CHANGED`, `GENDER_CHANGED`)를 붙인다. 방은 자동으로 바꾸지 않는다(숙박을 뺀 사람도 방에 남는다. 다른 방으로 옮길 수는 없고 미배정으로 뺄 수 있다). 옮기거나 "확인"하면 근거를 다시 찍는다(확인은 `boardVersion`을 올리지 않는다).
9. **참가자 경로는 `GET /api/v1/participant/rooms` 하나다.** 상태는 `NOT_ELIGIBLE`·`NOT_PUBLISHED`·`UNASSIGNED`·`ASSIGNED`이고 숙박하지 않는 본인은 `notLodging`으로 안다. 공개 범위는 DEC-083의 `event_participant_settings`에 둔 `roomRosterScope`다: `ALL`(**기본**. 내 방 이름·위치 + 같은 방 사람의 이름·또래·성별 + 전체 방 배정표의 방별 이름·또래), `ROOMMATES`(전체 표 없음), `MY_ROOM`(내 방 이름·위치만). 참가자 id·연락처·신청 답·숙박 밤·참석 칸·정원·운영 메모·미배정 명단은 어떤 범위에서도 없다. 범위를 바꾸면 `updates.rooms`가 오른다.
10. **조장은 범위와 상관없이 조원의 방 `{name, locationNote}`를 숙소 공개본에서 본다**(DEC-083 `leaderView.members[].room`과 조원 상세). 참가 현황 표·CSV(`방` 열)·현장 체크인 명단도 **공개본** 기준으로 방을 보인다(G5). 작업본의 방은 배정판에서만 보인다.
11. **갱신과 알림.** 공개(`PUBLISHED`)와 범위 변경이 같은 트랜잭션에서 DEC-080 `participant_feed_versions.rooms`를 올린다. `ROOM_PUBLISHED`는 첫 공개면 배정된 활성 참가자 전원, 그 뒤에는 내 방이 바뀐 사람(새 배정·이동·빠짐)과 내 방의 이름·위치가 바뀐 사람이 받는다. 같은 방 사람이 바뀐 것만으로는 만들지 않는다. 문구는 내 방 이름·위치까지이고 다른 참가자 이름을 넣지 않는다. 운영자가 공개할 때 `notify: false`로 끌 수 있다.
12. **권한.** 쓰기·공개는 `ROOM_WRITE`. 배정판 조회는 이름·성별·숙박이 있어 조 편성판과 같은 규칙(`ROOM_WRITE` 또는 활성 공간 `OWNER`·`ADMIN`)이다. 운영자 공개본 조회는 `EVENT_READ`. `ROOM_WRITE`는 OWNER 기본이고, MANAGER는 DEC-079 Follow-up이 기본값을 넓히면 갖는다. 새 권한 키는 없다.
13. **행사 상태.** `DRAFT`·`ACTIVE`에서 쓰고 공개한다. `ENDED`는 `409 EVENT_ENDED`, `ARCHIVED`는 `409 EVENT_ARCHIVED`. 참가자는 어느 상태에서나 마지막 공개본을 본다. 판정 순서는 조 편성과 같다.
14. **기록.** 공개마다 audit `ROOMS_PUBLISHED`(개수만). 배정 변경은 `room_assignment_logs`(`MOVE`·`ROOM_DELETED`·`WITHDRAWN`). 이름·전화·답은 audit·이력·로그에 없다. 새 ErrorCode는 없다.

경로·요청·응답·오류·테이블·시험 조건은 [api.md "숙소"](../../backend/docs/api.md#숙소)에 있다(G2 #457에서 계약 초안을 옮기고 지웠다. 아래 Follow-up 2026-11-25).

### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 1 | 방 배정표 공개 범위의 기본값 | `ALL`(전체 표까지) / `ROOMMATES` / `MY_ROOM` | `ALL`(사용자 결정 4) | 공개하면 참가자 전원이 모든 방의 이름·또래를 본다. 원하지 않는 행사는 운영자가 줄인다 |
| 2 | 두 번째 이후 공개의 `ROOM_PUBLISHED` 받는 사람 | 내 방이 바뀐 사람(+방 이름·위치 변경) / 같은 방 사람 구성이 바뀐 사람까지 / 공개할 때마다 배정된 전원 | 내 방이 바뀐 사람과 방 이름·위치가 바뀐 사람 | 룸메이트가 바뀐 사람은 알림 없이 화면에서만 본다. 알림이 200명에게 반복되지 않는다 |
| 3 | 숙박하지 않는 사람(집회만, 통근)을 방에 넣을 수 있나 | 경고와 함께 허용 / 막음 | **사용자 결정 2026-11-20: 허용하지 않는다**("아니 그냥 허용하지 마라"). 처음 추천안은 "허용, `NOT_LODGING` 경고"였다 | 넣으려 하면 요청 전체가 `409 INVALID_STATE_TRANSITION`(`reason: NOT_LODGING`). 낮에 쉴 방이 필요한 사람은 운영자가 숙박 값을 고친 뒤(A12) 넣는다. 미배정 수에는 들지 않는다 |
| 4 | 배정판의 "조"는 어느 편성인가 | 조 편성 공개본(+`GROUP_WRITE`면 작업본 id) / 늘 작업본 | 공개본 + `GROUP_WRITE`가 있을 때만 작업본 | 조를 공개하기 전에는 숙소 담당이 조로 거르지 못한다(`GROUP_WRITE`를 같이 받으면 된다) |
| 5 | 참가 현황 표·CSV·현장 명단의 방 기준 | 공개본 / 작업본 | 공개본 | 접수대 안내와 참가자 화면이 같다. 공개 전 배정은 표에 보이지 않는다 |
| 6 | 정원·성별 경고가 있을 때 공개를 확인받나 | 받지 않음(응답에 수만) / 확인을 받음 | 받지 않음. 미배정만 확인 | 경고를 알고도 그대로 쓰는 방(가족방 등)을 매번 확인하지 않는다. 배정판에 경고가 늘 보인다 |
| 7 | 배정한 뒤 신청을 고쳐 숙박을 뺀 사람이 방에 남았을 때(결정 대기 3에서 따라 나옴, 2026-11-20 추가) | 공개를 막음 / 확인을 받음 / 그대로 공개. 공개본 방 명단에 그 사람을 보임 / 숨김 | 자동으로 빼지 않고(DEC-045) 배정판에 "다시 볼 것"(`NOT_LODGING`)과 방 경고로 보인다. 공개는 미배정과 같은 방식으로 **확인을 받는다**(`409 CONFIRMATION_REQUIRED`에 `notLodgingAssignedCount`, 다시 보낼 때 `confirmNotLodging: true`). 확인하고 공개하면 공개본에 그대로 담겨 참가자·조장·현장 명단의 방 명단에 다른 사람과 똑같이 보인다 | 운영자가 모르는 사이 숙박하지 않는 사람이 방에 남은 채 공개되지 않는다. 막으면 신청 마감 뒤 한 명의 수정이 재공개 전체를 막는다. 숨기면 공개본과 운영자가 본 배정판이 달라진다 |

### 범위 밖

- 밤마다 다른 배정(G6, P2. 열은 1월부터 있다), 방 안 순서·침대 자리, 방장·열쇠
- ~~자동 배정, 조 단위로 방을 묶어 추천, 성별·정원에 맞춘 자동 채우기~~ → 2026-12-04 사용자 결정으로 바뀜. [DEC-105](#dec-105--숙소-자동-배정은-숙박하는-미배정-참가자를-같은-조같은-성별끼리-모아-정원과-성별-구분을-지켜-작업본-방에-넣고-ai가-아니라-서버-코드가-계산한다) "자동 배정"(코드 계산, 작업본에만)
- 참가자가 방을 고르거나 바꿔 달라고 요청하기
- 방 대상 공지(`ROOM` 대상, DEC-080 확장 지점), 방별 인쇄물 화면(J11은 공개본 조회로 대신한다)
- 차량 배정(`RIDE_WRITE`. 같은 계약 모양으로 나중에 만든다)

### Alternatives

- **조 편성 테이블에 방을 함께 저장(조 = 방):** 조와 방은 사람 묶음이 다르고(성별·숙박), 조가 바뀌면 방이 같이 움직인다. 사용자가 금지한 도메인 합치기다.
- **범용 배정 테이블(`assignments(kind, target_id)`):** data-model 원칙("각 업무가 배정 상태 직접 소유")과 어긋나고, 방의 정원·성별·밤과 조의 조장·순서처럼 업무마다 다른 열을 한 테이블에 섞는다. 공통 부품은 서버 코드에서 나눈다.
- **`participants.room_id`:** 공개본과 작업본을 나눌 수 없고 밤별 배정을 표현하지 못한다.
- **정원·성별 불일치를 막기:** 가족·부부·봉사자 방처럼 운영자가 일부러 섞는 경우가 있다. 막으면 정원을 거짓으로 늘리게 된다.
- **신청이 바뀌면 배정을 자동으로 풀기:** DEC-045와 어긋나고, 운영자가 모르는 사이 공개본과 작업본이 달라진다.
- **"다시 볼 것"을 신청 수정 시각으로만 판단:** 숙박과 상관없는 답(셀 이름 등)을 고쳐도 표시가 붙는다. 근거 값을 비교하면 숙소에 영향이 있는 변경만 남는다.
- **참가자에게 전체 표를 늘 공개(스위치 없음):** 사용자 결정의 기본이지만 범위는 넓히기 쉽고 줄이기 어렵다(DEC-072). 행사별로 줄일 수 있게 둔다(구조 10).
- **참가 현황 표·현장 명단을 작업본 기준으로:** 공개 전에 접수대가 참가자 화면과 다른 방을 안내할 수 있다.

### Reason

1월에 필요한 것은 "숙소 담당 몇 명이 200명을 방에 넣고 경고를 보며 고치고, 확인하고 공개하면, 참가자가 내 방·같은 방 사람·전체 표를 보고 접수대가 같은 방을 안내한다"이다. 조 편성에서 검증한 작업본·스냅샷·사람 단위 충돌 비교를 그대로 써 서버·화면 부품(편성판의 걸러서 보내기·끌어 놓기)을 다시 쓰고, 방만의 규칙(정원·성별·숙박)은 경고로만 둔다. 신청이 바뀌는 일은 근거 비교로 표시하고 사람이 판단한다.

### Consequence

- 서버(G2): Flyway `room_boards`·`rooms`·`room_assignments`·`room_assignment_logs`·`room_publications`와 `event_participant_settings.room_roster_scope`, 운영자 `RoomController`(가칭)·참가자 `ParticipantRoomController`(가칭). 공개는 같은 트랜잭션에서 `participant_feed_versions.rooms`와 `ROOM_PUBLISHED` 알림을 쓴다. 숙박 사람별 판정을 `ApplicationSummaryService`에서 꺼내 같이 쓴다. audit `ROOMS_PUBLISHED`를 더한다. 신청 취소(A7) 트랜잭션이 배정 행을 지운다.
- 화면(G3): 배정판(조 편성판의 걸러서 보내기·끌어 놓기 부품), 방 목록·정원·성별·경고, 조 단위 일괄 배정, 다시 볼 것 표시와 확인, 공개 확인 창. (G4) 홈 숙소 카드와 전체 방 배정표. (G5) 참가 현황 표·CSV·현장 명단의 방.
- DEC-080 계약의 숙소 카드·`updates.rooms`·`ROOM_PUBLISHED` 받는 사람, DEC-083 계약의 `room`·`roomRosterScope`는 숙소 계약 초안 §10에 적었고 G2·G4 PR이 그 문서로 옮긴다. API 초안 §12(`room_members`, `/room-moves`, `GET /participant/room`)는 이 결정으로 대신한다.
- DEC-072 범위 밖의 "방·차량 배정과 조 이동의 의존 안내(DEC-045)"는 방 쪽만 이 결정의 "다시 볼 것"으로 들어온다(조 이동은 방에 영향을 주지 않으므로 표시하지 않는다).
- **확장 지점:** (1) 밤별 배정(G6)은 `night` 열과 요청·응답의 `nights[]`로 더하고 1월 키는 그대로다. (2) 차량 배정(`RIDE_WRITE`)은 같은 계약 모양의 `ride_*` 테이블과 공통 서버 부품으로 만들고, `night` 자리에 `leg`(가는 길·오는 길)를 둔다. (3) 공지·일정 대상에 `ROOM`을 더한다. (4) 방 안 순서·방장은 배정 행의 열로 더한다. (5) 공개 범위 스위치는 같은 설정 행에 값을 늘린다.

### Follow-up (2026-11-20)

- **바뀐 것:** 결정 대기 3을 사용자가 뒤집었다. 원문 "085-3 숙박하지 않는 사람을 방에 넣을 수 있나 → 아니 그냥 허용하지 마라". 숙박하지 않는 사람(`NOT_LODGING`)은 방에 넣지 못한다. 배정 요청에 한 명이라도 있으면 아무것도 저장하지 않고 `409 INVALID_STATE_TRANSITION`, `reason: NOT_LODGING`, `participantIds`다(활성 참가자가 아닌 사람을 넣을 때와 같은 모양, 새 ErrorCode 없음). 미배정으로 빼는 것은 된다. 조 단위 일괄 배정에서도 숙박하지 않는 사람은 포함할 수 없다. `UNKNOWN`(숙박 질문이 없는 행사 포함)은 지금처럼 배정한다.
- **따라 나온 세부(결정 대기 7, 추천안):** 배정한 뒤 신청을 고쳐 숙박을 뺀 사람은 자동으로 빼지 않는다(DEC-045 유지). 배정판에 "다시 볼 것"과 방 `NOT_LODGING` 경고로 보이고, 공개할 때 미배정처럼 확인을 받는다(`notLodgingAssignedCount`, `confirmNotLodging`). 확인하고 공개하면 공개본 방 명단에 그대로 보인다.
- **그대로인 것:** 결정 대기 1·2·4·5·6은 추천안대로다.
- **고친 곳:** 이 절의 Decision 6·7·8과 결정 대기 3·7, 숙소 계약 초안(그때의 `docs/architecture/room-contract.md`, 지금은 api.md "숙소") §3·§4·§5·§7.1·§7.6·§7.8·§8.2·§13·§15, 로드맵 6.1 결정 13. 구현(G2~G5)은 아직 시작하지 않았다. 기록: [#424](https://github.com/BeomhyunPark/SCENE/issues/424), [#383](https://github.com/BeomhyunPark/SCENE/issues/383).

### Follow-up 2026-11-25 — G2 서버 구현에서 계약 초안과 다르게 정한 것 (#457)

**Status:** 구현 세션의 판단(추천안). PR 검토에서 사용자가 확인한다. 서버는 작업 브랜치 `claude/g2-room-server`(F2 브랜치 위, 작업 때 V26, 병합 때 V27)에 있고, 계약 내용은 [api.md "숙소"](../../backend/docs/api.md#숙소)로 옮기고 초안(`docs/architecture/room-contract.md`)을 지웠다. 계약 §10의 DEC-080 쪽(홈 숙소 카드·`features.rooms`·`updates.rooms`·`ROOM_PUBLISHED` 받는 사람)은 [참가자 홈 계약](../architecture/participant-home-contract.md)에, DEC-083 쪽(`roomRosterScope`, `leaderView.members[].room`·조원 상세 `room`)은 api.md "조 편성"에 반영했다. 시험 조건 14가지는 통합 테스트 `RoomHttpIT`(13개)이고 `./gradlew check` 전체가 통과했다. 운영 서버 확인과 실제 클릭은 하지 않았다. 화면(G3·G4), 표·CSV·현장 명단의 방(G5), "다시 볼 것"(A11)은 하지 않았다.

1. **"다시 볼 것"(A11)을 위해 배정 행에 근거를 저장한다(읽을 때 다른 것과 비교하지 않는다).** 방에 넣거나 옮길 때마다 `room_assignments.basis`에 `{ genderOptionId(보이는 보기만), lodgingNights, slotIds }`와 `basis_at`을 찍는다. A11은 배정판을 읽을 때 이 값과 지금 값을 비교해 `review.reasons`를 붙이고, "확인"하면 같은 열을 다시 찍는다. 이유: (가) "배정할 때의 값"은 저장하지 않으면 되살리기 어렵다. 신청 revision으로 거꾸로 찾으려면 배정 시각의 revision을 골라 다시 계산해야 하고, 운영자가 고친 값(A12)은 revision 밖에 생긴다(DEC-075 §1). (나) "확인"은 방을 바꾸지 않고 기준점만 옮기는 동작이라 어차피 저장할 자리가 필요하다. (다) 근거 값만 비교하므로 숙소와 상관없는 답(셀 이름 등)을 고쳐도 표시가 붙지 않는다(위 Alternatives). G2의 배정판 `review`는 키만 있고 늘 `null`이며 확인 경로(`POST …/room-assignments/review`)는 A11이 연다. `NOT_LODGING` 경고·`notLodgingAssignedCount`·공개 때 `confirmNotLodging` 확인은 지금 값으로 계산하므로 G2에서 이미 동작한다.
2. **취소한 본인은 `NOT_ELIGIBLE` 대신 `401`을 받는다.** 신청을 취소하면 세션이 끝나고(DEC-084 §4) 세션은 `SUBMITTED` 신청이 있을 때만 유효해서 숙소 읽기에 닿지 않는다(DEC-083 Follow-up 4와 같다). 시험 조건 7은 `401`로 확인한다. `NOT_ELIGIBLE` 판정은 서비스에 남는다.
3. **`roomRosterScope`를 바꿔도 숙소 공개본이 없으면 `updates.rooms`를 올리지 않는다.** 공개 전에는 범위와 상관없이 `NOT_PUBLISHED`라 다시 읽을 것이 없고, 올리면 행사 유형이 `RETREAT`·`CAMP`가 아닌 행사에서 `features.rooms`("공개본이 있으면 켬", 계약 §10.1)가 공개 전에 켜진다. 공개본이 있으면 계약대로 오른다.
4. **가장 최근 공개본에 있던 사람이 신청을 취소하면 `updates.rooms`가 오른다.** 계약 §10.4는 `boardVersion`만 적었다. 같은 방 사람의 명단과 전체 배정표가 바뀌므로 조 편성(`updates.group`)과 같게 했다. 되돌려도 옛 방은 돌아오지 않는다(배정 행이 지워졌고, 공개본을 읽을 때 공개 뒤 취소로 지워진 사람을 뺀다).
5. **참가자 설정 `PUT`은 바꿀 키만 받는다.** `groupRosterVisibleToMembers`·`roomRosterScope` 중 하나 이상(둘 다 없으면 `400`, 필드 `groupRosterVisibleToMembers`), 넣지 않은 키는 그대로다. audit `fields`는 실제로 바뀐 키만 담고, 갱신 값도 바뀐 쪽만 올린다(조원 명단 → `groups`, 숙소 범위 → `rooms`).
6. **배정판 `participants[].gender`는 숨긴 보기도 그대로 보인다(편성판과 같다).** 경고와 참가자 응답에서는 숨긴 보기를 "성별 없음"으로 본다(`GENDER_UNKNOWN`, `gender: null`).
7. **방 만들기 응답도 배정판의 방 객체(`memberCount`·`warnings` 포함)다.** 계약은 만들기 `{ room }`, 고치기만 경고를 담았다. 한 모양으로 두면 화면이 같은 부품으로 그린다.
8. **알림 문구:** 위치 메모가 없는 방은 본문이 방 이름만이다("301호"). 두 번째 이후 공개에서 처음 방을 받은 사람도 "숙소가 바뀌었어요"다(계약 표의 "배정·이동"). → 결정 대기 8. **2026-12-10 정리:** 직전 공개본에 방이 없던 사람(늦게 신청, 되돌린 뒤 다시 배정)은 조 알림("내 조가 정해졌어요")과 같게 "숙소가 정해졌어요"를 받는다. #805의 "새로 배정됐으면 '정해졌어요'"와 체크리스트 12-10 참가숙소-기타를 따른 것이다.
9. **`ALREADY_PUBLISHED` 응답의 `roomsWithWarnings`는 지금 경고가 있는 방 수다**(0이 아니다). `changedParticipantCount`·`notifiedCount`만 0이다.
10. **배정 판정 순서는 형식(`400`) → 행사 상태(`409`) → 없는 방·참가자(`404`) → 충돌 → 활성 아님 → 숙박 안 함이다.** 계약 §7.6의 순서에 §7.0의 행사 상태를 끼운 것이다.
11. **G5가 쓸 "공개본 기준 참가자 → 방"은 `PublishedRooms.placements(spaceId, eventId)` 한 함수다.** 조장 보기 `room`이 이미 쓰고, 공개본 한 번 읽기로 행사 전체의 지도를 만든다.

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 8 | 두 번째 이후 공개에서 처음 방을 받은 사람의 알림 제목 | "숙소가 바뀌었어요"(계약 표 그대로) / "숙소가 정해졌어요" | 계약대로(지금 구현) | 늦게 신청해 처음 방을 받은 사람이 "바뀌었어요"를 본다. 바꾸면 문구 분기 하나와 시험 한 줄이 늘어난다 |

### Follow-up 2026-11-25 — G3 운영자 숙소 화면과 A11 "다시 볼 것" (#458, #461)

**Status:** 구현 세션의 판단(추천안). PR 검토에서 사용자가 확인한다. 작업 브랜치 `claude/g3-room-board`(G2 브랜치 위, 마이그레이션 없음). 서버 `./gradlew check`와 프런트 lint·typecheck·test·build가 통과했다. 로컬에서 실제 API로 가상 200명을 방에 넣고 공개했다([확인 기록](../test_results/458-room-board/README.md)). 운영 서버 확인은 하지 않았다.

1. **"다시 볼 것"은 근거 세 가지만 비교한다(Decision 8을 구현).** 배정판 `review.reasons`는 자는 밤이 다르면 `NOT_LODGING`(지금 숙박 안 함) 또는 `LODGING_CHANGED`, 참석 칸이 다르면 `ATTENDANCE_CHANGED`(집합 비교), 보이는 성별 보기가 다르면 `GENDER_CHANGED`. 참석 칸만 바뀌고 자는 밤이 같아도 표시한다(같은 밤이라도 늦게 오면 방 사람에게 알릴 일이 있다). 근거 밖의 답은 표시하지 않는다.
2. **확인 경로는 `POST …/room-assignments/review { participantIds }` 하나다.** 방·`boardVersion`·이력·audit을 바꾸지 않고 근거만 다시 찍는다. 그사이 빠진 사람은 오류 대신 `notAssigned`로 건너뛴다(여러 명 "모두 확인"이 한 명의 이동 때문에 실패하지 않게). 다시 보내면 `unchanged`라 두 번 반영되지 않는다(DEC-047). 운영자가 본 뒤 참가자가 또 고친 경우는 막지 않는다(확인하는 순간의 값이 기준점이 된다) — 드물고, 막으려면 화면이 본 근거를 함께 보내야 해 계약이 커진다.
3. **확인해도 숙박을 뺀 사람의 표시는 다른 곳에 남는다.** 방 경고 `NOT_LODGING`, `notLodgingAssignedCount`, 공개 때 `confirmNotLodging` 확인은 지금 값으로 계산하므로 그대로다(결정 대기 7 유지). "다시 볼 것" 표시만 지워진다. 화면은 숙박을 뺀 사람에게 "미배정으로 빼기"를 함께 보인다.
4. **`review.assignedAt`은 근거를 마지막으로 찍은 때다**(넣기·옮기기·확인). 키 이름은 계약 초안 그대로 두었다.
5. **화면(G3)은 끌어 놓기를 자르지 않았다.** 걸러서 보내기, 끌어 놓기(방 카드에 놓기, 목록에 놓으면 미배정. 휴대폰은 손잡이에서만), 조 단위 일괄 배정(공개된 조, `GROUP_WRITE`면 작업 중인 조도 고를 수 있음)을 모두 넣었다. 방 안 순서가 없으므로 조 편성판의 "사람 앞에 놓기"·조장 표시·카드 넘기기(캐러셀)는 쓰지 않고, 방 카드는 한 화면에 여러 줄로 둔다. 방 순서는 메뉴의 앞으로·뒤로로 바꾼다(방 카드 끌기 없음).
6. **숙박하지 않는 사람은 화면에서 고를 수 없다.** 목록에는 "방에 넣을 수 없어요"로 보이고, 보내기·조 단위 일괄 배정·"보이는 사람 모두 고르기"는 그 사람을 빼고 보내며 몇 명을 뺐는지 말한다. 그사이 답이 바뀌어 서버가 `409 NOT_LODGING`으로 거절하면 이름을 대고 아무것도 저장하지 않았다고 알린다.
7. **방 여러 개 만들기는 화면이 한 개 만들기를 이어서 부른다**(서버에 묶음 경로를 더하지 않음). "번호로 여러 개"(앞 글자·시작·끝 번호·뒤 글자, 한 번에 100개까지). 200명 기준 32개가 5초 남짓이었다. 같은 이름은 건너뛰고 알린다. 도는 동안에는 방마다 배정판을 다시 읽지 않고, 끝난 뒤(중간에 실패해도) 한 번만 다시 읽는다(#474에서 시험으로 고정: 40개에 배정판 조회 1번). 중간에 실패하면 이미 만든 방 수를 함께 알린다("방 N개를 만든 뒤 멈췄어요").
8. **방의 성별 구분 보기는 배정판에서 고른다.** 배정판에 신청서 `GENDER` 보기 목록이 없어 참가자가 고른 보기와 방에 쓰인 보기를 모아 보인다. 아무도 고르지 않은 보기는 고를 수 없다(1월 행사는 남·여 둘이라 영향 없음). 필요하면 배정판에 `genderOptions`를 더한다 → 결정 대기 9.
9. **공개 범위 `roomRosterScope`는 숙소 화면 아래에서 바꾼다**(행사 설정 `EVENT_UPDATE`가 있을 때만). 참가자 설정 화면이 따로 생기면 그쪽으로 옮길 수 있다.
10. **행사 메뉴에 "숙소"를 조 편성 다음에 둔다**(식사는 넣지 않음, 로드맵 결정 14). 권한 설명 "숙소 배정"을 "숙소 화면에서 방을 만들고 배정·공개해요"로 고쳤다.

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 9 | 방 성별 구분에서 아무도 고르지 않은 성별 보기도 고르게 할까 | 배정판에 `genderOptions`를 더함 / 지금처럼 쓰인 보기만 | 지금처럼(1월 행사는 남·여 모두 신청자가 있다) | 신청 전에 방을 미리 만들면 성별 구분을 나중에 붙여야 한다 |

### Follow-up 2026-11-25 — G4 참가자 숙소 화면에서 정한 것 (#459)

**Status:** 구현 세션의 판단(추천안). PR 검토에서 사용자가 확인한다. 화면은 작업 브랜치 `claude/g4-participant-rooms`(G2 브랜치 위)에 있다. 프런트 lint·typecheck·test·build가 통과했고, 로컬 실제 서버(G2)에서 390px로 눌러 봤다([기록](../test_results/459-participant-rooms/README.md)). 운영 서버 확인은 하지 않았다.

1. **전체 방 배정표는 홈 숙소 카드에서 들어가는 "숙소" 화면(`/participate/{eventId}/rooms`)에 두고, 이 화면은 홈 탭에 속한다(탭을 늘리지 않는다).** 이유: (가) 숙소는 `features.rooms`로 켜고 끄는 영역이라 조 편성이 꺼진 행사에서도 보여야 하므로 "내 조" 탭 아래에 둘 수 없다. (나) 하단 탭은 다섯 개로 고정(DEC-080 §1)이고, 숙소는 행사 동안 몇 번 보는 정보라 홈 카드 → 자세히로 충분하다. (다) 같은 응답 하나(`GET /participant/rooms`)로 카드와 화면을 그려 두 번 읽지 않는다. 카드의 "전체 방 배정표"는 같은 화면의 표 위치(`#room-roster`)로 간다.
2. **카드는 같은 방 사람을 나 빼고 최대 5명 "이름 · 또래 · 성별"로 보이고 나머지는 "외 N명"이다(참가자 홈 계약 §1).** 숙소 화면은 같은 방 전원("나" 표시)과 전체 표(방마다 "이름 · 또래", 내 방 강조, 빈 방은 "아직 배정된 사람이 없어요.")를 보인다. 방의 성별 구분은 "남성 방"처럼 위치 옆에 쓴다. 공개 시각을 화면 아래에 적는다.
3. **화면은 받은 응답에서 계약 키만 남긴다.** 사람마다 `name`·`cohort`·`gender`·`me`(전체 표는 `name`·`cohort`)만 읽어 서버가 다른 키를 더해도 화면에 닿지 않는다. `rosterScope`가 `ROOMMATES`·`MY_ROOM`이면 받은 `rooms`·`members`도 버리고, 모르는 범위는 가장 좁은 `MY_ROOM`으로 읽는다. `roomId`는 표에서 내 방을 찾는 데만 쓰고 보이지 않는다.
4. **상태 문구:** `NOT_PUBLISHED` "숙소가 정해지면 여기에 보여요.", `UNASSIGNED` "숙소를 정하고 있어요. 방이 정해지면 여기에 보여요."(범위 `ALL`이면 전체 표 링크는 남긴다), `UNASSIGNED`+`notLodging` "숙박하지 않는 것으로 신청했어요. 배정된 방이 없어요.", `ASSIGNED`+`notLodging`(결정 대기 7) 방을 그대로 보이고 "숙박하지 않는 것으로 신청했지만 방이 배정되어 있어요. 궁금하면 운영진에게 물어봐 주세요.", `NOT_ELIGIBLE`은 카드 없음(계약 §1), 숙소 화면 주소로 직접 오면 "신청이 접수된 참가자에게 숙소가 보여요."
5. **`ROOM_PUBLISHED` 알림 → 숙소 화면 연결은 B5(#463)가 한다.** 참가자 알림 목록 화면이 아직 없다. 연결할 주소는 1의 `/participate/{eventId}/rooms`다.
6. **mock:** `mocks/participantRoomStore`가 공개본·범위·숙박 안 함을 갖고, 공개와 공개 뒤 범위 변경이 `updates.rooms`를 올리며 `features.rooms`는 그 값이 0보다 크면 켠다(서버와 같다). 운영자 배정판 mock(G3)은 `publishParticipantRooms`로 여기에 공개할 수 있다.

### Follow-up 2026-11-25 — G5 참가 현황 표·CSV·현장 명단의 방 (#460)

**Status:** 구현 세션의 판단(추천안). PR 검토에서 사용자가 확인한다. 작업 브랜치 `claude/g5-room-checkin`(G2 브랜치 위, 마이그레이션 없음). 계약은 [api.md](../../backend/docs/api.md) "참가 현황 표"·"신청자 CSV"·"명단·체크인 결과의 방"·"숙소"에 적었다. 통합 테스트 `RoomDeskHttpIT`(시험 조건 1의 G5 부분)와 `./gradlew check`, 화면 lint·typecheck·test·build, 로컬 실제 API 클릭([기록](../test_results/460-room-desk/README.md))을 했다. 운영 서버 확인은 하지 않았다.

1. **방은 모두 가장 최근 공개본이다(§10, 결정 대기 5).** 표 `rows[].room {roomId, name}`·`roomPublishedAt`, CSV `방`, 명단 항목과 체크인 결과 `room {name, locationNote}`. 공개 전·미배정·공개 뒤 취소는 `null`(CSV 빈칸)이다. 서버는 새 `event/room/RoomDesk`가 `PublishedRooms.placements` 한 번과 배정판의 숙박 판정을 함께 읽는다.
2. **숙박하지 않는 사람을 구분한다.** 응답마다 `lodging`(`LODGING`·`NOT_LODGING`·`UNKNOWN`, 배정판과 같은 규칙, 지금 값)을 더했다. 공개본에 방이 없고 `NOT_LODGING`이면 표·CSV·명단·체크인 알림이 "숙박 안 함"이다. 공개 전에도 보인다(방 정보가 아니라 숙박 정보이고, 접수대에서 "방이 없는 게 맞다"를 바로 안다). 공개본에 방이 있는 `NOT_LODGING`(배정 뒤 숙박을 뺀 사람을 확인하고 공개)은 방을 그대로 보인다.
3. **CSV `방` 열은 공개 전에도 늘 있다**(빈칸). 열 구성이 공개 여부로 바뀌지 않게 했다. `참석 일정` 열 뒤 마지막이다.
4. **방은 가리지 않는다.** 표·명단을 읽을 수 있으면 본다. 조(작업본)는 `GROUP_WRITE`가 있어야 보이지만, 방은 참가자도 보는 공개 값이다. CSV는 지금처럼 `DATA_EXPORT`다.
5. **참가 현황 표의 `방` 열**은 조 배정 다음이고, 공개본이 있으면 기본으로 보인다. 공개 전에는 열 메뉴에만 있다. 방(이름 자연 순서)·숙박 안 함·미배정으로 거르고 세며, 정렬은 방 이름 → 숙박 안 함 → 빈칸, 합계 줄은 "배정 N · M개 방 · 숙박 안 함 K"다. 저장된 열 구성(주소·저장 상태)은 다른 열처럼 그대로 둔다(이미 열을 고른 운영자는 `방`을 직접 더한다).
6. **현장 운영:** 명단 줄의 이름 아래 "방 301호 · 본관 3층 왼쪽", 수동 체크인 알림 끝 "방: 301호 · 본관 3층 왼쪽"(숙박하지 않으면 "(숙박 안 함)"), QR 결과의 조 아래 "방 301호 · …". 공개 전이거나 숙박하는데 방이 없으면 아무것도 더하지 않는다. 조별 보기는 같은 줄 부품이라 같이 보인다.
7. **조별 공개본 보기(`groups/published`)와 참가 현황 표의 `withdrawn`에는 방을 넣지 않았다.**


### Evidence

사용자 결정 2026-11-19(로드맵 6.1 결정 4, 구조 2·10, [#383](https://github.com/BeomhyunPark/SCENE/issues/383) 본문). 근거 자료는 DEC-041·043·044·045·046·047, DEC-070·073·074(숙박 밤·칸 계산), DEC-072(작업본·공개본·편성판), DEC-075(운영 값 먼저), DEC-079(권한), DEC-080(`updates`·알림), DEC-083(`event_participant_settings`·`leaderView`), api.md "조 편성"·"신청 집계"·"체크인", 데이터 모델 초안 §2·§4, API 초안 §12, `MealSlots`·`ApplicationSummaryService`, 마이그레이션 V13·V14·V16.

---

## DEC-086 — 식사 순서는 끼니(칸 id) × 조마다 차례 번호와 선택 시각을 두고, 순환 자동 채우기와 손 고치기로 만들며, 일정표와 따로 공개한다

**Date:** 2026-11-20

**Status:** 보류 — 2027년 1월 범위 밖(사용자 결정 2026-11-20, 아래 Follow-up). 구현하지 않는다. 아래 내용은 지우지 않고 다시 할 때의 출발점으로 둔다. (보류 전 상태: CONFIRMED (조원이 식사 순서를 파악한다는 범위, 끼니마다 QR을 찍지 않는다는 원칙, 칸 id 공통 키, 작업본·공개본 계약은 사용자 결정·로드맵 구조 2·3, 2026-11-19. 순서의 단위·권한·공개 방식은 #384 추천안과 로드맵 하위 세션의 추천안이고 PR 검토에서 확인받는다. 결정 대기는 아래에 따로 적었다))

### Context

식사 순서(조별 배식 차례)는 문서와 코드 어디에도 없다. 사용자는 2026-11-19 수련회의 중요한 일 일곱째로 "조원의 조 현황·숙소·식사 순서 파악"을 꼽았다(로드맵 1절, [#384](https://github.com/BeomhyunPark/SCENE/issues/384)). 식수는 끼니마다 QR을 찍지 않으므로(로드맵 결정 1) 식사 순서는 체크가 아니라 안내다. 끼니는 신청서 설정의 칸 id `opt_d{일차}_{breakfast|lunch|dinner}`로 가리키고(구조 3), 이 id는 식수 집계(DEC-073)·편성판(DEC-072 Follow-up)·일정 항목 `slotId`(DEC-081)가 이미 쓴다. #384는 "조마다 차례 번호와 선택 입력 시각"과 `SCHEDULE_WRITE` 재사용을 추천했고, 일정표 공개와 같이 할지 따로 할지를 H1에 남겼다. H2의 완료 조건은 "조를 지우거나 더하면 순서가 맞춰진다"이다. 3주차(12/3~)에 서버(H2)·운영자 화면(H3)·참가자 화면(H4)을 다른 세션이 문서만 보고 만든다. 하위 이슈는 [#426](https://github.com/BeomhyunPark/SCENE/issues/426)이다.

### Decision

1. **표는 끼니 × 조 → 차례 번호(1부터)·선택 시각(`HH:mm`)이다.** 같은 차례를 여러 조가 가질 수 있다(1차·2차 배식 묶음). 차례 없음(`null`)은 그 끼니에 그 조의 차례가 없다는 뜻이고, 줄이 없는 끼니는 "순서 없음"이다. 차례 번호는 끼니마다 빈틈 없이 1부터 다시 매긴다.
2. **끼니는 신청서 설정의 식사 칸이다.** `MealSlots`(편성판·집계와 같은 코드)에서 아침·점심·저녁 칸만 쓴다. 집회 칸은 쓰지 않는다. 설정이 없거나 식사 칸이 없는 행사는 표가 비고 쓰기가 `409 CONFLICT NO_MEAL_SLOTS`다. 일정표 작업본에 같은 `slotId`의 식사 항목이 있으면 그 시각·장소를 표에 함께 보인다.
3. **표의 줄은 조 편성 작업본의 조이고, 참가자에게 보이는 조는 조 편성 공개본에 맞춘다.** 참가자의 조와 조 이름은 가장 최근 조 편성 공개본에서 읽는다. 작업본의 조 목록이 조 편성 공개본과 다르면 식사 순서 공개가 확인(`GROUPS_NOT_PUBLISHED`)을 받는다.
4. **조를 지우거나 더하면 읽을 때 맞춘다(실효 표).** 지운 조의 줄은 DB에서 함께 지워지고(FK `ON DELETE CASCADE`, 조 편성 코드는 바꾸지 않는다) 남은 차례가 당겨진다. 새 조는 순서가 있는 끼니마다 맨 뒤 차례에 시각 없이 붙는다. 운영자 표·공개·비교·참가자 응답이 모두 이 실효 표를 쓰므로, 조 추가·삭제만으로도 "미공개 변경"이 된다.
5. **순환 자동 채우기**는 첫 끼니 조 순서(`firstOrder`, 기본 조 순서)를 끼니마다 `shift`(기본 1)칸씩 왼쪽으로 돌려 채운다. `groupsPerTurn`(기본 1)으로 묶고, `intervalMinutes`를 주면 그 끼니의 일정 항목 시작 시각부터 차례마다 시각을 넣는다. 고른 끼니는 통째로 덮어쓴다. 알고리즘 배정이 아니다.
6. **손으로 고치기는 끼니 하나를 통째로 바꾸는 `PUT …/meal-order/slots/{slotId}`다.** 작업본의 모든 조를 정확히 한 번씩 보내고(아니면 `409 CONFLICT GROUPS_CHANGED`), `entries: []`는 순서 없음이다.
7. **버전.** 행사당 `boardVersion`과 끼니 `version`. 끼니 저장은 `expectedVersion`, 채우기·공개는 `expectedBoardVersion`이고 다르면 `409 CONCURRENT_MODIFICATION`. 서로 다른 끼니는 충돌하지 않는다. 같은 공개는 `ALREADY_PUBLISHED`이고 `Idempotency-Key`는 쓰지 않는다(DEC-046·047).
8. 🔒 **일정표와 따로 공개하고, "저장하고 바로 공개"를 둔다.** 공개는 `POST …/meal-order/publish`이고 스냅샷은 순서가 있는 끼니의 조 id·차례·시각만 담는다. 끼니 저장·채우기에 `publish: true`를 붙이면 같은 트랜잭션에서 공개하고, 다른 미공개 변경이 있으면 `confirmOtherChanges`를 받는다(DEC-081 §5와 같은 규칙).
9. **참가자 경로는 `GET /api/v1/participant/meal-order`다.** 상태는 `NOT_ELIGIBLE`·`NOT_PUBLISHED`·`PUBLISHED`이고, `groupStatus`(`ASSIGNED`·`UNASSIGNED`·`NOT_PUBLISHED`)와 끼니마다 우리 조 차례(`mine`), 내가 그 끼니에 있는지(`attending`, 참석 칸 계산과 같은 코드), 전체 표(`turns`, 조 이름·차례·시각)를 준다. 사람 이름·id·전화·답은 없다. 조가 없거나 조를 공개하지 않은 행사의 참가자는 `mine`이 없고 전체 표는 본다.
10. **홈 "다음 식사" 카드와 일정표 식사 항목은 화면이 `slotId`로 붙여 계산한다**(DEC-080 §6과 같은 방식). 서버는 "다음 식사"를 따로 주지 않는다. 화면은 `updates.mealOrder` 또는 `updates.group`이 바뀌면 다시 읽는다.
11. **조장(F4)은 같은 경로로 우리 조 차례를 보고, 끼니별 조원 수는 `leaderView.members[].attendance.slotIds`로 센다.** 식사 순서가 조 단위라 `leaderView.members[]`에 키를 더하지 않는다.
12. **식수 현황(E3)과는 칸 id만 같다.** 식사 순서는 식수 숫자를 만들지 않는다.
13. **갱신과 알림.** 공개(`PUBLISHED`)만 같은 트랜잭션에서 `participant_feed_versions.meal_order`를 올린다. `MEAL_ORDER_PUBLISHED`는 첫 공개면 조가 있고 그 조가 차례를 가진 활성 참가자 전원, 그 뒤에는 차례·시각이 바뀐 조의 활성 참가자가 받는다. 문구는 내 조 이름과 끼니 이름까지다. 공개할 때 `notify: false`로 끌 수 있다.
14. **권한과 행사 상태.** 쓰기·공개는 `SCHEDULE_WRITE`(OWNER·MANAGER 기본, DEC-079). 표 조회는 `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`(개인정보 없음). `DRAFT`·`ACTIVE`에서 쓰고, `ENDED`는 `409 EVENT_ENDED`, `ARCHIVED`는 `409 EVENT_ARCHIVED`. 참가자는 어느 상태에서나 마지막 공개본을 본다. 새 권한 키·ErrorCode는 없다.
15. **기록.** 공개마다 audit `MEAL_ORDER_PUBLISHED`(개수만). 끼니 저장·채우기는 audit을 남기지 않는다(공개 스냅샷이 기록).
16. **테이블은 `kind`를 가진 `group_turn_*`이다**(1월은 `MEAL`만). 같은 표를 나중에 청소·설거지 같은 조별 당번(`DUTY`)이 쓴다.

경로·요청·응답·오류·테이블 초안·시험 조건과 DEC-080·083 계약에 더하는 것은 [식사 순서 계약 초안](../architecture/meal-order-contract.md)에 있다.

### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 1 | 공개를 일정표와 같이 하나 따로 하나(#384 H1) | 따로(저장하고 바로 공개 포함) / 일정표 공개에 묶음 | 따로 | 일정 한 줄 공개가 식사 순서 정리 상태에 묶이지 않는다. 운영자는 두 공개 버튼을 본다(화면이 일정 식사 항목 옆에 이어 준다) |
| 2 | 순서의 단위(#384) | 차례 번호 + 선택 시각 / 조를 묶은 1차·2차 시각만 | 차례 번호 + 선택 시각(같은 차례 여러 조 허용) | 시각을 정하지 않은 현장도 "2번째"로 안내하고, 묶음 배식도 표현한다 |
| 3 | 참가자에게 다른 조의 순서(전체 표)를 보이나 | 보임 / 우리 조만 | 보임(조 이름·차례·시각만) | 앞 차례 조가 누구인지 알고 움직인다. 사람 정보는 없다 |
| 4 | 테이블 이름 | `group_turn_*`(`kind`로 당번 확장) / `meal_order_*`(당번은 따로 만든다) | `group_turn_*` | 당번을 더할 때 테이블·코드를 다시 만들지 않는다. 1월에는 `kind = 'MEAL'`만 받는다 |
| 5 | 순환 자동 채우기의 기본 회전 | 끼니마다 1칸 / 하루마다 1칸 / 회전 없음 | 끼니마다 1칸(`shift` 1, 바꿀 수 있음) | 첫 끼니에 먼저 먹은 조가 다음 끼니에 맨 뒤로 간다 |

### 범위 밖

- 끼니별 체크·식수 숫자(로드맵 결정 1, 트랙 E가 따로 한다)
- 조 대신 방·또래 단위 순서, 사람 단위 순서
- 일정 항목 시각이 바뀌면 순서 시각을 자동으로 고치기(표시만 확장 지점)
- 조별 당번(청소·설거지) 화면과 경로(테이블은 열어 둔다)
- 공개 취소, 예약 공개

### Alternatives

- **일정 항목에 순서를 넣기(항목 안의 조별 시각):** 일정표 스냅샷이 조 id를 갖게 되고, 조 편성이 바뀔 때마다 일정표를 다시 공개해야 한다. 식사 순서를 정리하는 동안 일정 공개가 막힌다.
- **일정표 공개에 묶기:** 위와 같은 이유로 공개 단위가 커지고 알림 대상이 섞인다. `slotId`로 화면에서 붙이면 충분하다.
- **조별 시각만(차례 번호 없음):** 시각을 정하지 않는 현장(줄 서는 순서만 정함)을 표현하지 못한다.
- **조 편성 공개본의 조만 줄로:** 조를 공개하기 전에 순서를 준비할 수 없다. 작업본의 조로 만들고 공개 때 확인받는다.
- **조 추가·삭제를 조 편성 경로에서 식사 순서에 반영:** 두 도메인이 서로의 코드를 고친다. 읽을 때 맞추면 조 편성 코드는 그대로다.
- **새 권한 키(`MEAL_ORDER_WRITE`):** 일정·시각을 맡는 사람이 같고, MANAGER가 이미 `SCHEDULE_WRITE`를 갖는다(DEC-079). 새 키는 꼭 필요할 때만 만든다(구조 9).
- **서버가 "다음 식사"를 계산:** 일정·순서·참석 칸·현재 시각을 서버가 매 요청 합쳐야 하고, 홈의 다른 계산(DEC-080 §6)과 방식이 갈린다.

### Reason

현장에서 필요한 것은 "끼니마다 어느 조가 몇 번째로, 대략 몇 시에 먹는지"를 한 번에 만들고, 바뀌면 휴대폰에서 고쳐 바로 알리는 것이다. 칸 id로 신청서·일정·식수와 잇고, 조 편성·일정표와 같은 작업본·공개본 계약을 써 서버·화면 코드와 운영자의 이해를 다시 쓴다. 조 변경은 읽을 때 맞춰 도메인을 섞지 않는다.

### Consequence

- 서버(H2): Flyway `group_turn_boards`·`group_turn_slots`·`group_turn_entries`·`group_turn_publications`, `MealOrderController`(가칭)·`ParticipantMealOrderController`(가칭), 실효 표 계산과 순환 채우기, audit `MEAL_ORDER_PUBLISHED`. 공개는 같은 트랜잭션에서 `participant_feed_versions.meal_order`와 알림을 쓴다. 끼니 정의는 `MealSlots`, 참석 칸은 `MealSlots.attended`를 쓴다.
- 화면(H3): 끼니 × 조 표, 자동 채우기 창, 손 고치기(차례 끌어 놓기·묶기·시각), "조 편성을 먼저 공개" 안내, 공개와 저장하고 바로 공개. (H4) 홈 "다음 식사" 카드와 일정 식사 항목의 우리 조 순서. (F4) 조장 화면의 우리 조 차례와 끼니별 조원 수.
- DEC-080 계약의 다음 식사 카드·`updates.mealOrder`·`MEAL_ORDER_PUBLISHED` 받는 사람, DEC-083 확장 지점 (3)(식사 순서)은 식사 순서 계약 초안 §10에 적었고 H2·H4 PR이 그 문서로 옮긴다.
- **확장 지점:** (1) 조별 당번은 `kind = 'DUTY'`와 운영자가 만드는 칸 정의, `/duties` 경로, `features.duties`·`updates.duties`로 더한다. (2) 끼니별 체크(구조 7)가 같은 칸 id로 "우리 조 차례에 왔는지"를 센다. (3) 차례별 인원(조 공개본 × 참석 칸)을 운영자 표나 E3에 화면이 계산해 보인다. (4) 일정 시각이 바뀌면 다시 채우기를 권하는 표시. (5) 조 대신 방·또래 묶음은 줄에 `target_type`을 더한다.

### Evidence

사용자 결정 2026-11-19(로드맵 1절 일곱째·결정 1, 구조 2·3, [#384](https://github.com/BeomhyunPark/SCENE/issues/384) 본문의 구조와 결정 대기). 근거 자료는 DEC-043·045·046·047, DEC-070·073·074(칸 id·참석 칸), DEC-072와 Follow-up(조·공개본·`slots`), DEC-079(MANAGER `SCHEDULE_WRITE`), DEC-080(`updates`·알림·홈 계산), DEC-081(일정 `slotId`·저장하고 바로 공개), DEC-083(`leaderView`), api.md "조 편성"·"신청 집계", `MealSlots`, 마이그레이션 V13·V14·V16.

### Follow-up (2026-11-20)

- **사용자 결정 원문:** "식사 순서는 일단 전부 빼자. 현장에서 관리 가능하다. 일단 중요한 거 아님."
- **바뀐 것:** 식사 순서(로드맵 트랙 H의 H1~H4)는 2027년 1월 범위에서 빠진다(로드맵 6.1 결정 14). H2(서버)·H3(운영자 화면)·H4(참가자 화면)는 하지 않는다. 이 절의 Decision·결정 대기는 확정하지 않은 채로 남는다.
- **남는 것:** 이 절과 [식사 순서 계약 초안](../architecture/meal-order-contract.md)은 main에 그대로 둔다. 참가자 홈의 `features.mealOrder`·`updates.mealOrder` 키와 `participant_feed_versions.meal_order` 열(V20)도 그대로 둔다(추가만 하는 원칙, 화면 호환). `ParticipantFeatures`는 행사 유형 기본값으로 `mealOrder`를 켜지 않는다. 올리는 경로가 없어 1월에는 늘 `false`·`0`이다(DEC-080 Follow-up 2026-11-20, 식사 순서 보류).
- **함께 빠진 것:** 홈 "다음 식사" 카드(B3·H4), 조장 화면의 식사 순서(F4, DEC-083 확장 지점 3), 행사 메뉴의 "식사"(I5), 알림 `MEAL_ORDER_PUBLISHED`.
- **다시 시작할 때:** 사용자에게 다시 할지 묻는다 → 이 절의 결정 대기를 확인받는다 → H2(서버)부터 계약 초안대로 만들고, `ParticipantFeatures`의 유형 기본값에 `mealOrder`를 다시 넣을지 정한다. 기록: [#384](https://github.com/BeomhyunPark/SCENE/issues/384), [#426](https://github.com/BeomhyunPark/SCENE/issues/426).

## DEC-087 — 준비 업무는 선택 시작일·마감일을 갖고, 운영자는 월 달력에서 기간과 행사 기간을 함께 본다

**Date:** 2026-11-25

**Status:** CONFIRMED (날짜 모양·달력 내용은 사용자 결정 2026-11-25, 세부는 추천안으로 진행하고 PR 검토에서 확인)

### Context

사용자가 "월 달력 같은 건 운영진들이 해야 할 일 할 때 써야 하니까 만들어 달라"고 했다(2026-11-25, [#475](https://github.com/BeomhyunPark/SCENE/issues/475)). 준비 업무(DEC-062·065)에는 날짜가 없어서 달력에 놓을 수 없었다. 사용자는 날짜 모양으로 "시작일~마감일 기간"을, 달력 내용으로 "할 일 + 행사 기간"을 골랐다.

### Decision

1. **업무에 선택 날짜 둘:** `startDate`·`dueDate`(`YYYY-MM-DD`, 시각 없음, 둘 다 null 가능). 마감일만 있으면 하루짜리 업무다. **시작일만은 둘 수 없고**, 시작일은 마감일과 같거나 앞서야 한다. 날짜 모양이 아니면 그 칸(`startDate`·`dueDate`), 기간이 어긋나면 `dueDate`를 `field`로 `400 VALIDATION_FAILED`를 돌려준다(DB CHECK `tasks_date_range`와 같은 규칙). 새 ErrorCode는 없다.
2. **API:** 목록·상세·만들기·고치기 응답에 두 값을 더한다. 만들기·고치기 요청은 선택이고, PATCH는 담당자처럼 "보내면 바꾸고 null이면 지운다". 날짜만 바꾸면 제목처럼 업무 `version`을 올리지 않는다(진행 상태가 아니라서). 체크·완료·다시 진행 응답(진행 모양)에는 넣지 않는다.
3. **화면:** 준비 업무에 "목록 / 월" 보기. 월은 Venture Calendar Monthly(853:86993)를 SCENE 토큰으로 옮긴 6주 격자다. 업무는 시작~마감 날을 잇는 막대(한 주 안에서 같은 줄), 행사 기간은 칸 색, 오늘은 날짜 동그라미, 마감이 지났는데 열린 업무는 위험 색, 완료·취소는 흐리게 줄긋기. 하루 칸은 세 줄까지 보이고 나머지는 "+N개"다. 쓰기 권한이 있으면 날짜를 누르거나 끌어서 새 업무의 기간을 채운다. 날짜 없는 업무는 달력 아래 "날짜 없는 업무"로 모은다.
4. **휴대폰(720px 미만):** SCENE DS 43. PATTERNS — CALENDAR(65:25)의 "월 격자를 휴대폰에 줄이지 않는다"에 따라 그달의 날짜별 목록(업무가 있는 날·행사 기간·오늘)으로 보이고, 날마다 "+ 업무"가 있다.
5. **"오늘"은 행사 시간대(Asia/Seoul) 날짜**다.

### Alternatives

- **마감일 하나:** 가장 단순하지만 며칠에 걸친 준비(숙소 배정, 배차)를 표현하지 못한다. 사용자가 기간을 골랐다.
- **마감 날짜+시각:** 현장 직전 업무에는 맞지만 입력이 늘고 월 달력에는 시각이 보이지 않는다.
- **일정표 항목까지 월 달력에:** 행사 날 칸이 넘친다. 일정은 일정표(DEC-081)의 시간표로 본다.

### Consequence

- 서버: `V25__task_dates.sql`(`tasks.start_date`·`due_date`, 시작일이 있으면 마감일이 있고 그보다 늦지 않다는 CHECK), 업무 매퍼·응답·검증, 통합 테스트.
- 화면: `TaskMonth`·`taskMonth`, 준비 업무 만들기 칸과 상세에 날짜 입력, 목업(`taskStore`) 검증.
- **확장 지점:** 담당자별 거르기, 마감 알림(D7 웹 푸시와 함께), 업무를 끌어 날짜 옮기기.

## DEC-089 — 식수 현황은 끼니마다 예정·도착·올 예정·아직 안 옴을 신청 답과 도착 체크인으로 계산하고, "도착 반영"은 도착 + 올 예정이며, 다음 끼니는 일정표 시각(없으면 기본 시각)으로 정한다

> **2026-11-25 메모:** 작업 중에는 DEC-087로 불렀다. main의 DEC-087(준비 업무)과 번호가 겹쳐 병합 때 DEC-089로 바꿨다. 이슈 #454·#456과 그 커밋의 DEC-087은 이 결정을 가리킨다.

**Date:** 2026-11-24

**Status:** CONFIRMED (끼니마다 세지 않는다는 범위는 사용자 결정 2026-11-19 로드맵 결정 1, 2026-11-24 재확인. 아래 표의 결정 대기 6건은 사용자가 2026-11-24에 모두 추천안대로 승인했다. 화면 위치(§11)는 E3 세션의 추천안이고 PR 검토에서 확인받는다)

### Context

로드맵 트랙 E의 E3([#454](https://github.com/BeomhyunPark/SCENE/issues/454), 상위 [#381](https://github.com/BeomhyunPark/SCENE/issues/381))는 "끼니별 예정 식수(신청 기준)와 도착 반영 식수(도착한 사람과 그 끼니 전에 올 사람 기준)를 나란히 보이고, 주방에 보낼 요약을 복사한다"이다. 완료 조건은 "다음 끼니 숫자를 한 화면에서 읽고 복사한다"와 "A4의 수정이 숫자에 반영된다"이다. 예정 식수는 신청 집계(DEC-073)의 `meals`가 이미 세고, 어느 칸에 있는지는 `MealSlots.attended`(DEC-074) 하나로 집계·편성판·표·CSV가 같이 정한다. 도착 기록은 도착 체크인 하나뿐이다(DEC-071). 끼니마다 QR을 찍거나 세지 않는다(로드맵 결정 1, 사용자 재확인 2026-11-24). 식사 순서(트랙 H)는 범위 밖이다(결정 14, DEC-086 보류).

"도착 반영"은 시각에 따라 달라진다. 아침 8시에 점심에 오기로 한 사람이 아직 안 온 것은 정상이고, 오후 2시에 아직 안 왔다면 저녁 식수에서 빼야 한다. 그래서 "지금 어느 끼니까지 지났는가"가 필요하다.

### Decision

1. **경로는 `GET /api/v1/operator/events/{eventId}/meal-counts` 하나다.** 화면 하나를 응답 하나로 그린다. 저장하지 않고 요청마다 센다. 사람 이름·전화·id는 응답에 없다(숫자만).
2. **세는 사람과 칸.** `SUBMITTED` 신청만 센다. 그래서 참가자가 고친 신청(A4, revision)은 현재 답으로, 취소된 신청(A7)은 빠진 채로 바로 반영된다. 사람마다 참석 칸은 `MealSlots.attended`(신청 집계·편성판·표·CSV와 같은 코드, `AttendedSlots`)로 정한다. 화면에 보이는 칸은 식사(아침·점심·저녁)뿐이다. 집회 칸은 식수가 아니라 보이지 않지만, "지금 어디까지 지났나"와 도착 예정 계산에는 들어간다.
3. **도착은 현재 `CHECKED_IN`인 체크인이다.** 체크인을 취소한 사람(`CANCELLED`)은 안 온 사람이다(체크인 현황 DEC-071과 같다). 도착 시각은 보지 않는다. 한 번 도착하면 그 뒤 참석 칸 모두에서 도착이다.
4. **사람마다 칸의 "도착 예정 칸"(due slot).** 칸 S에 대해, S를 포함하는 그 사람의 연속된 참석 칸 묶음의 첫 칸이다. 연속은 식사 칸 기준이다(사이의 집회 칸에 빠진 것은 끊김이 아니다). 전체 참석·`RANGE` 부분 참석은 묶음이 하나라 늘 첫 참석 칸(도착 칸)이다. `SLOTS` 모드에서 띄엄띄엄 고른 사람(예: 1일 점심, 3일 점심)은 묶음마다 다시 "올 사람"이 된다. 계산은 `MealSlots`와 같은 패키지의 `ArrivalSlots` 하나이고, E4([#456](https://github.com/BeomhyunPark/SCENE/issues/456), 도착 명단의 도착 예정 칸)가 같은 함수를 쓴다.
5. **지금 칸(cursor)과 다음 끼니.** 칸마다 시작 시각은 일정표 작업본에서 그 칸 id(`slotId`)를 가진 항목의 시작 시각이고, 없으면 기본 시각(아침 08:00, 점심 12:00, 저녁 18:00, 집회 19:30)이다. 날짜는 칸의 일차 날짜, 시간대는 행사 시간대(`scene.participant.zone`, Asia/Seoul)다. 칸은 **시작 1시간 뒤**에 지난 칸이 된다. 지금 칸은 지나지 않은 첫 칸(집회 포함)이고, **다음 끼니(`nextSlotId`)**는 지금 칸이거나 그 뒤인 첫 식사 칸이다. 모든 칸이 지났으면 둘 다 `null`이다.
6. **칸 S의 숫자.** S에 참석하는 사람(예정 `planned`)을 셋으로 나눈다.

   | 칸 S에 참석하는 사람 | 들어가는 숫자 | 도착 반영에 드나 |
   | --- | --- | --- |
   | 도착 체크인이 있다(현재 `CHECKED_IN`) | 도착 `arrived` | 든다 |
   | 체크인이 없고, S의 도착 예정 칸이 지금 칸이거나 그 뒤다 | 올 예정 `coming` | 든다 |
   | 체크인이 없고, S의 도착 예정 칸이 이미 지났다 | 아직 안 옴 `missing` | 빠진다 |

   **도착 반영 `reflected` = `arrived` + `coming`**, `planned` = `arrived` + `coming` + `missing`이다. 행사 전에는 모두 올 예정이라 도착 반영 = 예정이다. 지난 칸은 `coming`이 0이다.
7. **경계.**

   | 경우 | 규칙 |
   | --- | --- |
   | 전체 참석인데 첫 칸이 지나도록 안 왔다 | 그다음 칸부터 `missing`(도착 반영에서 빠짐). 체크인하면 바로 `arrived` |
   | 부분 참석(`RANGE`)이 도착 칸 전이다 | `coming` |
   | 참석 칸을 모른다(답 없음, 꺼진 질문, 거꾸로 된 범위) | 어느 칸에도 세지 않는다(신청 집계의 `unanswered`와 같다). `unknown.count`와 그중 도착한 수 `unknown.arrived`를 따로 보인다 |
   | 체크인을 취소했다 | 안 온 사람. 도착 예정 칸에 따라 `coming` 또는 `missing` |
   | 이미 떠났을 사람 | 떠나는 칸 뒤의 칸에는 참석하지 않으므로 세지 않는다(떠남 체크는 없다, DEC-071). 떠나는 칸까지는 `arrived` |
   | 도착했지만 그 끼니를 신청하지 않았다 | 세지 않는다(신청 기준). 운영자가 손으로 더한다 |
   | 신청을 취소했다(A7) | `SUBMITTED`가 아니므로 어디에도 없다 |
   | 신청을 고쳤다(A4) | 현재 답으로 다시 센다 |
   | 신청서 설정이 없거나 식사 칸이 없다 | `days`가 빈 목록이다. 화면은 "식사 칸이 없어요"를 보인다 |

8. **응답에 "어떻게 나왔는지"를 함께 준다.** 칸마다 `planned`·`arrived`·`coming`·`missing`·`reflected`, 시각 `startTime`(`HH:mm`)과 그 출처 `timeFromSchedule`, 지났는지 `passed`를 준다. 행사 전체로 `submitted`(신청 수)·`checkedIn`(도착 수)·`unknown`, 기준 시각 `asOf`와 `nextSlotId`를 준다. 화면은 다음 끼니를 위에 크게 "도착 반영 N명 · 예정 N · 도착 N · 올 예정 N · 아직 안 옴 N"으로 보이고, 아래 표에 끼니마다 예정과 도착 반영을 나란히 보인다.
9. **주방 요약은 화면이 만든다.** 서버는 숫자만 준다. 복사 버튼은 둘이다: "다음 끼니 복사"(한 줄)와 "남은 끼니 복사"(다음 끼니부터 끝까지). 한 줄은 `1월 22일 (금) 저녁 52명 (신청 60명, 아직 안 온 8명 제외)`처럼 도착 반영을 앞에 둔다. 첫 줄은 `[행사 이름] 식수 (1/22 14:05 기준)`, 참석 칸을 모르는 사람이 있으면 끝에 `끼니를 모르는 신청 N명은 빠져 있어요`를 붙인다. 복사가 안 되는 브라우저는 글을 골라 복사할 수 있게 보인다.
10. **권한과 행사 상태.** 읽기는 신청 집계·체크인 현황과 같다. 유효한 `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`. 판정 순서는 `404`·`403 NOT_A_MEMBER` → `403 FORBIDDEN`. 행사 상태로 막지 않는다. audit는 남기지 않는다(읽기, 개인정보 없음). 새 권한 키·ErrorCode·마이그레이션은 없다(로드맵 구조 9).
11. 🔒 **화면은 행사 메뉴 "식수 현황"(`/events/{eventId}/meals`)이고, 현장 운영 화면 위에 바로 가는 링크를 둔다.** 현장 운영과 같이 10초마다 다시 읽고(화면이 보일 때, #408과 같은 간격), 읽은 시각과 "새로 고침"을 보인다. 이유: 식수는 접수대가 아니라 주방 연락을 맡은 사람이 휴대폰으로 끼니 전마다 열어 숫자를 읽고 복사한다. 체크인 화면 안 탭으로 두면 체크인 권한이 없는 사람도 체크인 화면을 거쳐야 하고, 체크인 명단의 갱신 규칙(입력 중 멈춤 등)과 섞인다. 한 화면 하나·응답 하나로 두고, 체크인하던 사람은 현장 운영의 링크로 한 번에 간다.

### 확정된 결정 대기 (사용자 승인 2026-11-24, 6건 모두 추천안)

| # | 질문 | 선택지 | 확정(추천안) | 영향 |
| --- | --- | --- | --- | --- |
| 1 | 도착 예정 칸이 지났는데 아직 안 온 사람(늦는 사람)을 도착 반영에 넣나 | 뺀다 / 그날 끝까지 넣는다 / 넣고 따로 표시 | 뺀다. 숫자 옆에 "아직 안 옴 N명"을 보이고 주방 요약에도 "제외"로 적는다 | 늦게라도 오면 체크인 즉시 다시 든다. 주방은 여유분을 그 숫자로 판단한다 |
| 2 | 칸이 "지난 칸"이 되는 때 | 시작 시각 / 시작 1시간 뒤 / 끝 시각 | 시작 1시간 뒤 | 식사 중에도 그 끼니가 다음 끼니로 보이고, 식사 중 도착한 사람이 그 끼니의 올 예정에 남는다 |
| 3 | 일정표에 칸 항목이 없을 때 기본 시각 | 아침 8·점심 12·저녁 18·집회 19:30 / 화면에서 직접 고름 | 기본 시각. 화면에 "기본 시각"이라고 보인다 | 일정표에 식사 항목을 `slotId`로 이어 두면(DEC-081) 그 시각을 쓴다 |
| 4 | 참석 칸을 모르는데 도착한 사람 | 세지 않고 따로 보임 / 다음 끼니부터 모두 셈 | 세지 않고 따로 보임(`unknown.arrived`) | 신청 집계와 숫자가 맞는다. 운영자가 손으로 더한다 |
| 5 | `SLOTS` 모드에서 띄엄띄엄 고른 사람 | 묶음마다 다시 올 사람 / 첫 칸만 도착 칸 | 묶음마다(§4) | 하루씩 오는 사람이 둘째 날 식수에서 "아직 안 옴"으로 빠지지 않는다. 도착 체크인은 한 번이라 첫날 왔으면 그 뒤 모두 도착이다 |
| 6 | 일정표 작업본과 공개본 중 어느 시각을 쓰나 | 작업본 / 공개본 | 작업본 | 운영자 화면이라 고친 시각이 바로 반영된다. 참가자에게는 이 숫자가 보이지 않는다 |

### 범위 밖

- 끼니별 QR 체크·계수(로드맵 결정 1). 숫자는 신청 답과 도착 체크인만으로 계산한다.
- 떠남(귀가) 체크. 떠나는 칸은 신청 답으로만 안다. → (2026-12-10, #964) 떠남 기록이 생겼다([DEC-117](#dec-117--떠남은-도착-다음의-두-번째-체크-지점이고-같은-qr같은-스캔-화면같은-재전송-규칙에-도착떠남-전환으로-기록하며-식수-현황의-도착은-떠남-시각-이후-끼니부터-그-사람을-뺀다)). 식수 현황의 "도착"은 떠남 시각 이후 끼니부터 그 사람을 뺀다(아래 Follow-up).
- 식사 순서(트랙 H, 결정 14)와 조별 식수.
- 주방에 직접 보내기(문자·메일). 복사까지만 한다.
- 도착 명단의 도착 예정 칸과 "지금까지 왔어야 하는 사람" 거르기(E4, #456). 계산 함수만 같이 둔다.

### Alternatives

- **끼니마다 QR·손 계수:** 사용자가 하지 않기로 했다(결정 1).
- **서버가 지금 시각 없이 "도착 + 아직 안 온 전원":** 예정과 같은 숫자가 되어 도착 반영의 뜻이 없다.
- **운영자가 기준 끼니를 직접 고르기:** 매번 골라야 하고 휴대폰에서 실수하기 쉽다. 일정표 시각으로 정하고 화면에 기준 시각을 보인다.
- **신청 집계 응답에 도착 반영을 더하기:** 집계는 체크인과 시각을 모르는 신청 기준 화면이고(DEC-073), 현장에서는 10초마다 다시 읽는다. 무거운 집계 전체를 다시 읽지 않도록 경로를 나눴다.
- **현장 운영 화면의 탭으로 두기:** §11.

### Reason

현장에서 필요한 것은 "다음 끼니에 몇 명분을 준비하라고 주방에 말할지"다. 신청은 바뀌고(A4·A7), 늦거나 안 오는 사람이 있다. 끼니마다 세지 않고도 도착 체크인과 신청 답의 도착 칸으로 "이미 왔거나 아직 올 차례가 아닌 사람"을 셀 수 있다. 칸 계산을 집계·편성판과 같은 코드로 해 숫자가 서로 어긋나지 않고, 숫자를 넷으로 나눠 보여 운영자가 어떻게 나왔는지 안다.

### Consequence

- 서버: `event/application/MealCountService`·`MealCountController`·`MealCounts`, 도착 예정 칸 `event/form/ArrivalSlots`, 칸 시각 `event/schedule/ScheduleSlotTimes`. 마이그레이션 없음. 참가 현황 표의 상태 쿼리(`ApplicationTableMapper.findStates`)를 같이 쓴다.
- 화면: `EventMeals`(행사 메뉴 "식수 현황"), 현장 운영 위의 링크, mock 핸들러.
- **확장 지점:** (1) E4가 `ArrivalSlots.dueSlot`으로 도착 명단에 도착 예정 칸을 보인다. (2) 떠남 체크가 생기면 §6에 "떠남" 줄을 더한다. (3) 끼니별 체크(구조 7)가 생기면 같은 칸 id로 `counted`(실제 먹은 수)를 더한다. (4) 조별 식수는 조 공개본 × 같은 계산으로 더한다.

### Evidence

사용자 결정 2026-11-19 로드맵 결정 1(2026-11-24 #454에서 재확인), 결정 14. 근거 자료는 DEC-070(칸), DEC-071(도착 체크인만), DEC-073(신청 집계 `meals`), DEC-074(`MealSlots.attended`·`RANGE`), DEC-078(A4 revision), DEC-081(일정 항목 `slotId`), DEC-084(A7 취소), #408(현장 운영 10초 갱신).

### Follow-up

- 2026-11-24: 사용자가 결정 대기 6건을 모두 추천안대로 승인했다. (1) 늦는 사람은 도착 반영에서 빼고 "아직 안 옴 N명"으로 따로 보인다. (2) 끼니는 시작 1시간 뒤에 지난 것으로 친다. (3) 일정표에 시각이 없으면 기본 시각(08:00·12:00·18:00, 집회 19:30)을 쓰고 화면에 "기본 시각"이라고 보인다. (4) 끼니를 알 수 없는 사람은 도착했어도 세지 않고 따로 보인다. (5) 떨어진 날짜를 고른 사람(`SLOTS`)은 묶음이 시작될 때마다 다시 "올 예정"이다. (6) 끼니 시각은 일정표 작업본에서 가져온다. 모두 E3 구현(`MealTally`·`ArrivalSlots`·`ScheduleSlotTimes`, 화면 `EventMeals`)과 같아 코드는 바꾸지 않았다.
- 2026-11-24 (E4 [#456](https://github.com/BeomhyunPark/SCENE/issues/456), 도착 명단): 체크인 명단·현황이 이 결정의 규칙을 그대로 쓴다. 새 DEC는 만들지 않는다. (1) 사람마다 **도착 상태**를 `ARRIVED`·`OVERDUE`(왔어야 함)·`COMING`(올 예정)·`PASSED`(지남)·`UNKNOWN`(예정 모름)으로 정하고 그 도착 예정 칸(예: "2일차 저녁")을 함께 준다. (2) **"지금까지 왔어야 하는 사람"(`OVERDUE`)은 다음 끼니에 참석하는데 그 끼니의 도착 예정 칸이 지난 미도착자**다. 그래서 식수 현황의 다음 끼니 "아직 안 옴"과 언제나 같은 사람이다(같은 입력 `ArrivalSource`·같은 지금 칸, `ArrivalStandingTest`가 30분 간격으로, `MealCountHttpIT`가 실제 API로 확인). (3) 다음 끼니에 참석하지 않는 미도착자는 뒤에 올 묶음이 있으면 `COMING`, 없으면 `PASSED`다. 이미 떠났을 사람·참석 칸이 다 지난 사람·떠나는 날 밤 집회만 남은 사람이 `PASSED`다(🔍 추천안: "왔어야 함"에 넣으면 식수 숫자와 어긋나서 따로 둔다. PR 검토에서 확인). (4) 참석 칸을 모르는 미도착자는 `UNKNOWN`으로 따로 보인다. (5) 계약은 api.md "체크인"에 더하기만 했다(현황 `arrival`, 명단 항목 `arrival`, 명단 쿼리 `arrival`). 마이그레이션·권한 키·ErrorCode 없음.
- 2026-12-10 ([#964](https://github.com/BeomhyunPark/SCENE/issues/964), [DEC-117](#dec-117--떠남은-도착-다음의-두-번째-체크-지점이고-같은-qr같은-스캔-화면같은-재전송-규칙에-도착떠남-전환으로-기록하며-식수-현황의-도착은-떠남-시각-이후-끼니부터-그-사람을-뺀다)): 범위 밖이던 **떠남(귀가) 체크가 생겼다.** 접수대가 도착한 사람의 떠남을 기록·취소하고, 현장 명단은 "떠날 예정"(일찍 떠나는 사람의 마지막 참석 칸 날짜가 오늘이거나 지났고 기록이 없음)을 보인다. 떠나는 칸은 여전히 신청 답(`AttendedSlots`)으로 정한다. **식수 반영(사용자 결정 2026-12-10):** §6의 `arrived`(그래서 `reflected`)에서 떠남 기록 시각 이후에 시작하는 칸부터 그 사람을 뺀다. `planned`는 신청 기준 그대로라서 떠난 사람이 있는 칸은 `planned` = `arrived` + `coming` + `missing` + 떠난 사람이다. 화면에 새 숫자는 없다. 규칙은 DEC-117 §7. 확장 지점 (2)를 이것으로 닫는다.

### Follow-up (2026-11-25)

- 사용자 요청(2026-11-25, "식수현황 화면에 끼니 라는 단어보다 식사 가 더 나을듯")으로 화면 문구의 "끼니"를 "식사"로 바꿨다(식수 현황·현장 운영 도착 요약·조장 조원 현황, 주방 복사 글). 결정 내용과 코드 식별자·API는 그대로다([#454](https://github.com/BeomhyunPark/SCENE/issues/454)).
- 사용자 결정(2026-11-25, "주방에 그걸 왜보내 그냥 없애")으로 §9의 "주방 전달 요약 복사"(다음·남은 식사 복사 버튼, 복사 안내, 복사할 글 칸)를 뺐다. 식수 현황은 운영자가 숫자를 읽는 화면이다. 서버 응답은 그대로다.
- 사용자 결정(2026-11-25, "예정 도착 이정도만 있어도 될거같아 뭐하러 안옴 이런거까지해 예정 식사완료 뭐 이런거로만 바꿔 … 촌스럽게 그러지말자")으로 식수 현황 화면은 식사별 **예정·도착 두 숫자**만 보이고, 지난 식사에만 "식사 완료"를 표시한다(기존 "지남" 판정, 사용자 승인 2026-11-25: 아직 안 지난 식사의 상태 글자 "예정"은 숫자 이름과 겹쳐 뺐다). 다음 식사 하나는 맨 위에 그대로 둔다. 도착 반영 계산(올 예정·아직 안 옴, 도착 반영 식수)과 계산 설명 문구는 화면에서 뺐고, 서버 계산(`MealTally`)과 응답, E4의 "왔어야 함"(= `missing`)은 그대로다. 2026-11-24에 승인한 결정 대기 6건 가운데 화면 표시에 관한 것 — (1) 늦는 사람을 "아직 안 옴 N명"으로 따로 보임, (3) "기본 시각" 표시, (4) 참석 칸을 모르는 사람 따로 표시 — 은 이 결정으로 화면에서 빠졌다. 계산 규칙(2·5·6과 1·4의 셈법)은 서버에 그대로 남는다.

### Follow-up (2026-11-25·26, 현장 운영)

- **경과:** 2026-11-25 사용자가 현장 운영의 "다음 끼니 1일차 저녁 기준 / 왔어야 함 0명 · 올 예정 1명" 줄과 "전체·미완료·왔어야 함·완료" 칩을 보고 "이건 뭔 .. 촌스럽게 왜이래", "왔어야 함은 왜 있고 ㅋㅋㅋ 걍 몇명왔는지만 알면되고 다음끼니 … 좀 하지마"라고 해 E4([#456](https://github.com/BeomhyunPark/SCENE/issues/456)) 화면 요소를 통째로 뺐다. 2026-11-26 상태 말을 다시 정해 세 상태로 되살렸다.
- **사용자 결정(2026-11-26, 그대로):** "체크인 완료 미완료 왔어야함 말고 미도착 혹은 지각? 어때?" → "1. 신청했고 온경우 - 도착 / 2. 그 시간에 신청했는데 아직 안온경우 - 미도착 / 3. 안왔는데 그 시간에 신청 안한경우 - ?? 이걸 뭐라할지 모르겠어", "4. 그시간에 신청 안했는데 예상 보다 빨리 온 경우 <- 이건 그냥 도착 처리해야함". 3의 이름은 조율 세션 추천 "도착 예정"(캡처로 확인 예정).
- **세 상태:** 도착 = 체크인함(신청한 도착 시간과 상관없이, 일찍 와도 도착). 도착 예정 = 체크인 없음, 서버 `arrival.status`가 `COMING`(아직 올 시간이 아님). 미도착 = 그 밖의 체크인 없음(`OVERDUE`·`PASSED`·`UNKNOWN`, 칸 없는 행사 포함). 화면은 칸을 계산하지 않고 서버 값을 쓴다.
- **화면:** 칩 "전체 N · 미도착 N · 도착 예정 N · 도착 N"(운영자가 먼저 챙길 미도착을 앞에. 도착 예정 0명이면 그 칩을 숨김). 숫자는 체크인 현황 응답(도착 예정 = `arrival.coming`, 미도착 = `notCheckedIn` − `coming`)이고 검색과 무관하다. 배지는 도착/미도착/도착 예정, 도착 예정 줄에만 "2일차 저녁". 조별 보기도 같은 모양의 칩(누르지 않음, 거르기는 전체 보기에서)으로 "전체 6"처럼 보인다(2026-11-27 [#522](https://github.com/BeomhyunPark/SCENE/issues/522), 처음에는 "전체 6명" 숫자 줄이라 두 보기 표기가 달랐다). 현황 문장 줄과 "식수 현황 보기" 링크(메뉴에 있음)는 뺐다(사용자 승인 2026-11-26, "둘 다 정리하고 병합해"). "왔어야 함·올 예정·참석 칸 지남·예정 모름·다음 식사 … 기준·체크인 완료·미완료"는 화면에 없다. 버튼 "체크인"·"체크인 취소"는 동작 이름이라 그대로다.
- 서버 계산(`MealTally.standing`·`ArrivalRoster`)과 응답은 바꾸지 않았다.

---

## DEC-088 — 운영자는 참가자의 신청을 A4와 같은 revision으로 대신 고치고 참가자를 직접 추가하며, 고친 revision에 처리자가 남는다

**Date:** 2026-11-25

**Status:** CONFIRMED (저장 방식은 DEC-078 §4의 추천안을 잇는다. 아래 결정 대기 7건은 사용자가 2026-11-25에 답했다: 1·6은 아래 Follow-up대로, 나머지는 추천안 승인) — DEC-078 §4, DEC-075 §1, DEC-084를 잇는다

> 2026-12-08: 직접 추가의 임시 번호(`temporaryPin`)는 [DEC-121](#dec-121--참가자는-카카오-로그인으로-신청하고-들어오며-카카오를-못-쓰는-사람은-이름전화번호생년월일로-들어온다) §8로 생년월일(선택)이 됐다.

### Context

참가 현황의 "참가자 직접 추가"는 버튼만 있고, 신청·수정이 닫힌 뒤(DEC-078 §6) 운영자가 참가자 대신 답을 고칠 길이 없다. 현장 등록, 전화로 들어온 변경 요청, 통근 숙박 안 함·중간 이탈 같은 참석 범위 예외(#339)를 운영자가 처리해야 한다. DEC-078 §4가 "#339도 revision으로 푼다(`revised_by: OPERATOR`)"고 정했고, DEC-075 §1의 "운영 값 열"은 참석 범위에 쓰지 않기로 했다. 작업 단위는 [#462](https://github.com/BeomhyunPark/SCENE/issues/462)(로드맵 A12, 상위 #378)이고 #339를 함께 푼다.

### Decision

**1. 저장은 A4와 같은 revision이다.** 운영자가 고친 답은 새 `applications` 행(`SUBMITTED`, `revision` +1)이고 이전 행은 `SUPERSEDED`다. `revised_by = OPERATOR`, `revised_by_user_id = 고친 운영자`, `changes`는 바뀐 질문 목록(값 없음)이다. 원본 답 옆에 운영 값을 따로 두지 않으므로(`application_operations`는 운영 메모만) 집계(DEC-073)·편성판(DEC-072)·CSV·참가 현황 표·식수 현황(DEC-089)·도착 명단·숙소 배정판(DEC-085)·조장 보기(DEC-083)가 이미 읽는 `SUBMITTED` 행에서 고친 값을 그대로 쓴다. 참가자가 다시 고치면 마지막 revision이 이긴다. 조 배정·방 배정·체크인은 참가자에 붙어 그대로이고, 운영 메모는 새 행으로 옮긴다(DEC-078 §4와 같다).
- 이유: 변경 기록(revision 목록)·운영자 알림(I3)·"수정됨" 표시(A6)·조장 상세의 "운영자가 고친 값"(F2)이 모두 같은 자료(`revised_by`·`changes`)를 읽는다. 따로 두면 네 곳이 "운영 값이 있으면 운영 값"을 각자 계산해야 하고 참가자가 다시 고쳤을 때 어느 쪽이 이기는지 헷갈린다(DEC-078 Alternatives).

**2. 운영자 수정 `PUT …/applications/{applicationId}/answers`.** 본문은 참가자 수정과 같은 `{ expectedRevision, answers }`다(질문 전부를 보낸다).

| 항목 | 참가자 수정(A4) | 운영자 수정 |
|---|---|---|
| 신청 받기·수정 받기 스위치 | 수정 받기가 켜져야 한다 | 읽지 않는다(닫힌 뒤도 된다) |
| 행사 상태 | `ACTIVE`만 | `DRAFT`·`ACTIVE`·`ENDED`(끝난 뒤 기록 정정, DEC-075 §4와 같다). `ARCHIVED`는 `409 EVENT_ARCHIVED` |
| 필수 질문 | 지킨다 | 이름·전화번호만 지킨다. 다른 필수 질문은 비워 둘 수 있다(현장에서 모르는 답이 있다) |
| 답 모양·보기·글자 수·도착≤출발(DEC-074) | 지킨다 | 똑같이 지킨다 |
| 조건부 질문 | 조건을 다시 계산하고, 조건이 거짓이 된 질문의 답은 버린다(DEC-068) | 같다 |
| 숨긴 질문(`hidden`) | 이전 답을 그대로 옮긴다 | 같다. 운영자도 이 경로로는 고치지 않는다(질문을 다시 켜고 고친다) |
| 동의 질문(`YES_NO`, `style: CONSENT`) | 참가자가 답한다 | **운영자가 대신 동의하지 않는다.** 보낸 값은 버리고 이전 답을 그대로 옮긴다 |
| 전화번호 | 바꿀 수 없다 | 바꿀 수 있다(DEC-078 §4 "바꾸려면 운영자가 처리한다"). 행사 안의 다른 참가자 번호면 `409 APPLICATION_ALREADY_EXISTS`. 바꿔도 세션·6자리는 그대로다 |
| 이름 | 바꾸면 참가자 이름도 바뀐다 | 같다 |
| 바뀐 것이 없을 때 | revision을 만들지 않는다 | 같다. audit·알림도 없다 |

- 고칠 수 있는 것은 참가자의 지금 `SUBMITTED` 신청이다. 받은 `applicationId`가 지금 신청이 아니면(그 사이 새 revision) `409 CONCURRENT_MODIFICATION`(`details: applicationId·status·revision` = 지금 행), `expectedRevision`이 다르면 같은 오류다. 취소된 신청(`WITHDRAWN`)은 `409 INVALID_STATE_TRANSITION`(`applicationStatus`): 먼저 되돌린다(DEC-084).
- 판정 순서: 404(행사·신청) → 403 → 400(`expectedRevision`) → 409(행사 상태) → 409(신청 상태·revision) → 400(답) → 409(전화번호 겹침). 행사 행 잠금 → 참가자 잠금 순서로 잡는다(취소·되돌리기와 같은 순서).
- 응답은 `{ applicationId, participantId, revision, revised }`다. 화면은 신청 상세를 다시 읽는다.

**3. 직접 추가 `POST …/applications`.** 본문은 `{ formId, answers }`다. 2절의 운영자 검사를 그대로 쓴다(필수는 이름·전화번호만, 동의 질문은 비워 둔다).
- 행사 상태는 `DRAFT`·`ACTIVE`다(현장 등록 포함). `ENDED`는 `409 EVENT_ENDED`, `ARCHIVED`는 `409 EVENT_ARCHIVED`. 신청서가 닫혀 있어도 된다. 다른 행사의 신청서는 `404 FORM_NOT_FOUND`.
- **전화번호 하나가 참가자 한 명(DEC-078 §1, DB 제약 `participants_phone_key`)** 은 그대로다. 그 전화의 참가자가 이미 있으면 새로 만들지 않고 `409 APPLICATION_ALREADY_EXISTS`(`details.applicationId` = 그 참가자의 마지막 신청, `details.status` = 그 상태)를 돌려준다. 화면은 그 신청을 여는 링크를 보인다. 운영자는 이미 그 신청을 볼 수 있으므로 정보가 새지 않는다.
- **취소된 사람(DEC-084)** 도 같은 참가자다. 직접 추가로 되살리지 않는다: `409 APPLICATION_ALREADY_EXISTS`(`status: WITHDRAWN`)로 알려 주고, 운영자는 취소 목록에서 되돌린 뒤(조 배정은 돌아오지 않는다) 신청 고치기로 답을 맞춘다. 되돌리기 한 경로만 조 배정·알림·audit 규칙을 지키면 된다.
- 새 참가자는 임시 번호를 받는다(A3b와 같은 방식): 서버가 만든 6자리의 해시를 `pin_temporary = true`로 저장하고, 응답 `201 { applicationId, participantId, revision: 1, temporaryPin }`에 **한 번만** 넣는다(`Cache-Control: no-store`, 로그·audit에 없음). 참가자는 이름·전화번호·임시 번호로 들어와 새 번호를 정해야 다음 화면으로 간다(DEC-078 §2). 세션은 만들지 않는다.
- 첫 revision은 `revision = 1`, `revised_by = OPERATOR`, `revised_by_user_id = 추가한 운영자`, `changes = []`다. **뒤집기 어렵다: 데이터 모양** — V28(작업 때 V27)이 `applications_revision_shape` 제약을 "revision 1은 `revised_by`가 비었거나 `OPERATOR`"로 넓힌다. revision 1의 `OPERATOR`는 "운영자가 직접 추가"라는 뜻이다.

**4. 권한과 기록.** 둘 다 effective `PARTICIPANT_WRITE`(OWNER·MANAGER 기본, STAFF는 GRANT — DEC-079 Follow-up)다. audit은 `APPLICATION_REVISED_BY_OPERATOR`(`applicationId`·`previousApplicationId`·`participantId`·`revision`·`fieldIds`)와 `PARTICIPANT_ADDED`(`participantId`·`applicationId`)다. 답 값·이름·전화번호·임시 번호는 audit·로그·오류 응답에 없다. 새 ErrorCode·권한 키는 없다.

**5. 참가자에게 보이는 것.**
- 운영자가 고치면 그 참가자에게 알림 `APPLICATION_UPDATED_BY_OPERATOR`(대상 `APPLICATION` = 지금 신청, 제목 "운영자가 신청 내역을 수정했어요"(Follow-up 2026-11-25), 본문 = 바뀐 질문 제목)를 같은 트랜잭션에서 쌓는다. 이전 revision을 가리키던 알림은 지금 신청으로 옮긴 뒤 읽지 않은 같은 종류와 합친다(I3과 같은 방식, DEC-080 §7.3). 답 값은 넣지 않는다. 숨긴 질문·동의 질문은 운영자가 바꾸지 않으므로 그 제목은 나오지 않는다. 알림함 화면은 B5(#463)다.
- 참가자 "내 정보"(A5)는 지금 `SUBMITTED` 행을 읽으므로 고친 값이 그대로 보인다. 화면 표시는 바꾸지 않는다.
- 직접 추가에는 참가자 알림이 없다(참가자는 아직 들어온 적이 없고, 임시 번호는 운영자가 직접 전한다).

**6. 운영자에게 보이는 것(자기가 한 일은 알림으로 쌓지 않는다).**
- 운영자 수정: `PARTICIPANT_READ`를 가진 **다른** 운영자에게 `APPLICATION_REVISED`(제목 "고친 운영자님이 OO님의 신청 내역을 수정했어요"(Follow-up 2026-11-25), 본문 = 바뀐 질문 제목). 고친 운영자 자신은 받지 않는다. 종류를 새로 만들지 않아 알림함의 이동 경로·합치기를 그대로 쓴다(참가자 수정과 한 줄로 합쳐질 수 있고, 누가 고쳤는지는 revision 목록에서 본다).
- 직접 추가: 다른 운영자에게 `APPLICATION_ADDED`(제목 "OO님을 운영자가 직접 추가했어요"). 추가한 운영자 자신은 받지 않는다.
- 참가 현황 표 "수정됨"(A6)은 지금처럼 `revision > 1`이고, `revisedBy: OPERATOR`면 "운영자"가 보인다. 표 행의 `addedByOperator`(그 참가자의 첫 revision을 운영자가 저장했는지)면 "직접 추가" 표시이고, 고친 뒤에도 "수정됨"과 함께 남는다(#699).
  - Follow-up 2026-12-08(#844, 사용자 결정): "수정됨"은 운영자마다 따로다. 그 운영자가 신청 상세를 열어 보면 사라지고, 다시 고쳐져 revision이 커지면 다시 보인다. 서버가 운영자별로 열어 본 revision(`application_seen_revisions`, V40)을 저장하고 표 행에 `seenRevision`으로 내려준다. "수정" 열의 거르기·세기·정렬도 같은 기준이다. 읽음 표시라 끝난·보관된 행사에서도 기록하고, 감사·내보내기에는 넣지 않는다.
  - Follow-up 2026-12-09(#859, 사용자 요청): 신청 상세를 처음 열 때 그 운영자가 마지막으로 본 revision → 지금 revision의 누적 차이로 바뀐 질문을 강조한다(질문 옆 "변경됨", 답 자리에 변경 전/변경 후 상자, Figma 266:36168·267:40579). 한 건 조회가 이번 열람 전 값 `previousSeenRevision`을 함께 내려 첫 열람만 강조하고, 다시 열면 평소 화면이다. 그 사이 또 고쳐지면 새로 바뀐 것만 강조한다. 첫 신청은 강조하지 않고 운영자가 고친 revision도 "수정됨"과 같이 강조한다. 볼 수 없는 연락처는 강조하지 않는다. 맨 아래 변경 이력은 그대로 둔다. 알림에서 들어오면 첫 바뀐 질문으로 스크롤한다.
- revision 목록은 `revisedByDisplayName`(고친 운영자 이름)을 더해 "운영자 OOO가 고침"·"운영자 OOO가 추가"로 보인다.

**7. 조장 보기(F2).** `operatorEdited`(그 질문을 마지막으로 바꾼 revision이 운영자)와 `revisedByOperator`(지금 revision을 운영자가 저장)는 DEC-083 Follow-up의 계산 그대로 실제 값이 나온다. 직접 추가된 첫 revision은 `changes`가 비어 `operatorEdited`가 `false`이고, `revisedByOperator`는 `revision > 1`일 때만 `true`다("고친 값"만 표시한다).

**8. 숙소 "다시 볼 것"(A11).** 배정 때 저장한 근거(`room_assignments.basis`)와 지금 `SUBMITTED` 값을 비교하므로 운영자가 숙박·참석 범위를 고쳐도 표시가 뜬다. 코드는 바꾸지 않는다.

**9. #339.** 참석 방식·도착 칸·출발 칸·숙박 안 함·숙박 밤은 모두 신청서 질문이므로 2절의 운영자 수정으로 고치고, 1절 때문에 집계·편성판·CSV·표·식수 현황이 같은 값을 쓴다. #339의 완료 조건은 이 결정과 통합 테스트(네 경로 일치)로 채운다.

### 결정 대기 → 사용자 결정 (2026-11-25)

| # | 질문 | 선택지 | 추천안 → 결정 | 영향 |
|---|---|---|---|---|
| 1 | 운영자가 필수 질문을 비워 둘 수 있나 | 참가자와 같이 지킴 / 이름·전화번호만 지킴 | 이름·전화번호만 → **사용자 결정 2026-11-25:** 검증을 더 넣지 않는다(Follow-up 1) | 현장 등록에서 모르는 답이 있어도 넣는다. 집계에서 그 질문은 "답 없음"으로 센다 |
| 2 | 운영자가 동의 질문에 대신 답하나 | 대신 답함 / 답하지 않고 이전 값 유지 | 답하지 않음 → **사용자 승인 2026-11-25** | 직접 추가한 사람은 동의 답이 비어 있다. 동의가 꼭 필요하면 참가자가 내 정보에서 고칠 때 다시 묻는다(지금은 A5가 필수 동의를 요구) |
| 3 | 숨긴 질문의 답을 운영자가 고치나 | 고침 / 이전 값 유지 | 이전 값 유지 → **사용자 승인 2026-11-25** | 숨긴 질문을 고치려면 신청서에서 다시 켠다 |
| 4 | 취소된 사람의 전화번호로 직접 추가하면 | 그 자리에서 되돌리고 답 반영 / `409`로 알려 주고 되돌리기 경로로 보냄 | `409` + 링크 → **사용자 승인 2026-11-25** | 현장에서 두 번 누른다(되돌리기 → 고치기). 되돌리기 규칙을 한 곳에서만 지킨다 |
| 5 | 끝난 행사(`ENDED`)에서 | 수정·추가 모두 막음 / 수정만 허용 / 둘 다 허용 | 수정만 허용 → **사용자 승인 2026-11-25** | 끝난 뒤 기록 정정(DEC-075 §4). 새 참가자 추가는 막는다 |
| 6 | 운영자 수정을 다른 운영자에게 어떤 종류로 알리나 | 새 종류 / `APPLICATION_REVISED` 재사용 / 알리지 않음 | `APPLICATION_REVISED` 재사용(제목만 다름) → **사용자 결정 2026-11-25:** 종류는 재사용, 문구는 "신청 내역을 수정했어요"(Follow-up 2) | 알림함 화면 경로를 바꾸지 않는다. 참가자 수정과 한 줄로 합쳐질 수 있다 |
| 7 | 직접 추가를 다른 운영자에게 알리나 | 알림 / 알리지 않음 | `APPLICATION_ADDED`로 알림 → **사용자 승인 2026-11-25** | 취소·되돌리기처럼 다른 운영자가 한 일을 안다 |

### Follow-up 2026-11-25 — 사용자 결정 반영 (결정 대기 1~7)

**Status:** 사용자 결정(2026-11-25, 조율 세션 전달). 통합 브랜치 2(`claude/week3-integration-2`)에 반영했다.

1. **운영자 수정의 검증(결정 대기 1).** 사용자: "운영자가 고치는 건 굳이 확인 로직 넣지 말고, 근데 가급적 안 고쳤으면 좋겠어." 검증을 더 넣지 않는다. 지금 구현을 그대로 확정한다: 필수는 이름·전화번호만 지키고(참가자 신원), 전화번호 중복은 DB 제약 그대로다. 나머지 필수 질문은 비워 둘 수 있다. 단, 보낸 답의 모양·보기·길이·표시 조건·도착 ≤ 출발 칸 순서 검사는 참가자와 같은 `AnswerEvaluator`로 그대로 한다(잘못된 값이 저장되지 않게 하는 형식 검사라 빼지 않았다). "가급적 안 고쳤으면"은 운영자 수정이 예외적인 길이라는 뜻으로 읽고, 막거나 숨기지 않는다. 신청 상세의 "신청 고치기" 화면 안내 첫머리에 한 줄 "참가자가 직접 고칠 수 있으면 참가자에게 맡겨 주세요."를 더했다(고치면 알림이 간다는 말은 바로 아래 문단에 이미 있다).
2. **알림 문구(결정 대기 6).** 사용자: "신청 내역을 수정했어요" 같은 식. 알림 종류는 추천안대로 나누지 않고 문구만 바꾼다.
   - 참가자(`APPLICATION_UPDATED_BY_OPERATOR`): "운영자가 신청 내역을 수정했어요".
   - 운영자, 참가자가 고침(`APPLICATION_REVISED`): "김OO님이 신청 내역을 수정했어요".
   - 운영자, 다른 운영자가 고침(`APPLICATION_REVISED`): "박운영님이 김OO님의 신청 내역을 수정했어요". 누가 고쳤는지 드러나게 고친 운영자의 표시 이름(그 revision의 `revised_by_user_id`)을 앞에 두고, 받는 운영자가 누구 신청인지 알도록 참가자 이름을 함께 둔다. 이름을 못 찾으면 "운영자님이…".
   - 재신청(`APPLICATION_RESUBMITTED` "…님이 다시 신청해 내용을 바꿨어요")과 참가자 화면의 저장 안내("신청을 고쳤어요."), 운영자 화면 버튼 "신청 고치기"는 알림이 아니라 그대로 둔다.
3. **결정 대기 2·3·4·5·7**은 추천안 그대로 승인됐다(동의 질문은 대신 답하지 않음, 숨긴 질문은 이전 값 유지, 취소된 사람 전화번호는 `409` + 되돌리기 링크, `ENDED`에서는 수정만, 직접 추가는 `APPLICATION_ADDED`로 알림).

### 범위 밖

- 현장 운영 화면(`EventField`)의 현장 등록 진입점: 다른 세션의 UI 작업과 겹쳐 만들지 않는다. 현장에서는 참가 현황의 "참가자 직접 추가"를 쓴다.
- 참가자 알림함 화면(B5 #463), 참가자 "내 정보"의 "운영자가 고친 값" 표시.
- 운영자가 숨긴 질문·동의 질문을 고치는 경로, 여러 사람 한꺼번에 추가(CSV 가져오기).

### Follow-up 2026-12-07 — 연락처 보기 권한이 없는 운영자는 연락처 답을 바꾸지 않는다 (#662)

**Status:** 이슈 #662의 추천안으로 구현. 사용자가 PR 캡처를 보고 병합을 정한다.

- 연락처 보기(`PARTICIPANT_CONTACT_READ`)만 뺀 Manager가 가려진 전화 칸에 새 번호를 적어 저장하면 원래 번호가 덮어써져 참가자가 들어오지 못했다(로컬 확인, 체크리스트 현황-40).
- 서버: 그런 운영자의 신청 고치기는 연락처 답(시스템 `PHONE`, `format: PHONE`인 글 질문 — #332의 가림 대상과 같다)을 보낸 값과 관계없이 저장된 값으로 둔다. 거절하지 않고 다른 답은 고친다. 화면만 막으면 API로 바꿀 수 있어서 서버가 지킨다.
- 화면: 고치기 화면에서 그 칸은 비활성 "가려짐"과 한 줄 "연락처 보기 권한이 없어 그대로 두어요."로 보이고 저장에 넣지 않는다. 고치기 전체를 막지 않는다.
- 참가 현황 표의 칸 고치기(#509)는 전화가 없는 표에서 신청 전체를 보내야 해 지금처럼 연락처 권한이 있어야 한다(상세 > 고치기로 안내). 서버 규칙은 같은 저장 길이라 표에서 온 요청에도 적용된다.
- 직접 추가(§3)는 새 번호를 적는 일이라 그대로 둔다.

### Alternatives

- **`application_operations`에 운영 값 열(DEC-075 §1, #339 구현 메모):** 읽는 곳 일곱 군데가 "운영 값이 먼저"를 각자 계산해야 하고, 참가자가 다시 고친 뒤의 우선순위가 헷갈린다. 변경 기록·알림·"수정됨"이 같은 자료를 쓰지 못한다(DEC-078 §4에서 이미 버렸다).
- **직접 추가에 세션을 바로 열어 줌:** 운영자 브라우저에 참가자 쿠키가 생긴다. 임시 번호를 전하는 A3b 방식이 더 단순하다.
- **직접 추가 첫 revision을 `revised_by` 없이 두고 audit에만 남김:** 표·revision 목록이 "운영자가 추가"를 보일 수 없다.

### Consequence

계약은 [api.md "운영자의 신청 고치기·직접 추가"](../../backend/docs/api.md#운영자의-신청-고치기직접-추가)에 있다. 서버: `event/application/OperatorApplicationEditService`·`OperatorApplicationEditController`, `AnswerEvaluator`의 운영자 검사, `ApplicationRevisions`의 동의 답 옮기기, `ApplicationNotices.operatorRevised`·`operatorAdded`, 마이그레이션 V28(작업 때 V27, main의 `V25__task_dates`로 3주차 번호가 하나씩 밀림). 화면: 신청 상세의 "신청 고치기"(`/events/{eventId}/participants/{applicationId}/edit`), 참가 현황의 "참가자 직접 추가"(`/events/{eventId}/participants/new`), mock.

### Evidence

DEC-078 §4(사용자 결정 2026-11-19의 추천안 채택), 로드맵 A12, #339, #462, 조율 세션 추천(2026-11-25: A4와 같은 revision 경로에 처리자를 남긴다).

---

## DEC-090 — 신청서 설정의 식사·집회 칸은 일정표 작업본에 저절로 들어가고, 식수 현황·도착 명단의 시각은 일정표 하나에서 나온다

**Date:** 2026-11-25

**Status:** 사용자 요청(2026-11-25, 조율 세션 전달: "여기다가 식사 시간 적어놓고 일정에 자동으로 연동 안되는것도 좀 짜침")에 따라 로드맵 C6을 "버튼"에서 "자동"으로 바꿨다. 아래 결정 대기 4건은 추천안으로 진행했고 PR 검토에서 확인받는다. 이슈 [#486](https://github.com/BeomhyunPark/SCENE/issues/486)(상위 #278).

### Context

운영 서버의 식수 현황은 "다음 끼니 · 5월 7일 (금) 저녁 18:00 (기본 시각)"을 보이는데, 같은 행사의 일정표에는 "집합" 하나뿐이고 식사가 없었다. 식수 현황의 시각은 "그 칸에 연결된 일정표 작업본 항목의 시각, 없으면 기본 시각"(DEC-089 §5)이라, 운영자가 일정표에 식사를 손으로 만들고 칸을 연결해야만 두 화면이 맞았다. 신청서 설정(DEC-070)이 이미 일차별 식사·집회 칸(`opt_d{일차}_{breakfast|lunch|dinner|worship}`, `MealSlots`)을 알고 있으므로, 운영자가 따로 할 일이 없어야 한다.

### Decision

1. **칸마다 일정표 항목이 저절로 있다.** 신청서 설정을 저장하면(`PUT …/forms/{formId}/setup`) 같은 트랜잭션에서 행사 행을 잠그고, 설정의 칸 중 항목이 없고 운영자가 빼지 않은 칸마다 작업본 항목을 만든다: 일차는 칸의 일차, 시작은 기본 시각(아침 08:00·점심 12:00·저녁 18:00·집회 19:30), 끝·장소·설명 없음, 제목은 칸 이름(`MEALS` 보기 이름, 없으면 아침·점심·저녁·집회), 분류는 식사 `MEAL`·집회 `WORSHIP`, 대상 전체, `slotId`는 칸 id. 표시 `auto_filled`를 단다. 이미 그 `slotId`를 가진 항목이 있으면 건드리지 않는다(운영자가 고친 시각·제목·장소를 덮어쓰지 않는다). 기본 시각은 `MealSlots.defaultStart` 한 곳에 두고 식수 현황도 같은 값을 쓴다.
2. **이미 있는 행사는 마이그레이션 `V29`가 한 번 채운다.** `DRAFT`·`ACTIVE`이고 기간과 설정이 있는 행사에 1번과 같은 규칙으로(만든 사람은 그 행사의 `OWNER`), 칸을 가진 항목이 이미 있으면 그대로 두고, 채운 행사의 `boardVersion`을 한 번 올린다. 읽을 때 채우는 방식은 쓰지 않는다(읽기가 쓰기를 하지 않는다).
3. **시각의 출처는 일정표 하나다.** 식수 현황(DEC-089 §5)과 도착 명단의 "왔어야 함"(E4)은 지금처럼 일정표 **작업본** 항목의 시각을 쓴다(같은 입력 `ArrivalSource`). 항목이 늘 있으므로 기본 시각은 새 항목의 초기값이고, 항목이 없을 때(운영자가 지웠을 때)만 그대로 쓰인다. 운영자가 일정표에서 저녁을 18:30으로 고치면 식수 현황도 18:30이고 "지남"(시작 1시간 뒤)도 18:30 기준이다. meal-counts 응답 모양은 그대로다(`timeFromSchedule`이 보통 `true`가 된다).
4. 🔍 **지운 칸은 되살아나지 않는다.** `slotId`가 있는 항목을 지우거나 `PATCH`로 칸 연결을 바꾸거나 끊으면 그 칸을 기억한다(`schedule_slot_dismissals`). 설정을 다시 저장해도 그 칸은 채우지 않고, 식수 현황은 기본 시각으로 돌아간다. 다시 넣고 싶으면 운영자가 "+ 일정 추가"로 일정을 만들고 기존 "식사 칸 연결"·"집회 칸 연결"로 그 칸을 고른다. 항목이 그 `slotId`를 가지면 그 칸의 기억은 지운다.
5. 🔍 **칸이 설정에서 사라지면**(식사를 뺐거나 기간을 줄임) 서버가 넣고 아무도 고치지 않은 항목(`auto_filled`이고 `version` 1)만 작업본에서 뺀다(기억하지 않는다). 고친 항목은 일반 일정으로 남는다(화면에 따로 표시하지 않는다). 신청이 들어온 뒤에는 설정 구조가 잠기므로(DEC-068) 드문 경우다.
6. **공개와 화면은 그대로다.** 자동 항목도 작업본이다. 공개·참가자 피드 버전·알림·audit가 없다. 참가자는 운영자가 공개한 뒤에 본다(기존 공개·"저장하고 바로 공개"). 일정표 화면에는 새 글자·버튼이 없다. 식사·집회 항목은 다른 일정과 똑같이 시간표에 들어와 있고, 기존 "공개하지 않은 변경 N건"에 센다.
7. **일정표의 일차는 행사 기간에서 나온다.** 기간이 없는 행사, 기간 밖 일차의 칸, `ENDED`·`ARCHIVED` 행사는 채우지 않는다. 항목 한도(300)를 넘기지 않는다.

### 결정 대기 (추천안으로 진행)

| # | 질문 | 선택지 | 추천안(진행) | 영향 |
| --- | --- | --- | --- | --- |
| 1 | 운영자가 자동 항목을 지우면 | 지울 수 있고 기억한다 / 지우지 못하고 숨김만 | 지울 수 있고 기억한다. 다시 넣기는 "+ 일정 추가"와 칸 연결로 | 필요 없는 식사(예: 첫날 저녁을 밖에서 먹음)를 일정표에서 뺄 수 있다. 식수 현황은 그 칸만 기본 시각이다 |
| 2 | 칸 연결만 끊으면(`slotId: null`) | 지운 것과 같다 / 다음 저장 때 새 항목 | 지운 것과 같다(기억) | 같은 식사가 두 번 생기지 않는다 |
| 3 | 설정 저장자가 `SCHEDULE_WRITE`가 없을 때 | 그래도 채운다 / 채우지 않는다 | 채운다(설정 저장의 일부, 작업본만, 공개는 `SCHEDULE_WRITE`) | `FORM_WRITE`만 가진 운영자의 저장도 일정표에 반영된다. 참가자에게 나가는 것은 없다 |
| 4 | 칸 이름이 바뀌면(보기 이름 수정) 자동 항목 제목을 따라 바꾸나 | 따라 바꾼다 / 그대로 | 그대로(1번: 있는 항목은 건드리지 않는다) | 운영자가 일정표에서 제목을 직접 고친다 |

### 범위 밖

- 식사 끝 시각·장소 기본값(신청서 설정에 없다).
- 행사 기간만 바꾸고 설정을 다시 저장하지 않았을 때의 다시 맞추기(설정은 기간이 바뀌면 다시 저장한다, DEC-070). → 2026-12-03 DEC-092: 기간을 고친 저장이 설정도 다시 저장하므로 따로 맞출 일이 없다.
- 식사 순서(트랙 H, 결정 14).

### Alternatives

- **버튼 하나로 초안 채우기(로드맵 C6 원안):** 사용자가 자동을 원했다.
- **"식사·집회 다시 넣기" 버튼과 일정표 안내 줄:** 처음 구현에 있었다(`POST …/schedule/slot-items`, "식사·집회 N개가 자동으로 들어왔어요", 설정에서 빠진 항목 표시 `slotRemoved`). 화면 최소화 기준(`AGENTS.md` "기능을 만들기 전에")으로 2026-11-26에 뺐다(조율 세션 전달). 안내 줄은 바로 위 "공개하지 않은 변경 N건"과 겹치고, 다시 넣기는 쓸 일이 드물며 "+ 일정 추가"의 칸 연결로 같은 일을 한다.
- **읽을 때 빠진 칸을 채우기:** 읽기가 쓰기를 하면 권한·잠금·버전이 꼬인다. 저장 훅과 한 번의 마이그레이션으로 나눴다.
- **칸 항목을 지우지 못하게 하고 숨김만:** 숨김 상태가 새로 생기고 공개본·참가자 화면이 그 상태를 알아야 한다.
- **식수 현황이 신청서 설정에 시각을 따로 두기:** 시각의 출처가 둘이 되어 다시 어긋난다.

### Reason

같은 식사 시각을 두 곳에서 관리하면 어긋난다. 신청서 설정이 이미 칸을 알고, 일정표 항목은 이미 `slotId`로 칸과 이어지며, 식수 현황은 이미 그 연결의 시각을 읽는다. 빠진 것은 "연결된 항목이 처음부터 있는 것"뿐이라, 저장 훅과 마이그레이션으로 채우고 운영자의 고침·지움을 존중하는 규칙만 더했다.

### Consequence

- 서버: `event/schedule/ScheduleSlotFill`(채움), `OperatorFormService.putSetup`이 저장 끝에 부르고 시작에 행사 행을 잠근다. `ScheduleService`가 지움·연결 끊기를 기억하고, 칸을 다시 가진 항목이 생기면 기억을 지운다. 항목 응답에 `autoFilled`를 더했다(더하기만). 기본 시각·분류는 `MealSlots.defaultStart`·`category`, `MealTally`가 같은 값을 쓴다.
- 마이그레이션 `V29__schedule_slot_items.sql`: `schedule_items.auto_filled`, `schedule_slot_dismissals`, 기존 행사 채움.
- 화면: 바꾸지 않았다(일정표·식수 현황 모두 main 그대로). mock만 설정 저장 → 칸 채움·지움 기억을 서버와 같게 했다.

### Evidence

사용자 요청 2026-11-25(식수 현황·일정표 캡처). 근거: DEC-070(칸), DEC-081(일정 항목 `slotId`), DEC-089 §5·결정 대기 3·6(일정표 작업본 시각), DEC-068(설정 잠금), 로드맵 C6. 검증: `ScheduleSlotFillHttpIT`, `MealCountHttpIT`.

---

## DEC-091 — 참가 현황은 화면 폭 전체의 스프레드시트다: 답 칸을 바로 고치고, 운영자 전용 열·운영 줄을 더하고, 수식·서식을 쓴다

> 2026-11-26 메모: 작업 중에는 DEC-090으로 불렀다. main의 DEC-090(식사·집회 자동 연동)과 번호가 겹쳐 병합 때 DEC-091로 바꿨다. 이슈 #507~#509와 그 커밋의 DEC-090은 이 결정을 가리킨다.

### Context

사용자(2026-11-26)는 참가 현황을 "엑셀처럼, 적어도 구글 스프레드시트 기능을 빼다 박아" 쓰고, 화면을 좁은 가운데 열이 아니라 전체 폭으로 쓰며, 새 열·행을 더하길 원했다. 시트 연동은 하지 않는다는 #251의 방향(SCENE 안에서 시트를 대신한다)을 잇는다. 상위 [#507](https://github.com/BeomhyunPark/SCENE/issues/507), 서버 [#508](https://github.com/BeomhyunPark/SCENE/issues/508), 화면 [#509](https://github.com/BeomhyunPark/SCENE/issues/509).

### Decision (사용자 결정 2026-11-26)

1. **열 추가는 운영자 전용 열이다.** 참가자에게 보이지 않고 운영자끼리 공유하며 서버에 저장한다. 신청서는 바뀌지 않는다.
2. **참가자 행은 신청·직접 추가로만 생기고, 운영자가 더하는 행은 그 아래 "운영 줄"이다.** 메모·합계·수식을 적는 곳이며 참가자로 세지 않는다(집계·체크인·식수에 들어가지 않는다).
3. **신청 답 칸은 표에서 바로 고친다.** 저장은 DEC-088 §2의 운영자 revision이다("수정됨"·처리자). 기간 답과 연락처 권한이 없는 운영자는 상세에서 고친다. Delete 키는 참가자 답을 지우지 않는다.
4. **이번 범위:** 편집 기본기(입력·붙여넣기·채우기 핸들·Ctrl+D·되돌리기/다시 실행·행/열 삭제), 틀 고정(열·행)·열 숨김·머리글 끌어 열 이동, 수식(A1 표기, 범위·열 전체, SUM·COUNTIF·IF·VLOOKUP 등 50여 함수), 서식(굵게·기울임·밑줄·취소선·글자색·채우기·정렬)과 열 단위 조건부 서식.
5. **저장 모양.** 행사마다 한 문서(`event_roster_sheets`, V30 — 작업 때 V29, main의 `V29__schedule_slot_items`로 하나 밀림). 참가자 행 키는 `p:<participantId>`(revision이 바뀌어도 그대로), 운영 줄은 `r:<id>`, 운영 열은 `c:<id>`. 변경은 연산 목록(`POST …/roster-sheet/ops`)으로 보내 행사 행 잠금 아래 합치므로 서로 다른 칸은 충돌하지 않고, 같은 칸은 나중 쓰기가 이긴다. 수식은 열 id·행 키로 저장해 참가자가 늘거나 열을 옮겨도 가리키는 칸이 그대로다. 열 문자는 보는 사람의 열 순서, 행 번호는 제출 순서 + 운영 줄로 고정이다(정렬·필터는 Sheets의 필터 보기처럼 그리는 순서만 바꾼다).
6. **권한.** 읽기는 참가 현황 표와 같다(EVENT_READ 또는 공간 OWNER/ADMIN). 쓰기는 운영 메모와 같은 PARTICIPANT_WRITE. ARCHIVED는 `EVENT_ARCHIVED`. 감사 기록은 version과 연산 수만 남긴다.

### 버린 안

- 열 추가 = 신청서 질문 추가: 참가자 화면이 바뀌고, 운영자 메모용 열이 신청서에 섞인다.
- 브라우저에만 저장하는 열: 다른 운영자와 공유되지 않는다.
- 행 추가 = 참가자 추가: 이미 "참가자 추가"가 있고, 합계·메모 줄이 참가자로 세어진다.
- 문서 전체를 version으로 저장: 두 운영자가 다른 칸을 동시에 고쳐도 충돌한다.

### Follow-up

- 셀 병합, 차트, 여러 시트(탭), 숫자 표시 형식(통화·날짜), 행 숨김, 데이터 유효성(운영 열의 드롭다운)은 아직 없다. 필요하면 별도 이슈로 나눈다.
- 실시간 동시 편집 표시(다른 운영자 커서)는 없다. 다른 운영자의 칸은 20초마다 다시 읽는다.
- 저장된 프로토타입(mock) 클릭 캡처와 main 병합 뒤 로컬 실제 API 클릭 캡처는 `docs/test_results/509-roster-sheet/`에 있다. 운영 서버 확인은 남았다.

### Evidence

사용자 대화 2026-11-26(열 = 운영자 전용, 행 = 참가자 아래 운영 줄, 답 칸 바로 고침, 편집 기본기·틀 고정·수식·서식 모두). 서버 `event/rostersheet/*`, `RosterSheetHttpIT`. 화면 `applicantTable/SheetGrid.tsx`·`formula.ts`·`sheet.ts`·`useRosterSheet.ts`·`answerEdit.ts`, 테스트 `formula.test.ts`·`sheet.test.ts`·`SheetEditing.test.tsx`.

### Follow-up (2026-11-26)

main 병합 뒤 캡처와 화면 요소 목록을 본 사용자 결정(조율 세션 전달, 그대로):

> "1. 처음 제출한 순서로 고정.
> 2. 아래쪽 도움말은 그래 일단 빼고, 왼쪽가운데오른쪽 버튼 유지. 행마다 있는 상세 수정버튼 빼고, 그래 상단 정렬 필터 버튼 빼고 겹치는건 다 빼 ㅋㅋ 그래
> 3. 같은말로 맞춰줘"

1. **행 순서는 처음 제출한 순서다.** 답을 고치면(A4·A12) 새 revision의 `submittedAt`이 고친 시각이라 그 사람이 맨 아래로 가고 뒤 사람들의 행 번호가 당겨졌다(§5와 어긋남). 표와 CSV가 함께 쓰는 순서를 그 참가자의 revision 1 제출 시각으로 바꿨다. 취소·되돌리기·재신청도 같은 참가자라 자리가 그대로이고, 직접 추가한 사람은 추가한 시각 자리다. `submittedAt`의 뜻과 응답 모양은 그대로이고 마이그레이션은 없다.
2. **겹치는 것은 스프레드시트 쪽만 남긴다.** 뺀 것: 시트 아래 "도움말", 행마다 "상세"·"수정"(작업 열)과 그 버튼이 없다는 안내 문장, 상단 "정렬"·"필터" 버튼과 정렬 패널, "+ 열 보기"와 열 보기 패널(열 목록·순서 화살표·기본 열로·보기 저장). 남은 길: 칸 메뉴의 "신청 상세 보기"·"운영 정보 수정 (E)", 이름 링크(휴대폰에서 누르면 상세), 열 메뉴의 정렬·필터·열 숨기기에 더한 "정렬 해제"·"필터 해제"·"숨긴 열 보이기 (N)", 필터가 걸린 머리글의 깔때기 표시(정렬은 기존 ▲▼), 필터 패널의 "닫기", 휴대폰에서 보이는 머리글 ▾. 왼쪽·가운데·오른쪽 맞춤은 사용자 말대로 둔다.
3. **상태 말은 현장 운영과 같다.** 칩·"현재 상태" 열·합계 줄·세기·운영 정보 서랍이 도착 / 미도착 / 도착 예정을 쓴다. 표의 행은 현장 운영 명단 항목과 같은 서버 값 `arrival`(`ArrivalRoster`)을 더해 받고, 화면은 현장 운영과 같은 `fieldState.arrivalState`·`FIELD_STATE_LABELS`로 말을 정한다. 도착 예정 칩은 현장 운영처럼 그런 사람이 있을 때만 보인다. CSV에는 상태 열이 없다.

**남은 겹침 정리(사용자 승인 2026-11-26, "추천대로 정리하고 병합해").** 툴바는 늘 보이므로 툴바 쪽을 남기고 같은 일을 하는 메뉴 항목을 뺀다.

| 겹침 | 처리 |
|---|---|
| 조건부 서식: 툴바 / 열 메뉴 | 툴바만 |
| 서식 지우기: 툴바 / 칸 메뉴 | 툴바만 |
| 틀 고정: 툴바 / 열 메뉴 "X열까지 고정"·칸 메뉴 "N행까지 고정" | 툴바만 |
| 행 추가: 툴바 "+ 행" / 칸 메뉴 "맨 아래에 운영 줄 추가" / 시트 아래 "N개 행 추가" | 툴바 "+ 행"만(한 줄씩). 위/아래 행 삽입·행 삭제는 유지 |
| 열 추가: 툴바 "+ 열" / 열 메뉴 왼쪽·오른쪽 삽입 | 둘 다 유지 |
| 걸린 필터: 조건 알약·"조건 모두 지우기" / 머리글 표시·"필터 해제" | 둘 다 유지 |
| 상세로 가는 길(이름 링크·칸 메뉴·두 번 누르기·Enter) | 그대로 |
| 필터 패널 안내 문장, 머리글 정렬 툴팁 | 뺌. 머리글 이름은 "성별 열, 정렬 안 됨"처럼 짧은 상태만 |

보기 저장은 "+ 열 보기" 패널과 함께 빠졌고 되살리지 않았다(사용자 확인 2026-11-26, 필요하면 다시 요청). 브라우저에 저장돼 있던 값은 지우지 않았다.

버린 안: 행 순서를 화면에서만 다시 맞추기(CSV와 달라진다), 숨긴 열 보이기를 위 버튼으로 남기기(열 메뉴와 겹친다), "도착 예정"을 빼고 두 말만 맞추기(현장 운영과 칩 수가 달라진다).

근거: 사용자 결정 2026-11-26. 서버 `ApplicationQueryMapper.findSubmitted`·`ApplicationTableService`, 화면 `ApplicantTable.tsx`·`SheetGrid.tsx`·`fieldState.ts`·`model.ts`. 테스트 `OperatorApplicationEditHttpIT.tableAndCsvKeepEachPersonWhereTheyFirstApplied`, `MealCountHttpIT`(표의 `arrival`), `ApplicantTable.test.tsx`·`EventParticipation.test.tsx`·`OperationDrawer.test.tsx`·`model.test.ts`.

## DEC-092 — 운영자는 만든 행사의 기간·장소를 행사 설정에서 고치고, 신청이 없을 때만 기간을 바꾸며, 신청서 설정·자동 질문·일정표 칸이 같은 저장에서 따라온다

**Date:** 2026-12-03

**Status:** CONFIRMED (로드맵 A15(P2) 사용자 진행 요청 2026-12-03, 아래 "결정할 것" 3건은 사용자가 2026-12-03 추천안으로 결정). 신청이 들어온 뒤의 기간 변경은 만들지 않고 서버가 막는다. 이슈 [#252](https://github.com/BeomhyunPark/SCENE/issues/252)(상위 #378).

### Context

`PATCH /operator/events/{eventId}`는 이름만 받아서, 행사 기간·장소는 만들 때만 정할 수 있었다. 1월 수련회는 날짜가 확정되지 않은 채 행사를 먼저 만들었고, 날짜가 2027년 2월 말쯤으로 바뀌었다. 신청서 설정 카드(DEC-070)는 기간으로 일차별 식사·집회 표, 숙박 N박, 도착·출발 날짜 범위, 보기 묶음 이름(날짜)을 만들고, 일정표(DEC-081)는 항목을 일차로 저장해 날짜를 행사 시작일에서 계산하며, 식사·집회 칸은 일정표에 저절로 들어간다(DEC-090). 기간을 고칠 수 없어서 날짜 없는 행사는 설정 카드를 쓸 수 없었고, 화면은 "날짜를 넣어 행사를 새로 만들라"고 안내했다.

기간에 기대는 곳을 소스에서 찾았다.

| 곳 | 기간을 읽는 방법 | 기간이 바뀌면 |
|---|---|---|
| 신청서 설정·자동 질문 | 설정을 저장할 때의 기간(`setup.generatedFor`) | 같은 저장에서 새 기간으로 다시 만든다(아래 3) |
| 식사·집회 칸(`opt_d{일차}_…`) | 일차 번호 | 번호는 그대로. 줄어든 기간의 칸은 없어진다 |
| 일정표 작업본·공개본 | 항목은 일차, 날짜는 행사 시작일 + 일차 | 날짜만 옮겨 간다 |
| 식수 현황·조 편성판·도착 명단 | 설정의 칸과 일정표 시각 | 설정·일정표를 따른다 |
| 참석 구간·도착·출발 답 | **받은 답에 실제 날짜가 있다**(`ARRIVAL_AT` `dateTime`, 직접 만든 날짜 질문) | 어긋난다 → 신청이 있으면 막는다 |
| 참가자 홈·일정 | 행사 기간 | 홈·일정 피드 버전을 올린다 |
| 준비 업무 달력 | 업무 날짜는 따로, 행사 기간은 표시만 | 표시만 바뀐다 |

### Decision

1. **행사 설정에서 기간·장소를 고친다.** `PATCH /operator/events/{eventId}`가 `name`·`startDate`·`endDate`·`place` 중 하나 이상을 받고, 보내지 않은 값은 그대로다. 권한·version·audit는 이름 수정과 같다: 유효한 `EVENT_UPDATE`(기본 OWNER·MANAGER), version 없음, audit 없음, 행사 상태로 막지 않음. `eventType`·`lifecycleStatus`는 여전히 `400`이다.
2. **기간은 시작일·종료일을 같이 보내고 지우지 않는다.** 둘 다 `YYYY-MM-DD`이고 종료일이 시작일보다 앞이면 `400 endDate`다. 하나만 보내거나 `null`이면 그 키가 `400`이다. 장소는 `null`이나 빈 글이면 지운다(200자).
3. **신청이 없으면 기간이 바뀐 그 저장에서 설정 카드가 따라온다.** 행사 행을 잠그고 기간을 저장한 뒤, 신청서에 설정이 있으면 저장된 선택을 그대로 두고 일차 표만 새 일수에 맞춰 설정 저장(DEC-070 §2)을 한 번 더 한다. 자동 질문의 날짜 문구·범위, 숙박 N박, 집회 차량 회차가 새 기간으로 바뀌고(운영자가 고친 문구는 유지), 일정표에는 DEC-090대로 새 칸 항목이 생기고 없어진 칸의 손대지 않은 자동 항목이 빠진다. 새 기간에서 도착·출발 칸이나 칸 고르기가 보기 50개를 넘으면 부분 참석을 날짜 고르기로 바꿔 저장하고, 그래도 넘으면(부분 참석 50일 초과 등) 기간을 저장하지 않는다(`400 endDate`, #1336).
4. **일차 표 맞추기:** 첫날은 첫날, 마지막 날은 마지막 날이다(도착하는 날·떠나는 날). 가운데 날은 자리를 지키고, 새로 생긴 가운데 날은 마지막 가운데 날을 따른다(없으면 세 끼와 집회). 하루짜리로 줄거나 하루짜리에서 늘면 추천 표에서 시작한다. 일수가 같으면(날짜만 옮기면) 표가 그대로다. 화면의 설정 카드도 같은 규칙이다.
5. **신청이 들어온 뒤에는 기간을 바꾸지 못한다.** 기준은 DEC-068 잠금과 같다(그 신청서에 `SUBMITTED`·`WITHDRAWN` 신청이 있음). 다른 기간이면 `409 EVENT_PERIOD_LOCKED`이고 아무것도 저장하지 않는다. 같은 기간을 다시 보내거나 장소·이름만 바꾸는 것은 된다. 받은 도착·출발 답과 직접 만든 날짜 질문의 답에 실제 날짜가 있어, 기간만 옮기면 답이 기간 밖이 되거나 다른 날을 가리킨다.
6. **조·숙소는 기간과 상관이 없다.** 신청이 없으면 배정된 사람도 없다. 일정표의 운영자 항목이 새 마지막 날 뒤에 남으면 이미 있는 "기간 밖" 표시와 공개 거부(`ITEMS_OUT_OF_PERIOD`)가 맡는다. 자동으로 지우거나 옮기지 않는다.
7. **참가자 쪽은 홈과 (기간이 바뀌면) 일정 피드 버전이 오른다.** 공개된 일정은 다시 공개하지 않아도 새 날짜로 보인다.
8. **화면:** 행사 설정 맨 위 "행사 정보"에 시작일·종료일·장소 칸과 "저장" 하나. 잠긴 기간은 저장할 때 "신청이 들어와서 기간을 바꿀 수 없어요."를 보인다. 설정 카드의 "날짜를 넣어 행사를 새로 만들라"는 안내는 "행사 설정에서 날짜를 넣으라"로 바꾼다. 마이그레이션은 없다.

### 결정 (사용자 2026-12-03, 추천안)

| # | 질문 | 선택지 | 결정 | 영향 |
| --- | --- | --- | --- | --- |
| 1 | 신청이 들어온 뒤 기간을 바꿔야 하면 | 막는다 / 날짜만 옮기기(일수가 같을 때 받은 도착·출발 답도 같은 날 수만큼 옮김) / 아무 때나 바꾸고 답은 그대로 | 막는다 | 1월 수련회는 12/15 신청 전에 날짜를 정해야 한다. 열어야 하면 "일수 같고 날짜만 옮기기"가 답을 어긋나지 않게 옮길 수 있는 범위다 |
| 2 | 보관(ARCHIVED)·종료된 행사의 기간·장소 수정 | 이름처럼 허용 / 막기 | 이름처럼 허용 | 보관된 행사의 기록이 바뀐다. 막으려면 이름까지 같이 정한다 |
| 3 | 기간 수정과 첫 신청이 동시에 오면 | 지금처럼(신청서 설정 저장의 잠금과 같은 수준) / 신청 제출도 행사 행을 잠근다 | 지금처럼 | 같은 순간의 경합에서 신청 하나가 옛 기간 답으로 남을 수 있다. 공개 신청 경로를 바꾸는 일이라 이번에 하지 않았다 |

### Alternatives

- **설정 카드의 "다시 저장해 주세요" 안내만 두기(이슈 원안):** 운영자가 같은 것을 두 번 정하고, 다시 저장하기 전에는 질문·식수·일정표가 옛 기간을 쓴다.
- **일차 표를 자리대로 자르고 붙이기(지금 화면 규칙):** 3일 → 2일이면 둘째 날이 세 끼 표로 남아 떠나는 날이 어긋난다.
- **신청 후 기간 변경을 경고 후 허용:** 받은 도착·출발 답이 기간 밖이 된다.
- **일정표 항목을 날짜로 옮기기:** 일정표는 일차가 저장 기준이라(DEC-081) 날짜만 옮기면 항목이 따라온다.

### Consequence

서버 `OperatorEventCommandService.patch`, `OperatorFormService.followPeriod`, `FormSetup.fitSchedule`, `ErrorCode.EVENT_PERIOD_LOCKED`, `EventMapper.updateDetails`. 계약은 [backend/docs/api.md](../../backend/docs/api.md) "행사". 화면 `EventSettings`(행사 정보), `SetupCard`의 일차 표 맞추기. 테스트 `EventPeriodPatchHttpIT`, `EventCommandHttpIT`, `FormSetupFitTest`, `EventSettings.test.tsx`.

### Follow-up (2026-12-10): 날짜 없는 행사는 신청을 열 수 없고, 처음 넣는 기간은 신청이 있어도 저장된다 (#907)

2026-12-09 모순 점검에서 찾은 문제다. 신청이 한 건이라도 들어오면 기간이 잠기는데(§5), 날짜 없이 신청을 받은 행사는 그 뒤 날짜를 넣을 수 없어 일정표(`EVENT_PERIOD_REQUIRED`)와 신청서 설정 카드를 영영 못 쓴다. 사용자가 추천안 (c)+(a)로 정했다(이슈 댓글 2026-12-10). (b) 일수가 같은 날짜 이동은 범위 밖이고, 실제로 날짜가 밀릴 때 따로 정한다. → (b)는 아래 #916 Follow-up에서 정했다.

- **(c) 신청 열기는 날짜가 둘 다 있어야 한다.** 날짜가 하나라도 없으면 신청 열기와 열림 예약(기간 저장)은 `409 CONFLICT`·`reason: EVENT_PERIOD_REQUIRED`다. 화면은 "신청 열기"를 막고 "행사 날짜를 먼저 정해 주세요"와 행사 설정 링크를 한 줄로 보이며 신청 기간 카드는 날짜가 생길 때까지 감춘다. 행사를 시작하는 확인 창에는 "신청이 들어오면 행사 기간을 바꿀 수 없어요."를 한 줄 더한다. 행사 시작(`activate`) 자체는 막지 않는다(신청서 없는 행사도 시작한다). 화면이 날짜 없이는 시작 확인 창까지 가지 않는다.
- **(a) 처음 넣는 기간은 신청이 있어도 저장한다.** 조건은 행사의 시작일·종료일이 **둘 다 비어 있고 신청서에 설정(setup)이 없을 때**다. 날짜가 하나만 있는 행사(만들 때 한쪽만 넣을 수 있다)는 그 날짜가 신청의 기준이었을 수 있어 잠긴 채로 둔다. 설정은 기간이 있어야 저장되고 기간은 지울 수 없으므로 "날짜 없음 + 설정 있음"은 정상 경로로는 생기지 않지만, 방어로 잠긴 채로 둔다. 날짜 기반 답(도착·출발 `ARRIVAL_AT`)은 설정이 만드는 질문이라 이 조건에서는 없다. 직접 만든 날짜 질문의 답은 기간과 묶여 있지 않아 옮길 것이 없다. 저장 뒤에는 기존 기간 변경 경로가 그대로 돌아 일정표 날짜와 참가자 일정·홈 피드 버전이 따라오고(설정이 없어 신청서 쪽 재생성은 할 일이 없다), 그다음부터는 §5대로 잠긴다.
- **이미 날짜 없이 신청을 받는 행사는 닫지 않는다.** 열려 있는 신청서는 닫는 시각 저장·수정 받기·닫기가 그대로 되고, 닫은 뒤 다시 열 때부터 날짜가 필요하다. 이런 행사는 (a)로 날짜를 넣는다.
- 오류 코드는 일정표가 쓰는 `EVENT_PERIOD_REQUIRED`를 재사용했다(새 코드 없음). 계약은 [backend/docs/api.md](../../backend/docs/api.md) "행사"·"신청서". 서버 `OperatorEventCommandService.requirePeriodOpen`, `OperatorFormService.requirePeriodToOpen`, 화면 `EventRegistrationSetup`, 테스트 `ApplicationsNeedPeriodHttpIT`, `EventPeriodPatchHttpIT`, `EventInfoForm.test.tsx`.

### Follow-up (2026-12-10): 신청 열기와 행사 운영 시작 분리 (#917, DEC-111)

`ACTIVE` 행사의 시작일을 오늘 뒤로 옮기면 같은 저장에서 `DRAFT`로 돌아가고, 그 행사의 체크인은 모두 취소된다(명시적 확인 필요, DEC-111 §7).

### Follow-up (2026-12-10): 신청이 들어온 뒤에도 일수가 같으면 행사 날짜를 통째로 옮긴다 (#916)

**Status:** 사용자 요청(2026-12-10, [#916](https://github.com/BeomhyunPark/SCENE/issues/916), #907의 (b)). 위 결정 표 1에서 "열어야 하면 답"으로 적어 둔 "일수 같고 날짜만 옮기기"를 연다. §5(신청 뒤 기간 잠금)는 일수가 달라지는 변경과 `PATCH`에 그대로 남는다. 아래 "판단" 표는 PR 검토에서 사용자가 확인한다.

**누가 언제:** 행사 정보를 고칠 수 있는 운영자(유효한 `EVENT_UPDATE`, 기본 OWNER·MANAGER)가 신청을 받던 중 행사가 통째로 밀리거나 당겨졌을 때, 행사 설정의 행사 정보에서 새 시작일을 고른다.

#### 날짜를 가진 곳 전수 조사 (2026-12-10, V1~V45 마이그레이션과 매퍼·서비스)

| 곳 | 저장 방식 | 날짜를 옮기면 |
|---|---|---|
| 행사 기간 `events.start_date`·`end_date` | 절대 날짜 | 새 시작일, 종료일은 같은 일수로 |
| 일정표 작업본 `schedule_items.day`, 공개본 `schedule_publications.snapshot`·`changes` | 일차 | 그대로. 날짜는 시작일 + 일차로 계산돼 저절로 옮겨 간다(DEC-081) |
| 일정표 식사·집회 칸 `schedule_items.slot_id`, `schedule_slot_dismissals.slot_id` | 일차(`opt_d{n}_…`) | 그대로 |
| 신청서 설정 일차 표 `forms.setup.schedule` | 일차 | 그대로 |
| 신청서 설정이 만든 기간 `forms.setup.generatedFor` | 절대 날짜 | 새 기간. 식수 현황·도착 명단·숙박 줄·참가자 일정의 날짜가 이것과 행사 기간을 읽는다 |
| 자동 질문 문구·보기 이름·묶음(`fields.label`, `config.options[].label`·`group`, 예: "1월 22일 (금) 저녁", "첫째 밤 (1월 22일 (금))") | 날짜가 든 글 | 새 날짜로 다시 만든다. 운영자가 고친 글은 그대로다(DEC-070 §2) |
| 도착·출발 시각 질문(`ARRIVAL_AT`·`DEPARTURE_AT`)의 범위 `fields.config.min`·`max` | 절대 날짜 | 새 기간 |
| 식사·집회·숙박 밤·도착/출발 칸·집회 차량 답(`answers.value`의 `opt_d{n}…`, `opt_n{n}`) | 일차·번호 | 그대로 |
| 도착·출발 시각 답(`ARRIVAL_AT`·`DEPARTURE_AT`의 `answers.value.dateTime`) | 절대 날짜 | **현재 답만** 같은 일수만큼 옮긴다. 시각(시·분)은 그대로 |
| 지난 판 답(`SUPERSEDED` 신청의 `answers`)과 수정 이력 `applications.changes` | 절대 날짜 | 그대로. 그때 받은 기록이다 |
| 운영자가 직접 만든 날짜·기간 질문의 답과 범위 | 절대 날짜 | 그대로. 뜻(생일, 다른 일정 등)을 서버가 알 수 없다 |
| 신청 기간 `forms.opens_at`·`closes_at`(DEC-095) | 절대 시각 | 그대로. 신청을 받는 때는 행사 날짜와 따로 정한다 |
| 종료일 다음 날의 신청·수정 닫힘(DEC-109), 참가자 세션 끝(종료일 + 8일, DEC-078 §3), 체크인 창(#901) | 종료일에서 그때그때 계산 | 저절로 새 종료일을 따른다 |
| 숙소 배정 근거 `room_assignments.basis`(밤 번호·칸 id), 조·숙소 공개본 | 번호 | 그대로 |
| 준비 업무 `tasks.start_date`·`due_date`·시각 | 절대 날짜 | 그대로. 행사 기간과 따로 정한 날이다(DEC-092 표) |
| 명단 시트 `event_roster_sheets.doc` | 운영자가 쓴 글 | 그대로 |
| 체크인 `checkins`·`checkin_logs` | 일어난 시각 | 지금 체크인된 것을 모두 취소한다(아래 2-1). 지운 것은 없다 |
| 공지·알림·감사·기록·세션·초대 등의 시각 | 일어난 때 | 그대로 |

#### Decision

1. **별도 명령 하나.** `POST /operator/events/{eventId}/shift-dates`에 새 시작일만 보낸다(`{"startDate": "2027-02-26"}`). 종료일은 서버가 같은 일수로 정한다. 행사 상태 동작(`activate`·`end`)처럼 무엇이 함께 바뀌는지가 분명한 동사 명령으로 두고, `PATCH`의 계약(다른 기간은 신청이 있으면 `409 EVENT_PERIOD_LOCKED`)은 바꾸지 않는다. 신청이 없어도 쓸 수 있고, 그때는 옮길 답이 없을 뿐 결과가 같다.
2. **막는 때.** 모두 아무것도 저장하지 않는다.
   - 행사가 `ENDED`·`ARCHIVED`: `409 EVENT_ENDED`·`EVENT_ARCHIVED`(#802 쓰기 잠금과 같다). `DRAFT`·`ACTIVE`에서만 옮긴다.
   - 지금 시작일이나 종료일이 없음: `409 EVENT_PERIOD_LOCKED`, `reason: "NO_PERIOD"`. 처음 날짜를 넣는 것은 `PATCH`가 맡는다(#907).
   - 함께 보낸 `endDate`가 같은 일수가 아님: `409 EVENT_PERIOD_LOCKED`, `reason: "DAYS_CHANGED"`.
   - 같은 시작일: `200`이고 아무것도 바뀌지 않는다(알림·기록 없음).
2-1. **체크인은 막지 않고 초기화한다(사용자 결정 2026-12-10, 조정 세션 전달).** 날짜가 옮겨지면 그 전의 도착 확인은 무효다. 지금 `CHECKED_IN`인 사람이 한 명이라도 있으면 요청에 `"confirmCheckInReset": true`가 있어야 하고, 없으면 `409 CONFIRMATION_REQUIRED`와 `checkedInCount`다(조·숙소 공개의 `confirmUnassigned` 관례). 확인이 있으면 같은 트랜잭션에서 모두 취소한다. 취소는 데스크 취소와 같은 방식(DEC-071 §4)이다: `checkins`가 `CANCELLED`(사유 "행사 날짜 변경"), `checkin_logs` `CANCELLED` 행(서버 키 `reset:<uuid>`), 감사 `CHECKIN_CANCELLED`. 이미 취소된 것은 세지 않는다. 로직은 `CheckInReset.cancelAll`(`app.scene.event.checkin`) 한 곳에 두어 시작일을 미루는 상태 전이(DEC-111, #919)가 다시 쓴다. #916은 상태 전이를 만들지 않는다. 한 사람의 취소 행 쓰기는 #915의 `WithdrawnCheckIns.cancel`(사유·키 접두어를 받는 오버로드)을 그대로 쓴다.
3. **한 트랜잭션에서 모두 옮기거나 하나도 옮기지 않는다.** 행사 행 → 신청서 행 순서로 잠근다(`FOR UPDATE`). 운영자 신청 수정·직접 추가·취소, 체크인, 설정 저장은 이미 행사 행을 잠근다. 참가자 쪽 신청·재신청·수정은 질문을 읽기 전에 신청서 행을 공유 잠금(`FOR SHARE`)으로 잡아, 이동이 끝난 뒤 새 범위로 검사받거나 이동보다 먼저 끝나 함께 옮겨진다. 참가자끼리는 서로 기다리지 않는다(위 결정 표 3의 "같은 순간 신청 하나가 옛 기간 답으로 남는" 경합을 이 명령에서는 닫는다).
4. **옮기는 순서.** 행사 기간을 저장하고, 신청서 설정이 있으면 일차 표를 그대로 둔 채 설정 저장을 한 번 더 한다(§3과 같은 길, 잠긴 신청서여도 일수가 같아 질문 유형·조건·보기 id가 바뀌지 않는다). 그다음 현재 신청(`SUBMITTED`·`WITHDRAWN`)의 도착·출발 시각 답을 옮긴다. 취소된 신청도 다시 신청하면 그 답이 돌아오므로 현재 답으로 본다.
5. **알림.** 기존 `SCHEDULE_CHANGED`(일정 화면으로 감, 웹 푸시 대상)를 다시 쓴다. 제목 "행사 날짜가 바뀌었어요", 본문 "2월 26일 (금) ~ 2월 28일 (일)". 받는 사람은 `SUBMITTED` 신청이 있는 참가자 전부(공지 대상 "전체"와 같다). 참가자 피드 `home`·`schedule`이 오른다. 공개된 일정은 다시 공개하지 않아도 새 날짜로 보인다(§7).
6. **이력.** 감사 기록 `EVENT_DATES_SHIFTED`에 옮긴 사람·시각(행의 열), 전후 기간, 일수 차이, 옮긴 답 수, 알림 수를 남긴다. 행사 "기록"(DEC-094)에 한 줄 "행사 날짜 이동 · 1/22~1/24 → 2/26~2/28"이 "공개" 묶음으로 보인다. 참가자 답에는 새 판을 만들지 않는다(참가자가 고친 것이 아니고, 판이 늘면 "신청 수정" 알림·기록이 사람 수만큼 생긴다).
7. **화면.** 신청서가 잠긴(신청이 들어온) 행사의 행사 정보에서 기간 칸은 시작일 하나와 "날짜 옮기기" 버튼이다. 시작일을 고르면 종료일이 같은 일수로 따라 보인다. 버튼은 확인 창을 열고, 창에는 "1월 22일 (금) ~ 1월 24일 (일) → 2월 26일 (금) ~ 2월 28일 (일)"과 "일정·신청 답이 함께 옮겨지고 참가자에게 알림이 가요." 한 줄, 체크인된 사람이 있으면 "체크인 N명이 취소돼요." 한 줄, "옮기기"·"취소"다. 장소는 지금처럼 "저장"으로 따로 저장한다. 신청이 없는 행사는 지금 화면 그대로다.

#### 판단 (가장 작고 안전한 쪽, PR에서 확인)

| # | 질문 | 고른 것 | 다른 선택지 | 영향 |
|---|---|---|---|---|
| 1 | 신청 기간(여는·닫는 시각)도 옮기나 | 그대로 | 같은 일수만큼 옮김 | 여는 시각이 지난 신청을 옮기면 다시 "예약"이 되어 받던 신청이 멈출 수 있다. 종료일 기준 닫힘은 저절로 따라간다. 필요하면 운영자가 신청 설정에서 고친다 |
| 2 | 지난 판 답과 수정 이력 | 그대로, 이동은 기록 한 줄 | 모두 옮김 | 참가자 상세의 지난 판은 옛 날짜로 보인다(그때 받은 답) |
| 3 | 직접 만든 날짜 질문 | 그대로 | 범위 안이면 옮김 | 행사 일정과 관련된 직접 질문이면 운영자가 범위를 고쳐야 한다 |
| 4 | 알림 종류 | `SCHEDULE_CHANGED` 재사용 | 새 종류 `EVENT_DATES_CHANGED` | 새 종류는 화면 이동·푸시 목록·DB 값이 함께 늘어난다 |
| 5 | 체크인 기록이 있을 때 | ~~막음~~ → 확인 후 모두 취소(사용자 결정 2026-12-10) | 막음 | 이미 도착한 사람은 새 날짜에 다시 체크인한다. 이력은 남는다 |

#### Consequence

서버 `EventDateShiftService`(새), `CheckInReset`(새), `OperatorFormService.followShift`, `FormRepository.lockForUpdate`·`lockForShare`, `PublicApplicationService.submit`·`ParticipantApplicationService.edit`의 공유 잠금, `EventDateShiftMapper.shiftArrivalAnswers`, `AuditActions.EVENT_DATES_SHIFTED`, 기록 `HistoryQueryMapper`. 계약 [backend/docs/api.md](../../backend/docs/api.md) "`POST …/shift-dates`". 화면 `EventInfoForm`(날짜 옮기기·확인 창), `eventHistory.ts`. 테스트 `EventDateShiftHttpIT`, `EventSettings.test.tsx`.

## DEC-093 — 참가자 화면은 홈 화면에 추가할 수 있고, 서버에 닿지 않으면 이 휴대폰이 마지막으로 받은 홈·일정·공지·도착 QR을 보인다

**Date:** 2026-12-03

**Status:** CONFIRMED (로드맵 B6, [#549](https://github.com/BeomhyunPark/SCENE/issues/549), 상위 #379). 세부와 아래 결정 대기 4건은 추천안대로 사용자가 정했다(2026-12-03, PR #558 "추천대로 정하고 병합해")

### Context

수련회장에서 와이파이·LTE가 자주 끊긴다. 참가자는 그때 휴대폰에서 일정·공지·도착 QR을 다시 연다. 지금은 `/participant/me`가 실패하면 "불러오지 못했어요"만 보인다. 집 서버가 멈추면(로드맵 위험 표 "집 전기·인터넷이 끊긴다") Cloudflare가 5xx를 돌려줘 화면 자체가 열리지 않는다. DEC-071은 QR을 서명한 고정 값으로 정하며 "한 번 받은 QR을 오프라인으로 보여 줄 수 있다"를 근거로 들었다. DEC-080은 B6를 범위 밖 후속으로 남겼다. 병합이 곧 운영 배포이고 스테이징이 없다(home-server.md §10).

### Decision

1. **참가자 화면만.** 매니페스트·서비스 워커는 `/participate/` 주소에서만 붙는다. 서비스 워커 범위도 `/participate/`라 운영자 화면은 오프라인으로 열리지 않고, 운영자 데이터는 기기에 남지 않는다.
2. **서비스 워커는 앱 셸만 갖는다.** `index.html`과 빌드한 JS·CSS·아이콘이다. API 응답은 서비스 워커가 저장하지 않는다(`/api/`는 그대로 서버로 간다).
3. **저장하는 것은 참가자 본인에게 이미 보인 것만:** 마지막으로 받은 `home`, 일정(`schedule`), 공지 목록과 열어 본 공지 본문(최근 20개), 도착 QR(`check-in`), 그리고 `me`(이름·참가자 id). 내 조·숙소·알림함·내 정보(신청 답)는 저장하지 않는다(조장 화면의 조원 정보가 섞이고, 신청 답은 개인정보가 많다). 저장은 브라우저 `localStorage` 한 칸이고, 한 휴대폰에 한 사람·한 행사만 둔다.
4. **언제 보이나.** `/participant/me`가 네트워크 실패(응답 없음)나 5xx일 때만 저장본으로 화면을 그린다. `401`(세션 끝)이면 저장본을 쓰지 않는다. 서버가 세션의 판정자라는 점은 그대로다: 저장본은 세션을 열지 않고, 마지막 화면을 다시 그릴 뿐이다.
5. **문구는 한 줄.** 기존 상태 줄을 그대로 쓴다: "연결이 끊겼어요 · 마지막 갱신 HH:mm"(브라우저가 오프라인이라 할 때) 또는 "새 소식을 확인하지 못했어요 · 마지막 갱신 HH:mm". 마지막 갱신은 이 휴대폰이 서버 응답을 마지막으로 받은 시각이다. 오늘이 아니면 "M/D HH:mm"이다.
6. **지우는 때.** 로그아웃(서버에 닿지 않아 로그아웃이 실패해도 저장본은 지운다), 카드나 `updates`가 `401`·`403 PARTICIPANT_PIN_CHANGE_REQUIRED`(세션 끝·번호 초기화), 이 휴대폰에서 누가 새로 들어오기, 저장본과 다른 참가자의 `me`가 온 때, 그리고 행사 끝 날짜+8일 0시(Asia/Seoul, DEC-078 §3 세션 끝과 같은 때)가 지난 저장본을 열려 할 때.
7. **다시 연결되면** 상태 줄이 사라지고, 저장본으로 그린 화면은 `me`를 포함해 참가자 읽기를 한 번 모두 다시 읽는다.
8. **배포 뒤 낡은 화면이 남지 않게.** 페이지는 네트워크 우선이다: 서버에 닿으면 늘 새 `index.html`을 받고, 저장된 셸은 네트워크 실패나 5xx일 때만 쓴다. 빌드마다 `sw.js`의 버전(파일 목록과 `index.html`의 해시)이 바뀌어 새 워커가 설치되자마자 넘겨받고(`skipWaiting`·`clients.claim`) 옛 셸 캐시를 지운다. `sw.js`는 nginx가 `Cache-Control: no-store`로 보내 브라우저와 Cloudflare가 저장하지 않고, 등록도 `updateViaCache: "none"`이다.
9. **홈 화면 아이콘의 시작 주소는 `/participate/`다.** 매니페스트는 모든 행사에 하나라, 시작 주소가 이 휴대폰이 마지막으로 연 행사로 보낸다. 마지막 행사 id는 개인정보가 아니라 로그아웃해도 남긴다(다시 열면 그 행사의 들어오기 화면). 연 행사가 없으면 "행사 주소로 들어와 주세요" 한 줄이다.
10. **홈 화면 추가 안내 문구는 화면에 넣지 않는다.** 브라우저 메뉴의 "홈 화면에 추가"로 한다. 운영진이 공지로 안내할 수 있다.
11. **개발 서버에서는 등록하지 않는다.** MSW 목업 워커(범위 `/`)가 `/participate/` 요청을 잃지 않게, 개발 서버는 남아 있던 참가자 워커를 지우기만 한다.
12. **서버·DB 변경과 새 의존성은 없다.**

### 결정 대기 → 정함 (2026-12-03, 추천안 채택)

| # | 질문 | 선택지 | 정함(추천안) | 영향 |
|---|---|---|---|---|
| 1 | 저장본을 얼마나 두나 | 세션과 같게(끝 날짜+8일) / 행사 끝 날짜까지 / 7일 / 로그아웃까지 | 세션과 같게 | 상수 하나(`KEEP_DAYS_AFTER_END`)로 바꾼다 |
| 2 | 홈 화면 추가 안내를 화면에 보이나 | 안 보임 / 내 정보 탭에 한 줄 / 첫 방문에 한 번 | 안 보임(문구 최소) | 보이려면 iOS·안드로이드 문구가 달라 두 줄이 필요하다 |
| 3 | 내 조·숙소도 오프라인으로 보이나 | 안 함 / 내 조 카드만 / 둘 다 | 안 함(로드맵 B6 범위는 일정·공지·QR) | 끊긴 동안 내 조·숙소 카드는 "불러오지 못했어요"다 |
| 4 | 도착 QR을 기기에 저장해도 되나 | 저장 / 저장 안 함(QR만 오프라인에서 빠짐) | 저장. DEC-071이 오프라인 표시를 근거로 고정 서명 값을 골랐고, 로그아웃·다른 사람 들어오기에서 지운다 | 저장 안 함이면 현장 체크인은 운영진의 수동 검색(이름·끝 4자리)으로 한다 |

### Alternatives

- 서비스 워커가 API 응답도 저장(네트워크 우선 + 캐시): 로그아웃 때 워커 캐시를 따로 지워야 하고, 쿠키가 바뀌어도 같은 주소의 응답이 남아 다른 사람에게 보일 수 있다. 화면 쪽 저장본 한 칸이 지우는 때를 한곳에서 정한다.
- `vite-plugin-pwa`(Workbox): 기능은 많지만 의존성이 늘고, 필요한 것은 셸 캐시와 버전뿐이다. 빌드 때 파일 목록을 넣는 작은 Vite 플러그인(`vite.config.ts`)과 워커 한 파일(`frontend/pwa/participant-sw.js`)로 한다.
- IndexedDB: 비동기라 첫 화면 복원이 복잡하다. 저장본은 수십 KB라 `localStorage`로 충분하다.
- 캐시 우선 페이지(stale-while-revalidate): 배포 뒤 한 번은 옛 화면이 열린다. 스테이징이 없어 택하지 않았다.

### Consequences

- 되돌리기: 화면 코드를 되돌린 뒤에도 이미 설치된 워커는 남는다(네트워크 우선이라 온라인에서는 새 화면이 나온다). 완전히 지우려면 워커 원본을 `self.registration.unregister()`만 부르는 파일로 바꿔 한 번 배포한다([홈서버 운영](../devops/home-server.md) §6).
- 계약: [참가자 홈 계약](../architecture/participant-home-contract.md) §11, 보안 기준 [Security / Privacy](../architecture/security-privacy-v0.1.md) §3.
- 화면: `frontend/src/components/participant/offlineSnapshot.ts`·`ParticipantResume.tsx`, `frontend/src/pwa/participantPwa.ts`, `frontend/pwa/participant-sw.js`, `frontend/public/manifest.webmanifest`, `frontend/nginx.conf`.

---

## DEC-094 — 행사 안 "기록"은 이미 쌓이는 변경 기록을 시간순으로 합쳐 보여 주고, `AUDIT_LOG_READ`가 있는 운영자(OWNER·MANAGER 기본)만 본다

**Date:** 2026-12-03

> 2026-12-03 메모: 작업 중에는 DEC-092로 불렀다. main의 DEC-092(A15 행사 기간)·DEC-093(B6)과 번호가 겹쳐 병합 때 DEC-094로 바꿨다. #280·PR #568의 DEC-092는 이 결정을 가리킨다.

**Status:** CONFIRMED (결정 대기 4건 모두 추천안으로 사용자 결정 2026-12-03, PR #568. 로드맵 I7 [#280](https://github.com/BeomhyunPark/SCENE/issues/280), 상위 [#385](https://github.com/BeomhyunPark/SCENE/issues/385))

### Context

여러 운영자가 함께 준비하고 당일에 체크인·조 이동을 하면 "이 사람 체크인을 누가 취소했지", "조를 누가 옮겼지", "일정을 언제 다시 공개했지"를 물을 곳이 없다. #271(2026-11-17)에서 "기록"은 조직 활동 기록이 아니라 **행사 안 변경 내역**으로 정했고, 조직 사이드바 "기록"(`/history`)은 화면이 없어 숨겨 두었다(#495).

누가·언제·무엇을은 이미 여러 곳에 쌓이고 있다.

| 무엇 | 출처 |
| --- | --- |
| 체크인·체크인 취소 | `checkin_logs` (DEC-071) |
| 조 이동·조장 지정/해제·조 삭제로 빠짐 | `group_assignment_logs` (DEC-072) |
| 방 이동·방 삭제로 빠짐 | `room_assignment_logs` (DEC-085) |
| 신청 수정(참가자·운영자)·운영자 직접 추가 | `applications`의 revision (`revised_by`, `revised_by_user_id`, `changes`; DEC-078·088) |
| 신청 취소·되돌리기 | `application_status_logs` (DEC-084) |
| 조·숙소·일정 공개, 공지 발행·수정·보관 | `audit_logs` |

### Decision

1. **새로 쌓지 않는다.** 위 여섯 출처를 읽어 한 목록으로 합친다. 같은 사실이 `audit_logs`에도 남는 것(체크인, 운영자 대신 고치기·직접 추가, 운영자 취소·되돌리기)은 위 전용 기록 하나만 읽는다. 운영자 알림(`notifications`)은 받는 사람별 사본이라 출처로 쓰지 않는다. DB 변경은 시간순으로 읽는 인덱스뿐이다(V31, 더하기만).
2. **담는 것.** 체크인·취소, 조 이동·조장 지정/해제·조 삭제로 빠짐, 방 이동·방 삭제로 빠짐, 조·숙소·일정 공개와 공지 발행·수정·보관·보관 해제, 신청 수정·운영자 직접 추가·신청 취소·되돌리기. 취소에 딸려 조·방에서 빠지는 줄(`WITHDRAWN`)은 신청 취소 한 줄로 충분해 담지 않는다. 처음 신청(revision 1, 참가자 본인)은 변경이 아니라 담지 않는다. 담지 않는 것: 일정 항목·조·방 자체의 편집(공개가 기록이다), 운영 메모, 참가 현황 시트, 권한·역할·행사 상태, CSV 내려받기.
3. **한 줄 = 누가 · 언제 · 무엇을.** 운영자는 표시 이름, 참가자 본인이 한 일은 그 참가자 이름이다. 담는 값은 참가자 이름, 조·방 이름(지금 이름, 지운 조·방은 이름 없음), 공지 제목, 바뀐 질문 제목뿐이다. 전화·답 값·취소 사유·메모는 담지 않는다.
4. **권한은 이미 있는 `AUDIT_LOG_READ`다.** DEC-079 표 그대로 OWNER·MANAGER는 기본으로 갖고 STAFF는 없다. 행사 OWNER가 사람별로 주거나 뺄 수 있다(권한 창에는 아직 줄이 없고 서버 경로로만 된다). 행사 운영자(`event_users`)가 아닌 공간 OWNER·ADMIN도 보지 못한다. 이름과 "누가 무엇을 고쳤는지"가 드러나므로 체크인만 하는 STAFF에게는 기본으로 열지 않는다. 행사 상태(종료·보관)로는 막지 않는다. 새 권한 키·ErrorCode는 없다.
5. **위치.** 행사 메뉴 마지막 묶음의 설정 위에 "기록"을 둔다(`/events/{eventId}/history`). 메뉴는 다른 행사 메뉴처럼 모든 운영자에게 보이고, 권한이 없으면 화면이 "기록을 볼 권한이 없어요"를 보인다. 조직 사이드바 "기록"은 그대로 숨긴다.
6. **화면.** 최신부터 시간순 목록 하나와 거르기 칩(전체·체크인·조·방·공개·신청), "더 보기". 사람이 있는 줄은 그 사람의 지금 신청 상세로, 공지 줄은 그 공지로, 조·숙소·일정 공개 줄은 그 화면으로 간다. 되돌리기는 없다.
7. **양.** 참가자 200명에 체크인·이동이 많으므로 (시각, id) 키셋 cursor로 50줄씩 읽고, 출처마다 (행사, 시각, id) 인덱스로 필요한 만큼만 읽는다.

### 결정 (사용자 결정 2026-12-03, 네 가지 모두 추천안)

| # | 질문 | 결정 | 되돌리는 법 |
| --- | --- | --- | --- |
| 1 | 누가 보나 | `AUDIT_LOG_READ`: OWNER·MANAGER 기본, STAFF 없음 | STAFF 한 명에게 열기: OWNER가 `GRANT`. MANAGER에게서 빼기: `REVOKE`. 권한 창에 "기록 보기" 줄을 더하는 것은 화면 한 줄 |
| 2 | 처음 신청도 담나 | 담지 않는다(참가 현황에 제출 시각이 있다) | 서버 쿼리에 한 갈래 더하기 |
| 3 | 취소 사유를 보이나 | 보이지 않는다(사유는 신청 상세에 있다) | 응답에 필드 하나 더하기 |
| 4 | 처음 조·방 배정도 한 줄씩 남기나 | 남긴다. 사람마다 "미배정 → 1조" 한 줄(200명 처음 배정 = 200줄)이고, 칩으로 거른다. 묶거나 빼지 않는다 | 서버 쿼리에서 `from` 없는 `MOVE`를 묶거나 빼기 |

### 범위 밖

조직 전체 활동 기록, 되돌리기, 기간·사람별 검색, CSV 내려받기, 보존 기간(행사 뒤 개인정보 삭제 J12에서 함께 정한다).

### Reason

같은 사실을 두 곳에 저장하지 않기 위해 이미 있는 기록을 읽는다. 기록에 참가자 이름과 신청 변경이 드러나므로 개인정보를 보는 MANAGER까지만 기본으로 연다.

### Consequence

서버 `event/history`(`GET /api/v1/operator/events/{eventId}/history`), V31 인덱스, 화면 `EventHistory`와 행사 메뉴 한 줄. [backend/docs/api.md](../../backend/docs/api.md) "변경 기록".

### Evidence

로드맵 I7, #271 결정(2026-11-17), DEC-071·072·078·079·084·085·088.

### Follow-up 2026-12-18 — "신청 수정" 줄에 바뀐 답을 전 → 후로 보인다 (#1279)

Figma 시안 비교(2026-12-18)에서 사용자가 기록 화면을 "합치기"로 골랐다. 시안의 운영 영향·처리 상태 칸은 가져오지 않고, 신청 수정 줄에서 무엇이 어떻게 바뀌었는지만 더한다.

1. `APPLICATION_REVISED` 줄은 바뀐 질문마다 "질문 제목 전 → 후" 한 줄을 보인다. 값은 새로 저장하지 않고 그 revision과 바로 앞 revision의 답에서 읽는다(DEC-078 §4). 글로 바꾸는 규칙은 CSV·참가자 상세와 같다.
2. **보는 사람.** 유효한 `PARTICIPANT_READ`가 있는 운영자에게만 값이 간다. 없으면 지금처럼 질문 제목만 보인다. 기록을 여는 OWNER·MANAGER는 기본으로 참가자 상세에서 같은 전후 값을 이미 본다.
3. **전화 질문은 값을 싣지 않는다.** 연락처 열람은 따로 기록되는 행동이라(#308, #332) 기록 화면에서는 제목만 보인다.
4. 그 밖의 줄과 권한(`AUDIT_LOG_READ`)은 그대로다. 본문 §3의 "답 값을 담지 않는다"는 신청 수정 줄에 한해 이 항목으로 바뀐다.


## DEC-095 — 신청 기간은 "신청 받기" 스위치를 좁히는 두 시각이고, 서버가 요청마다 지금이 기간 안인지 계산한다

**Date:** 2026-12-03

**Status:** PROPOSED (로드맵 A13(P2) 사용자 진행 요청 2026-12-03. 아래 "결정할 것" 3건은 추천안으로 만들었고 PR 캡처 검토에서 사용자가 정한다). 이슈 [#574](https://github.com/BeomhyunPark/SCENE/issues/574)(상위 #378).

### Context

신청은 운영자가 "신청 열기"·"신청 닫기"를 눌러야만 열리고 닫혔다(`forms.accepting_applications`, 2026-10-08). 1월 수련회는 12월 15일 오전 9시에 열고 1월 말에 닫는데, 운영자가 그 시각에 깨어 있어야 했다. 열림 여부를 읽는 곳은 공개 신청서(`GET …/forms/{formId}`), 첫 신청·재신청·취소 뒤 다시 신청(DEC-084 §4) 제출, 운영자 신청 설정 상단 상태 문구(#498), "신청 수정 받기" 안내(#444)다. 이미 신청한 사람의 들어오기와 수정은 신청 받기와 따로 "신청 수정 받기" 스위치(DEC-078 §6)를 본다. 서버는 홈서버 하나라(재부팅·중단이 있다) 정한 시각에 상태를 바꾸는 예약 작업은 놓치거나 늦을 수 있다.

### Decision

1. **열림은 서버 한 곳에서 요청 때마다 계산한다.** `열림 = 신청 받기 스위치가 켜짐 AND (여는 시각이 없거나 지금 ≥ 여는 시각) AND (닫는 시각이 없거나 지금 < 닫는 시각)`. 지금은 서버 시각이다. 예약 작업은 없다(서버가 멈췄다 떠도 다음 요청이 맞는 답을 낸다). 시각은 `timestamptz`로 저장하고 응답·화면은 Asia/Seoul(`+09:00`)로 보인다.
2. **스위치가 이긴다(닫는 쪽).** 스위치가 꺼져 있으면 기간과 상관없이 닫혀 있다. 기간은 스위치가 켜진 동안의 범위만 좁힌다. 기간을 비우면 지금까지처럼 스위치만으로 열고 닫는다.
3. **운영자의 세 동작.**
   - **기간 저장**(여는 시각·닫는 시각, 하나만 넣어도 된다): 두 시각을 저장하고 스위치를 켠다(예약). 닫는 시각은 지금보다 뒤이고 여는 시각보다 뒤여야 한다. 여는 시각이 지났으면 바로 열린다. 둘 다 비우면 기간을 지우고 **지금 상태 그대로**(열려 있으면 열린 채, 아니면 닫힌 채) 수동으로 돌아간다.
   - **신청 열기**: 지금 연다. 아직 오지 않은 여는 시각과 이미 지난 닫는 시각을 지우고, 앞으로 올 닫는 시각은 남긴다.
   - **신청 닫기·예약 취소**: 스위치를 끈다. 아직 오지 않은 여는 시각은 지우고(예약 취소), 닫는 시각은 남는다. 남은 시각은 "신청 기간"에 그대로 보이고, 다시 "신청 열기"를 누르면 앞으로 올 닫는 시각이 그대로 쓰인다(#698).
4. **상태는 셋이다.** 운영자 신청서 상세·목록의 `registration`은 `OPEN`(받는 중)·`SCHEDULED`(스위치가 켜졌고 여는 시각 전)·`CLOSED`(그 밖)이다. 운영자 화면의 상태 문구(받기 전·받는 중·닫힘, #498)와 "신청 수정 받기" 안내가 이 값을 쓴다. `acceptingApplications`는 저장된 스위치 값 그대로다.
5. **참가자.** 열리지 않은 신청서의 공개 신청서·제출은 지금처럼 `409 FORM_CLOSED`다. 여는 시각 전(`SCHEDULED`)이면 본문에 `opensAt`이 붙고, 신청 화면은 "12월 15일 (화) 오전 9:00에 신청이 열려요." 한 줄을 보인다. 닫는 시각 뒤의 제출은 `FORM_CLOSED`다(로드맵 A13 완료 조건).
6. **닫힌 뒤에도 이미 신청한 사람은 그대로다.** 이름·전화·6자리 들어오기(DEC-078)와 내 신청 고치기는 "신청 수정 받기" 스위치만 본다. 취소된 사람의 다시 신청은 신청을 새로 내는 것이라 열림을 본다(DEC-084 §4와 같다).
7. **화면.** 신청 설정 상단 상태 블록(#498) 안에 "신청 기간" 한 줄과 "기간 정하기"·"바꾸기". 펼치면 여는 시각·닫는 시각 두 칸과 저장. 예약 중 상태 문구는 "12월 15일 (화) 오전 9:00에 열려요"이고 버튼은 "예약 취소"다. 자정 정각은 앞날의 "밤 12:00"으로 읽는다.
8. **데이터.** `forms.opens_at`, `forms.closes_at`(둘 다 비어도 된다, `opens_at < closes_at` 검사). 더하기만 하는 마이그레이션이다. audit는 지금 스위치처럼 남기지 않는다.

### 결정할 것 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천 | 영향 |
| --- | --- | --- | --- | --- |
| 1 | 스위치와 기간이 함께 있을 때 | 스위치가 이긴다(기간은 좁히기만) / 기간이 이긴다(버튼이 시각을 고친다) | 스위치가 이긴다 | "신청 닫기"는 언제나 바로 닫는다. 기간을 지우면 지금 동작으로 돌아가 되돌리기 쉽다. 대신 "예약 취소"를 누르면 여는 시각이 와도 열리지 않는다 |
| 2 | 기간을 저장하면 스위치도 켜나 | 켠다(예약) / 따로 "신청 열기"를 눌러야 한다 | 켠다 | 운영자가 한 번만 정한다. 행사가 아직 `DRAFT`면 "신청 열기"처럼 행사를 시작할지 먼저 묻는다 |
| 3 | 닫는 시각이 지난 뒤 "신청 열기" | 지난 닫는 시각을 지우고 연다 / 막고 기간을 고치라 한다 | 지우고 연다 | 버튼 이름 그대로 바로 열린다. 닫는 시각은 다시 정해야 한다 |

### Alternatives

- **예약 작업(스케줄러)으로 스위치를 바꾸기:** 홈서버가 그 시각에 꺼져 있거나 다시 뜨면 놓친다. 운영자 화면과 서버가 서로 다른 값을 볼 수 있다.
- **기간이 이기고 버튼은 시각을 고치기:** 저장 칸이 하나로 줄지만 지금의 스위치 값(`acceptingApplications`)을 읽는 곳의 뜻이 바뀐다.
- **화면이 자기 시계로 판단하기:** 휴대폰 시계가 틀리면 운영자·참가자 화면이 서버와 다르게 보인다.

### Consequence

서버 `RegistrationWindow`(판단 한 곳), `OperatorFormService.updateAccepting`, `PublicFormService`, `PublicApplicationService.submit`, 마이그레이션 `forms.opens_at`·`closes_at`. 계약은 [backend/docs/api.md](../../backend/docs/api.md) "신청서"·"공개 신청서". 화면 `EventRegistrationSetup`(상태 블록·기간 한 줄), `RegistrationPeriod`, `EditsSwitch` 안내, `PublicApply`의 닫힘 문구.

### Follow-up (2026-12-10): 신청 열기와 행사 운영 시작 분리 (#917, DEC-111)

신청 열기·기간 저장은 `ACTIVE`가 아니라 끝나지 않은 행사(DRAFT·ACTIVE)에서 된다. 행사를 먼저 시작하지 않는다(DEC-111 §2·§8).

---

## DEC-096 — 운영자가 공유하는 주소는 행사마다 하나인 짧은 주소 `/e/{code}`이고, 신청과 들어오기를 함께 맡는다

**Status:** CONFIRMED (사용자 결정 2026-12-03, [#555](https://github.com/BeomhyunPark/SCENE/issues/555))

### Decision

1. **주소 하나.** 운영자가 주보·포스터·화면·단체 대화방에 올리는 주소는 행사마다 하나인 `https://{호스트}/e/{code}`다(약 30자). DEC-078 §8의 신청 주소(`/apply/{eventId}/{formId}`, 약 110자)와 참가자 주소(`/participate/{eventId}`)를 따로 나눠 주지 않는다.
2. **어디로 가는가.** 이 행사에 이미 들어와 있으면 참가자 홈, 신청을 받는 중이면 신청서, 아니면 이름·전화번호·6자리로 들어오기다. 신청서 위에 "이미 신청했다면 들어가기" 링크를 둔다. 신청 완료 화면은 이 짧은 주소를 다시 보여 준다.
3. **코드.** 6자리, 31자(`23456789ABCDEFGHJKMNPQRSTUVWXYZ`). 0·O·1·I·L은 읽을 때 헷갈려 뺐다. 대소문자를 가리지 않는다. 경우의 수는 약 8억 8천만이다. 행사 하나에 코드 하나이고 바뀌지 않는다.
4. **저장.** `events`가 아니라 따로 둔 `event_entry_codes`(행사당 한 행)에 둔다. 운영자가 처음 주소를 볼 때 만든다(`GET /operator/events/{eventId}/entry`, `EVENT_READ`). 공유한 적 없는 행사에는 코드가 없다.
5. **공개 조회.** `GET /public/entries/{code}` → `{eventId, formId}`. `formId`는 신청을 받는 중(DEC-095 기준: 스위치 켜짐 + 닫는 시각 전)이거나 여는 시각을 기다리는 중일 때만 있고, 스위치로 닫았거나 닫는 시각이 지났거나 행사가 종료·보관됐으면 `null`이라 들어오기 화면으로 간다(#661). 없는 코드는 `404 RESOURCE_NOT_FOUND`. 한 주소에서 10분 안에 20번 틀리면 그 10분이 지날 때까지 맞는 코드도 `429 RATE_LIMITED`다(잠정). 맞힌 요청은 세지 않아 수련회 Wi-Fi 한 곳에서 여럿이 포스터를 찍어도 막히지 않는다.
6. **같은 주소를 쓰는 곳.** 주소·QR 창(주소 하나, QR 하나), 운영자가 직접 추가한 참가자 안내, 공지 공유 문구(D5)가 모두 같은 코드를 읽는다.
7. **예전 주소.** `/apply/{eventId}/{formId}`, `/participate/{eventId}/…`는 그대로 열린다. 참가자 홈 안의 주소도 그대로다.

### Reason

110자 주소는 주보·포스터에 적거나 손으로 치기 어렵고 QR이 촘촘해 멀리서 잘 읽히지 않는다. 행사 하나에 신청서가 하나(DB `forms_one_per_event`)라 신청서 번호는 주소에 없어도 된다. 주소를 하나로 합치면 운영자가 "신청할 때 주소"와 "다시 들어올 주소"를 나눠 안내하지 않아도 된다.

버린 안: 신청서 번호만 빼기(약 70자, 여전히 길다), 외부 단축 서비스(다른 회사에 기대고 신청 주소가 밖으로 나간다), 코드를 `events` 열로 두기(같은 시기 A15 작업과 겹치고, 공유하지 않은 행사에도 코드가 생긴다).

근거: 사용자 결정 2026-12-03. 서버 `app.scene.event.entry`, `V33__event_entry_codes.sql`. 화면 `EntryRedirect.tsx`·`ParticipantAddress.tsx`·`useEntryAddress.ts`. 테스트 `EntryHttpIT`·`EntryCodeTest`, `ParticipantApply.test.tsx`("the one short address").

---

## DEC-097 — 어느 조직에도 속하지 않은 사람은 Google 로그인 뒤 교회·단체를 하나 만들고 첫 OWNER가 된다

**Date:** 2026-12-03

**Status:** CONFIRMED (사용자 결정 2026-12-03, [#584](https://github.com/BeomhyunPark/SCENE/issues/584)). DEC-069·DEC-076의 "공개 조직 생성은 범위 밖"을 바꾼다.

### Context

사용자 요청(2026-12-03): "다른 사람도 조직을 만들 수 있게 해줘." 지금 조직이 생기는 길은 첫 관리자 지정(DEC-069) 하나다. 조직을 만드는 API가 없고, `/register-organization`은 서버를 부르지 않는 프로토타입이라 운영 빌드에서는 "초대 링크로 들어와 주세요" 안내로 보낸다(#356). 초대 없이 SCENE을 쓰려는 다른 교회·단체의 책임자는 Google로 로그인해도 할 수 있는 일이 없다.

**누가 언제 쓰는가:** 초대 없이 SCENE을 쓰려는 다른 교회·단체의 책임자가, Google로 처음 로그인한 뒤 소속 조직이 없을 때 자기 조직을 만들고 첫 Owner가 된다.

### Decision

1. **만들 수 있는 사람.** 이메일이 확인된(Google `email_verified`) 로그인 계정 중 어느 조직에도 `ACTIVE` 멤버가 아닌 사람이다. 탈퇴(`LEFT`)만 남은 사람도 만들 수 있다. 조직 하나를 만들고 그 조직의 `OWNER`가 된다. 이미 조직에 속한 계정에는 만들기가 보이지 않고, 서버도 `409 CONFLICT`로 거절한다. 같은 계정이 동시에 여러 번 보내도 조직은 하나만 생긴다.
2. **입력 네 가지를 모두 받아 저장한다.** 교회·단체명, 지역, 대표 연락처, 대표자 또는 담당 목회자 성명. 모두 필수다.
   - **대표 연락처는 한국 전화번호만 받는다(사용자 결정 2026-12-03).** 휴대폰 `010`·`011`·`016`–`019`, 서울 `02`, 지역번호 `0xx`, `070`, `0502`–`0508`, 대표번호 `15xx`·`16xx`·`18xx`. 하이픈·공백은 있든 없든 받고 하이픈을 넣은 한 가지 표기로 저장한다. 서버와 화면(등록·조직 설정)이 같은 규칙으로 검사하고, 틀리면 그 칸 아래에 한 줄로 알린다. 저장소의 참가자 전화 답변은 숫자 4개 이상만 보므로 따르지 않았다.
3. **심사하지 않는다(DEC-036 유지).** 대신 만들기 직전에 "이 조직을 대표하거나 만들고 운영할 권한이 있어요"를 확인받고, 그 확인을 감사 기록(`SPACE_CREATED`)에 남긴다.
4. **네 값은 조직 설정 한 곳에서만 고친다.** 조직 이름은 지금처럼 `spaces.name` 하나라 행사 목록·행사 머리·초대 화면이 모두 그 값을 따른다. 조직 설정의 "조직 정보"는 등록 화면과 같은 이름표를 쓴다.
5. **만든 뒤에는 그 조직의 행사 화면으로 간다.** 만든 사람은 `OWNER`라 바로 행사를 만들 수 있다(DEC-077).
6. **진입점.** 조직이 없는 운영자의 행사 화면 빈 상태와 "초대 링크로 들어와 주세요" 안내(`/find-organization`)에 "새 교회·단체 등록" 길을 둔다. 조직은 없고 협력 중인 행사만 있는 화면에도 목록 아래 조용한 글자 링크로 같은 말을 둔다(사용자 결정 2026-12-03). 조직이 있는 계정에는 어디에도 보이지 않는다.
7. **개인정보.** 대표 연락처와 대표자 성명은 운영자가 직접 입력하는 조직 정보로 처리방침(`/privacy`)에 적는다. 감사 기록에는 값을 넣지 않는다.

### 범위 밖

- 조직 검색, 가입 요청·Owner 승인(DEC-037), 실제 조직을 대상으로 한 중복 후보 안내 — 프로토타입의 샘플 "사랑교회" 후보와 "가입 요청" 버튼은 운영 빌드에 나오지 않는다
- 이메일·비밀번호 가입
- 조직 삭제·병합, 장난·스팸 조직 신고 (혼자 남은 멤버가 나갈 때의 삭제만 DEC-123에서 다룬다)
- 한 사람이 조직을 둘 이상 만들거나 조직을 옮기는 일

### Alternatives

- 초대 기반만 유지(DEC-069·DEC-076): 다른 교회가 SCENE을 쓰려면 운영자에게 서버 설정을 부탁해야 해서 사용자가 바꿨다.
- 이름만 받고 나머지는 나중에: 사용자가 네 가지를 모두 받기로 했다.
- SCENE이 심사·승인: DEC-036대로 초기 진입 부담을 늘리지 않는다.

### Consequence

서버 `space/organization`(`SpaceProfileController`·`SpaceProfileService`), Flyway `V34__space_profile.sql`(`spaces.region`·`contact_phone`·`leader_name`, 이전 조직은 `null`), 계약은 [backend/docs/api.md](../../backend/docs/api.md) "조직 만들기와 조직 정보". 화면 `PublicRegisterOrganization.tsx`·`PublicCreateAuthorityDialog.tsx`·`SpaceSettings.tsx`·`EventList.tsx`·`PublicInviteOnly.tsx`·`PublicPrivacy.tsx`. 테스트 `SpaceCreateHttpIT`, `OrganizationCreate.test.tsx`. [organization-entry-review](organization-entry-review.md) "현재 범위"에 적었다.

### 결정 필요 (구현은 가장 작은 쪽)

- **조직 정보를 누가 보고 고치나.** 지금은 활성 `OWNER`만 읽고 고친다. `ADMIN`·`MEMBER`의 조직 설정에는 조직 정보가 나오지 않는다(1월에는 `ADMIN`을 부여하지 않는다, DEC-076).
- **첫 관리자 지정으로 만든 조직(DEC-069)의 빈 값.** 지역·연락처·대표자가 비어 있고, `OWNER`가 조직 설정에서 저장하면 네 값이 모두 채워진다. 채우라고 따로 알리지 않는다.

### Evidence

현 결정 2026-12-03. [#584](https://github.com/BeomhyunPark/SCENE/issues/584) 사용자 결정. 근거 결정은 DEC-036, DEC-037, DEC-069, DEC-076, DEC-077이다.

---

## DEC-098 — 참가자가 "알림 받기"를 켠 휴대폰은 새 공지·일정 변경을 웹 푸시로도 받고, 대상은 알림함이 정한다

**Date:** 2026-12-03

**Status:** PROPOSED (로드맵 D7, [#582](https://github.com/BeomhyunPark/SCENE/issues/582), 상위 #380. 아래 결정 대기 5건은 추천안으로 만들었고 PR 검토에서 확인받는다)

### Context

수련회 중 참가자는 앱을 늘 열어 두지 않는다. 운영자가 중요한 공지를 발행하거나 일정을 바꿔 공개해도 지금은 화면을 열어야(30초 갱신, 알림함 B5) 안다. DEC-080 §9·DEC-082 §9는 웹 푸시를 P2로 미루고 "전달 채널은 알림 행에 붙인다"고 정했다. B6(DEC-093)로 참가자 화면에 서비스 워커·매니페스트가 생겼고, iOS는 홈 화면에 추가한 사이트만 웹 푸시를 받는다. 참가자는 200명 안팎, 서버는 홈서버 한 대다.

### Decision

1. **대상·종류는 알림함이 정한다.** 푸시는 `Notifications.toParticipants`가 행을 만든 같은 받는 사람에게 가는 전달 수단 하나다. 공지·일정 쪽 코드는 바꾸지 않는다.
2. **보내는 종류는 `NOTICE_PUBLISHED`·`SCHEDULE_PUBLISHED`·`SCHEDULE_CHANGED`.** 공지 발행(조장 대상 공지는 조장에게만)과 일정 공개·변경(운영자가 "알림 보내기"를 끄면 알림 행이 없으므로 푸시도 없다)이다. 조·숙소 공개, 공지 수정, 운영자의 신청 수정은 알림함에만 남는다. 종류는 `ParticipantPush.KINDS` 한곳에서 늘린다.
3. **허용은 참가자가 켤 때만 묻는다.** 알림함(머리글 종) 맨 위의 스위치 "알림 받기" 하나다. 들어오자마자 묻지 않는다. 브라우저가 막으면 "브라우저 설정에서 이 사이트의 알림을 허용해 주세요." 한 줄. 서버에 키가 없거나 이 휴대폰이 푸시를 못 받으면(iOS에서 홈 화면에 추가하지 않음, 개발 서버) 스위치를 보이지 않는다. 홈 화면 추가 안내는 DEC-093 §10대로 화면에 넣지 않는다.
4. **문구에 개인정보·내용을 넣지 않는다.** 잠금 화면에 보이므로 제목은 행사 이름, 본문은 알림의 고정 문구("새 공지"·"중요 공지"·"일정표가 올라왔어요"·"일정이 바뀌었어요")뿐이다. 공지 제목·바뀐 일정 제목·이름은 넣지 않는다. 누르면 그 공지 상세나 일정 탭이 열린다. 같은 공지·여러 번의 일정 변경은 휴대폰에 한 줄로 바뀐다(`tag`).
5. **구독 정리.** 구독은 그것을 저장한 참가자 세션에 매인다(`ON DELETE CASCADE`). 로그아웃·6자리 초기화(세션 삭제)·번호 바꾸기(다른 세션 삭제)로 함께 지워진다. 화면은 로그아웃·세션 끝·이 휴대폰에서 누가 새로 들어올 때 브라우저 구독을 해지한다(서버에 닿지 않아도). 같은 브라우저를 다른 사람이 켜면 서버 행이 그 사람에게 옮겨진다. 푸시 서비스가 404·410이면 서버가 지운다. 참가자 한 명에 휴대폰 5대까지.
6. **보내기는 요청 밖에서, 커밋 뒤에.** 발행 트랜잭션이 커밋된 뒤 서버 안의 작업 줄(스레드 4, 대기 5,000)에서 보낸다. 롤백되면 보내지 않고, 실패해도 발행은 성공이며 다시 보내지 않는다. 전달 기록 테이블(`notification_deliveries`, DEC-080 확장 지점 2)은 만들지 않는다: 알림 행이 기록이고, 200명 규모에서 필요한 것은 실패 로그뿐이다.
7. **키가 없으면 푸시만 꺼진다.** VAPID 키는 홈서버 `.env`에 사람이 넣는다(저장소에 없다). 비었거나 틀리면 서버는 그대로 뜨고 로그 한 줄만 남긴다. `.env.example`·home-server.md §5에 만드는 방법을 적었다.
8. **알려진 푸시 서비스로만 보낸다.** 구독 주소는 `https`이고 호스트가 FCM·Apple·Mozilla·Windows 푸시여야 한다(설정으로 바꿈). 참가자가 서버를 아무 주소로나 요청 보내게 만들 수 없다. 서버에서 밖으로 나가는 호스트가 생긴다(home-server.md §5).
9. **새 의존성은 없다.** VAPID 서명(RFC 8292)과 메시지 암호화(RFC 8291)는 JDK 기본 암호 기능으로 만들고 RFC 8291 부록의 예시 값으로 시험한다. 화면은 B6 서비스 워커에 `push`·`notificationclick`만 더한다(새 워커 없음).

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 푸시로 보낼 종류 | 공지 발행·일정만 / + 조·숙소 공개 / 알림함 전부 | 공지 발행·일정 | 늘리려면 `KINDS`에 한 줄. 조 공개는 수련회 전이라 앱을 열어 볼 때가 많다 |
| 2 | 잠금 화면 문구에 공지 제목을 넣나 | 넣지 않음 / 공지 제목 넣음 | 넣지 않음 | 넣으면 무엇인지 바로 알지만 제목에 이름·사정이 들어갈 수 있다 |
| 3 | "알림 받기" 자리 | 알림함 맨 위 / 내 정보 탭 / 홈 카드 | 알림함 맨 위(종을 누르면 보인다) | 홈에 두면 더 잘 보이지만 홈 카드가 늘어난다 |
| 4 | 같은 휴대폰에 다시 들어오면 | 다시 켜야 함 / 같은 사람이면 이어서 | 다시 켜야 함(들어올 때마다 해지) | 다른 사람의 알림이 남지 않는 쪽을 골랐다. 같은 사람도 한 번 더 켠다 |
| 5 | 보내기 실패를 다시 보내나 | 안 함 / 한 번 더 | 안 함(알림함에 남는다) | 다시 보내려면 전달 기록이 필요하다 |

### Alternatives

- `nl.martijndwars:web-push` 라이브러리: BouncyCastle·Apache HTTP 클라이언트가 함께 들어온다. 필요한 것은 ECDH·HKDF·AES-GCM·ES256뿐이라 JDK로 한다.
- 내용 없는 푸시(신호만) 뒤 서비스 워커가 알림을 읽기: 워커가 세션·CSRF를 다뤄야 하고, iOS는 푸시마다 곧바로 알림을 보여야 한다.
- 구독을 참가자에만 매기: 로그아웃·초기화 때 따로 지워야 한다. 세션에 매면 지우는 때가 DEC-078·DEC-093과 같다.
- 들어올 때 허용 묻기: 거절이 기본이 되고, 한 번 거절하면 브라우저 설정에서만 되돌린다.

### Consequences

- 되돌리기: `.env`의 두 키를 비우고 백엔드만 다시 띄우면 푸시가 꺼지고 스위치가 사라진다. 코드를 되돌려도 테이블은 남는다(더하기만 한 마이그레이션 V35).
- 계약: [api.md "참가자 웹 푸시"](../../backend/docs/api.md#참가자-웹-푸시), 운영: [홈서버 운영](../devops/home-server.md) §5 "웹 푸시 키".
- 서버: `backend/src/main/java/app/scene/event/notification/push/`, `V35__participant_push_subscriptions.sql`. 화면: `frontend/src/pwa/participantPush.ts`, `frontend/src/components/participant/PushSwitch.tsx`, `frontend/pwa/participant-sw.js`.
- A14(DEC-096)의 짧은 주소 `/e/{code}`로 들어오면 화면 안에서 `/participate/…`로 옮겨 가 첫 로드의 서비스 워커 등록이 빠졌다. 참가자 화면 틀(`ParticipantShell`)이 열릴 때도 매니페스트·워커를 붙이게 했다(B6 오프라인 보기에도 같이 적용된다). 알림이 여는 주소는 A14 §7대로 `/participate/{eventId}/…` 그대로다.
- 확인하지 못한 것: 실제 푸시 서비스(FCM·Apple)로 보내기와 실제 휴대폰(안드로이드·iOS 홈 화면 추가)에서 받기. 홈서버에 키를 넣은 뒤 사용자가 확인한다.

---

## DEC-099 — 공지 "다듬기"는 운영자가 쓴 제목·본문을 Claude API로 한 번 보내 공지문과 단체 대화방 공유 문구 초안을 받고, 운영자가 고쳐서 발행한다

**Date:** 2026-12-03

**Status:** PROPOSED (사용자가 2026-12-03 승인한 범위 "① 공지 초안 다듬기". 상위 [#596](https://github.com/BeomhyunPark/SCENE/issues/596), 정책 #597. 아래 결정 대기는 추천안으로 만들었고 PR 검토에서 확인받는다)

### Context

DEC-066은 AI를 넣기로 하고 공급자·재위탁·비용 상한·전송 필드를 OPEN으로 남겼다. 수련회 현장에서 운영자는 휴대폰으로 일정을 바꿔 공개하고(DEC-081, C7의 "공지도 올리기"로 바뀐 내용이 채워진 초안이 열린다) 공지를 쓴다(DEC-082). 급하게 쓴 글은 줄임말·순서가 엉켜 참가자 질문이 늘고, 같은 내용을 단체 대화방에 다시 옮겨 적는다. 생성이 필요한 일이라 DEC-066의 Jev(분류 전용)로는 할 수 없다.

### Decision

1. **누가 언제.** 공지 쓰기 화면(새 공지, 초안·발행 공지 고치기, 일정 공개 뒤 열린 변경 초안 — 모두 같은 화면)에서 `NOTICE_WRITE`가 있는 운영자가 "다듬기"를 한 번 누르면 제목·내용 칸이 다듬은 글로 바뀌고, 그 아래 단체 대화방 공유 문구가 복사 버튼과 함께 보인다. **저장·발행은 하지 않는다.** 운영자가 고쳐서 "발행"·"초안으로 저장"을 눌러야 남는다(DEC-066 "AI는 제안, 사람이 확정").
2. **보내는 것은 행사 이름, 받는 사람(전체·조장·운영진), 운영자가 칸에 쓴 제목·본문뿐이다.** 참가자 명단·전화·신청 답·조·방은 보내지 않는다. 본문 속 **전화번호·이메일은 서버에서 `[연락처1]` 같은 자리표시로 바꿔 보내고** 돌아온 글에 되돌린다. 돌아온 제목·본문에 자리표시가 빠졌으면 그 결과는 쓰지 않는다(실패로 본다). 본문은 참가자에게 공개할 글이라 DEC-066 Hard rule(참가자 PII 금지)과 충돌하지 않는다. 운영자가 본문에 참가자 이름을 직접 적은 경우는 그대로 간다(결정 대기 2).
3. **공급자는 이 기능에 한해 Anthropic Claude API다**(DEC-066 OPEN 중 공급자를 이 기능 한정으로 정함. C1·C7의 Jev/로컬 규칙 방향은 그대로). 서버가 공식 Java SDK로 Messages API를 한 번 부르고, 구조화 출력(제목·본문·공유 문구)을 받는다. 도구·대화 기록·파일은 쓰지 않는다. 모델은 설정값 `SCENE_AI_MODEL`(기본 `claude-opus-5-5`), 노력 수준은 `low`, 한 번 30초(SDK 재시도 1회 포함).
4. **키가 없으면 버튼이 없다.** `ANTHROPIC_API_KEY`는 사용자의 Claude Console 키를 홈서버 `.env`에만 둔다(저장소·로그·PR에 없다). 비어 있으면 서버는 그대로 뜨고 화면에 "다듬기"가 보이지 않으며 나머지는 그대로다(DEC-098의 VAPID 키와 같은 방식). 틀린 키는 누를 때 실패 한 줄로 보인다.
5. **하루 상한.** 한국 날짜 기준 행사당 30번, 조직(공간)당 100번(`SCENE_AI_EVENTDAILYLIMIT`·`SCENE_AI_SPACEDAILYLIMIT`). 부르기 **전에** 센다(실패도 한 번). 넘으면 `429 AI_DAILY_LIMIT`. 저장은 `ai_daily_calls`(기능·범위·id·날짜·횟수만, V36)라 재시작에도 유지된다.
6. **실패·시간 초과 화면.** 칸의 원문은 그대로 두고 한 줄만: "다듬지 못했어요. 적은 내용은 그대로예요." 상한이면 "오늘은 더 다듬을 수 없어요. 적은 내용은 그대로예요." 서버는 `502 AI_FAILED`(시간 초과, API 오류, 거절, 출력이 잘림·비어 있음·너무 김, 연락처 빠짐).
7. **되돌리기.** 다듬은 뒤 "되돌리기" 한 번으로 누르기 직전의 제목·내용으로 돌아간다. 다시 고치기 시작해도 되돌리기는 남는다(다시 다듬거나 저장하면 사라진다).
8. **로그·기록에 글을 남기지 않는다.** 서버 로그는 행사 id, 모델, 결과, 입력·출력 토큰 수, 걸린 시간뿐이다. audit는 남기지 않는다(저장된 것이 없다. 발행하면 기존 `NOTICE_PUBLISHED`가 남는다).
9. **화면은 버튼 하나와 결과 한 줄.** 횟수·토큰·모델 이름·"AI" 설명 문단을 화면에 두지 않는다. 버튼 이름은 "다듬기", 결과 줄은 "다듬은 글로 바꿨어요." + "되돌리기", 그 아래 "단체 대화방 공유 문구"와 복사 버튼.
10. **말투 고르기(2026-12-04 사용자가 범위 확정, #608).** 운영자가 공지 성격에 맞춰 "기본·격식 있게·친근하게·짧고 굵게" 중 하나를 칩으로 고르고 "다듬기"를 누른다(요청 `tone`: `DEFAULT`·`FORMAL`·`FRIENDLY`·`BRIEF`, 없으면 `DEFAULT`). 안 고르면 지금과 똑같이 동작한다. 말투는 지시문의 말투 문장만 바꾸고 사실(시각·장소·대상)을 바꾸지 않는 규칙은 그대로다. 그 밖의 값은 400이고 운영자의 글은 지시문에 들어가지 않는다. 마지막으로 고른 말투는 그 브라우저(localStorage)에만 기억한다. DB·설정값 변화 없음. **(2026-12-09 추가)** 다섯 번째 칩 "내 말투 + 이모지"(`OWN`): 운영자의 말투(존댓말·반말, 끝맺음, 표현, 줄 순서)를 그대로 두고 맞춤법만 손본 뒤 내용에 맞는 이모지를 줄 끝에 3~6개 더한다. "[변경]" 줄에는 넣지 않는다.

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 하루 상한 | 행사 30·조직 100 / 더 낮게 / 없음 | 행사 30·조직 100 | 1회 약 $0.03~0.06(추정, 아래)이라 하루 최대 행사당 약 $2. `.env`로 바꾼다 |
| 2 | 본문의 사람 이름 | 그대로 보냄 / 이름 가리기 | 그대로(전화·이메일만 가림) | 공지에 적힌 이름은 참가자에게 공개될 글이다. 가리면 "OO 집사님께 문의"가 깨진다 |
| 3 | 재위탁·개인정보 처리방침 | 이 PR과 별개로 처리방침에 공급자 추가 / 보류 | 처리방침 문구 갱신을 후속 이슈로 | 공지 본문만 가므로 참가자 데이터 재위탁은 아니라고 보지만 법률 검토는 DEC-066 OPEN 그대로 |
| 4 | 기본 모델 | `claude-opus-5-5` / 더 싼 모델 | `claude-opus-5-5` | 한국어 문장 품질 우선. `.env`의 `SCENE_AI_MODEL`로 바꾼다 |

### 예상 토큰과 비용 (추정, 실제 호출로 재지 않음)

지시문 약 700~900토큰 + 출력 형식 약 150토큰 + 공지(보통 300~800자) 약 300~800토큰 → **입력 1,200~2,000토큰**. 제목·본문·공유 문구 약 400~1,200토큰과 짧은 사고 → **출력 600~2,000토큰**. `claude-opus-5-5`(입력 $4·출력 $20 / 100만 토큰)로 **1회 약 $0.017~0.048**. 키를 넣은 뒤 서버 로그의 `inputTokens`·`outputTokens`로 실제 값을 확인한다.

### Alternatives

- **TypeSafe Jev:** 분류만 하고 글을 만들지 않는다.
- **화면에서 직접 API 호출:** 키가 브라우저에 노출된다.
- **결과를 서버 `DRAFT`로 저장:** 버려진 초안이 공지 목록에 쌓인다(C7과 같은 이유).
- **자리표시 없이 그대로 보내기:** 공지에는 운영진 전화번호가 자주 들어간다. 가려도 다듬기 품질은 같다.
- **메모리 카운터로 상한:** 재시작하면 0이 된다. 표 하나로 충분하다.

### Consequences

- 되돌리기: `.env`의 `ANTHROPIC_API_KEY`를 비우고 `docker compose up -d backend`면 버튼이 사라진다. 코드를 되돌려도 표는 남는다(더하기만 한 V36).
- 계약: [api.md "공지 다듬기"](../../backend/docs/api.md#공지-다듬기), 운영: [홈서버 운영](../devops/home-server.md) §5 "공지 다듬기 키".
- 서버: `backend/src/main/java/app/scene/event/notice/polish/`, `V36__ai_daily_calls.sql`. 화면: `frontend/src/components/notices/NoticePolish.tsx`, `frontend/src/api/noticePolish.ts`.
- 밖으로 나가는 연결이 생긴다: `api.anthropic.com`(443).
- 확인하지 못한 것: 실제 API 호출(키 없음), 실제 한국어 결과 품질, 실제 휴대폰 클릭. 홈서버에 키를 넣은 뒤 사용자가 확인한다.

### Follow-up 2026-12-14 — 시간 제한·기능별 모델 (#1182)

모든 AI 기능에 적용한다.

- **한 번, 재시도 없이, 최대 85초.** ~~한 번 30초(SDK 재시도 1회 포함)~~ → 공용 클라이언트(`AnthropicClients`)는 재시도하지 않고, `scene.ai.timeout`은 기본·최대 85초다. nginx는 AI 경로(공지 다듬기, 업무·체크리스트 추천, 회고 초안, 지금 할 일 묻기, 시트 AI 채팅, 일정 붙여넣기, 명찰 AI)에서 95초를 기다려 Cloudflare의 100초보다 먼저 답한다. 이전에는 30초를 넘는 답이 nginx에서 끊겨 화면에 오류가 뜨고, 서버는 그 뒤 재시도로 비용만 썼다. 조 자동 편성은 그대로 20초 뒤 규칙 배분(DEC-103)이다.
- **기능별 모델.** 기본은 `SCENE_AI_MODEL`(`claude-opus-5-5`) 그대로다. `SCENE_AI_MODELS_<기능>`(예: `SCENE_AI_MODELS_NOTICEPOLISH`)으로 한 기능만 다른 모델을 쓸 수 있다. 크레딧(#857)은 그 기능의 모델 값으로 깎고, Sonnet 5.5·Haiku 5.5 요율을 기본으로 둔다(1크레딧 ≈ 0.004 USD 유지). 더 싼 모델로 바꾸는 것은 품질을 써 보고 운영자가 정한다.
- DB 변경 없음.

### Follow-up 2026-12-23 — AI 지시문을 어느 행사에나 맞게 자세히 쓴다 (#1361)

준비 일정 추천(DEC-100, #1359)을 뺀 모든 AI 기능에 적용한다.

- 사용자: 첫 줄에 "수련회, 캠프, 단기선교"라고 적으면 AI가 그쪽으로 기운다. 다른 지시문도 모두 고치자.
- 첫 줄에서 행사 종류 예시와 "처음 운영하는 사람"을 뺀다. 먼저 파악할 것, 고르는 기준, 쓰는 방식 순서로 적는다. 일부 정보만 보고 있다거나 없다고 단정하지 않게 한다. 시트 채팅의 수식 규칙은 그대로 둔다.
- 말투 "친근하게"에서 "청년부 단체방"을 뺀다. 공유 문구의 마지막 줄은 고른 말투로 쓴다.
- **더 보내는 정보**(전화번호·이메일은 가리거나 뺀다): 체크리스트 추천(DEC-100 #1072)에 행사명·기간·시기·장소·목적·대상, 회고 초안(DEC-101)에 목적·대상, 명찰 만들기(DEC-119)에 행사 종류·대상·조 편성 사용 여부. "다음 할 일"(DEC-122)은 그대로 행사명을 보내지 않는다.
- 회고 초안은 체크인이 한 건도 없으면 "0명 (0%)" 대신 "기록 없음"으로 보낸다. 쓰지 않은 것을 아무도 안 온 것으로 읽지 않게 한다.
- 공지 다듬기는 고른 받는 사람을 모두 보낸다(`EVERYONE`·`LEADERS_STAFF`). 전에는 첫 번째만 보냈다.
- 답의 형식과 서버 검증, 화면, DB는 그대로다. 지시문이 길어져 입력 토큰이 조금 는다. 실제 결과는 배포 뒤 확인한다.

## DEC-100 — 준비 업무 "추천 받기"는 행사 종류·기간·장소와 이미 있는 업무 제목만 Claude API로 보내 업무 후보와 체크 항목을 받고, 운영자가 고른 것만 만든다

**Date:** 2026-12-04

**Status:** PROPOSED (사용자가 2026-12-04 승인한 범위 "준비 업무 추천", DEC-066의 C1. 상위 [#615](https://github.com/BeomhyunPark/SCENE/issues/615), 정책 #618. 아래 결정 대기는 추천안으로 만들었고 PR 검토에서 확인받는다)

### Context

DEC-066은 C1(준비 업무 추천)을 첫 AI 범위로 골랐고, 지금은 고정 템플릿 목록(`TaskSuggestionPanel`, 행사 종류·기간 구간만 본다)이 비어 있는 업무 화면에서 열린다. 템플릿은 이 행사의 장소·남은 기간·이미 만든 업무를 보지 못하고, 체크 항목도 저장하지 못한다("체크 항목은 아직 저장되지 않아요"). 공급자는 DEC-099가 정한 Claude API를 같은 설정(`scene.ai`)으로 쓴다.

### Decision

1. **누가 언제.** `TASK_WRITE`가 있는 운영자가 준비 업무 화면의 "추천 업무" 영역에서 "추천 받기"를 누르면, 행사 정보에 맞춘 업무 후보(제목, 체크 항목 몇 개, 필요하면 기한)가 체크 목록으로 나온다. 운영자가 고른 것만 "선택한 업무 추가"로 만들어진다. 새 화면을 만들지 않고 기존 추천 영역 안에 버튼 하나를 더한다. 템플릿 목록은 그대로 두고, AI 결과가 오면 같은 목록 자리를 채운다(운영자가 같은 것을 두 번 보거나 입력하지 않는다).
2. **보내는 것.** 행사명(2026-12-23 Follow-up), 행사 종류(코드의 한국어 이름), 기간 일수, 행사 시작까지 남은 날(진행 중·지남이면 그 상태), 장소 이름, 이미 있는 업무 제목(중복 피하기, 전화·이메일은 DEC-099의 `ContactMask`로 가림). **참가자 정보·운영자 이름은 보내지 않는다.** 날짜 계산은 코드가 하고 모델에는 날짜 값을 주지 않는다.
3. **AI 출력은 구조화 출력이다.** 후보 최대 10개, 후보마다 `title`(60자 이하), `checklist`(최대 ~~5개~~ 3개, #1363, 각 80자 이하), `daysBefore`(행사 N일 전에 끝낼 일이면 0~365 정수, 아니면 없음). 서버가 검증하고(빈 값·길이·개수 초과는 자르거나 버림, 이미 있는 제목과 같은 후보는 버림) 기한은 **코드가** `행사 시작일 − N일`로 바꾼다. 오늘보다 이전이거나 시작일이 없으면 기한을 넣지 않는다.
4. **만들기는 기존 경로다.** 화면이 후보마다 `POST /tasks`를 부른다. 체크 항목을 만드는 HTTP가 없었으므로(api.md "체크 항목을 추가하는 HTTP는 없다") `POST /tasks`가 선택 필드 `checklist`(문자열 배열, 최대 20개, 각 1~200자)를 받아 업무와 같은 트랜잭션에서 항목을 만든다. 그 외 새 쓰기 경로는 없다. 이 필드는 템플릿 추천에도 쓰여, "체크 항목은 아직 저장되지 않아요" 문구를 없앤다.
5. **추천은 미완료로 보이지 않는다(DEC-025).** 고르기 전에는 아무것도 저장되지 않고, 고르지 않은 후보는 흔적이 없다. 만든 업무는 보통 업무처럼 `TODO`다.
6. **하루 상한·키·로그는 DEC-099와 같다.** 같은 `scene.ai` 설정(`ANTHROPIC_API_KEY`, `SCENE_AI_MODEL`, 시간 초과 30초)과 `ai_daily_calls` 표(기능 이름 `TASK_SUGGEST`, 행사 30·조직 100번/일, 부르기 전에 센다. DB 마이그레이션 없음)를 쓴다. 키가 없으면 버튼이 없다. 실패는 `502 AI_FAILED`, 상한은 `429 AI_DAILY_LIMIT`이고, 화면은 한 줄만 보인다: "추천을 받지 못했어요. 직접 추가해 주세요." / "오늘은 더 추천받을 수 없어요." 로그는 행사 id·모델·결과·토큰 수·걸린 시간뿐이고 글은 남기지 않는다. audit는 남기지 않는다(저장이 없고, 만들기는 기존 업무 만들기다).
7. **권한은 업무 쓰기(`TASK_WRITE`)다.** 보관된 행사는 `409 EVENT_ARCHIVED`.
8. **화면은 버튼 하나와 한 줄.** 횟수·토큰·모델 이름·"AI" 설명 문단을 두지 않는다. 버튼 이름은 "추천 받기".

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 행사 이름을 보낼까 | 보냄 / 안 보냄 | 보냄(사용자 2026-12-23) | 연도·부서·행사 성격이 담겨 후보가 행사에 맞는다. 전화·이메일은 가린다 |
| 2 | 기한을 넣을까 | 넣음 / 안 넣음 | 넣음(`daysBefore`를 코드가 날짜로) | 월 달력(#475)에 바로 놓인다. 지난 날짜는 넣지 않는다 |
| 3 | 비운 화면에서 자동으로 부를까 | 버튼만 / 자동 | 버튼만 | 열 때마다 비용이 들지 않는다. 템플릿은 그대로 먼저 보인다 |
| 4 | 처리방침 | 후속 이슈 | 후속 이슈 | 보내는 것이 행사 종류·기간·장소·업무 제목이라 참가자 재위탁은 아니라고 보지만 법률 검토는 DEC-066 OPEN 그대로 |

### 예상 토큰과 비용 (추정, 실제 호출로 재지 않음)

지시문 약 600토큰 + 출력 형식 약 150토큰 + 행사 정보와 업무 제목 약 100~600토큰 → **입력 약 850~1,350토큰**. 후보 10개×(제목+체크 5개) 약 700~1,300토큰과 짧은 사고 → **출력 약 1,000~2,000토큰**. `claude-opus-5-5`(입력 $4·출력 $20 / 100만 토큰)로 **1회 약 $0.023~0.045**. 실제 값은 키를 넣은 뒤 서버 로그의 `inputTokens`·`outputTokens`로 확인한다.

### Alternatives

- **템플릿만 늘리기:** 장소·남은 기간·이미 있는 업무를 볼 수 없다.
- **열 때 자동 호출:** 비용이 들고 DEC-025("안 쓴 것은 미완료가 아니다")의 취지와 어긋나게 화면이 AI 결과로 바뀐다.
- **체크 항목용 새 HTTP(`POST …/items`):** 만들기마다 호출이 늘고 업무만 남는 중간 상태가 생긴다. `POST /tasks`에 `checklist`를 더하는 쪽이 한 번에 끝난다.
- **모델이 날짜를 직접 계산:** 날짜 계산은 틀리기 쉽다. 코드가 한다.

### Consequences

- 되돌리기: `ANTHROPIC_API_KEY`를 비우면 버튼이 사라진다. `POST /tasks`의 `checklist`는 선택 필드라 기존 호출에 영향이 없다. 표 변경 없음.
- 계약: [api.md "준비 업무 추천"](../../backend/docs/api.md#준비-업무-추천). 서버: `backend/src/main/java/app/scene/event/task/suggest/`, 공통: `app/scene/ai/`. 화면: `frontend/src/components/TaskSuggestionPanel.tsx`, `frontend/src/api/taskSuggest.ts`.
- 확인하지 못한 것: 실제 API 호출(키 없음), 실제 한국어 결과 품질, 실제 서버 클릭.

### Follow-up (2026-12-10): 업무 하나의 체크리스트를 제목·설명으로 추천받는다 (#1072)

사용자 제안: 체크리스트를 일일이 적는 대신 업무 설명을 보고 AI가 체크 항목을 뽑는다. 아래 두 가지는 사용자가 골랐다(2026-12-10).

- **누가 언제.** 항목을 고칠 수 있는 사람(DEC-062 Follow-up 2026-12-10: `TASK_WRITE` 또는 담당자)이 업무 상세에서 "AI로 체크리스트 추천"을 누르면 항목 후보가 나오고, 고른 것만 "선택한 항목 추가"로 `POST …/items`를 거쳐 들어간다. 버튼은 업무 상세에만 둔다(사용자 결정). 완료·취소된 업무, 보관된 행사, 20개가 찬 업무, 키가 없을 때는 버튼이 없다.
- **보내는 것은 A안(사용자 결정).** 버튼을 누를 때만 행사 종류·업무 제목·설명·이미 있는 항목을 보낸다. 전화번호·이메일은 DEC-099처럼 `[연락처N]`으로 가리고 돌아온 항목에서 되돌린다. 설명에 적힌 사람 이름은 그대로 간다(위 3의 "업무 제목은 보내지 않는다"를 이 기능에 한해 넓힌다. 운영자가 직접 누르는 요청이라 공지 다듬기와 같다). B안(제목·행사 정보만)은 위 "추천 받기"와 결과가 거의 같아 채택하지 않았다.
- **같은 기반.** `scene.ai` 설정, 하루 상한 표(기능 `TASK_CHECKLIST`), AI 크레딧, 공통 `AnthropicClients`. 구조화 출력은 항목 3~8개, 서버가 8개·80자·남은 자리로 자르고 이미 있는 항목과 같은 것을 버린다. 표 변경 없음. 계약은 [api.md](../../backend/docs/api.md)의 `checklist-suggest`.

### Follow-up (2026-12-25): 새 할 일 만들기에서도 체크리스트를 추천받는다 (#1459)

- 사용자: "여기에 ai 로 체크리스트 만들기 있어야 하는데 왜 없지?" 위 #1072의 "버튼은 업무 상세에만 둔다"를 바꾼다.
- 만들기 창은 아직 저장 전이라 적은 제목·내용·항목·팀을 요청에 담아 보낸다. 보내는 정보와 상한은 상세와 같다. DB 변경 없음.
- 받은 항목은 고르는 단계 없이 체크리스트 줄로 바로 들어간다. 줄은 체크된 채로 나오고, 체크를 푼 줄은 할 일에 넣지 않는다(사용자 2026-12-25: "체크 선택된 채로 나와야하는거 아닐까"). 직접 적은 줄도 같다. 저장된 할 일에서는 모두 하기 전(빈 네모)으로 시작한다. 저장 전 줄이라 고치거나 지울 수 있고, 고르는 칸을 열어 둔 채 "할 일 만들기"를 눌러 추천이 빠지는 일이 없다.

### Follow-up (2026-12-23): 행사명도 보낸다

- 사용자: 행사명에는 대부분 "2027년 OO부 XXX"처럼 연도·부서·행사 이름이 들어가 중요한 정보다.
- 업무 추천은 종류와 상관없이 행사명을 함께 보낸다. 장소처럼 전화번호·이메일은 `[연락처N]`으로 가린다. 행사명에 적힌 사람 이름은 그대로 간다.
- 지시문에 행사명은 대상과 내용을 짐작하는 데 쓰고 업무 제목에 옮겨 적지 않는다고 더한다.
- 업무 하나의 체크리스트 추천과 "다음 할 일"은 그대로다.

### Follow-up (2026-12-23): 추천 지시문을 순서와 기준으로 자세히 쓴다 (#1359)

- 사용자: 지시문이 마음에 들지 않으니 더 자세하게 지시하자.
- 첫 줄에서 "수련회, 캠프, 단기선교"와 "처음 준비하는 운영자"를 뺀다. 특정 종류나 초보용 후보로 기울지 않게 한다.
- 순서: 어떤 행사인지 파악 → 할 일 고르기 → 제목 → 체크 항목 → 기한. "기타"·"미정"이면 행사명과 목적을 가장 중요하게 본다. 기간이나 장소만 보고 숙소·차량이 필요 없다고 단정하지 않고, 알 수 없으면 운영자가 정하는 일로 넣는다(사용자 2026-12-23). 어느 행사에나 붙는 일("역할 분담", "최종 점검")은 넣지 않는다.
- **지난 회고(#1202)는 그 행사명과 함께 보낸다(사용자 승인 2026-12-23).** 행사명은 이번 행사명처럼 연락처만 가린다. "기타"끼리는 체육대회와 바자회처럼 다른 행사일 수 있어, 성격이 다르면 회고를 쓰지 않게 지시한다. 2,000자가 넘는 회고는 "다음에는"과 "아쉬운 점"을 먼저 남긴다. 이 제목이 없는 글은 앞에서부터 자른다.
- 그 밖의 보내는 정보, 답의 형식, 서버 검증은 그대로다. 지시문은 약 760자에서 2,170자쯤이 된다. 실제 토큰과 결과 품질은 배포 뒤 확인한다.

### Follow-up (2026-12-23): 추천을 완성되는 대로 하나씩 보여 준다 (#1363)

- 사용자: 추천을 기다리는 시간이 길 것 같으니 줄이자. 스트리밍, 체크리스트 줄이기, 첫 항목까지 시간 재기를 함께 한다(사용자 승인 2026-12-23).
- 행사 만들기에서 "준비 일정 추천받고 만들기"를 누르면 행사를 만든 뒤 바로 ③ "준비 일정"으로 넘어가고, 할 일이 완성되는 대로 하나씩 뜬다. 할 일 화면의 "AI에게 추천받기"도 같다. "할 일 넣기"는 추천이 끝나야 누를 수 있고, "건너뛰기"는 기다리지 않고 누를 수 있다.
- 중간에 끊기면 받은 할 일은 남고 "추천을 다 받지 못했어요." 한 줄과 "다시 추천받기"를 보인다. 크레딧은 끝까지 받은 답만 깎는다(전과 같음). 무료 첫 추천도 끝까지 받아야 쓴 것으로 센다.
- 체크 항목은 후보마다 2~5개에서 2~3개로 줄인다. 행사 만들기 화면에는 제목과 날짜만 보이는데 답의 대부분이 체크 항목이었다. 더 필요하면 할 일에서 "AI로 체크리스트 추천"을 쓴다.
- 모델은 그대로다. 서버 로그의 `firstMs`(첫 후보까지)와 `ms`(전체)를 본 뒤 정한다. 새 라이브러리는 쓰지 않는다(공식 Java SDK의 스트리밍).
- 확인하지 못한 것: 실제 API 호출과 걸린 시간, Cloudflare를 거친 운영 환경에서 하나씩 도착하는지. 배포 뒤 확인한다.

---

## DEC-101 — 회고 "초안 받기"는 끝난 행사의 흐름을 코드가 센 숫자로 Claude API에 한 번 보내 잘된 점·아쉬운 점·다음에는 초안을 받고, 운영자가 고쳐서 저장한다

**Date:** 2026-12-04

**Status:** PROPOSED (사용자가 2026-12-04 승인한 AI 기능 C6 "회고 초안". 상위 [#613](https://github.com/BeomhyunPark/SCENE/issues/613), 정책 #614. 아래 결정 대기는 추천안으로 만들었고 PR 검토에서 확인받는다)

### Context

회고는 행사가 끝난(ENDED) 상태에서만 저장되는 행사당 하나의 공유 글이고 버전으로 저장한다(#237, `RetrospectiveService`). 수련회가 끝나면 운영자는 지쳐 있고, 빈 칸 앞에서 무엇이 있었는지 다시 떠올리기 어렵다. 그 사이 행사의 흐름(일정을 몇 번 다시 공개했는지, 공지를 언제 몇 개 냈는지, 준비 업무가 얼마나 끝났는지, 신청·도착·조 편성 숫자)은 이미 SCENE에 쌓여 있다. [AI 기능 제안](ai-feature-proposal.md) C6 A안(LLM이 업무·공지·일정으로 회고 초안)을 [DEC-099](#dec-099--공지-다듬기는-운영자가-쓴-제목본문을-claude-api로-한-번-보내-공지문과-단체-대화방-공유-문구-초안을-받고-운영자가-고쳐서-발행한다)의 기반 위에 만든다.

### Decision

1. **누가 언제.** 행사가 끝난 뒤 회고를 쓸 수 있는 운영자(회고 저장과 같은 `EVENT_UPDATE`)가 회고 화면에서 "초안 받기"를 누르면 "잘된 점 / 아쉬운 점 / 다음에는" 초안이 편집 칸에 채워진다. **저장하지 않는다.** 운영자가 고쳐서 기존 "저장"을 눌러야 남고, 저장은 기존 버전 규칙(#237)을 그대로 따른다.
2. **보내는 재료는 코드가 만든 요약 한 덩어리다.** 서버가 DB에서 읽어 숫자로 세고 정해진 문장으로 만든다.
   - 행사: 이름, 종류(수련회 등), 기간(시작·끝 날짜, 며칠).
   - 신청: 지금 신청한 사람 수, 신청 취소 수.
   - 도착: 체크인한 사람 수(신청 중 비율은 코드가 계산).
   - 조 편성: 조 수, 배정된 사람 수, 조장 수, 조 편성 공개 횟수.
   - 일정: 공개 횟수와, 처음 공개 뒤 다시 공개한 회마다 시각과 "변경·추가·취소" 항목을 **일차·시작 시각·종류(식사·집회 등)·바뀐 칸(시각·장소 등)으로만** 적는다. 일정 제목·장소·설명은 보내지 않는다.
   - 공지: 발행한 공지의 **제목**과 처음 발행 시각. 제목 속 전화번호·이메일은 `ContactMask`로 `[연락처1]`처럼 가려 보낸다(돌아온 글에 되돌리지 않는다. 회고에 연락처가 다시 나올 이유가 없다).
   - 준비 업무: 전체·완료·진행 중·할 일·취소 개수, 마감일이 있는 업무 중 마감 뒤에 끝냈거나 아직 못 끝낸 개수.
3. **보내지 않는 것.** 참가자 이름·전화·신청 답·취소 사유·운영 메모·체크인 취소 사유, 운영자 이름(필요하면 "운영자"라는 역할로만), 조·방 이름, 업무 제목·체크 항목, 일정 제목·장소·설명, 지금 회고 글. 이름이 섞일 수 있는 운영자 자유 글은 기본으로 보내지 않는다(공지 제목은 참가자에게 이미 공개된 글이라 예외로 두고 연락처만 가린다).
4. **한 번에 너무 많이 보내지 않는다.** 일정 다시 공개는 최근 20회, 공지는 30개까지, 공지 제목은 60자까지. 넘는 것은 "외 n회"처럼 숫자만 적는다.
5. **출력.** 구조화 출력으로 세 목록(잘된 점·아쉬운 점·다음에는, 각 1~5줄)을 받는다. 지시: 한국어 해요체 짧은 문장, 재료에 있는 숫자만 쓰고 숫자·사실을 지어내지 않는다, 재료에 없는 사람·사건을 만들지 않는다, 재료가 적으면 줄도 적게. 서버가 세 목록을 "잘된 점 / - … / 아쉬운 점 / - … / 다음에는 / - …" 일반 글로 이어 붙여 돌려준다. 회고 글 상한(10,000자)을 넘거나 세 목록이 모두 비면 실패로 본다.
6. **공급자·키·상한·실패·로그는 DEC-099를 그대로 쓴다.** 같은 `scene.ai` 설정(키·모델·시간 제한), 키가 없으면 버튼이 없고 POST는 404, 같은 하루 상한(행사 30·조직 100, 표 `ai_daily_calls`, 기능 이름 `RETRO_DRAFT`로 따로 센다), 부르기 전에 센다. 실패는 `502 AI_FAILED`, 상한은 `429 AI_DAILY_LIMIT`. 서버 로그는 행사 id·모델·결과·토큰 수·걸린 시간뿐이고 재료·초안 글은 남기지 않는다. audit는 남기지 않는다(저장하면 기존 `EVENT_RETROSPECTIVE_UPDATED`가 남는다). DB 변경은 없다.
7. **권한·상태.** 회고 저장과 같다: `EVENT_UPDATE`가 없으면 403, 행사가 ENDED가 아니면 409 `INVALID_STATE_TRANSITION`, 보관됐으면 409 `EVENT_ARCHIVED`. 화면은 저장할 수 있을 때만 버튼을 보인다.
8. **이미 글이 있을 때.** 편집 칸에 글이 있으면 "지금 글을 초안으로 바꿀까요?" 확인 뒤 바꾸고, 바꾼 뒤 "되돌리기" 한 번으로 누르기 직전 글로 돌아간다(DEC-099 §7과 같은 되돌리기). 칸이 비어 있으면 확인 없이 채운다.
9. **화면은 버튼 하나와 결과 한 줄.** 버튼 "초안 받기", 결과 줄 "초안을 채웠어요. 고쳐서 저장해 주세요." + "되돌리기". 실패: "초안을 받지 못했어요. 적은 내용은 그대로예요." 상한: "오늘은 더 받을 수 없어요. 적은 내용은 그대로예요." 횟수·토큰·재료 목록은 화면에 두지 않는다.

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 일정 변경 요약 | 종류·일차·시각·바뀐 칸만 / 일정 제목도 | 종류·일차·시각·바뀐 칸만 | 제목에 강사 이름 등이 들어갈 수 있다. 제목을 보내면 초안이 더 구체적이다 |
| 2 | 준비 업무 | 개수만 / 못 끝낸 업무 제목도 | 개수만 | 제목을 보내면 "다음에는"이 구체적이지만 사람 이름이 섞일 수 있다 |
| 3 | 하루 상한 | 공지 다듬기와 같은 숫자를 기능별로 / 두 기능 합산 | 같은 숫자, 기능별로 따로 | 회고는 행사당 몇 번이면 충분해 실제로 닿을 일이 없다 |

### 예상 토큰과 비용 (추정, 실제 호출로 재지 않음)

지시문 약 700토큰 + 출력 형식 약 150토큰 + 재료(공지 10개·다시 공개 5회 정도) 약 400~900토큰 → **입력 1,300~1,800토큰**. 세 목록 약 300~700토큰과 짧은 사고 → **출력 500~1,500토큰**. `claude-opus-5-5`(입력 $4·출력 $20 / 100만 토큰)로 **1회 약 $0.015~0.037**. 키를 넣은 뒤 서버 로그의 `inputTokens`·`outputTokens`로 확인한다.

### Alternatives

- **참가자 신청 답·운영 메모까지 보내기:** 초안은 풍부해지지만 참가자 데이터 재위탁이 된다(DEC-066 Hard rule, OPEN).
- **기록(DEC-094) 목록을 그대로 보내기:** 한 줄마다 참가자·운영자 이름이 있다.
- **AI 없이 숫자 요약만 칸에 채우기:** 가능하지만 "잘된 점·아쉬운 점"으로 나누는 말이 없다. 재료 요약 코드는 그대로 쓸 수 있다.
- **초안을 서버에 저장:** 회고는 하나의 공유 글이라 저장하면 다른 운영자의 글을 덮는다.

### Consequences

- 계약: [api.md "회고 초안"](../../backend/docs/api.md#회고-초안). 운영: 키는 DEC-099와 같아 따로 할 일이 없다.
- 서버: `backend/src/main/java/app/scene/event/retrospective/draft/`. DEC-099의 `AiProperties`·`AiDailyCalls`·`ContactMask`는 `event.notice.polish`에 둔 채 쓰고(같은 시기에 다른 AI 기능이 그 패키지를 고치고 있어 옮기지 않는다), 함께 쓰는 공통 패키지로 옮기는 것은 그 작업들이 합쳐진 뒤 한 번에 한다.
- 화면: `frontend/src/components/RetrospectiveDraft.tsx`, `frontend/src/api/retrospectiveDraft.ts`.
- 확인하지 못한 것: 실제 API 호출(키 없음), 실제 한국어 결과 품질, 실제 휴대폰 클릭.

---

## DEC-102 — 조직 메뉴의 알림은 조직 자체의 알림이고, 조직 Owner만 받는다

**Date:** 2026-12-04

**Status:** CONFIRMED (사용자 결정 2026-12-04, [#604](https://github.com/BeomhyunPark/SCENE/issues/604)). DEC-080의 "알림은 행사 단위, 조직 목록은 범위 밖"에 조직 알림을 더한다. 행사 알림은 그대로다.

### Context

조직 메뉴의 "알림"은 "알림은 행사 안에서 봐요"라는 안내만 보여 줬다. 사용자 지적: "이렇게 말할 바에 그냥 처음에 알림 탭을 안 켜두면 되잖아." 이어서 조직에 알림 탭을 둘 거면 행사 알림이 아니라 조직 자체의 알림(멤버 가입 수락, 멤버 탈퇴 같은 것)이 들어가야 한다고 정했다.

**누가 언제 쓰는가:** 조직 Owner가 조직 메뉴에서, 조직에 새 행사가 생기거나 멤버가 들어오고 나갔는지 확인한다.

### Decision

1. **받는 사람은 활성 조직 `OWNER`만이다.** `ADMIN`·`MEMBER`에게는 메뉴에 알림이 보이지 않고, 주소로 들어와도 서버가 `403 FORBIDDEN`으로 막는다.
2. **첫 단계에 만드는 알림은 이미 있는 동작 세 가지다.** 새 행사가 만들어짐(`SPACE_EVENT_CREATED`), 초대를 수락해 멤버가 들어옴(`SPACE_MEMBER_JOINED`), 멤버가 조직을 나감(`SPACE_MEMBER_LEFT`). 그 일을 한 사람 본인은 받지 않는다. 같은 트랜잭션에서 넣어 실패하면 알림도 없다.
3. **조직 가입 요청의 알림은 이번에 만들지 않는다.** 가입 요청(조직 검색, 요청, Owner 수락·거절)은 지금 코드에 전혀 없어 별도 작업으로 DEC-037에 따라 만든다. 그때 `kind`를 하나 더하면 같은 목록에 뜬다(사용자 결정 2026-12-04: 알림 먼저, 가입 흐름은 다른 세션).
4. **행사 알림과 따로 저장한다.** `space_notifications` 표(행사 id 없음, 받는 사람은 Owner 한 사람씩). 같은 종류를 하나로 합치지 않고 일어난 일마다 한 줄이다. 목록은 행사 알림과 같은 모양(최신순, 읽음, 읽지 않은 수 100에서 멈춤)이다.
5. **화면.** 조직 메뉴의 알림은 Owner에게만 보이고 읽지 않은 수 배지를 단다. 목록의 줄을 누르면 행사 또는 멤버 화면으로 가고 읽음이 된다. 비어 있으면 한 줄만 둔다.

### 범위 밖

조직 가입 요청과 그 알림, 푸시·이메일 전달, `ADMIN`이 받는 알림, 역할 변경·내보냄 알림(그 동작이 생기면 같은 방식으로 더한다), 보관·삭제 정책.

### Consequences

- 서버 `space/notification/`(`SpaceNotifications`, `SpaceNotificationController`), Flyway `V37__space_notifications.sql`(더하기만). 알림이 생기는 곳은 `OperatorEventCommandService#create`, `SpaceInvitationService#accept`, `MembershipLeaveService#leave`다. 계약은 [api.md "조직 알림"](../../backend/docs/api.md#조직-알림).
- 화면 `OrgNotifications.tsx`, `useOrgNotifications.ts`, `operatorMenu.ts`. 테스트 `SpaceNotificationsIT`, `OrgNotifications.test.tsx`, `OperatorShell.test.tsx`.
- 확인하지 못한 것: 서버를 띄운 실제 클릭, 운영 DB에서의 이관. 조직 알림 만들기가 행사 만들기·초대 수락·탈퇴와 같은 트랜잭션이라 기존 통합 테스트(Testcontainers)는 도커가 있는 곳에서 다시 돌려야 한다.

### Evidence

현 결정 2026-12-04. [#604](https://github.com/BeomhyunPark/SCENE/issues/604) 사용자 결정. 근거 결정은 DEC-037, DEC-076, DEC-080, DEC-097이다.

---

## DEC-103 — 조 "자동 편성"은 운영자가 조장을 먼저 정한 뒤 AI가 미배정 참가자를 성별은 고르게·또래는 섞어 작업본에 나누고, 코드가 결과를 검사·보정하며, 사람이 고쳐 공개한다

**Date:** 2026-12-04

**Status:** PROPOSED (사용자가 2026-12-04 기존 결정을 바꿔 시도하기로 함. 상위 [#627](https://github.com/BeomhyunPark/SCENE/issues/627), 정책 [#628](https://github.com/BeomhyunPark/SCENE/issues/628). 결정 대기는 추천안으로 만들었고 PR 검토에서 확인받는다)

### Context

[제품 정의](PRODUCT_DEFINITION.md) §5.5는 조 편성에 Algorithmic Assignment를 전제하지 않았고, DEC-066은 C3(조 편성 균형)을 "AI 없이 코드로만"으로, DEC-072 범위 밖은 "자동 배정, 조 사이 균형 추천"을, [로드맵](retreat-2027-roadmap.md) 7절은 "조·숙소 자동 편성"을 범위 밖으로 두었다. 그런데 200명 안팎의 수련회에서 운영자가 한 사람씩 끌어 놓아 성별·또래를 맞추는 일은 몇 시간이 걸리고, 실제 판단(관계·돌봄·예외)은 그 뒤 손으로 고치는 단계에서 한다. 사용자는 2026-12-04에 **조장은 사람이 정하고, 나머지 미배정 참가자의 첫 배치만 AI가 만들어 작업본에 넣는** 방식을 시도하기로 했다. AI 기반(키·하루 상한·로그 규칙)은 DEC-099가 이미 만들었다.

### Decision

1. **§5.5와 로드맵 범위를 이렇게 바꾼다: "AI는 초안, 사람이 확정".** 자동 편성은 작업본(DEC-072 §1)에만 쓴다. 공개는 기존 "참가자에게 공개" 확인 창을 운영자가 눌러야만 한다(DEC-040). 조장 지정, 이미 배정된 사람, 조 이름·순서는 건드리지 않는다. §5.5가 지키려던 관계·돌봄 판단은 (a) 조장을 사람이 정하고 (b) 결과를 사람이 고친 뒤 공개하는 두 단계에 남는다. 숙소(방) 자동 배정은 이 DEC가 아니라 **DEC-105**(숙소 자동 배정, 브랜치 `feat/room-auto-assign`)가 정한다: 방은 같은 조끼리, 무조건 동성, 조가 섞이는 방은 최소로(상한 없음). 그래서 이 DEC의 조 작업본이 숙소 자동 배정의 입력이 된다. 조를 다시 나누면 방 배정도 다시 확인한다.
2. **누가 언제.** `GROUP_WRITE`가 있는 운영자가 조를 만들고 조마다 조장을 한 명씩 고른 뒤, 편성판 미배정 목록 머리의 "자동 편성"을 누른다. 미배정 참가자가 모두 조에 들어가고 한 줄 결과가 보인다. 운영자는 기존 끌어 놓기로 고친다.
3. **막는 조건.** 조가 없거나 **조장이 비어 있는 조가 하나라도 있으면** 버튼을 누를 수 없고 그 아래 한 줄 "조마다 조장을 먼저 정해 주세요."가 보인다. 서버도 같은 조건이면 `409 INVALID_STATE_TRANSITION`(`reason: GROUP_LEADER_MISSING`). 미배정이 0명이면 버튼이 없다. 행사 `ENDED`·`ARCHIVED`는 다른 편성 쓰기와 같다.
   - (2026-12-10 → DEC-112) 조장은 "조장 정하기"에서 여러 명을 한 번에 임명하고 조가 저절로 생긴다. 막는 조건은 조장만 보고 부조장은 요구하지 않는다.
   - (2026-12-23) 모든 조가 보이는 "간단히 보기"에서 새로 배정된 사람이 한 명씩 자기 조로 날아가고, 1초쯤 뒤 보던 "조별 카드"로 돌아온다(사용자 결정). 날아가는 시간은 2초 안이고, 누르면 바로 건너뛴다. 움직임 줄이기를 켠 기기에서는 바로 조별 카드에 결과가 보인다.
4. **AI에 보내는 것(가명 속성만).** 사람: 요청마다 새로 섞어 매긴 임시 번호(`P1`, `P2`…), 성별(남·여·모름), 또래 코드, 새가족 여부(질문이 있을 때), 참석 구간(`FULL`·`PARTIAL`·`WORSHIP_ONLY`). 조: 조 번호(1부터, 화면 순서)와 조장의 같은 속성. **이름·전화·신청 답(그 밖의 질문)·운영 메모·중그룹·셀·participantId·조 이름은 보내지 않는다.** 또래는 실제 글자가 아니라 이 요청에서만 쓰는 코드(`Y1`, `Y2`…, 글자순)로 바꿔 보낸다. 번호 ↔ 사람·코드 ↔ 또래 대응은 서버 메모리에서 요청이 끝나면 사라진다. 이미 배정된 일반 조원은 보내지 않고 인원 보정(6번)에서만 센다.
5. **결과는 코드가 검사한다.** 돌아온 결과에 없는 번호·없는 조 번호·중복·누락이 하나라도 있으면 **그 결과 전체를 버린다**(일부만 쓰지 않는다).
6. **인원은 코드가 맞춘다.** 조원 수(조장·기존 조원 포함)의 최대·최소 차이가 1보다 크면, 가장 많은 조에서 이번에 넣은 사람 하나를 가장 적은 조로 옮기기를 차이가 1 이하가 될 때까지 되풀이한다. 옮길 사람은 받는 조에 같은 성별이 적은 사람, 다음은 같은 또래가 적은 사람이다.
7. **AI가 안 되면 코드 분배로 바꾼다(같은 버튼).** 키가 없음, 하루 상한을 넘음, 시간 초과(20초), API 오류·거절·잘림, 5번에서 버린 결과, 미배정이 400명 초과면 서버가 코드 분배를 쓴다: 성별·또래별로 줄 세운 사람을 한 명씩, 인원이 가장 적은 조 → 같은 성별이 적은 조 → 같은 또래가 적은 조 → 화면 순서로 넣는다(성별·또래 라운드로빈). 응답 `method`가 `RULE`이면 결과 줄이 "기본 규칙으로 나눴어요"로 바뀐다. 버튼이 실패로 끝나는 경우는 동시 수정(8번)과 권한·상태뿐이다.
8. **동시 수정.** 요청에 화면이 본 `expectedBoardVersion`을 보낸다. AI를 부르기 전과 결과를 쓰기 직전(행사 행 잠금 안) 두 번 비교하고, 다르면 아무것도 쓰지 않고 `409 CONCURRENT_MODIFICATION`. 화면은 최신 편성판을 다시 읽고 "다른 운영자가 바꿔서 다시 눌러 주세요." 한 줄.
9. **기록.** 각 이동은 기존 `group_assignment_logs`(`MOVE`, 처리자)에 남는다. 새 audit는 없다. 서버 로그는 행사 id, 방식(`AI`·`RULE`), 대체 이유(오류 종류만), 넣은 인원 수, 모델, 입력·출력 토큰 수, 걸린 시간뿐이다. 보낸 내용·받은 내용·임시 번호 대응은 남기지 않는다.
10. **AI 기반은 DEC-099를 그대로 쓴다.** `scene.ai` 설정(키·모델), 하루 상한 표 `ai_daily_calls`(기능 `GROUP_AUTO`, 행사 30·조직 100 공유 설정값, 부르기 전에 센다). DB 마이그레이션 없음. 클라이언트는 DEC-100의 공통 `AnthropicClients`를 쓰고, 시간 제한만 nginx `/api/` 30초 안에서 대체까지 끝내도록 20초·재시도 없음으로 이 요청에 따로 둔다.
    - (2026-12-11 → [DEC-125](#dec-125--조-자동-편성은-권한자가-정한-같은-조에-두지-않을-두-사람-짝을-피하고-짝은-사유-없이-저장하며-행사-owner와-owner가-권한을-준-사람만-본다)) 권한자가 정한 "같은 조에 두지 않을 두 사람" 짝을 임시 번호로 함께 보내고(§4), 결과의 겹침은 코드가 옮겨 풀며(§5), 코드 분배·인원 보정도 겹침을 피한다(§6·§7). 짝 표는 이 DEC의 "DB 마이그레이션 없음"과 별개로 DEC-125이 더한다.

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | AI 실패 시 화면 | 실패 안내만 / 코드 분배로 대체 + 한 줄 | 대체 + "기본 규칙으로 나눴어요" | 버튼이 늘 결과를 낸다. AI 품질이 아쉬우면 운영자는 둘 차이를 모를 수 있다(결과 줄에서만 구분) |
| 2 | 기존 조원 속성 전송 | 조장만 / 기존 조원도 가명으로 | 조장만(사용자 지시) | 조장 외 기존 조원이 많을 때 AI의 성별 맞춤이 덜 정확하다. 인원은 코드가 맞춘다 |
| 3 | 되돌리기 | 없음 / "자동 편성 취소" | 없음 | 잘못 나눴으면 조 카드에서 "보이는 사람 모두 고르기" → 미배정으로 뺀다 |
| 4 | 하루 상한 | 공지 다듬기와 공유(행사 30·조직 100, 기능별 따로 셈) / 별도 값 | 같은 설정값, 기능별 따로 셈 | 초과해도 코드 분배로 동작한다 |

### OPEN — 재위탁·고지

가명 속성(성별·또래 코드·새가족·참석 구간)도 이름과 함께 서버에 있는 참가자 정보를 처리한 결과라서 **개인정보의 처리 위탁(교회 → SCENE → Anthropic 재위탁)** 에 해당할 수 있다. 특히 성별·새가족 여부는 참가자 돌봄과 이어지는 정보다. DEC-061(교회가 처리자, SCENE은 수탁자), DEC-066 OPEN(미국 공급자 재위탁 동의·처리위탁 계약), DEC-099 결정 대기 3(처리방침 갱신)과 같은 문제이며 이 DEC에서 정하지 않는다. 필요한 것: (a) 신청서·처리방침의 수탁자 목록에 AI 공급자 추가 문구, (b) 교회의 재위탁 동의 방식, (c) 가명 정보만 가는 경우의 법률 판단. 정해지기 전에는 키를 넣은 교회만 AI가 동작하고(키가 없으면 코드 분배만), 사용자는 실제 참가자 명단에 처음 쓰기 전에 이 항목을 닫는다.

### 예상 토큰과 비용 (추정, 실제 호출로 재지 않음)

200명·조 16개 기준. 지시문 약 500토큰 + 조 16줄 약 160토큰 + 사람 200줄(`P123 여 Y4 - FULL`, 줄당 약 8~9토큰) 약 1,700토큰 → **입력 약 2,300~2,600토큰**. 출력은 조마다 번호 목록(`{"group":3,"people":["P12",…]}`, 사람당 약 3~4토큰) 약 700~900토큰 + 짧은 사고(노력 `low`) 수백~1,500토큰 → **출력 약 1,000~2,500토큰**. `claude-opus-5-5`(입력 $4·출력 $20 / 100만 토큰)로 **1회 약 $0.03~0.06**. 실제 값은 서버 로그 `group auto` 줄의 `inputTokens`·`outputTokens`로 확인한다.

### Alternatives

- **코드 분배만:** 키·재위탁 문제가 없고 빠르다. 사용자가 AI 시도를 원해 대체 경로로 둔다(7번).
- **AI 결과를 그대로 신뢰:** 누락·중복이 작업본에 들어가면 운영자가 찾기 어렵다.
- **실명·전체 답을 보내 "관계까지" 고려:** §5.5가 지키려는 민감정보가 나간다. 관계 판단은 사람이 고친다.
- **조장도 AI가 고르기:** 조장은 돌봄·신뢰 판단이라 사람에게 남긴다(사용자 지시).
- **결과를 미리보기로만 보여 주고 "적용":** 작업본이 이미 공개 전 초안이라 한 단계를 더 둘 이유가 적다.

### Consequences

- 관련: DEC-105 숙소 자동 배정(방은 같은 조·동성, 섞임 최소). 두 기능은 "AI·코드는 작업본 초안, 사람이 확정"을 함께 따른다.
- 바뀌는 문서: [제품 정의](PRODUCT_DEFINITION.md) §5.5에 이 DEC를 잇는 메모, [로드맵](retreat-2027-roadmap.md) 7절의 "조·숙소 자동 편성"을 범위 안으로(숙소는 DEC-105), DEC-066·DEC-072에 Follow-up.
- 계약: [api.md "조 자동 편성"](../../backend/docs/api.md#조-자동-편성). 서버: `backend/src/main/java/app/scene/event/group/auto/`. 화면: `frontend/src/components/GroupAutoAssign.tsx`, `frontend/src/api/groupAutoAssign.ts`.
- 되돌리기: 코드를 되돌리면 끝(표·마이그레이션 없음). 키를 비우면 코드 분배만 남는다.
- 확인하지 못한 것: 실제 API 호출과 결과 품질(키 없음), 실제 휴대폰 클릭.

## DEC-105 — 숙소 "자동 배정"은 숙박하는 미배정 참가자를 같은 조·같은 성별끼리 모아 정원과 성별 구분을 지켜 작업본 방에 넣고, AI가 아니라 서버 코드가 계산한다

**Date:** 2026-12-04

**Status:** PROPOSED (사용자 결정 2026-12-04: 제품 정의 §5.5·로드맵 7절 "조·숙소 자동 편성" 범위 밖과 DEC-085 범위 밖 "자동 배정"을 바꿔 시도한다, **방은 같은 조끼리 모아서 배정한다**, AI가 아니라 코드 계산. 같은 날 보완(조정 세션을 거쳐 전달, PR 검토에서 확인): **방은 무조건 동성**, 한 방에 섞이는 조는 가능한 한 적게, 조 수 상한은 두지 않음. 상위 [#631](https://github.com/BeomhyunPark/SCENE/issues/631), 정책 #632·서버 #633·화면 #634. 아래 결정 대기는 추천안으로 만들었고 PR 검토에서 확인받는다)

### Context

DEC-085는 숙소를 사람이 배정하게 하고 자동 배정을 범위 밖에 두었다(제품 정의 §5.5 "사람의 운영 판단을 시스템이 빼앗지 않는다", 로드맵 7절). 수련회 숙소 담당은 방 수십 개에 100~200명을 걸러 보내기·끌어 놓기로 넣는데, 대부분은 "같은 조를 같은 방에, 성별과 정원 맞춰" 넣는 단순 반복이다. 같은 날 조 편성도 "자동 편성"(AI, DEC-103, [#627](https://github.com/BeomhyunPark/SCENE/issues/627))을 시도한다. 둘은 같은 사용자 결정(§5.5·로드맵 7절 범위 변경)에서 나왔고 "자동은 초안, 사람이 고쳐 공개"를 같이 따른다. 숙소 자동 배정의 조는 조 자동 편성 결과를 공개한 뒤의 조 편성 공개본이다(§5).

### Decision

1. **누가 언제.** 숙소 담당 운영자(`ROOM_WRITE`)가 방을 다 만든 뒤 배정판에서 "자동 배정"을 한 번 누르면, 숙박하는 미배정 참가자가 작업본 방에 들어가고 결과가 한 줄로 보인다. 운영자는 기존 걸러 보내기·끌어 놓기로 고치고 기존 "참가자에게 공개"로 공개한다. 자동 배정은 공개하지 않고 알림도 만들지 않는다.
2. **AI가 아니라 서버 코드 계산이다.** 정원·성별 구분을 지키는 묶음 문제라 코드가 정확하고, 참가자 정보가 밖으로 나가지 않는다(DEC-066 재위탁·PII 문제 없음, 비용 없음).
3. **대상.** 활성 참가자 중 방이 없고 숙박 상태가 `LODGING` 또는 `UNKNOWN`인 사람(DEC-085 §6에서 미배정 수에 드는 사람과 같다). 이미 방이 있는 사람은 움직이지 않는다. 숙박하지 않는 사람은 넣지 않는다(DEC-085 결정 대기 3, 로드맵 결정 13).
4. 🔒 **방은 무조건 동성이다(사용자 결정 2026-12-04, 절대 규칙).** 자동 배정이 건드린 방에는 성별이 하나뿐이다. 성별 답이 없는 사람은 자동 배정하지 않고 "N명은 성별이 없어 직접 배정해요." 한 줄로 알린다(`noGender`). 성별 구분이 있는 방에는 그 보기를 고른 사람만 넣고, 구분 없는 방은 이미 든 사람의 성별(비었으면 처음 넣는 사람의 성별) 하나만 받는다. 이미 성별이 섞였거나, 성별 답 없는 사람이 있거나, 구분과 다른 성별이 든 방은 쓰지 않는다.
4-1. **정원은 반드시 지킨다.** 정원이 있는 방의 빈자리만 쓴다. 그래서 자동 배정은 정원·성별 경고를 새로 만들지 않는다. 사람이 직접 넣을 때 경고만 하는 규칙(DEC-085 §7)은 그대로다.
5. **같은 조끼리, 한 방에 섞이는 조는 가능한 한 적게.** 조는 배정판의 조와 같다(DEC-085 §5): 조 편성 공개본, 공개본이 없으면 `GROUP_WRITE`가 있는 운영자에게만 작업본. 성별마다 큰 조부터, 다 들어가는 방 중 빈자리가 가장 적은 방(같은 성별로 이미 쓰는 방 먼저)에 넣는다. 다 들어가는 방이 없으면 빈자리가 가장 많은 방부터 채워 나뉘는 수를 줄인다. 큰 조각이 방을 통째로 차지하고 남는 자리만 작은 조각이 채우므로 한 방에 섞이는 조 수가 줄어든다. 자리가 모자라면 조끼리 섞여도 되고, **한 방의 조 수 상한은 두지 않는다**(사용자 결정 2026-12-04: 현실에서는 어쩔 수 없이 많이 섞이는 경우가 흔하다. 처음 말한 "2개, 많아야 3개" 상한은 같은 날 철회). 조가 없는 사람은 그 성별의 마지막이다.
6. **자리가 모자라면** 넣을 수 있는 만큼 넣고 나머지는 미배정으로 둔다. 화면은 "N명을 방에 넣었어요. M명은 자리가 없어요. K명은 성별이 없어 직접 배정해요." 한 줄(0인 부분은 뺀다).
7. **같은 입력이면 같은 결과다.** 모든 선택은 방 순서·조 순서·이름·id로 정한다.
8. **저장은 기존 배정과 같다.** 사람마다 배정 행과 근거(A11 "다시 볼 것" 기준), `room_assignment_logs` `MOVE`, `boardVersion` 한 번. `expectedBoardVersion`이 다르면 `409 CONCURRENT_MODIFICATION`이고 아무것도 저장하지 않는다. **DB 마이그레이션·새 권한 키·새 ErrorCode는 없다.** 경로는 `POST …/room-assignments/auto`([api.md](../../backend/docs/api.md#post-apiv1operatoreventseventidroom-assignmentsauto)).
9. **화면은 배정판 머리의 "자동 배정" 버튼 하나와 결과 한 줄**(기존 알림 줄). 방이 없으면 버튼이 없고, 미배정이 없으면 누를 수 없다. 규칙 설명·점수·확인 창을 두지 않는다(누른 결과는 작업본이고 고칠 수 있다).

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 정원이 없는 방 | 쓰지 않음 / 무제한으로 씀 | 쓰지 않음 | 무제한으로 쓰면 강당 같은 방 하나에 모두 들어간다. 자동 배정을 쓰려면 정원을 적는다 |
| 2 | 구분 없는 방에 성별을 섞나 | 한 성별만 / 섞음 | **사용자 결정: 무조건 동성**(§4) | 가족방처럼 섞을 방은 운영자가 직접 넣는다 |
| 3 | 숙박 `UNKNOWN`(숙박 질문 없음 등)을 넣나 | 넣음 / 뺌 | 넣음 | 미배정 수(DEC-085 §6)와 같은 사람을 대상으로 한다. 숙박 질문이 없는 행사도 쓸 수 있다 |
| 4 | 조 기준 | 배정판의 조(공개본, 없으면 `GROUP_WRITE`의 작업본) / 늘 작업본 | 배정판의 조 | 배정판에서 거르는 조와 자동 배정의 조가 같다. 조를 바꾼 뒤에는 조를 공개하고 누른다 |
| 5 | 결과를 공개 전 확인 창으로 보여 주나 | 바로 작업본 / 미리보기 창 | 바로 작업본 | 운영자는 배정판에서 그대로 보고 고친다. 되돌리기는 배정판에서 사람을 빼는 것이다 |

### Alternatives

- **AI(Claude API)로 배정:** 정원·성별을 어길 수 있어 결과를 다시 코드로 검사해야 하고, 참가자 속성이 밖으로 나간다. 코드로 정확히 풀리는 문제다.
- **최적해(정수계획) 풀이:** 방 200개·사람 수백 명에 서버 의존성이 늘고, "나뉘는 수 최소"와 "남는 자리 채우기"는 큰 조부터 넣는 규칙으로 충분히 가깝다.
- **이미 배정된 사람도 다시 섞기:** 운영자가 손으로 정한 방(가족·봉사자)을 덮어쓴다.
- **화면에서 계산해 기존 `changes[]`로 보내기:** 같은 결과를 내지만 여러 운영자가 같은 판을 볼 때 서버 한 곳에서 `boardVersion`으로 막는 편이 맞고, 규칙을 서버 테스트로 고정한다.

### Consequences

- 바뀐 결정: 제품 정의 §5.5와 로드맵 7절의 "숙소 자동 편성 안 함"은 이 기능에 한해 바뀐다(조 쪽은 DEC-103, #627). DEC-085 범위 밖의 자동 배정 줄에 이 DEC를 이었다. 사람이 고치고 공개한다는 §5.5의 뜻은 그대로다.
- 서버: `backend/src/main/java/app/scene/event/room/RoomAutoPlan.java`, `RoomService.autoAssign`. 시험: `RoomAutoPlanTest`(정원·동성 보장·성별 답 없음 제외·조 묶음·큰 조각 먼저로 섞이는 조 줄이기·남는 자리·결정성), `RoomHttpIT.autoAssignKeepsGroupsTogetherWithinCapacityAndGender`(숙박 제외·기존 배정 유지·`noGender`·`409`·`403`).
- 화면: `frontend/src/components/EventRooms.tsx`의 "자동 배정", `frontend/src/api/rooms.ts` `autoAssignRooms`. 캡처: [docs/test_results/room-auto-assign](../test_results/room-auto-assign/README.md).
- 되돌리기: 코드를 되돌리면 끝난다(표·권한 변경 없음). 이미 넣은 배정은 일반 배정과 같아 배정판에서 뺀다.

---

## DEC-104 — 일정표 "붙여넣기"는 운영자가 붙여 넣은 일정표 글을 Claude API로 한 번 보내 일차별 항목 초안을 받고, 코드가 시각·일차를 검사한 표에서 운영자가 골라 작업본에 더한다

**Date:** 2026-12-04

**Status:** PROPOSED (번호: 조정 세션의 배정에 따라 104(100 준비 업무 추천 #637, 101 회고 초안 #638, 102 숙소 자동 배정, 103 조 자동 편성). 사용자가 2026-12-04 승인한 AI 기능 "일정표 붙여넣기". 상위 [#621](https://github.com/BeomhyunPark/SCENE/issues/621), 정책 #622·서버 #623·화면 #624. 아래 결정 대기는 추천안으로 만들었고 PR 검토에서 확인받는다)

### Context

2027년 2월 말 수련회를 앞두고 운영자들은 일정표를 한글 문서·엑셀·카카오톡으로 주고받는다. SCENE 일정표(DEC-081)는 항목을 하나씩 만들어야 해서, 40~60줄짜리 일정표를 옮기는 데 오래 걸리고 옮기다 시각을 틀린다. 글을 읽어 구조로 바꾸는 일이라 DEC-066의 Jev(분류 전용)로는 할 수 없고, DEC-099가 공지 다듬기에 쓴 Claude API 기반(키·모델·하루 상한 표)을 그대로 쓸 수 있다.

### Decision

1. **누가 언제.** `SCHEDULE_WRITE`가 있는 운영자가 일정표 화면의 "붙여넣기"(키가 있고, 행사에 기간이 있고, `DRAFT`·`ACTIVE`일 때만 보인다)를 눌러 따로 된 주소(`/events/{eventId}/schedule/paste`)에서 글을 붙여 넣고 "표로 만들기"를 누른다. 일차·시작·끝·제목·장소·분류 표가 나오고, 운영자가 고치거나 줄을 뺀 뒤 **"작업본에 추가"를 눌러야 저장된다.** 저장은 작업본에만 하고 공개는 기존 "공개"·"저장하고 바로 공개"다(자동 공개 없음, DEC-081 §1).
2. **보내는 것은 붙여 넣은 글, 행사 이름, 행사 기간(일차마다 날짜·요일 한 줄)뿐이다.** 참가자 명단·신청 답·조·방, 기존 일정표 항목은 보내지 않는다. 글 속 **전화번호·이메일은 공지 다듬기와 같은 `ContactMask`로 `[연락처1]` 같은 자리표시로 바꿔 보내고** 돌아온 제목·장소에 되돌린다. 일정표는 원문의 일부만 옮기므로 자리표시가 결과에서 빠져도 실패로 보지 않는다(DEC-099 §2와 다른 점).
3. **AI는 읽고, 시각·일차의 최종 판정은 코드가 한다.** 모델은 구조화 출력으로 항목마다 `day`·`startTime`·`endTime`·`title`·`place`·`category`를 글자로 낸다. 서버 코드(`PasteRows`)가 이를 읽어:
   - 일차: `2`, `2일차`, `Day 2`, `둘째 날`, `2027-02-27`, `2/27 (토)`, `2월 27일`, `토요일`(기간에 그 요일이 한 번일 때)을 일차로 바꾼다. 읽을 수 없으면 "일차를 알 수 없음", **행사 기간 밖이면 "기간 밖"**.
   - 시각: `9:30`, `09:30`, `19.30`, `9시`, `9시 30분`, `9시반`, `오전·오후·아침·낮·저녁·밤·새벽 N시`를 `HH:mm`으로 바꾼다. 읽을 수 없거나 `24:00`·`25:00`·`오후 13시`면 "시각을 알 수 없음".
   - **끝 시각이 시작과 같거나 빠르면 "끝 시각 확인"**이다. 밤을 넘는 항목(22:00–00:30)은 모델이 잘못 읽은 경우와 구별할 수 없어 여기서는 받지 않고, 항목 편집에서 만든다(DEC-081 §2의 "다음 날 끝남"은 그대로).
   - 제목 필수·100자, 장소 100자. 분류가 일곱 가지가 아니면 `OTHER`.
   - 문제가 있는 줄은 표에서 빨간 한 줄로 보이고, 고치기 전에는 넣을 수 없다. 화면이 고친 값도 같은 규칙으로 다시 보고, 저장 API도 같은 규칙을 다시 지킨다(한 줄이라도 틀리면 전체 `400`, `index`로 몇 번째인지).
4. **기존 항목을 덮어쓰지 않고 더한다.** `POST …/schedule/items/batch`는 한 트랜잭션에 최대 100건을 만들고 `boardVersion`을 한 번 올린다. 대상은 전체, 설명·칸 연결 없음, 순서는 기존 규칙(같은 시각이면 뒤). 작업본 한도 300(DEC-081)을 넘으면 `409 ITEM_LIMIT`. audit는 남기지 않는다(항목 편집과 같다, DEC-081 §10).
5. 🔍 **식사·집회 자동 항목(DEC-090)과 겹칠 때.** 붙여 넣은 줄이 같은 일차의 기존 항목과 (a) 시작 시각·제목이 같거나 (b) 둘 다 식사(또는 둘 다 집회)이고 시작이 1시간 안이면 표에 **"이미 있음 · 12:00 점심"**을 붙이고 **기본으로 빼 둔다.** 운영자가 다시 체크하면 칸 연결 없는 일반 항목으로 더해진다. 자동 항목의 시각을 붙여 넣은 시각으로 바꾸지 않는다. 시각이 다르면(자동 18:00, 붙여 넣은 글 18:30) 운영자가 일정표에서 그 항목을 고치고, 식수 현황은 칸 항목의 시각을 따른다(DEC-090 §3). 붙여 넣은 항목은 칸을 갖지 않으므로 식수 현황·칸 연결에 영향이 없다.
6. **공급자·키·상한은 DEC-099 기반을 그대로 쓴다.** `scene.ai`(`ANTHROPIC_API_KEY`, `SCENE_AI_MODEL` 기본 `claude-opus-5-5`), Messages API 한 번, 구조화 출력, 노력 `low`, 도구·대화 기록 없음, 출력 상한 16,000토큰. 긴 일정표는 출력이 길어 한 번 최대 90초(설정값 `scene.ai.timeout`이 더 길면 그 값, SDK 재시도 1회 포함). 키가 없으면 "붙여넣기"가 보이지 않고 `POST`는 `404`다. 하루 상한은 같은 표 `ai_daily_calls`에 기능 이름 `SCHEDULE_PASTE`로 따로 세고, 상한 값은 공지 다듬기와 같은 설정(행사 30·조직 100번, 부르기 전에 센다)을 쓴다(결정 대기 1). **새 마이그레이션은 없다.**
7. **입력 상한.** 붙여 넣은 글은 6,000자, 결과는 앞에서부터 100줄까지.
8. **실패·시간 초과 화면.** 붙여 넣은 글은 그대로 두고 한 줄만: "표로 만들지 못했어요. 붙여 넣은 글은 그대로예요." 상한이면 "오늘은 더 만들 수 없어요. 붙여 넣은 글은 그대로예요." 찾은 일정이 없으면 "일정을 찾지 못했어요. 붙여 넣은 글은 그대로예요." 서버는 `502 AI_FAILED`·`429 AI_DAILY_LIMIT`(DEC-099와 같은 코드).
9. **로그·기록에 글을 남기지 않는다.** 서버 로그는 행사 id, 모델, 결과, 줄 수, 문제 있는 줄 수, 입력·출력 토큰 수, 걸린 시간뿐이다.
10. **화면은 글 칸, 버튼 둘, 표.** 횟수·토큰·모델 이름·"AI" 설명 문단을 두지 않는다. 휴대폰(390)에서는 줄이 카드처럼 접히고, PC(1440)에서는 한 줄 표다.

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 하루 상한을 공지 다듬기와 합쳐 셀지 | 기능마다 따로(같은 상한 값) / 합쳐서 한 상한 | 기능마다 따로 | 붙여넣기는 행사당 몇 번이라 공지 다듬기 몫을 먹지 않는다. 합치려면 `AiDailyCalls`가 기능 구분 없이 세게 바꾸면 된다(표는 그대로) |
| 2 | 밤을 넘는 항목 | 표에서 막음 / "다음 날 끝남"으로 받음 | 막음(항목 편집에서 만든다) | 수련회 일정표에 드물고, 모델이 "10:00~01:00"처럼 잘못 읽은 것과 구별할 수 없다 |
| 3 | 자동 식사·집회와 겹치는 줄 | 기본 뺌 / 기본 넣음 / 자동 항목 시각을 바꿈 | 기본 뺌, "이미 있음" 표시 | 식사가 두 번 생기지 않는다. 시각 차이는 운영자가 일정표에서 고친다 |
| 4 | 기본 모델 | `claude-opus-5-5` / 더 싼 모델 | `claude-opus-5-5`(DEC-099와 같은 설정) | 표 읽기는 더 싼 모델로도 될 수 있다. `.env`의 `SCENE_AI_MODEL`은 두 기능에 함께 적용된다 |

### 예상 토큰과 비용 (추정, 실제 호출로 재지 않음)

지시문 약 700토큰 + 출력 형식 약 200토큰 + 일정표(3일 40~60줄, 1,500~3,000자) 약 1,000~2,000토큰 → **입력 약 2,000~3,000토큰**. 항목 40~60개 × 약 35~45토큰과 짧은 사고 → **출력 약 1,800~3,000토큰**. `claude-opus-5-5`(입력 $4·출력 $20 / 100만 토큰)로 **1회 약 $0.04~0.07**. 행사에서 몇 번 쓰는 기능이라 상한까지 갈 일은 드물다. 서버 로그의 `inputTokens`·`outputTokens`로 실제 값을 확인한다.

### Alternatives

- **규칙만으로 읽기(AI 없음):** 칸 순서·줄바꿈·"오후 2시~" 같은 표기가 문서마다 달라 규칙이 따라가지 못한다. 대신 규칙은 AI가 낸 값을 검사하는 데 쓴다(§3).
- **AI가 바로 작업본에 저장:** 잘못 읽은 시각이 그대로 들어간다. 사람이 표에서 보고 넣는다(DEC-066 "AI는 제안, 사람이 확정").
- **기존 항목을 붙여 넣은 내용으로 바꾸기(동기화):** 운영자가 고친 시각·장소를 덮어쓴다. 더하기만 한다.
- **화면이 항목 만들기 `POST`를 여러 번 부르기:** 중간에 실패하면 반쯤 들어가고 `boardVersion`이 줄 수만큼 오른다. 한 트랜잭션의 batch로 한다.
- **기존 일정표 항목도 함께 보내 AI가 겹침을 판단:** 보내는 것이 늘고 판단이 매번 달라진다. 겹침은 화면 코드가 정한 규칙(§5)으로 본다.

### Consequences

- 되돌리기: `.env`의 `ANTHROPIC_API_KEY`를 비우면 "다듬기"와 함께 "붙여넣기"도 사라진다. 코드를 되돌려도 DB 변경이 없다.
- 계약: [api.md "일정표 붙여넣기"](../../backend/docs/api.md#일정표-붙여넣기). 운영: [홈서버 운영](../devops/home-server.md) §5 "공지 다듬기 키"(같은 키).
- 서버: `backend/src/main/java/app/scene/event/schedule/paste/`(새 패키지), `ScheduleService.addAll`·`openForPaste`. 공지 다듬기 패키지는 `ContactMask`를 `public`으로만 바꿨다(옮기지 않음). 화면: `frontend/src/components/SchedulePaste.tsx`, `frontend/src/api/schedulePaste.ts`.
- 확인하지 못한 것: 실제 API 호출(키 없음), 실제 한국어 일정표에서의 읽기 품질, 실제 휴대폰 클릭. 홈서버에 키를 넣은 뒤 사용자가 확인한다.

### Follow-up (2026-12-09): 사진으로 받은 일정표도 올린다 (#884)

**Status:** PROPOSED (사용자 결정 2026-12-09: 여러 장을 받는다, 지금 진행한다. 같은 날 "연락처는 그대로 보내지마"로 바뀌어 **사진은 기기에서 연락처를 가린 사본만 보낸다**(아래 5). 화면 설명 문단은 두지 않는다. 아래 숫자는 추천안으로 만들었고 PR 검토에서 확인받는다)

운영자가 일정표를 카톡으로 받은 캡처나 인쇄물 사진으로만 가진 경우가 있다. 지금까지는 휴대폰 글자 인식으로 따로 옮겨 붙여 넣어야 했다.

1. **누가 언제.** 위 §1과 같은 운영자가 같은 화면에서 글 칸 아래 "사진 고르기"로 사진을 고르고, 가려진 썸네일을 확인한 뒤 "표로 만들기"를 누른다. 휴대폰에서는 카메라·갤러리를 고를 수 있다. 결과 표·코드 검사(§3)·"작업본에 추가"(§4)·겹침 표시(§5)는 **그대로**다. 바뀌는 것은 모델에 보내는 입력뿐이다.
2. **여러 장, 한 번에 5장까지.** 일차별로 나뉜 사진을 한 번에 보내 한 표로 받는다. 글과 사진을 함께 보내도 된다(사진에 빠진 줄을 글로 보탤 때). 글만, 사진만도 된다. 둘 다 없으면 `400`.
3. **형식과 크기.** 서버는 JPEG·PNG·WebP만 받고 한 장 3MB(디코딩 뒤)까지다. 파일의 첫 바이트가 말한 형식과 다르면 받지 않는다. 화면은 고른 사진을 **긴 변 1,568px 이하의 JPEG로 줄여** 보낸다(Claude가 사진을 읽는 크기, 장당 보통 0.2~0.6MB). HEIC 등 브라우저가 그릴 수 있는 사진은 이 과정에서 JPEG로 바뀌고, 그릴 수 없는 파일은 "읽을 수 없는 사진이에요." 한 줄로 고르지 않는다. 화면 앞 nginx는 이 주소에만 본문 21MB·응답 대기 120초를 준다(다른 API는 1MB·30초 그대로).
4. **사진은 저장하지 않는다.** 서버로 가는 것은 가린 사본뿐이고, 요청을 처리하는 동안만 메모리에 있고, Messages API 한 번에 image 블록(base64)으로 보낸 뒤 버린다. DB·파일·로그에 남지 않는다. 로그에는 장수와 바이트 수만 더한다(`images=2 imageBytes=…`). 다시 보내려면 화면에 남아 있는 사진으로 다시 누른다(실패해도 고른 사진은 그대로).
5. **사진은 기기에서 연락처를 가린 사본만 보낸다.** 사진을 고르면 화면이 기기 안에서 글자를 읽고(Tesseract.js, 영어 데이터. 전화번호·이메일은 숫자·영문이라 한국어 데이터는 가리기에 이득이 없어 받지 않는다), `ContactMask`와 같은 규칙(전화번호·이메일, 여기에 잘못 읽힌 번호를 위해 숫자 9자리 이상 이어진 것)에 맞는 글자 칸을 **검은 상자로 칠한 사본**을 만든다. 원본 사진은 기기를 떠나지 않는다.
   - **운영자가 미리보기에서 확인한다.** 썸네일은 가린 사본이고, 누르면 크게 열려 **끌어서 상자를 더 칠하고, 상자를 눌러 지울 수 있다**("끌어서 가리고, 상자를 누르면 지워요." 한 줄). 글자를 읽지 못한 사진(그릴 수 없는 파일, 읽기 도구를 불러오지 못함)은 넣지 않고 "읽을 수 없는 사진이에요."
   - **서버도 한 번 더 막는다.** 사진이 있는 요청에서는 모델이 쓴 제목·장소의 전화번호·이메일 모양을 **지운다**(`ContactMask.strip`, 같은 규칙). 글에서 온 연락처는 이미 자리표시라 지워지지 않고 §2처럼 되돌아온다.
   - **한계.** 흐리거나 기울거나 손글씨인 번호는 읽기 도구가 놓칠 수 있고, 놓친 번호는 운영자가 미리보기에서 칠하지 않으면 그대로 나간다. 서버의 지우기는 결과 표에 남는 것만 막고, 이미 보낸 사진을 되돌리지는 못한다.
   - **읽기 도구.** 일꾼·코어·영어 데이터를 우리 서버(`/ocr/tesseract-6.0.1/`)에서 직접 주고, 붙여넣기 화면에서 "사진 고르기"를 누를 때만 불러온다. 처음 한 번 전송 약 4.4MB(코어 gzip 약 1.4MB + 영어 2.9MB), 이후 브라우저 캐시(30일). 측정(Chromium, 4G 약 9Mbps 에뮬레이션): 처음 불러오기 약 7초, 사진 한 장 읽기 약 1.1초(이 컨테이너 CPU). 휴대폰은 **추정** 장당 3~6초(실기기로 재지 않음).
6. **하루 상한은 같은 `SCHEDULE_PASTE`로 1회다.** 사진 장수와 관계없이 "표로 만들기" 한 번이 1회다. 형식·크기 오류(`400`)는 세지 않는다(§6과 같이 모델을 부르기 전에 센다).
7. **모델·키·시간 초과는 §6 그대로**(`claude-opus-5-5`, 노력 `low`, 90초). 지시문은 "사진이 여러 장이면 한 목록으로 합치고, 두 장에 겹친 일정은 한 번만, 읽을 수 없는 글자는 짐작하지 않는다"를 더했다.

**예상 비용 (추정, 실제 호출로 재지 않음).** 사진 한 장은 크기에 따라 입력 약 1,500~5,000토큰(긴 변 1,568px이면 약 1,600토큰 안팎) → `claude-opus-5-5` 입력 $4/100만 토큰으로 **장당 약 $0.006~0.02 추가**. 글 붙여넣기 1회(위 추정 $0.04~0.07)에 더하면 사진 1~2장 1회 **약 $0.05~0.09**, 5장이면 약 $0.07~0.17. 행사당 몇 번 쓰는 기능이라 부담은 작다. 실제 값은 서버 로그의 `inputTokens`로 확인한다.

- 계약: [api.md "일정표 붙여넣기"](../../backend/docs/api.md#일정표-붙여넣기)의 `images`. 서버: `SchedulePaste.images`·`stripped`, `ContactMask.strip`, `AnthropicPasteModel.content`. 화면: `SchedulePaste.tsx`, `schedulePastePhotos.ts`(줄이기·읽기·칠하기), `PhotoMaskEditor.tsx`, `vite.config.ts`의 `ocrAssets`. nginx: `frontend/nginx.conf`(paste 주소, `/ocr/`).
- 확인하지 못한 것: 실제 API 호출과 사진 읽기 품질(홈서버 키로 남음), 실제 휴대폰의 카메라·HEIC 선택·읽기 시간·손가락으로 칠하기, 실제 카톡 캡처·인쇄물 사진에서 번호를 찾는 비율, nginx 설정 문법(이 환경에 nginx 없음).

---

## DEC-106 — 행사 안 화면의 머리 제목은 화면 이름이고, 메뉴는 "운영자"·"일정표", 참가자 이름은 "91 김가람" 순서다

**Date:** 2026-12-07

**Status:** ACCEPTED (사용자가 2026-12-06 화면 점검 #648의 결정 필요 항목을 "전부 추천대로"로 정함. 상위 [#648](https://github.com/BeomhyunPark/SCENE/issues/648), 작업 [#656](https://github.com/BeomhyunPark/SCENE/issues/656). 번호는 조정 세션 배정 없이 다음 번호를 썼다)

### Context

화면 점검(A #650, B #653, C #654)에서 같은 것을 화면마다 다르게 부르는 곳이 나왔다. 행사 안 머리 제목이 어떤 화면은 행사 이름(홈·설정·일정표·조 편성·숙소·회고 등), 어떤 화면은 화면 이름(참가 현황·현장 운영·식수 현황 등)이었고, 메뉴 "운영 멤버"·"일정"은 화면 안 말("운영자", "일정표")과 달랐다. 참가자 화면은 내 조가 "91 김가람", 숙소·홈이 "김가람 · 91"이었다.

### Decision

1. **행사 안 머리 제목은 모두 화면 이름이다.** 홈 "홈", 설정 "행사 설정", 종료 "행사 종료", 신청서 설정 "신청서 설정", 집계 "신청 집계", "일정표", "조 편성", "숙소", "회고". 행사 이름은 왼쪽 메뉴 위 행사 고르기(#609)가 한 번 보여 준다. 머리 제목과 같은 말을 되풀이하던 본문 제목(h2)은 뺐다.
2. ~~**좁은 폭(1024px 미만)에서는 머리 제목 위에 작은 글자로 행사 이름을 둔다.**~~ → 2026-12-08 사용자 실기기 피드백으로 바뀜: 한 줄 "홈 · 행사 이름"(아래 DEC-107). 이 폭에서는 행사 고르기가 닫힌 메뉴 서랍 안에 있어 어느 행사인지 화면에 없기 때문이다(캡처 [docs/test_results/648-decisions](../test_results/648-decisions/README.md)). 넓은 화면에서는 보이지 않는다.
3. **메뉴 "운영 멤버" → "운영자", "일정" → "일정표".** 화면 제목·행사 홈 요약 칸과 초대 메일("겨울 수련회 운영자로 초대받았어요")도 같은 말을 쓴다.
4. **행사 역할 표기 Owner·Manager·Staff는 영어 그대로 둔다.**
5. **참가자 화면도 또래를 이름 앞에 쓴다:** "91 김가람"(내 조·숙소·홈 카드, 운영 화면과 같음). 성별이 있으면 "95 박지훈 · 남성".
6. **마지막으로 읽은 시각은 "00:02 기준"** 한 가지로 쓴다(현장 운영·식수 현황).
7. **기록·체크인 기록의 시각은 "1월 22일 19:10"**(참가자 화면과 같은 `formatPublishedAt`), 올해가 아닌 기록에만 "2025년 "을 붙인다.
8. **덧붙여 정한 것(2026-12-07, 사용자 "추천대로").** 초대 메일도 "운영자"로 맞춘다. 현장 운영 본문의 행사 이름 줄은 뺀다(머리 위·메뉴와 세 번 겹침). 참가 현황 빈 상태의 "참가자는 SCENE 계정 없이 링크나 QR로 신청해요."는 따로 상자로 두지 않고 빈 상태 설명에 붙인다. Figma 라이브 프로토타입은 코드에 맞춰 나중에 고친다([#659](https://github.com/BeomhyunPark/SCENE/issues/659)).

### Consequences

- 화면: `OperatorShell`(좁은 폭 행사 이름), `operatorMenu.ts`, 각 화면의 `title`. 초대 메일 문구는 서버 `InvitationMailText`. 되돌리기는 코드만 되돌리면 된다(DB 변경 없음).
- Figma 라이브 프로토타입(262:7)은 아직 머리 제목에 행사 이름을 쓴다. Figma는 이 결정에 맞춰 나중에 고친다.

---

## DEC-107 — 좁은 폭 운영자 머리글은 한 줄 "화면 이름 · 행사 이름"이고, "행사 설정"은 좁은 폭에서 톱니 버튼이다

**Date:** 2026-12-08

**Status:** CONFIRMED (사용자 실기기 피드백 2026-12-08과 같은 날 사용자 결정 "PC에서도 톱니 아이콘으로 통일"을 반영. 병합 전 캡처 확인 대기, 작업 [#786](https://github.com/BeomhyunPark/SCENE/issues/786). DEC-106 2번을 바꾼다)

### Context

DEC-106 2번에 따라 1024px 미만 머리글은 작은 행사 이름 아래 큰 화면 이름, 두 줄(72px)이었고 오른쪽에 테두리 글자 버튼 "행사 설정"이 있었다. 사용자가 휴대폰으로 행사 홈을 보고 세 가지를 짚었다: 두 줄 구성이라 "홈"이 괜히 아래로 내려가 있다, "행사 설정"은 글자 버튼보다 톱니 아이콘이 더 설정 같다, 두 줄 때문에 머리글이 너무 뚱뚱하다.

### Decision

1. **1024px 미만 머리글은 한 줄, 높이 56px.** 화면 이름(20px 굵게) 다음에 같은 줄로 "· 행사 이름"(14px, 보조 글자색)을 붙이고, 길면 행사 이름만 말줄임한다. 어느 행사인지 화면에 남기는 DEC-106의 이유는 그대로 지킨다. 390 폭 후보 세 가지(A "홈 · 일단행사", B 경로 "일단행사 › 홈", C 제목 옆 칩)를 비교해 A를 골랐다. B는 행사 이름이 앞에 와서 DEC-106 1번(머리 제목은 화면 이름)과 어긋나고 눌러 갈 수 있는 경로처럼 보인다. C의 칩은 같은 화면의 "진행 중" 같은 상태 칩과 헷갈린다(캡처 [docs/test_results/mobile-header-slim](../test_results/mobile-header-slim/README.md)).
2. **"행사 설정"은 모든 폭에서 테두리 없는 톱니 아이콘 버튼**(누르는 칸 44px, 이름 aria-label·title "행사 설정")이다. 처음에는 넓은 화면에 톱니 + 글자를 남겼으나, 사용자가 "PC에서도 톱니 아이콘으로 통일해."라고 정했다(2026-12-08). 왼쪽 메뉴(≡) 버튼과 같은 모양이라 휴대폰 머리글 양 끝이 맞고, 톱니는 왼쪽 메뉴 "설정"의 gear.svg와 같은 모양이다.
3. **넓은 화면 머리글은 톱니 버튼 말고는 바꾸지 않는다**(높이 72px, 제목만).
4. 같은 버튼을 쓰는 행사 홈·참가 현황·신청서 설정이 한 컴포넌트(`EventSettingsLink`)를 함께 쓴다.

### Consequences

- 화면: `OperatorShell`(좁은 폭 한 줄 머리글), `EventSettingsLink`, `Icon.tsx`의 `SettingsIcon`.
- 같은 피드백(2026-12-08, "진행 중 뱃지 있는 부분이 왜 이렇게 넓게 자리를 차지하고 있지?")으로 행사 홈의 날짜·장소 줄은 내용만큼만 높이를 갖는다(최소 높이 68px 뺌). 날짜·장소가 없으면 "진행 중" 뱃지만 작은 줄로 첫 카드 바로 위에 붙는다. 같은 줄을 쓰는 참가 현황·신청서 설정도 최소 높이가 빠진다. 되돌리기는 코드만 되돌리면 된다(DB 변경 없음).
- 1024px 미만의 모든 행사 안 화면 머리글이 72px → 56px로 낮아진다. 행사 밖 화면(행사 목록 등)도 같은 머리글이라 함께 56px이 된다.
- Figma 라이브 프로토타입은 DEC-106과 함께 나중에 맞춘다([#659](https://github.com/BeomhyunPark/SCENE/issues/659)).

## DEC-108 — 도착 QR이 화면에 보이고 아직 체크인 전이면 1초마다 체크인 여부를 다시 읽고, 운영자 스캔은 체크인됨이면 1초 뒤 다음 사람으로 넘어간다

**Date:** 2026-12-08

**Status:** ACCEPTED (사용자 실기기 피드백 2026-12-08 "QR 체크인 속도가 조금 느린 것 같다", "QR 찍을 때 참가자가 이게 찍히는 건지 아닌지 알 방도가 없더라"에 사용자가 세 가지 모두 진행하기로 정함. 상위 [#790](https://github.com/BeomhyunPark/SCENE/issues/790), 작업 [#791](https://github.com/BeomhyunPark/SCENE/issues/791)·[#792](https://github.com/BeomhyunPark/SCENE/issues/792)·[#793](https://github.com/BeomhyunPark/SCENE/issues/793). 번호는 조정 세션 배정 없이 다음 번호를 썼다)

### Context

DEC-071의 QR 체크인은 운영자가 결과마다 "다음 스캔"을 눌러야 다음 사람을 읽었고, 카메라는 200ms마다 1280×720 화면 전체를 디코딩했다. 참가자 도착 QR은 `updates.checkIn`(참가자 폴링, 기본 25초)이나 "새로 고침"으로만 바뀌어, 접수처에서 QR을 보여 준 참가자는 찍혔는지 알 수 없었다.

### Decision

1. **스캔 영역(#791).** 화면에 보이는 가운데 정사각의 80%(네모 틀 64%에 여유)만 잘라 한 변 최대 480px로 줄여 디코딩하고, 간격은 100ms다. iOS(qr-scanner 워커)·안드로이드(BarcodeDetector) 같은 경로다.
2. **자동 넘김(#792).** 결과가 `CHECKED_IN`이면 "체크인됨"을 1초 보여 준 뒤 다음 스캔으로 간다. "다음 스캔" 버튼은 그대로 있어 먼저 눌러도 된다. 이미 체크인된 QR(`ALREADY_CHECKED_IN`)도 같은 화면·진동·자동 넘김·8초 무시로 받되 이름 아래에 회색 작은 글씨 "이미 체크인됨" 한 줄만 더 보인다(시각·경고 색·멈춤·버튼 없음, 서버는 그대로, 새 기록 없음. 같은 화면에서 그 체크인을 취소하면 8초 무시를 풀어 바로 다시 찍힌다. 2026-12-08 사용자 결정, [#810](https://github.com/BeomhyunPark/SCENE/issues/810)). SCENE QR 아님, 다른 행사, 취소된 신청, 확인 안 됨, 오프라인, 실패는 지금처럼 멈춘다. 방금 체크인된 QR은 8초 동안 다시 읽어도 무시해, 참가자가 휴대폰을 아직 들고 있어도 "이미 체크인됨"으로 덮이지 않는다.
3. **성공 신호.** 체크인됨에 짧은 진동(60ms, `navigator.vibrate`가 있는 기기 — 안드로이드)만 준다. 소리는 넣지 않는다: 접수처가 시끄럽고, iOS는 첫 터치 전 소리를 막으며, 화면 말·신호를 최소로 둔다. 화면 문구는 늘리지 않는다.
4. **참가자 확인(#793).** 도착 QR 카드가 화면에 보이고(IntersectionObserver), 상태가 `AVAILABLE`이고, 아직 체크인 전인 동안만 기존 `GET /participant/check-in`을 1초마다 다시 읽는다(처음 3초였으나 사용자 결정으로 1초, [#814](https://github.com/BeomhyunPark/SCENE/issues/814)). 체크인되면 이미 있는 "도착 확인됨 · 시각"이 QR 위에 뜨고 다시 읽기를 멈춘다. 화면이 숨겨지면(TanStack의 백그라운드 멈춤) 멈추고, 스크롤해 카드가 안 보여도 멈춘다. 새 실시간 연결(SSE·WebSocket·푸시)은 만들지 않는다. 문구는 기존 "도착 확인됨"을 그대로 쓴다.

### Consequences

- 서버 부하: 다시 읽기는 QR을 화면에 띄운 체크인 전 참가자만 보낸다. 접수처 앞에 선 몇 명 수준이고, 이 요청은 로컬 측정에서 수 ms다. 체크인 API 자체도 로컬 중앙값 약 9ms라 서버 변경은 하지 않았다(측정 [docs/test_results/qr-checkin-790](../test_results/qr-checkin-790/README.md)).
- 화면: `qrCamera.ts`(`scanRegion`, 간격), `EventFieldScan.tsx`(`AUTO_NEXT_MS`, 반복 방지), `ParticipantCheckIn.tsx`(`WATCH_MS`). 되돌리기는 코드만 되돌리면 된다(DB·API 변경 없음).
- 실기기 속도는 배포 후 확인한다.

### Follow-up (2026-12-10): 신청 열기와 행사 운영 시작 분리 (#917, DEC-111)

참가자 도착 QR은 준비 중에도 보이므로, 1초 다시 읽기는 행사가 `ACTIVE`일 때만 한다(DEC-111 §8).


## DEC-109 — 행사를 끝내면 신청 받기·신청 수정 받기가 꺼지고 다시 열어도 저절로 켜지지 않으며, 행사 종료일이 지나면 서버가 신청·수정을 닫힌 것으로 본다

**Date:** 2026-12-08

**Status:** ACCEPTED (읽기 전용 점검에서 찾은 두 모순에 사용자가 기준 A·B를 정함. 이슈 [#803](https://github.com/BeomhyunPark/SCENE/issues/803). 질문·행사 정보 등 종료 후 쓰기 잠금은 [#802](https://github.com/BeomhyunPark/SCENE/issues/802)에서 따로 다룬다)

### Context

DEC-095의 열림 판단(`RegistrationWindow`)은 "신청 받기" 스위치와 신청 기간만 보고 행사 종료일(`events.end_date`)은 보지 않았다. 행사를 자동으로 끝내는 예약 작업은 없어서, 운영자가 "행사 종료"를 누르지 않으면 종료일이 지나도 공개 신청·재신청·참가자 수정이 열려 있었다. 또 END는 신청서 스위치를 건드리지 않아 END 뒤에도 `accepting_applications`·`accepting_edits`가 켜진 채 남았고, REOPEN하면 신청과 수정이 아무 말 없이 다시 열렸다. 운영자 신청서 상세의 `registration`은 끝난 행사에서도 `OPEN`이었다.

### Decision

1. **END는 두 스위치를 끈다.** 행사를 끝내면 같은 트랜잭션에서 그 행사 신청서의 "신청 받기"·"신청 수정 받기"를 끈다. 실제로 꺼진 스위치가 있으면 `EVENT_END` 감사 기록 detail에 `"registrationClosed": true`를 남긴다. 신청 기간(`opensAt`·`closesAt`)은 지우지 않는다.
2. **REOPEN은 스위치를 다시 켜지 않는다.** 다시 받으려면 운영자가 신청 설정에서 "신청 열기"·"신청 수정 받기"를 직접 켠다.
3. **끝난·보관된 행사의 `registration`은 `CLOSED`다.** 운영자 신청서 상세·목록이 스위치 값과 상관없이 닫힘으로 보인다.
4. **행사 종료일이 지나면 닫힌다.** 상태가 `ACTIVE`여도 종료일 다음 날 0시(Asia/Seoul)부터 서버가 공개 신청서·제출(첫 신청·재신청·취소 뒤 다시 신청)을 `409 FORM_CLOSED`, 참가자 수정과 공개 제출을 통한 수정을 `409 EDITS_CLOSED`로 거절한다. 새 오류 코드는 없다. 판단은 `RegistrationWindow` 한 곳이고 요청 때마다 계산한다(예약 작업 없음, DEC-095 §1과 같다). 운영자 화면의 `registration`도 `CLOSED`다. 종료일이 없는 행사는 이 규칙이 없다.
5. **마감 시각 없이 열어도 막지 않는다.** 신청 설정의 신청 기간 줄에서 닫는 시각이 없으면 "마감 시각이 없으면 행사 종료일까지 받아요" 한 줄만 보인다. 닫는 시각을 종료일 뒤로 저장하는 것도 막지 않는다(그때도 종료일 다음 날 0시에 닫힌다).

### Alternatives

- **종료일에 행사를 자동으로 END하는 예약 작업:** 홈서버가 그 시각에 꺼져 있으면 놓치고(DEC-095 Alternatives와 같은 이유), 운영자 모르게 행사 상태가 바뀐다.
- **REOPEN 때 END 직전 스위치 값을 되살리기:** 다시 연 이유가 신청 재개가 아닐 수 있다(정산·공지 등). 조용히 열리는 것을 막는 것이 이번 기준이다.
- **종료일 뒤를 새 오류 코드로 알리기:** 화면이 이미 `FORM_CLOSED`·`EDITS_CLOSED`를 처리하므로 같은 코드를 쓴다.

### Consequences

서버 `RegistrationWindow`(종료일 포함 판단), `PublicFormService.requireOpen`, `PublicApplicationService`, `ParticipantApplicationService.editsOpen`, `OperatorFormService`의 `registration`, `EntryService`(공유 주소가 신청서 대신 들어오기로 보낸다), `EventLifecycleService`(END가 스위치를 끔). 데이터 변경 없음. 화면 `RegistrationPeriod`의 안내 한 줄.

### Follow-up (2026-12-10): 신청 열기와 행사 운영 시작 분리 (#917, DEC-111)

END는 DRAFT에서도 되고 같은 방식으로 스위치를 끈다. 참가자 고치기·취소의 `editsOpen`은 `ACTIVE`가 아니라 DRAFT·ACTIVE를 본다(DEC-111 §2·§4).


## DEC-110 — 참가자는 도착 체크인을 마친 뒤에 자기 조와 숙소를 본다. 조장은 체크인 전에도 자기 조를 보지만 숙소는 체크인 뒤다

**Date:** 2026-12-08

**Status:** ACCEPTED (사용자 결정 2026-12-08. 이슈 [#812](https://github.com/BeomhyunPark/SCENE/issues/812). 번호는 조정 세션 배정 없이 다음 번호를 썼다)

### Context

조·방을 공개하면 신청한 모든 참가자가 곧바로 자기 조·조장·조원과 방·룸메이트를 볼 수 있었고, 공개 알림·푸시도 그 내용을 바로 보냈다. 사용자는 신청자가 신청 뒤에는 "신청되었다"는 것만 알면 되고, 조와 숙소는 현장에 도착해 체크인한 뒤에 알려 주기로 정했다.

### Decision

1. **체크인 전에 보이는 것:** 신청 완료 상태, 도착 QR, 일정표, 공지. 일정과 공지는 출발·준비물 안내로 쓰이므로 계속 보인다.
2. **체크인의 뜻:** 그 참가자의 지금 체크인 상태가 `CHECKED_IN`인 것이다. QR이든 수동이든 같다. 운영자가 체크인을 취소하면 다시 숨긴다.
3. **조:** 체크인 전 참가자의 `GET /participant/group`은 `BEFORE_CHECK_IN`만 돌려준다(조 이름·조장·조원·공개 시각 없음). 예외는 가장 최근 조 공개본의 조장이다. 조장은 체크인 전에도 자기 조·조원·`leaderView`·조원 상세를 지금처럼 본다. 조장 표시가 빠진 공개가 나오면 그 사람도 체크인 전에는 숨겨진다.
4. **숙소:** 체크인 전에는 조장도 `GET /participant/rooms`가 `BEFORE_CHECK_IN`이다. 체크인 전 조장의 `leaderView`·조원 상세의 `room`도 `null`이다(조원 방을 보면 자기 방을 짐작할 수 있으므로 통째로 가린다).
5. **판정은 한 곳:** 서버 `PlacementReveal`(체크인 패키지)이 정한다. 참가자 조·조원 상세·숙소 읽기와 조·방 공개 알림이 모두 여기에 묻는다. `LEADERS` 일정·공지 대상 판정(`ParticipantAudience`)은 바꾸지 않는다.
6. **알림:** 조 공개 알림 `GROUP_PUBLISHED`는 체크인했거나 새 공개본의 조장인 사람에게만, 숙소 공개 알림 `ROOM_PUBLISHED`는 체크인한 사람에게만 만든다(웹 푸시도 이 알림을 따른다). 나머지는 **보내지 않는다.** 내용 없는 알림("배정됐어요, 체크인하면 보여요")은 만들지 않는다: 체크인 전 참가자는 그 알림을 눌러도 볼 것이 없고, 지금 코드는 받는 사람을 고르는 한 줄로 끝나 알림 문구·대상 종류를 새로 만들 필요가 없다. 체크인 뒤에는 아래 7로 화면이 바로 열리므로 따로 알림을 보내지 않는다.
7. **화면:** 홈은 조·숙소가 모두 켜져 있으면 "조·숙소" 카드 한 줄 "도착 체크인을 하면 조와 숙소를 알려 드려요."로 두 카드를 대신한다. 조장은 조 카드는 그대로, 숙소 카드에 "도착 체크인을 하면 숙소를 알려 드려요." 한 줄. 내 조 탭·숙소 화면도 같은 한 줄이다. 체크인되면 새로 고침 없이 열린다: 도착 QR 카드의 체크인 확인(DEC-108, 1초 간격)이 체크인을 보는 순간 내 조·숙소를 다시 읽고, 참가자 갱신 값 `updates.checkIn`이 바뀔 때도 내 조·숙소를 다시 읽는다(체크인 취소도 같다).
8. **오프라인 사본:** B6 오프라인 사본은 원래 내 조·숙소를 저장하지 않는다(홈·일정·공지·도착 QR만). 이 기준 그대로 두고 테스트로 묶는다.
9. **`features`:** `features.groups`·`rooms`는 "그 영역이 켜져 있다"는 뜻 그대로 둔다. 체크인 전 여부는 각 응답의 `status`가 한 곳에서 알린다(홈에 같은 값을 두 번 두지 않는다).

### Alternatives

- **화면에서만 숨기기:** API 응답에 조·방이 그대로 남아 기준이 지켜지지 않는다.
- **체크인 전 알림을 내용 없이 보내기:** 눌러도 열 것이 없고, 문구·대상 종류가 하나 더 생긴다.
- **조장도 체크인 전에는 숨기기:** 조장은 출발 전에 조원 연락·현황을 챙겨야 해서 사용자가 예외로 정했다.

### Consequences

- 서버: `PlacementReveal`, `CheckInRepository.checkedInIds`(`CheckInMapper.findCheckedInIds`), `ParticipantGroupService`(`BEFORE_CHECK_IN`, 조장 방 가림), `ParticipantRoomService`, `GroupService`·`RoomService`의 공개 알림 받는 사람. 데이터 변경 없음.
- 화면: `GroupCard`·`RoomCard`·`ParticipantGroup`(내 조 탭)·`RoomsScreen`(문구는 `roomText.ts`), `updateTargets.ts`의 `checkIn`, `ParticipantCheckIn.tsx`의 체크인 변화 감지, 목업 핸들러.
- 테스트: `CheckInRevealHttpIT`(체크인 전 일반·조장, 체크인·취소, 재공개 알림), 화면 `CheckInReveal.test.tsx`. 기존 조·방 통합 테스트는 참가자를 체크인시킨 뒤 읽는다(`support/CheckIns`).
- 열린 PR #808(공개본에서 공개 뒤 취소한 사람 빼기)과 같은 영역이지만 다른 층이다. #808은 공개본을 읽는 저장소(`GroupRepository`·`RoomRepository`·`ParticipantAudience`)를 바꾸고, 이 결정은 그 결과를 참가자에게 보여 줄지(서비스)를 정한다. 두 판정은 차례로 적용된다(공개본에서 빠진 사람은 체크인해도 `UNASSIGNED`).

## DEC-111 — 신청은 준비 중(DRAFT)에도 열고 받으며, 진행 중(ACTIVE)은 행사 Owner가 행사 첫날부터 누르는 "행사 운영 시작" 뒤의 현장 운영 기간이다

**Date:** 2026-12-10

**Status:** ACCEPTED (사용자 결정 2026-12-10 네 가지, 상위 [#917](https://github.com/BeomhyunPark/SCENE/issues/917)). 결정 네 가지로 정해지지 않는 세부는 가장 작은 변경·기존 결정과의 일관성으로 정했고, 사용자가 뒤집을 만한 셋은 PR #921에서 사용자가 2026-12-10에 답했다(맨 끝 "사용자 결정 2026-12-10", 조정 세션 전달). 정책 이슈 [#918](https://github.com/BeomhyunPark/SCENE/issues/918), 서버 [#919](https://github.com/BeomhyunPark/SCENE/issues/919), 화면 [#920](https://github.com/BeomhyunPark/SCENE/issues/920). 번호는 조정 세션 배정 없이 다음 번호를 썼다.

### Context

"행사 시작"(`ACTIVATE`, DRAFT → ACTIVE)이 "신청 열기" 안에만 있었다. 신청을 열거나 신청 기간을 저장하려면 행사가 `ACTIVE`여야 해서(`OperatorFormService`), 화면은 준비 중 행사에서 "신청 열기"를 누르면 "행사를 시작할까요?"를 먼저 물었다(`EventRegistrationSetup`). 그래서 `ACTIVE` 하나가 "신청을 받는다"와 "현장 운영을 한다"를 겸했다.

- 2월 행사의 신청을 12월에 열면 그날부터 "진행 중"으로 보이고 체크인이 열렸다. #901(PR #912)이 체크인에만 날짜 조건을 덧댔다.
- 신청서 없이 운영자가 직접 추가한 참가자만 있는 행사는 시작할 길이 없었다.
- MANAGER에게도 "신청 열기"가 보이지만 준비 중 행사에서 누르면 항상 "행사 Owner만 시작할 수 있어요"였다.

### 전수 조사 (2026-12-10, `main` c5f4688)

서버 `backend/src/main/java/app/scene`과 화면 `frontend/src`에서 행사 상태(`lifecycleStatus`·`eventStatus`)를 조건으로 쓰는 곳 전부다. 공지 초안(`NoticeRow.DRAFT`)·멤버십 `ACTIVE`·신청 `SUBMITTED`(`AudienceQueryMapper.isActive`)처럼 이름만 같은 다른 상태는 뺐다. "그대로"는 이 결정으로 규칙이 바뀌지 않는다는 뜻이다.

**서버**

| 곳 | 지금 규칙 | 새 규칙 |
|---|---|---|
| `event/lifecycle/LifecycleCommand.java:4-8` | ACTIVATE DRAFT→ACTIVE, END ACTIVE→ENDED, REOPEN ENDED→ACTIVE | ACTIVATE에 날짜 조건(§3). END는 DRAFT에서도(§4). REOPEN은 날짜로 ACTIVE 또는 DRAFT(§5) |
| `event/lifecycle/EventLifecycleService.java:95-170` | 상태·버전·권한만 본다. END가 신청 스위치 둘을 끈다(DEC-109) | ACTIVATE가 `start_date`를 본다. 신청 스위치는 ACTIVATE가 건드리지 않는다(지금도 안 건드림). END는 DRAFT에서도 스위치를 끈다 |
| `event/form/OperatorFormService.java:176` | 신청 받기·수정 받기를 켜려면 `ACTIVE`, 아니면 `409 INVALID_STATE_TRANSITION` | DRAFT·ACTIVE에서 켠다. 행사 기간이 없으면 거절(#907). ENDED·ARCHIVED는 지금처럼 거절 |
| `event/form/OperatorFormService.java:251` | 신청 기간 저장(예약)도 `ACTIVE` | 위와 같다 |
| `event/form/RegistrationWindow.java:83` `editsOpen` | `ACTIVE` && 수정 받기 && 종료일 전 | **DRAFT 또는 ACTIVE** && 수정 받기 && 종료일 전 |
| `event/form/RegistrationWindow.java:70` `ended`·`eventClosed` | ENDED·ARCHIVED·종료일 지남 → 닫힘 | 그대로 |
| `event/form/PublicFormService.java:46-58` `requireOpen` | 상태는 ENDED·ARCHIVED만 본다. 나머지는 스위치·기간 | 그대로(DRAFT에서 스위치가 켜지면 바로 받는다) |
| `event/application/PublicApplicationService.java:108,184` | 첫 신청은 `requireOpen`, 공개 제출로 고치기는 `editsOpen` | `editsOpen`을 따라 DRAFT에서도 고친다 |
| `event/application/ParticipantApplicationService.java:92,157,163` | 참가자 고치기는 `editsOpen`(ACTIVE) | `editsOpen`을 따라 DRAFT에서도 |
| `event/application/ApplicationWithdrawalService.java:241` | 참가자 취소는 `editsOpen`(ACTIVE) | `editsOpen`을 따라 DRAFT에서도 |
| `event/application/ApplicationWithdrawalService.java:365`, `OperatorApplicationEditService.java:222`, `ApplicationOperationService.java:80`, `ParticipantPinResetService.java:77`, `OperatorEventCommandService.java:193` | 운영자 취소·되살리기·고치기·직접 추가·숫자 초기화·행사 정보 수정은 DRAFT·ACTIVE | 그대로 |
| `event/checkin/CheckInService.java:392` `requireWritable` (+ PR #912 `CheckInDay`) | 체크인·취소는 `ACTIVE`만. #912가 `ACTIVE`에 "시작일 ≤ 오늘 ≤ 종료일"을 더함 | `ACTIVE`만 그대로. 시작일 쪽은 ACTIVATE로 옮겨 가 안전장치로 남고, 종료일 쪽(`AFTER_END_DATE`)은 그대로 규칙이다(§6) |
| `event/checkin/ParticipantCheckInService.java:62-64` | DRAFT → `NOT_STARTED`(QR 값 없음), ACTIVE → 신청 있으면 `AVAILABLE`+QR | **DRAFT·ACTIVE** 모두 신청 있으면 `AVAILABLE`+QR, 없으면 `NOT_ELIGIBLE`. `NOT_STARTED`는 더 내지 않는다 |
| `event/group/GroupService.java:956`, `event/room/RoomService.java:1210`, `event/schedule/ScheduleService.java:359,1061`, `ScheduleSlotFill.java:81`, `lifecycle/EventWriteGuard.java:24` | 조·숙소·일정 쓰기와 공개, 일정 칸 채우기, 데이터 쓰기는 DRAFT·ACTIVE | 그대로 |
| `event/notice/NoticeService.java:645,689` | 공지 쓰기·발행은 DRAFT·ACTIVE·ENDED | 그대로 |
| `event/checkin/PlacementReveal` (DEC-110) | 조·숙소 공개는 체크인한 사람(조장은 조만 먼저) | 그대로. DRAFT에서는 아무도 체크인할 수 없으므로 조장만 자기 조를 본다 |
| `event/entry/EntryService.java:111` | 공유 주소: 행사가 닫혔거나 신청이 닫혔으면 들어오기로 | 그대로(DRAFT에서도 신청이 열려 있으면 신청서로) |
| `event/participant/ParticipantSessionService`, `ParticipantSessionQueryMapper.xml:27` | 들어오기·세션은 상태를 보지 않고 종료일 + 7일만 본다 | 그대로 |
| `event/home/ParticipantHomeService.java:58` | 홈이 상태를 그대로 내려 준다 | 그대로(값의 뜻만 바뀜) |
| `event/lifecycle/EventRepository.java:37` | 목록 순서 ACTIVE → DRAFT → ENDED → 그 밖 | 그대로 |
| `resources/mapper/SpacePlanMapper.xml:8` | 플랜 행사 수는 DRAFT·ACTIVE | 그대로(신청을 받는 준비 중 행사도 진행 행사로 센다) |
| `event/trash/EventTrashService.java:58` (+ PR #910) | 휴지통은 ENDED·ARCHIVED, #910이 DRAFT를 더함 | #910 그대로. ACTIVE만 막는다 |
| `event/application/ApplicationSummaryService.java:103`, `MealCountService.java:58` | 응답에 `eventStatus`를 실어 줄 뿐 | 그대로 |
| `event/retrospective/RetrospectiveService`, `event/task/*`, 초대·권한·참가자 설정·명단 시트의 `ARCHIVED` 검사 | ENDED·ARCHIVED 기준 | 그대로 |
| 알림(`notification`, 웹 푸시, `GROUP_PUBLISHED`·`ROOM_PUBLISHED`·공지·신청 알림) | 행사 상태를 보지 않는다(받는 사람은 DEC-110 등) | 그대로. `LIFECYCLE_OVERRIDE`("행사를 시작했어요")는 문구만 §8 |

**화면**

| 곳 | 지금 규칙 | 새 규칙 |
|---|---|---|
| `components/EventRegistrationSetup.tsx:323-360,445,676-690,785,801` | 준비 중이면 "행사를 시작할까요?" 뒤 `activateEvent` → 신청 열기. 실패 문구 "행사 Owner만 시작할 수 있어요", "진행 중인 행사에서만 신청을 열 수 있어요" | 시작 확인·`activateEvent` 호출을 뗀다. 준비 중에도 바로 연다. 실패 문구는 날짜 없음(#907)·끝난 행사 |
| `components/EditsSwitch.tsx:33` | `canOpen = ACTIVE` | DRAFT·ACTIVE |
| `components/EventApplicationEdit.tsx:75` | 참가자가 고칠 수 있음 = 수정 받기 && ACTIVE | 수정 받기 && DRAFT·ACTIVE |
| `components/EventSettings.tsx:45-67` | ACTIVE+Owner "행사 종료", DRAFT "진행 중인 행사만 종료할 수 있어요" | DRAFT: Owner에게 "행사 운영 시작"(첫날부터, 그 전에는 날짜 한 줄)과 "행사 종료". ACTIVE: 지금처럼 |
| `components/EventEnd.tsx:118` | ACTIVE가 아니면 종료 화면을 막음 | DRAFT·ACTIVE |
| `components/EventHome.tsx:112,179` | 현장 운영 칸·체크인 현황은 ACTIVE만 | 그대로. 준비 중 + 오늘 ≥ 시작일 + Owner면 운영 시작 안내(§8) |
| `components/EventField.tsx:155,818` | DRAFT "행사를 시작하면 체크인할 수 있어요…" | "행사 운영을 시작하면 체크인할 수 있어요…" |
| `components/ParticipantCheckIn.tsx:134` (+ DEC-108 다시 읽기) | `NOT_STARTED` "행사가 시작되면 열려요" | QR을 보인다. 1초 다시 읽기는 행사가 ACTIVE일 때만(§5) |
| `components/eventFormat.ts:41-58`, `EventList.tsx:197-271`, `eventSwitch.ts:38` | 배지 준비 중(청록)·진행 중(초록)·종료·보관 | 그대로(§8) |
| `components/participant/cards/EventHeadCard.tsx:34` | ENDED·ARCHIVED만 본다 | 그대로 |
| `components/EventInfoForm.tsx:37`, `operatorAnswers.ts:44,62`, `applicationStatus.ts:21`, `EventParticipation.tsx:96,120`, `OperationDrawer.tsx:98`, `PinReset.tsx:32`, `scheduleAccess.ts:66`, `EventGroups.tsx:1736`, `EventRooms.tsx:1794`, `EventRetrospective.tsx:74,185`, `EventOperators.tsx:68`, `notices/noticeAccess.ts:20`, `TaskDetail.tsx:74` | ENDED·ARCHIVED 기준 | 그대로 |

### Decision

1. **상태의 뜻.** `DRAFT`(준비 중)는 운영 시작 전 전부다. 신청을 열고 받고, 고치고, 취소하고, 조·숙소·일정·공지를 준비·공개한다. `ACTIVE`(진행 중)는 행사 Owner가 "행사 운영 시작"을 누른 뒤의 현장 운영 기간이고, DRAFT와 다른 것은 **체크인**(과 그 결과인 DEC-110 조·숙소 공개) 하나다. `ENDED`·`ARCHIVED`는 그대로다(DEC-051·053·109).

2. **상태별 규칙.**

   | 행동 | DRAFT | ACTIVE | ENDED | ARCHIVED |
   |---|---|---|---|---|
   | 신청 열기·기간 저장(`FORM_WRITE`) | 가능. 행사 기간이 있어야 한다(#907) | 가능(같은 조건) | `409 INVALID_STATE_TRANSITION` | 같다 |
   | 공개 신청·재신청 | 스위치·기간대로(DEC-095), 종료일 지나면 `FORM_CLOSED`(DEC-109) | 같다 | `409 EVENT_ENDED` | 같다 |
   | 참가자 고치기·취소 | "수정 받기"·종료일 전이면 가능 | 같다 | `409 EDITS_CLOSED` | 같다 |
   | 운영자 고치기·취소·되살리기·직접 추가 | 가능 | 가능 | `409 EVENT_ENDED` | `409 EVENT_ARCHIVED` |
   | 참가자 들어오기·홈·일정·공지 | 가능(종료일 + 7일까지, DEC-078) | 같다 | 같다 | 같다 |
   | 참가자 도착 QR | **신청이 있으면 표시** | 표시 | "행사가 끝났어요"(값 없음) | 같다 |
   | 체크인·체크인 취소 | `409 INVALID_STATE_TRANSITION` (`eventStatus: DRAFT`) | 종료일까지 가능(#912 `AFTER_END_DATE`) | `409 EVENT_ENDED` | `409 EVENT_ARCHIVED` |
   | 조·숙소·일정 쓰기와 공개 | 가능 | 가능 | `409 EVENT_ENDED` | `409 EVENT_ARCHIVED` |
   | 참가자에게 보이는 조·숙소 | 조장만 자기 조(DEC-110. 체크인할 수 없으므로) | 체크인한 사람, 조장은 조 먼저 | 마지막 공개본 기록 | 같다 |
   | 공지 쓰기·발행 | 가능 | 가능 | 가능(후속 공지) | `409 EVENT_ARCHIVED` |
   | 알림(신청·공지·일정·조·숙소) | 상태와 무관, 받는 사람 규칙대로 | 같다 | 같다 | 같다 |
   | 행사 기간 바꾸기 | DEC-092·#916대로 | 시작일을 오늘 뒤로 옮기면 준비 중으로 돌아가고 체크인이 모두 취소된다(확인 필요, §7) | 막힘 | 막힘 |

3. **행사 운영 시작(`ACTIVATE`).** 화면 이름은 "행사 운영 시작"이다(경로·명령 이름은 그대로).
   - 실행자: 행사 Owner. 조직 Owner는 지금처럼 사유를 남기는 대행(`override.reason`, DEC-063)만 된다. MANAGER·STAFF는 `403 FORBIDDEN`.
   - 조건: 행사가 `DRAFT`이고, 시작일(`events.start_date`)이 있고, **시작일 ≤ 오늘(Asia/Seoul) ≤ 종료일**이다. 종료일이 없으면 끝 쪽 제한은 없다.
   - 시작일이 없으면 `409 INVALID_STATE_TRANSITION`, `reason: NO_START_DATE`. 시작일 전이면 `reason: BEFORE_START_DATE`, `startDate`. 종료일이 지났으면 `reason: AFTER_END_DATE`, `endDate`(종료일 다음 날 0시부터, `RegistrationWindow.pastEndDate`와 같은 경계). #901 Follow-up(DEC-071, PR #912)이 체크인에 쓴 모양·이름을 그대로 쓴다. 새 ErrorCode는 없다.
   - 종료일이 지난 뒤에는 시작해도 할 수 있는 현장 작업이 없다(체크인이 종료일 뒤 막힘, #912). 그런 행사는 바로 종료한다(§4, 사용자 결정 2026-12-10).
   - 판정 순서: 404 → 403 → 400 → 상태(`INVALID_STATE_TRANSITION` `currentStatus`) → 날짜(`reason`) → 버전(`CONCURRENT_MODIFICATION`). 이미 `ACTIVE`면 날짜를 보지 않고 `ALREADY_IN_STATE`다.
   - 신청 스위치·기간은 건드리지 않는다. 열려 있으면 열린 채, 닫혀 있으면 닫힌 채다.
   - 자동 시작(예약 작업)은 없다. 첫날이 되어도 Owner가 누를 때까지 `DRAFT`다(DEC-095·109와 같은 이유: 홈서버가 꺼져 있으면 놓치고, 운영자 모르게 상태가 바뀐다).

4. **종료(`END`)는 DRAFT에서도 된다.** DRAFT → ENDED를 더한다. 신청만 받다가 취소된 행사를 닫는 길이다. 조건·확인·스위치 끄기(DEC-109)·감사 기록은 ACTIVE에서의 종료와 같다. DEC-063이 DRAFT→ENDED를 채택하지 않은 전제("방치된 DRAFT는 참가자가 없으니 삭제로 정리")는 DRAFT에서 신청을 받게 되면서 깨졌다. 삭제(#905 휴지통)는 참가자의 기록과 들어오기를 함께 없애고, 운영 시작은 첫날 전에는 누를 수 없어 끝낼 길이 없다.

5. **다시 열기(`REOPEN`, #903)는 날짜로 돌아갈 상태를 정한다.** 오늘 ≥ 시작일이면 `ACTIVE`, 시작일 전이거나 시작일이 없으면 `DRAFT`. 종료일이 지난 뒤의 재개는 지금처럼 `ACTIVE`다(DEC-052의 정산·정정 목적. 체크인은 #912 `AFTER_END_DATE`로 막혀 있다). 사유 필수·스위치를 다시 켜지 않음(DEC-109)은 그대로다. 응답의 `lifecycleStatus`가 실제로 간 상태를 알린다. `event_lifecycle_transitions.to_status`도 그 값이다. DRAFT로 돌아간 행사는 첫날에 다시 운영 시작을 누른다.

6. **체크인의 날짜 조건(#901, PR #912) 중 시작일 쪽은 운영 시작으로 옮겨 간다.** ACTIVE는 시작일이 지난 뒤에만 될 수 있으므로 "ACTIVE이고 오늘 ≥ 시작일"은 "ACTIVE"와 같아진다. `BEFORE_START_DATE`·`NO_START_DATE` 검사는 지우지 않고 안전장치로 남긴다: 마이그레이션에서 제외된 행사(§9)에만 걸린다. 현장 운영 화면의 "○월 ○일부터 체크인할 수 있어요" 한 줄도 그 경우에만 보인다. **종료일 쪽(`AFTER_END_DATE`)은 그대로 규칙이다.** 자동 종료가 없어 ACTIVE는 종료일 뒤에도 남을 수 있고, 그때 체크인을 막는 곳은 여기뿐이다. DRAFT의 현장 운영 화면은 "행사 운영을 시작하면 체크인할 수 있어요. 지금은 명단만 볼 수 있어요."다.

7. **ACTIVE에서 시작일을 오늘 뒤로 옮기면 준비 중으로 돌아가고, 그 행사의 체크인은 모두 취소된다** (사용자 결정 2026-12-10: 날짜가 옮겨졌으면 그 전의 체크인은 무효다).
   - 대상: 행사 기간 수정(DEC-092)과 같은 일수 날짜 이동(#916)이 `ACTIVE` 행사의 시작일을 오늘(Asia/Seoul)보다 뒤로 두거나 지우는 저장. 종료일만 바꾸거나 시작일이 오늘 이하로 남는 저장은 상태·체크인과 무관하다.
   - 같은 트랜잭션에서: 상태 `DRAFT`, `lifecycle_version + 1`, audit `EVENT_RETURNED_TO_DRAFT`(detail `{"cause":"START_DATE_MOVED","startDate":{"from","to"},"cancelledCheckIns":N}`). 신청 스위치는 그대로다.
   - **체크인 초기화:** 그 행사의 `CHECKED_IN` 체크인을 모두 `CANCELLED`로 바꾼다. 삭제가 아니라 기존 체크인 취소(DEC-071 §4)와 같은 방식이라 `checkin_logs`와 audit에 한 사람씩 취소가 남고, 사유는 "행사 날짜 변경"(코드 `EVENT_DATE_CHANGED`)이다. 처리자는 저장한 운영자다. 다시 체크인하면 새 체크인이다.
   - **명시적 확인:** 취소될 체크인이 1명 이상이면 요청에 `confirmCheckInReset: true`가 있어야 한다. 없으면 `409 CONFIRMATION_REQUIRED`, 확장 필드 `checkedInCount`(조 공개의 `confirmUnassigned`·`unassignedCount` 관례, 이름은 #919에서 확정). 확인 창은 "행사 시작일이 미뤄져 준비 중으로 돌아가요. 체크인 N명이 취소돼요." 한 줄이다. 체크인이 없으면 확인 플래그 없이 저장된다(준비 중으로 돌아간다는 한 줄은 보인다).
   - **DEC-110 영향:** 취소된 참가자는 체크인 전으로 돌아가 내 조·숙소가 다시 `BEFORE_CHECK_IN`이다(조장은 자기 조를 계속 보고 숙소만 가려진다). 공개본은 그대로이고 공개 알림을 새로 보내지 않는다. 참가자 화면은 `updates.checkIn`이 바뀌어 다시 읽는다. 새 날짜에 운영을 시작하고 다시 체크인하면 다시 보인다.
   - 같은 규칙을 #916(같은 일수 날짜 이동)에도 적용한다. #916의 "체크인 기록이 있으면 이동을 막는다"는 ACTIVE에서 미루는 이동에 한해 이 확인·초기화로 바뀐다.

8. **화면.**
   - 상태 배지는 넷 그대로다: 준비 중·진행 중·종료·보관. "신청 받는 중"은 상태가 아니라 신청서 화면의 신청 상태(받기 전·받는 중·닫힘, DEC-095 §4)로만 보인다. 행사 목록·홈에 새 배지를 더하지 않는다.
   - 신청서 화면: "신청 열기"는 준비 중에도 바로 연다. "행사를 시작할까요?" 확인을 지운다.
   - 행사 홈: 준비 중이고 시작일 ≤ 오늘 ≤ 종료일이면 **행사 Owner에게만** 머리 아래 한 장 "오늘 행사 첫날이에요. 행사 운영을 시작하면 체크인을 받을 수 있어요." + "행사 운영 시작" 버튼을 크게 보인다. 누르면 확인 창 한 번 뒤 ACTIVATE. 다른 운영자에게는 보이지 않는다.
   - 행사 설정: 준비 중이면 Owner에게 "행사 운영 시작"(첫날 전에는 비활성과 "○월 ○일부터 시작할 수 있어요" 한 줄, 날짜가 없으면 "행사 날짜를 먼저 정해 주세요", 종료일이 지났으면 버튼 없이 "행사 기간이 지났어요. 행사를 종료해 주세요.") 와 "행사 종료". Owner가 아니면 "행사 Owner만 운영을 시작·종료할 수 있어요" 한 줄.
   - "오늘"의 판정은 화면이 Asia/Seoul로 계산해 버튼을 보이고, 최종 판정은 서버다(어긋나면 `reason`의 날짜로 한 줄을 보인다).
   - 참가자 도착 QR 카드: 신청 직후부터 QR을 보인다. 문구는 더하지 않는다(찍는 쪽이 운영 시작 전에는 막혀 있다). DEC-108의 1초 다시 읽기는 홈의 행사 상태가 `ACTIVE`일 때만 한다.
   - 조직 Owner 대행 알림 문구 "행사를 시작했어요"는 "행사 운영을 시작했어요"로 바꾼다.

9. **기존 행사 마이그레이션.** Flyway 한 번(V45 다음 번호):
   - 대상: `lifecycle_status = 'ACTIVE'`이고 (`start_date`가 없거나 `start_date` > 마이그레이션 시각의 Asia/Seoul 날짜)이며, 그 행사에 `checkins` 행이 **하나도 없는** 행사(삭제된 행사 포함).
   - 바꾸는 것: `lifecycle_status = 'DRAFT'`, `lifecycle_version + 1`(열려 있던 화면은 다음 상태 명령에서 `CONCURRENT_MODIFICATION`을 받고 다시 읽는다). 신청서 스위치·기간은 **그대로**다(사용자 결정 3).
   - 기록: 행사마다 `audit_logs` 한 줄, action `EVENT_RETURNED_TO_DRAFT`(§7과 같은 action), detail `{"cause":"MIGRATION_917","from":"ACTIVE","to":"DRAFT"}`. 행사 변경 이력 화면은 이 줄을 "준비 중으로 돌아감"으로 보인다. `actor_user_id`가 필수라 그 행사의 마지막 `ACTIVATE`(없으면 `REOPEN`) 전이의 실행자를 쓴다. 둘 다 없으면 그 행사의 현재 Owner 한 명. `event_lifecycle_transitions`의 `command` 제약은 넓히지 않는다(전이 명령이 아니라 데이터 정정이므로).
   - 체크인 기록이 있는 대상(리허설 등)은 ACTIVE로 남기고 마이그레이션 로그에 행사 id를 적는다. 체크인은 §6 안전장치가 시작일 전까지 막는다.
   - 참가자 홈 피드 버전은 마이그레이션에서 올리지 않는다(참가자 화면은 상태로 바뀌는 것이 QR 다시 읽기뿐이다).

### Alternatives

- **첫날에 서버가 자동으로 ACTIVE로 옮기기:** 사용자가 버튼으로 정했다. 예약 작업은 홈서버가 꺼져 있으면 놓친다(DEC-095·109와 같다).
- **"신청 받는 중"을 다섯째 상태로 두기:** 신청 창은 스위치·기간이 이미 한 곳(`RegistrationWindow`)에서 정한다. 상태를 늘리면 같은 정보가 두 곳에 생긴다.
- **체크인 날짜 조건(#912)을 지우기:** ACTIVE와 같아져 보통은 걸리지 않지만, 마이그레이션 제외 행사를 지킬 곳이 없어진다. 남기는 쪽이 작은 변경이다.
- **DRAFT 종료 대신 휴지통만 쓰기(#905):** 신청자 기록·들어오기가 함께 사라지고 "행사가 취소됐다"는 공지를 남길 자리가 없다.
- **REOPEN은 늘 ACTIVE:** 첫날 전에 종료를 잘못 누른 행사를 다시 열면 첫날 전 ACTIVE라는, 이번에 없애는 상태가 다시 생긴다.
- **ACTIVE → DRAFT 되돌리기 명령(운영 시작 취소):** 전이를 하나 더 만든다. 첫날에 잘못 누르는 경우는 체크인을 안 하면 되고, 미뤄진 행사는 §7로 날짜를 옮기면 돌아간다.
- **체크인 기록이 있으면 시작일 미루기를 막기:** 현장에서 몇 명 체크인한 뒤 행사가 미뤄지면 고칠 길이 없다. 사용자가 초기화로 정했다.
- **종료일 뒤에도 운영 시작 허용:** 종료일 뒤에는 체크인이 막혀(#912) 시작해도 할 일이 없다.
- **ACTIVE에서 시작일을 미루는 것을 막기:** 진행 중에 행사가 미뤄지면 고칠 길이 없다. 끝낸 행사는 날짜를 고칠 수 없고, 다시 열면 옛 날짜로 다시 ACTIVE가 된다.

### Reason

사용자 결정 네 가지. 체크인 하나만 ACTIVE에 묶으면 나머지 규칙(조·숙소·일정·공지·운영자 고치기)은 이미 DRAFT·ACTIVE를 같게 다루므로 손댈 곳이 신청·수정·QR·전이 넷으로 줄어든다. 날짜 조건을 "체크인 때마다"가 아니라 "운영 시작 때 한 번"으로 옮기면 체크인·QR·현장 화면이 상태 하나만 본다.

### Consequence

- **서버(#919):** `LifecycleCommand`(END from DRAFT·ACTIVE, REOPEN 목표 계산), `EventLifecycleService`(ACTIVATE 날짜 조건·`reason`, REOPEN 목표, DRAFT END의 스위치 끄기), `OperatorFormService`(ACTIVE 요구 → 끝나지 않은 행사 + #907 날짜 조건), `RegistrationWindow.editsOpen`(DRAFT 포함), `ParticipantCheckInService`(DRAFT에서도 QR), `OperatorEventCommandService`·#916 이동(ACTIVE에서 시작일을 미루면 DRAFT로 + 체크인 초기화·확인), 마이그레이션, 대행 알림 문구. 통합 테스트.
- **화면(#920):** `EventRegistrationSetup`(시작 확인 제거), `EditsSwitch`, `EventApplicationEdit`, `EventSettings`(운영 시작·DRAFT 종료), `EventHome`(당일 안내), `EventEnd`(DRAFT 허용), `EventField`(문구), `ParticipantCheckIn`(QR·다시 읽기 조건), `api/lifecycle.ts`(`reason` 처리), 목업 핸들러. 캡처를 사용자에게 먼저 보인다.
- **바뀔 API 계약(`backend/docs/api.md`, #919에서 고친다):**
  1. 상태 변경 표: `activate` DRAFT→ACTIVE에 날짜 조건, `end` 현재 `DRAFT`·`ACTIVE`, `reopen` 다음 `ACTIVE` 또는 `DRAFT`.
  2. `activate` 오류: `409 INVALID_STATE_TRANSITION` + `reason: NO_START_DATE` / `BEFORE_START_DATE` + `startDate` / `AFTER_END_DATE` + `endDate`.
  3. 신청서 `PATCH`(스위치·기간): DRAFT에서도 받는다. 날짜 없음은 #907의 오류. 끝난 행사는 지금처럼 `INVALID_STATE_TRANSITION`.
  4. 참가자 고치기·취소·공개 제출로 고치기: "ACTIVE" 조건 문구를 "끝나지 않은 행사"로.
  5. `GET /participant/check-in`: DRAFT에서도 `AVAILABLE`+`code`. `NOT_STARTED`는 내지 않는다(값 목록에서 지운다).
  6. 행사 기간 `PATCH`·날짜 이동(#916): ACTIVE에서 시작일을 오늘 뒤로 두면 응답의 `lifecycleStatus`가 `DRAFT`, 체크인이 있으면 `confirmCheckInReset` 필요(없으면 `409 CONFIRMATION_REQUIRED` + `checkedInCount`), 체크인 취소 사유 `EVENT_DATE_CHANGED`.
  7. 체크인 절: 시작일 조건은 안전장치, 종료일 조건은 규칙이라는 설명. 체크인 취소 사유에 `EVENT_DATE_CHANGED`. audit 표에 `EVENT_RETURNED_TO_DRAFT`.
- **동시 PR:** #912(체크인 날짜)는 그대로 병합해도 된다(§6, 종료일 쪽은 계속 규칙). #914(재개 화면)는 응답의 `lifecycleStatus`가 DRAFT일 수 있는 것을 #920에서 받는다. #910(DRAFT 휴지통)은 그대로. #916은 §7(ACTIVE에서 미루면 준비 중으로 + 체크인 초기화·확인)을 더한다. #907의 날짜 필요 조건은 신청 열기의 조건으로 그대로 쓴다.
- 1월 수련회처럼 이미 신청을 연 행사는 마이그레이션으로 "준비 중"이 되고, 행사 첫날 Owner가 행사 홈의 안내에서 운영을 시작한다.

### 사용자 결정 2026-12-10

PR #921 "확인할 것" 세 가지에 사용자가 답했다(조정 세션 전달).

1. **준비 중에도 "행사 종료"를 허용한다** (DRAFT → ENDED, §4). 추천안 그대로.
2. **"행사 운영 시작"은 행사 종료일까지만 된다** (§3). 추천안(막지 않음)에서 바뀌었다. 종료일 뒤에는 체크인이 막혀(#912) 시작해도 할 현장 작업이 없다. `reason: AFTER_END_DATE`로 구분한다.
3. **진행 중에 시작일을 미루면 준비 중으로 돌아가고, 체크인이 있어도 막지 않고 모두 취소한다** (§7). 추천안(체크인 있으면 막음)에서 바뀌었다. 취소는 기존 체크인 취소와 같은 이력을 남기고 명시적 확인을 받는다. #916에도 같다.

### Follow-up (2026-12-10): 서버 구현 (#919)

- 감사 기록의 취소 건수 키는 먼저 배포된 #916과 같은 `cancelledCheckIns`로 통일했다(§7의 처음 문구 `checkInsCancelled`를 바꿈, 조정 세션 2026-12-10).
- 이름 확정: 확인 플래그 `confirmCheckInReset`, 거절 `409 CONFIRMATION_REQUIRED` 확장 필드 `checkedInCount`(#916과 같다). 체크인 취소 사유 글은 #916과 같은 "행사 날짜 변경"(`CheckInReset.DATES_CHANGED`, 이 결정의 `EVENT_DATE_CHANGED`), `checkin_logs.idempotency_key`는 `reset:<uuid>`.
- §7의 판정·전이는 `event/lifecycle/DraftReturn` 한 곳이고, 체크인 취소는 #916의 `event/checkin/CheckInReset`을 그대로 쓴다. 행사 기간 `PATCH`와 #916 `POST …/shift-dates`(`EventDateShiftService`) 둘 다 이 클래스를 부른다. 날짜 옮기기는 자기 확인(`confirmCheckInReset`)을 그대로 쓰고, `EVENT_DATES_SHIFTED`의 `cancelledCheckIns`와 `EVENT_RETURNED_TO_DRAFT`의 `cancelledCheckIns`는 같은 취소를 한 번씩 센다. 행사 기간 `PATCH`는 기간을 지울 수 없어 "시작일을 지우는" 경로는 없다. 신청이 들어온 행사는 기간이 잠기므로(DEC-092 §5) 체크인이 있는 `PATCH`는 #907의 첫 기간 저장뿐이고, 실제 경로는 #916 날짜 옮기기다.
- §9 마이그레이션은 `V48__active_before_first_day_to_draft.sql`이다(main에 `V46`(#915)·`V47`(#927 부조장)이 먼저 들어갔다). 제외된 행사 id와 옮긴 수는 Flyway 로그에 `NOTICE`로 남는다. 감사 기록 실행자를 찾을 수 없는 행사(전이 기록도 Owner도 없음)는 `ACTIVE`로 남기고 로그에 적는다.
- §2 표 밖이던 "날짜 없는 행사의 신청 열기 거절"(#907)은 그대로 신청 열기의 조건이다. `ParticipantCheckIn.NOT_STARTED`는 지웠다.

### Follow-up (2026-12-10): 화면 (#920)

- **행사 운영 시작 버튼의 날짜 판단.** 행사 상세 응답에는 "오늘 시작할 수 있는가"가 없다. 화면은 §8대로 행사 시작일·종료일과 오늘(Asia/Seoul)로 버튼을 켜고 끄며(`eventStart.ts` 한 곳, 서버 `reason` 세 가지와 같은 판정), 누른 뒤의 최종 판정은 서버다. 서버가 거절하면 그 `reason`의 날짜로 한 줄을 보인다(`api/lifecycle.ts` `activationBlock`). 현장 운영의 `dateBlock`처럼 서버가 값을 내려 주면 화면 계산을 지울 수 있다(서버 몫, 열어 두기).
- **행사 홈 안내.** 행사 Owner에게 "오늘 행사 첫날이에요" + "행사 운영 시작"을 맨 위에 크게 둔다. 첫날이 지난 뒤에도 준비 중이면 제목만 "행사 기간이에요"다. Owner가 아닌 운영자에게는 §8과 달리 "행사 Owner가 운영을 시작하면 체크인할 수 있어요." 한 줄을 둔다(조정 세션 전달, 현장 운영이 왜 안 열리는지 알 길이 없어서).
- **행사 설정.** 준비 중 Owner: "행사 운영 시작"(첫날 전·날짜 없음은 비활성 + 한 줄, 종료일 지남은 버튼 없이 한 줄)과 "행사 종료". 종료 확인 화면의 머무는 버튼은 준비 중이면 "그대로 두기"다.
- **다시 열기.** 확인 화면에 "행사 첫날 전이면 준비 중으로 돌아가요." 한 줄을 더하고, 결과는 응답의 `lifecycleStatus`를 그대로 쓴다.
- **시작일 미루기(§7).** 행사 정보 `PATCH`가 `409 CONFIRMATION_REQUIRED`(`checkedInCount`)면 확인 창 "행사 시작일이 미뤄져 준비 중으로 돌아가요. 체크인 N명이 취소돼요."를 띄우고 확인하면 `confirmCheckInReset: true`로 다시 저장한다. #916 날짜 옮기기 확인 창도 같은 한 줄을 쓴다. 저장 뒤 실제로 준비 중이 됐으면 "저장했어요. 행사가 준비 중으로 돌아갔어요."다.
- **참가자 QR.** 문구 변경 없음. 1초 다시 읽기는 홈의 행사 상태가 `ACTIVE`일 때만. 지난 오프라인 사본의 `NOT_STARTED`는 읽기만 하고 기본 문구로 보인다.
- **상태 표시.** 행사 목록·홈 배지는 그대로(§8). 준비 중에 신청을 받고 있는지는 신청서 화면의 신청 상태로만 보이고, 새 배지를 더하지 않았다.

---

## DEC-112 — 조장은 조 편성의 "조장 정하기"에서 여러 명을 한 번에 임명하고, 임명된 조장마다 조가 하나씩 생긴다. 부조장은 선택이다

**Date:** 2026-12-10

**Status:** PROPOSED (사용자가 2026-12-10 흐름을 정함. 상위 [#927](https://github.com/BeomhyunPark/SCENE/issues/927), 정책 [#928](https://github.com/BeomhyunPark/SCENE/issues/928). 세부는 추천안으로 만들었고 PR 검토에서 확인받는다. 번호는 열린 PR 두 개가 DEC-111을 써서 다음 번호를 썼다)

### Context

DEC-103 §2·3은 운영자가 조를 만들고 조마다 조장을 한 명씩 고른 뒤에야 "자동 편성"을 누를 수 있게 했다. 조장 지정은 DEC-072 Follow-up(#343)의 편성판 ♥ 토글이라, 조가 20개면 "조 추가 → 사람 끌어 넣기 → ♥"를 20번 되풀이한다. 사용자는 2026-12-10 조장을 한 화면에서 여러 명 골라 임명하면 조가 저절로 생기는 흐름과, 조마다 둘 수 있는 부조장을 정했다.

### Decision

1. **누가 언제.** `GROUP_WRITE`가 있는 운영자가 조 편성 화면 머리의 "조장 정하기"를 눌러 창을 연다(별도 탭이 아니다). 참가자를 검색해 여러 명 체크하고 "임명"을 누른다. 그다음 "자동 편성"을 누른다(DEC-103 §2의 "조를 만들고 조장을 고른 뒤"가 이 한 번으로 바뀐다).
2. **임명하면 조가 생긴다.** 임명된 사람마다 조가 하나씩 맨 뒤에 생기고 그 사람이 그 조의 첫 조원·조장이 된다. 이름은 "N조"이고 N은 쓰이지 않는 가장 작은 수(1부터)다. 여러 명이면 빈 번호부터 차례로 채운 뒤 끝 번호 다음으로 간다. 이미 있는 조 이름은 절대 바꾸지 않고(자동 재번호 없음), "청년1팀"처럼 고친 이름은 번호 계산에서 무시한다(편성판 "조 추가"도 같은 규칙). 예: 1~15조에서 8조를 지우고 추가하면 8조, 한 번 더 추가하면 16조. (2026-12-10 변경: 가운데 조를 지운 뒤 새 조가 16조로 생겨 빈 8조가 채워지지 않는다는 사용자 제보로, 종전 "큰 번호 다음부터" 규칙을 바꿨다.) **(2026-12-11 변경, [#1098](https://github.com/BeomhyunPark/SCENE/issues/1098): 조 번호는 편성판 자리를 따른다.** 사용자 요청으로 "자동 재번호 없음"과 "빈 번호 채우기"를 바꿨다. 이름이 정확히 "N조"인 **기본 이름** 조는 늘 편성판 자리 번호(1부터)를 이름으로 갖고, 운영자가 직접 지은 이름("찬양팀", "청년1팀")은 그대로 두되 자리는 센다(예: 1조, 찬양팀, 3조). 서버가 조 추가·이름 바꾸기·삭제·순서 변경·조장 임명과 같은 트랜잭션에서 맞춘다. 3조를 지우면 4조·5조가 3조·4조로 당겨지고, 2조와 3조 자리를 바꾸면 이름은 자리에 남고 조원·조장이 바뀐다. 2조를 4조 뒤로 옮기면 그 조가 4조가 되고 3조·4조였던 조가 2조·3조가 된다. 새 조(조 추가·임명)는 맨 뒤 자리 번호다. 이미 공개한 편성은 다시 공개할 때까지 예전 번호로 보이고, 번호가 바뀐 조는 "미공개 변경"의 조 변경으로 센다.) 이름은 지금처럼 조 메뉴에서 고친다. 이미 다른 조에 있던 사람은 그 조에서 빠져 새 조로 간다. 이미 조장인 사람·신청을 취소한 사람이 섞이면 아무도 임명하지 않는다. 여러 명은 **한 요청**이고 화면이 본 `boardVersion`을 보낸다(DEC-103 §8과 같은 낙관적 잠금).
3. **조마다 조장 1명(#343 그대로), 부조장은 선택.** 부조장은 조마다 0–1명이고 그 조의 조원이며 조장과 같은 사람일 수 없다. 부조장도 조를 옮기거나 미배정이 되면 표시가 풀린다(조장과 같다).
4. **해제는 자리만 비운다.** 조장을 해제하면 조와 조원은 그대로이고 조장 자리만 빈다. 조를 지우는 것은 기존 조 삭제로 따로 한다. 빈 조의 조장은 같은 창에서 그 조에 다시 정한다(조원이 아닌 사람을 고르면 그 조로 옮겨 온다).
5. **한 곳에서만 정한다.** 편성판 카드의 ♥ 토글은 없앤다. 조장·부조장은 카드와 크게 보기에서 배지로만 보이고, 바꾸기·해제는 "조장 정하기"에서만 한다.
6. **자동 편성(DEC-103)과의 관계.** 막는 조건은 그대로 "조가 없거나 조장이 빈 조가 있으면"이다. 부조장은 요구하지 않는다. 자동 편성은 미배정만 넣으므로 조장·부조장을 건드리지 않는다. AI에 보내는 조 속성도 그대로 조장의 가명 속성뿐이다(부조장은 보내지 않는다).
7. **공개(DEC-040, DEC-072).** 조장 정하기도 작업본만 바꾼다. 공개 스냅샷은 조원마다 조장·부조장 표시를 담고, 부조장만 바뀌어도 "미공개 변경"이다. 참가자는 공개 뒤에 내 조에서 조장·부조장 이름을 보고, 명단에서는 "부조장" 배지를 본다. 부조장에게 조장 화면(`leaderView`)이나 조원 상세를 열어 주지는 않는다(DEC-083 범위 그대로). 체크인 전 공개(DEC-110 §3)의 예외도 조장만이다. → (2026-12-21 [DEC-143](#dec-143--신청서가-참가자교사스태프를-먼저-묻고-교사는-보호자아이-질문-없이-신청해-조장부조장이-된다-부조장도-조원-현황을-본다)) 부조장도 조장 화면·조원 상세를 보고, 체크인 전 공개의 예외에 들어간다.

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 다른 조 조장을 임명하면 | 막기 / 옮기며 그 조 자리 비우기 | 막기(아무도 임명하지 않음) | 실수로 조장 자리가 비는 일이 없다. 옮기려면 먼저 해제한다 |
| 2 | 부조장에게 조장 화면 | 안 줌 / 조장과 같게 | 안 줌 | 부조장은 표시뿐이다. 넓히려면 DEC-083 확장 지점(4)에 역할을 더한다 |
| 3 | 부조장 공개 알림 | 없음 / "부조장으로 정해졌어요" | 알림(체크인한 사람만, DEC-110) | 조장 알림과 같은 규칙 |

### Alternatives

- **♥ 토글을 남기고 창을 더하기:** 같은 정보를 두 곳에서 바꾸게 되어 AGENTS.md "한 곳에서만 정한다"에 어긋난다.
- **조장 해제 때 조도 지우기:** 조원이 통째로 미배정이 된다. 조 삭제는 확인 창이 있는 기존 기능으로 따로 한다.
- **부조장을 별도 표:** 조장(DEC-072 §2 Alternatives)과 같은 이유로 배정 행의 표시가 낫다(조원이 아닌 부조장이 생기지 않는다).

### Consequences

- 서버: `group_assignments.deputy`(조마다 최대 1명, 조장과 겹치지 않음)와 이력 `deputy_before`·`deputy_after`·원인 `DEPUTY`(V47). `POST …/groups/leaders`(여러 명 임명), `PUT …/groups/{groupId}/leaders`에 `deputyIds`(선택), 편성판·공개본·운영자 공개본·참가자 내 조에 부조장. 변경 기록 `GROUP_DEPUTY_SET`·`GROUP_DEPUTY_CLEARED`. 계약은 [api.md "조 편성"](../../backend/docs/api.md).
- 화면: `EventGroups`의 "조장 정하기" 창(`GroupLeaderSheet`), ♥ 제거와 조장·부조장 배지, 참가자 `GroupCard`·`ParticipantGroup`·`GroupMemberDetail`, 현장 조별 현황.
- DEC-103 §2·3과 DEC-072 Follow-up(#343)에 이 결정을 잇는 메모를 더했다. 본문은 바꾸지 않았다.
- 함께 진행 중인 "전체 초기화"(조장 남기기/빼기)는 "조장 빼기"가 부조장도 비우도록 맞춘다.

## DEC-113 — 행사 OWNER는 끝난 행사의 참가자 개인정보를 행사 이름을 입력해 한 번에 지우고, 인원·식수·조·방 숫자만 익명으로 남는다

**Date:** 2026-12-10

**Status:** ACCEPTED (추천안으로 구현, "결정 대기" 표의 항목은 사용자 확인 필요. 로드맵 J12, 상위 [#12](https://github.com/BeomhyunPark/SCENE/issues/12), 정책 [#969](https://github.com/BeomhyunPark/SCENE/issues/969)·서버 [#970](https://github.com/BeomhyunPark/SCENE/issues/970)·화면 [#971](https://github.com/BeomhyunPark/SCENE/issues/971). 번호는 조정 세션 배정 없이 다음 번호를 썼다. 병렬 작업과 겹치면 조정 때 바꾼다)

### Context

수련회가 끝나고 한두 달 뒤, 행사 OWNER가 참가자 개인정보(이름, 전화번호, PIN, 신청 답—생년월일·자유서술 포함, 운영 메모)를 한 번에 지울 길이 없었다. #12 확정 코멘트(2026-09-30)는 "참가자 개인정보 정리는 Event Owner와 Organization Owner가 실행, 개인을 식별하지 않는 운영 기록은 유지, 자유서술·첨부·변경 이력도 범위"로 정했고, 2026-10-01 기술 계약 [DEC-061](#dec-061--보존은-정책표로-정리삭제export는-미리보기와-별도-작업으로-처리한다)은 실행권(Event OWNER·Space OWNER), ARCHIVED에서도 정리 가능, 미리보기·실행 분리, 삭제 원장 방식의 백업 재노출 방지를 정했다. 이 결정은 DEC-061의 "개인정보 정리"를 구체화한다. 보존 기간 값은 계속 미정이다([data-retention-export-review.md](data-retention-export-review.md)).

### Decision

1. **누가 언제.** 행사가 끝난(`ENDED`) 또는 보관된(`ARCHIVED`) 뒤, 그 행사의 `OWNER`(인계가 끝나지 않은)나 조직(공간) `OWNER`가 실행한다. `MANAGER`·`STAFF`·조직 `ADMIN`은 실행하지 못한다. 진행 중·준비 중 행사는 `409 INVALID_STATE_TRANSITION`이다. 화면은 행사 OWNER에게 행사 설정 맨 아래 위험 구역으로만 보인다.
2. **지우는 것 (한 트랜잭션, 행 삭제).** 그 행사의 참가자 행과 사람에 붙은 모든 행을 지운다: `participants`(이름·전화·전화 키·PIN), `applications`(모든 revision과 변경 내역), `answers`(생년월일·자유서술 포함 모든 답), `application_operations`(운영 메모), `application_status_logs`(취소 사유), `application_seen_revisions`, `checkins`·`checkin_logs`, `group_assignments`·`group_assignment_logs`·`group_publications`, `room_assignments`·`room_assignment_logs`·`room_publications`, `privacy_logs`(연락처 열람 기록), `notifications`(행사 알림 전부—운영자 알림 제목에 이름이 들어갈 수 있다), `participant_sessions`·`participant_access`·`participant_push_subscriptions`, `event_roster_sheets`(운영자가 사람마다 적은 칸), 설문 응답 `event_survey_responses`(DEC-116), 떠남 `departures`·`departure_logs`(DEC-117), 차량 배정 `ride_assignments`·`ride_assignment_logs`·`ride_publications`(DEC-118). 이름만 지우고 행을 남기는 가명 처리는 하지 않는다(DEC-054~059: 이름 제거만으로 익명화를 주장하지 않는다). Soft delete가 아니다.
3. **나중에 생길 식별자도 포함.** 카카오 로그인(#822)이 참가자 식별 정보(카카오 회원번호 등)를 저장하면 이 삭제 대상에 넣는다. 참가자 행의 열이면 함께 지워지고, 별도 테이블이면 `PrivacyCleanupTables.CLEARED`에 더한다. `event_id`가 있는 새 테이블은 지움/남김 분류가 없으면 `PrivacyCleanupHttpIT`가 실패한다. `event_id`가 없는 테이블에 참가자 식별값을 두면 이 검사에 걸리지 않으므로 #822에서 직접 더한다.
4. **남기는 것.** 행사 자체, 신청서 질문(답 없이), 조·방(이름·정원, 조원 없이), 차량 목록 `rides`·`ride_boards`(탄 사람 없이), 설문 문항 `event_surveys`(응답 없이), 일정표, 공지, 준비 업무, 운영자 명단, 회고, 종료 사유, audit 기록, AI 사용량. 그리고 실행 순간의 **익명 숫자**를 `event_privacy_cleanups.kept`에 한 번 적어 둔다: 신청 인원, 취소 인원, 도착 인원, 조 수, 방 수, 끼니(칸)마다 예정·도착 식수(식수 현황 DEC-089와 같은 계산). 이름·전화·답·참가자 id는 들어가지 않는다.
5. **확인 절차.** 행사 설정 → "개인정보 삭제" → 확인 화면에서 행사 이름을 그대로 입력해야 삭제 버튼이 켜진다. 서버도 `eventName`이 행사 이름과 같은지 본다(앞뒤 공백만 무시, 다르면 `400 VALIDATION_FAILED`, 아무것도 지우지 않는다). 되돌릴 수 없고 일반 복구는 없다(#9 기준).
6. **지우기 전 내려받기 권유.** 확인 화면 맨 위에 "명단 내려받기"(기존 신청자 CSV, `DATA_EXPORT`, 다운로드마다 audit `APPLICATIONS_EXPORTED`)를 둔다. 강제하지 않는다.
7. **기록.** 실행마다 `event_privacy_cleanups` 한 줄(누가, 언제, 지운 사람 수·행 수·테이블별 행 수, 남긴 숫자)과 audit `EVENT_PRIVACY_CLEANED` 한 줄(detail `{participants, rows}`)을 남긴다. 이 기록은 행사 휴지통 영구 삭제 때 행사와 함께 지워지고 audit 줄은 남는다(DEC 휴지통 #888과 같다). audit의 다른 행에 남은 참가자 id(UUID)는 참가자 행이 없어 더는 사람과 이어지지 않는다.
8. **백업 속 데이터.** 매일 03:30 age로 암호화한 DB 덤프가 R2에 `BACKUP_KEEP_DAYS`(기본 30일) 동안 남는다([home-server.md §4](../devops/home-server.md)). 그래서 지운 개인정보는 **최대 30일 동안 암호화 백업 안에** 남았다가 백업이 지워지며 사라진다. 배포 전 로컬 덤프(최근 10개)도 같은 기간 안에 밀려난다. 백업을 복구하면 `event_privacy_cleanups`에서 백업 시각 뒤에 실행된 행사를 찾아 서비스 재개 전에 삭제를 다시 실행한다(#12 삭제 원장 방식, 절차는 home-server.md 복구 절에 적었다).
9. **다시 실행.** 한 번 지운 뒤에도 행사를 다시 열고 사람이 생기면 다시 지울 수 있다. 실행 기록은 줄마다 쌓이고 화면은 마지막 실행만 본다.

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 자동 삭제 기한 알림 | 없음 / 종료 N일 뒤 OWNER 알림 / 자동 삭제 | **없음**(이번 범위 밖). 후속 추천은 "종료 60일 뒤 OWNER 알림, 자동 삭제는 안 함" | 기간 값은 #12에서 근거로 정한다(임의 상수 금지). 알림은 조직 알림(DEC-102)에 붙이면 된다 |
| 2 | 남긴 숫자를 어디서 보이나 | API만 / 회고 초안·식수 현황이 지운 뒤 이 숫자를 읽음 | **API만**(`GET …/privacy-cleanup`의 `lastRun.kept`) | 지운 뒤 회고 초안(DEC-101)·식수 현황은 0으로 센다. 회고 초안을 먼저 받고 지우거나, 후속에서 초안이 `kept`를 읽게 한다 |
| 3 | 지운 뒤 행사 다시 열기 | 허용 / 막기 | **허용**(빈 명단으로 열림) | 실수로 다시 열어도 개인정보가 돌아오지 않는다 |
| 4 | 운영자가 직접 쓴 글 속 이름 | 그대로 / 검색해 지움 | **그대로**(업무·공지·회고·종료 사유·조 이름) | 운영 기록 유지 원칙(#12). 이름을 적지 않도록 안내만 한다 |
| 5 | 조직 OWNER 화면 | API만 / 화면도 | **API만**(화면은 행사 OWNER에게만 보임) | 조직 OWNER가 행사 운영자가 아니면 화면에서 버튼을 못 본다 |
| 6 | 백업 보관 기간 | 30일 유지 / 줄임 | **30일 유지** | 지운 뒤 최대 30일 백업에 남는다는 점을 개인정보 안내에 적어야 한다 |
| 7 | 삭제 원장을 DB 밖에도 둘지 | DB 안(`event_privacy_cleanups`)만 / 집 밖에도 한 줄 남김 | **DB 안만** | 운영 DB를 잃으면 마지막 백업 뒤(최대 하루)의 삭제 기록도 사라진다. 그때는 OWNER에게 다시 실행을 부탁한다(home-server.md §4) |
| 8 | 설문·떠남·차량에서 남길 숫자 (2026-12-10 통합) | 새 숫자 없음 / 설문 응답 수·떠난 인원·차량별 인원 추가 | **새 숫자 없음** | 끼니별 "도착" 식수는 이미 떠남을 뺀 값으로 남는다(DEC-117 §7). 설문 결과는 DEC-116 §6④대로 운영자가 지우기 전에 회고 글에 옮겨 적는다. 필요하면 `kept`에 키를 더하면 된다(API만, 화면 변화 없음) |

### Alternatives

- **가명 처리(이름·전화만 비우고 행 유지):** 답(생년월일·자유서술)과 조합해 재식별될 수 있고, "이름 제거만으로 익명화 완료를 주장하지 않는다"(DEC-054~059)와 어긋난다.
- **비동기 작업(PENDING/RUNNING, DEC-061 §3):** 미리보기는 `GET`(남은 사람 수)으로 두고 실행은 동기로 바꿨다. 행사 하나의 참가자는 수백 명 규모라 한 트랜잭션이 충분하고, 부분 실패 상태를 화면에 둘 필요가 없다. 규모가 커지면 그때 바꾼다.
- **행사 상태 enum에 `PRIVACY_CLEARED` 추가:** 행사 lifecycle과 데이터 처리를 섞지 않는다(#12).
- **확인 창(Dialog) 하나로 끝내기:** 기존 "행사 종료·다시 열기"처럼 별도 확인 화면을 쓴다. 행사 이름 입력과 내려받기를 한 화면에 둔다.

### Consequences

- 서버: `V49__event_privacy_cleanups.sql`, `event/privacycleanup`(`PrivacyCleanupService`·`PrivacyCleanupTables`·`PrivacyCleanupController`), `MealCountService.count`(권한 검사 없는 같은 계산), audit `EVENT_PRIVACY_CLEANED`, `EventPurge.TABLES`에 `event_privacy_cleanups`. 계약은 [api.md "참가자 개인정보 삭제"](../../backend/docs/api.md).
- 검증: `PrivacyCleanupHttpIT`가 실행 뒤 DB의 모든 테이블을 행 글자 그대로 뒤져 이름·전화·답·메모가 없음을 확인하고, `event_id`가 있는 모든 테이블이 지움/남김으로 분류됐는지 본다.
- 화면: 행사 설정의 `PrivacyZone`(위험 구역, Venture DS "42. PATTERNS — SETTINGS / 04 Destructive Zone"), 확인 화면 `/events/{eventId}/privacy`. 이 동작의 Figma 확정 시안은 없다(제품 파일 P15 L09 "참가자 개인정보" 후보만 있음). 문구는 초안이다.
- 문서: [data-retention-export-review.md](data-retention-export-review.md) "개인정보 정리 실행", [security-privacy-v0.1.md](../architecture/security-privacy-v0.1.md), [home-server.md §4](../devops/home-server.md).


---

## DEC-114 — 전날 인쇄본은 공개본의 조별·방별 명단과 일정표를 한 화면에서 고르고, 브라우저 인쇄로 뽑는다

> 2026-12-10 메모: 작업 중에는 DEC-113으로 불렀다. 병렬 PR 여섯 개(#974~#976, #983~#985)가 모두 DEC-113을 써서 통합 순서대로 DEC-114으로 바꿨다. PR #975의 본문·커밋 메시지에 남은 DEC-113은 이 결정을 가리킨다.

**Date:** 2026-12-10

**Status:** PROPOSED (로드맵 J11, [#960](https://github.com/BeomhyunPark/SCENE/issues/960), 상위 [#230](https://github.com/BeomhyunPark/SCENE/issues/230). 아래 "결정 대기"는 추천안으로 만들었다.)

### Context

수련회 당일 집 전기·인터넷이 끊기면 접수대와 조장은 휴대폰도 못 쓸 수 있다. 로드맵 J11은 전날 명단 CSV와 함께 "일정표·조·숙소 인쇄본"을 준비하라고 한다. CSV는 한 줄에 한 사람이라 조장이 조원을 한눈에 보기 어렵다.

### Decision

1. **누가 언제.** 행사를 볼 수 있는 운영진이 수련회 전날 현장 운영의 "인쇄본"에서 연다. 접수대 용(방별·일정표)과 조장 용(조별)을 인쇄한다.
2. **세 가지 중 하나.** 조별 명단(조 이름·조장·조원 이름·또래·성별·방·전화 끝 4자리·체크 칸), 방별 명단(방 이름·위치 메모·이름·조), 일정표(공개본, 일차별).
3. **공개본만.** 조·방·일정은 가장 최근 공개본 기준이다. 작업본의 미공개 변경은 종이에 없다. 신청을 취소한 사람은 뺀다. 새 테이블 없이 기존 데이터만 읽는다.
4. **조·방은 조·방이 끊기지 않게.** 한 조·한 방·한 일차는 한 쪽에서 끊기지 않는다(일차는 새 쪽에서 시작).
5. **권한은 기존 키.** 읽기는 `PARTICIPANT_READ`. 전화 끝 4자리는 `PARTICIPANT_CONTACT_READ`가 있을 때만 서버가 채우고, 없으면 그 칸이 인쇄본에서 빠진다.
6. **한 곳에서만 정한다.** 조·방·일정은 각각의 공개본이 정하고 인쇄본은 그것을 따른다. 인쇄본에서 고치거나 입력하는 것은 없다.

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 일정표에 운영진·조장 전용 항목을 넣는가 | 전체 항목 / 전체 공개만 | 전체 항목(접수대·조장이 들고 있는 종이라서) | 참가자에게 나눠 주는 종이로 쓰려면 전체 공개만으로 바꾼다 |
| 2 | 전화 끝 4자리 | 넣음 / 뺌 | 연락처 권한이 있으면 넣음 | 종이가 분실되면 연락처 일부가 새므로 인쇄 후 보관 규칙이 필요하다 |
| 3 | 인쇄 기록을 남기는가 | 남김 / 안 남김 | 안 남김(전화 전체가 아니라 끝 4자리라서) | 남기려면 운영자 연락처 열람 기록을 새로 정해야 한다 |
| 4 | 진입 위치 | 현장 운영 머리 / 사이드바 메뉴 | 현장 운영 머리의 "인쇄본" | 메뉴가 늘지 않는다 |

### Alternatives

- **PDF를 서버가 만들기:** 서버 의존이 늘고 서버가 멈출 때를 위한 종이라는 목적과 맞지 않는다. 브라우저 인쇄·PDF 저장으로 충분하다.
- **CSV만:** 조장이 조원을 한눈에 보기 어렵다.

### Consequences

- 서버: `GET …/printout`(api.md "인쇄본"). 마이그레이션 없음.
- 화면: `/events/{eventId}/print`(`EventPrint`, 인쇄 규칙은 `printSheets.css`).
- 문서: home-server.md 6절 "전날 인쇄본 뽑기".

## DEC-115 — 새 행사를 만들 때 지난 행사를 골라 신청서·일정표·준비 업무(선택으로 조 이름·방)를 가져온다. 사람과 일어난 일은 가져오지 않는다

> 2026-12-10 메모: 작업 중에는 DEC-113으로 불렀다. 병렬 PR 여섯 개(#974~#976, #983~#985)가 모두 DEC-113을 써서 통합 순서대로 DEC-115으로 바꿨다. PR #976의 본문·커밋 메시지에 남은 DEC-113은 이 결정을 가리킨다.

**Date:** 2026-12-10

**Status:** PROPOSED (상위 [#965](https://github.com/BeomhyunPark/SCENE/issues/965), 정책 [#966](https://github.com/BeomhyunPark/SCENE/issues/966). 세부는 추천안으로 만들었고 PR 검토에서 확인받는다. 열린 PR이 같은 번호를 쓰면 병합 순서대로 번호를 다시 매긴다)

### Context

수련회는 해마다 비슷하다. 지금은 새 행사를 만들면 신청서 설정 카드, 직접 만든 질문과 조건, 일정표, 준비 업무를 처음부터 다시 넣어야 한다. 운영자는 "작년 수련회를 그대로 가져와서 날짜만 바꾸고 싶다"고 한다.

### Decision

1. **누가 언제.** 조직에서 행사를 만들 수 있는 운영자(활성 조직 OWNER·ADMIN, DEC-077)가 "새 행사 만들기"에서 지난 행사를 골라 설정을 가져온다. 원본을 읽을 수 있어야 한다(유효한 `EVENT_READ` 또는 조직의 모든 행사를 보는 사람). 새 행사는 원본과 같은 조직에 생긴다.
2. **한 곳에서 시작한다.** 따로 화면을 만들지 않는다. "새 행사 만들기" 폼 맨 위의 "가져올 행사"를 고르면 이름을 뺀 장소·유형이 원본 값으로 채워지고, 조 이름·방 목록을 가져올지 고른다. 기간은 꼭 넣는다.
3. **가져오는 것.** 신청서(설정 카드, 질문 9종·보기·조건부 표시·숨김·순서, 완료 안내), 일정표 작업본(공개본은 아님), 준비 업무와 체크 항목. 선택: 조 이름·순서, 방(이름·위치·정원·성별 보기).
4. **가져오지 않는 것.** 참가자·신청·답·운영 메모·체크인·조와 방 배정·공개본·공지·알림·회고·감사 기록·운영 멤버와 초대·참가 현황 시트·참가자 화면 설정. 신청 기간과 신청 받기·수정 받기 스위치도 가져오지 않는다(새 행사는 신청을 받지 않는 `DRAFT`로 시작한다, DEC-111). 통합(2026-12-10) 뒤: 차량 목록(DEC-118)과 설문 문항(DEC-116)도 가져오지 않는다(추천안, 선택지 없음 — 차량은 해마다 다르고 설문 기본 문항은 서버가 채운다). 설문 응답·떠남(DEC-117)·차량 배정은 사람의 일이라 어떤 선택으로도 가져오지 않는다. `EventCopyHttpIT`가 이 표들이 새 행사에서 0건인지 본다.
5. **날짜 이동 규칙.** 일정표 항목은 일차로 저장되므로 그대로 새 기간의 같은 일차에 놓인다. 새 기간이 짧으면 넘치는 일차의 항목은 가져오지 않는다. 신청서 설정은 기간 변경(DEC-092)과 같은 길로 새 일수·새 날짜에 맞춰 다시 저장한다. 준비 업무 날짜는 두 시작일의 차이만큼 옮긴다(원본에 시작일이 없으면 비운다). 담당자·완료 상태는 비우고 체크 항목은 모두 풀고, 취소한 업무는 가져오지 않는다.
6. **원본 상태와 개인정보.** 원본은 끝났거나 보관된 행사여도 된다. 원본의 개인정보가 지워졌어도(개인정보 삭제, DEC-113) 설정은 가져온다: 복사는 설정 표만 읽고 사람의 기록은 읽지 않는다.
7. **원본은 바뀌지 않는다.** 한 번에 다 만들거나 하나도 만들지 않는다. 새 행사에 `EVENT_COPIED` 감사 기록(원본 id와 가져온 수)을 남긴다.

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 운영 멤버를 가져오나 | 안 가져옴 / 선택으로 가져옴 | 안 가져옴 | 해마다 운영진이 바뀐다. 가져오려면 초대·권한·알림이 함께 움직여야 해서 따로 정한다 |
| 2 | 기간 없이 가져오기 | 막음 / 날짜 없이 허용 | 막음(기간 필수) | 날짜를 옮길 기준이 없으면 설정 카드·업무 날짜가 원본 날짜에 남는다 |
| 3 | 준비 업무 날짜 | 시작일 차이만큼 이동 / 비움 | 이동 | 행사 몇 주 전 업무가 새 행사에도 같은 간격으로 놓인다 |
| 4 | 취소한 업무 | 안 가져옴 / 가져옴 | 안 가져옴 | 원본에서 뺀 일이다 |
| 5 | 참가자 화면 설정(서로 보는 범위) | 안 가져옴 / 가져옴 | 안 가져옴 | 기본값으로 시작한다. 해마다 같다면 가져오도록 바꾼다 |
| 6 | 장소·유형 | 화면이 원본 값으로 채움 / 비움 | 채움(고칠 수 있음) | 같은 수련원을 다시 쓰는 경우가 많다 |
| 7 | 조 이름·방 기본 선택 | 꺼짐 / 켜짐 | 꺼짐 | 해마다 조 수·방이 달라질 수 있다 |

### Alternatives

- **행사 "템플릿"을 따로 저장:** 지난 행사가 이미 가장 좋은 견본이다. 템플릿은 같은 정보를 두 곳에 두게 된다.
- **새 행사를 만든 뒤 "가져오기":** 이미 넣은 설정과 섞이는 규칙이 필요해진다. 만들 때 한 번만 가져온다.

### Consequences

- 서버: `POST /api/v1/operator/events/{eventId}/copies`(#967). 마이그레이션 없음. 계약은 [api.md](../../backend/docs/api.md#post-apiv1operatoreventseventidcopies).
- 화면: `EventCreate`의 "가져올 행사" 선택지와 조 이름·방 목록 체크(#968). Figma에 시안 없음.

## DEC-116 — 행사가 끝나면 운영자가 짧은 만족도 설문을 열고, 참가자는 홈 카드와 알림 한 번으로 답하며, 운영자는 이름 없이 결과를 회고 화면에서 본다

> 2026-12-10 메모: 작업 중에는 DEC-113으로 불렀다. 병렬 PR 여섯 개(#974~#976, #983~#985)가 모두 DEC-113을 써서 통합 순서대로 DEC-116으로 바꿨다. PR #983의 본문·커밋 메시지에 남은 DEC-113은 이 결정을 가리킨다.

**Date:** 2026-12-10

**Status:** PROPOSED (조정 세션이 맡긴 기능, 상위 [#230](https://github.com/BeomhyunPark/SCENE/issues/230) · [#979](https://github.com/BeomhyunPark/SCENE/issues/979), 정책 #980, 서버 #981, 화면 #982. 세부는 추천안으로 만들었고 PR 검토에서 확인받는다. 번호는 DEC-112 다음을 썼다. 병렬 세션과 겹치면 병합 순서대로 다시 매긴다)

### Context

수련회가 끝난 뒤 운영진은 회고(DEC-067 Follow-up, 행사당 글 하나)를 쓴다. 참가자의 목소리는 단체 대화방이나 구글 폼으로 따로 모았고, 회고 화면과 이어지지 않았다. 신청서에는 이미 질문 9종과 조건부 표시(DEC-068)가 있다.

### Decision

1. **누가 언제.** 행사가 끝난 날(ENDED), `EVENT_UPDATE`가 있는 운영자가 회고 화면 옆 "설문"에서 문항을 확인하고 "설문 열기"를 누른다. 참가자는 홈의 설문 카드나 알림함 알림을 눌러 3~5문항에 답한다. 운영진은 회고를 쓸 때 같은 화면에서 결과를 본다.
2. **문항은 신청서 질문과 같은 것이다.** 질문 9종·설정·`showWhen`·검사(`FieldRules`, `AnswerEvaluator`)를 그대로 쓴다. 숨김은 쓰지 않는다. 문항은 1–20개. 저장한 적이 없으면 추천 세트 4개를 보인다: 전체 만족도(1–5 버튼, 필수), 좋았던 프로그램(긴 글), 아쉬운 점(긴 글), 다음에도 참여할까요?(예/아니요, 필수). 문항은 행사 상태와 상관없이 미리 고칠 수 있다(보관 행사 제외). 저장은 목록 전체를 `expectedVersion`과 함께 보낸다.
3. **응답이 들어오면 신청서와 같은 잠금.** 유형 변경, 있던 보기 삭제, 표시 조건 변경, 문항 삭제는 `409 FIELD_LOCKED`다. 문구·필수·순서·새 문항·새 보기는 된다.
4. **열기·닫기.** 여는 것은 ENDED 행사에서만이다. 처음 열 때 신청이 `SUBMITTED`인 모든 참가자에게 알림(`SURVEY_OPENED`) 한 번을 보낸다. 닫았다 다시 열어도 다시 보내지 않는다. 웹 푸시는 보내지 않는다(DEC-098의 보내는 종류에 없다). 참가자는 설문이 열려 있고 행사가 ENDED인 동안 답하고, **닫히기 전까지 자기 답을 고칠 수 있다**(한 사람 한 응답). 행사를 다시 열면(ACTIVE·DRAFT) 참가자에게 설문이 보이지 않는다. 보관하면 읽기만 된다.
5. **익명으로 보인다.** 운영자 결과와 CSV에는 이름·전화·응답 시각이 없다. 객관식·예/아니요는 수, 서술형은 글 목록(무작위 순서)이다. 서버는 "한 사람 한 응답"과 고치기를 위해 응답에 참가자 id를 두지만 운영자 경로로는 읽지 않는다. 응답이 적으면 서술형 내용으로 사람이 짐작될 수 있다는 점은 화면에 따로 적지 않는다(결정 대기 3).
6. **보관·삭제.** 설문 응답은 참가자 개인정보와 같은 등급이다. ① 참가자 행이 지워지면 그 사람의 응답도 함께 지워진다(`ON DELETE CASCADE`). ② 개인정보 일괄 삭제(DEC-113)는 행사의 `event_survey_responses`를 모두 지운다. 서술형에는 이름·연락처가 들어 있을 수 있어 "이름만 떼고 남기기"는 하지 않는다. 문항(`event_surveys`)과 회고 글은 개인정보가 아니므로 남긴다. ③ 행사 영구 삭제(휴지통 비우기, `EventPurge`)는 둘 다 지운다. ④ 집계 숫자를 따로 저장하지 않는다. 삭제 뒤 결과는 0건이 된다. 회고에 남길 숫자는 운영자가 회고 글에 옮겨 적는다.
7. **권한.** 읽기·결과·CSV는 회고 읽기와 같다(유효 `EVENT_READ` 또는 공간 `OWNER`·`ADMIN`). 문항 저장·열기·닫기는 회고 쓰기와 같다(`EVENT_UPDATE`). CSV 다운로드는 감사 기록(`EVENT_SURVEY_EXPORTED`, 건수만)을 남긴다. 문항 저장·열기·닫기도 감사 기록(version만)을 남긴다. 문항과 답의 글은 감사·로그에 넣지 않는다.
8. **회고 초안(#613)과의 관계.** 이번에는 AI 초안 재료에 설문을 넣지 않는다. 결과 계산(`SurveyService.results`)이 한 곳에 있어 나중에 `DraftMaterials`가 숫자(응답 수·평균 만족도·예/아니요 수)만 더할 수 있다. 서술형 글은 보내지 않는 것을 기본으로 한다.
9. **기본 문항 이름(사용자 결정 2026-12-10).** 추천 문항의 둘째 이름은 "좋았던 순서"가 아니라 "좋았던 프로그램"이다. 이미 저장된 행사의 문항은 운영자가 고쳤을 수 있어 바꾸지 않는다(마이그레이션 없음).

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 제출 뒤 고치기 | 닫기 전까지 고침 / 한 번 내면 끝 | 닫기 전까지 고침 | 잘못 누른 점수를 고칠 수 있다. 결과 숫자가 열려 있는 동안 바뀔 수 있다 |
| 2 | 익명 수준 | 운영자에게 이름 없이 / 이름 보임 / 저장부터 익명 | 이름 없이(저장은 참가자 id 유지) | 고치기와 한 사람 한 응답이 된다. 완전 익명이 필요하면 고치기를 포기해야 한다 |
| 3 | 응답이 적을 때 | 그대로 보임 / N명 미만이면 서술형 숨김 | 그대로 보임 | 운영자가 소수 응답의 글쓴이를 짐작할 수 있다 |
| 4 | 알림 문구·카드 문구 | Figma 시안 없음 | 알림 "설문이 열렸어요", 카드 제목 "설문", 버튼 "답하기"·"고치기" | 시안이 생기면 문구만 바꾼다 |
| 5 | 행사 종료 시 자동으로 열기 | 자동 / 운영자가 연다 | 운영자가 연다 | 문항을 확인하지 않은 설문이 나가지 않는다 |

### Alternatives

- 신청서(`forms`)를 하나 더 만드는 방법: 신청 수정·revision·CSV·잠금이 모두 "신청"에 묶여 있어 설문에 맞지 않는 상태가 너무 많다.
- 외부 구글 폼 링크: 회고 화면에서 결과를 볼 수 없고 개인정보가 행사 밖으로 나간다.

### Consequences

- 서버: `V50__event_surveys.sql`(`event_surveys`, `event_survey_responses`), `event/survey`. 운영자 `GET …/survey`, `PUT …/survey/questions`, `POST …/survey/open`·`close`, `GET …/survey/results`, `POST …/survey/export`. 참가자 `GET /participant/survey`, `PUT /participant/survey/response`. 계약은 [api.md "설문"](../../backend/docs/api.md).
- 화면: 운영자 `/events/{eventId}/survey`(문항·열기/닫기·결과·CSV), 회고 화면의 설문 결과 요약과 링크, 참가자 홈 설문 카드와 `/participate/{eventId}/survey`, 알림함의 `SURVEY_OPENED`.
- 마이그레이션 번호는 병렬 PR 통합(2026-12-10)에서 V50으로 정했다.

## DEC-117 — 떠남은 도착 다음의 두 번째 체크 지점이고, 같은 QR·같은 스캔 화면·같은 재전송 규칙에 "도착/떠남" 전환으로 기록하며, 식수 현황의 도착은 떠남 시각 이후 끼니부터 그 사람을 뺀다

> 2026-12-10 메모: 작업 중에는 DEC-113으로 불렀다. 병렬 PR 여섯 개(#974~#976, #983~#985)가 모두 DEC-113을 써서 통합 순서대로 DEC-117으로 바꿨다. PR #984의 본문·커밋 메시지에 남은 DEC-113은 이 결정을 가리킨다.

**Date:** 2026-12-10

**Status:** PROPOSED (추천안으로 구현, [#964](https://github.com/BeomhyunPark/SCENE/issues/964) PR에서 "결정 대기"로 확인받는다). §7(식수 반영)은 사용자 결정 2026-12-10, 어느 끼니부터 빼는지는 추천안

### Context

수련회 중간에 떠나는 부분 참석자가 있다. 접수대와 조장이 그 사람이 실제로 떠났는지(안전하게 귀가하는지) 알 길이 없었다. 떠나는 칸은 신청 답으로만 알았다(DEC-089 범위 밖). 로드맵 §3 구조 7은 "체크는 지점 단위 — 끼니별·집회별 체크를 더할 때는 같은 QR·같은 스캔 화면·같은 재전송 규칙에 칸 id를 붙인다"이다. 도착 체크인(DEC-071)에는 서명 QR, `Idempotency-Key` 재전송(#287), 취소와 이력, 행사 상태·날짜 판정(#901), 신청 취소 동반 취소(#915)가 이미 있다.

누가 언제: 접수대(`CHECKIN_WRITE`)가 떠나는 사람의 QR을 "떠남"으로 찍거나 명단에서 "떠남"을 누른다. 조장은 조원 현황에서 떠난 조원을 본다.

### Decision

1. **떠남은 도착 다음의 두 번째 지점이다.** 대상은 참가자, 행사당 현재 상태 하나(`DEPARTED`·`CANCELLED`)와 이력이다. 저장은 `departures`·`departure_logs`(V51)로 도착과 같은 모양이고 테이블만 따로다. 도착 테이블에 지점 열을 더하면 도착을 읽는 모든 곳(식수 현황, 참가 현황 표, 조 편성, 홈·갱신)에 거르기가 필요해 따로 둔다.
2. **같은 QR·본문·키 규칙·권한·상태 판정.** QR은 도착 QR(`SCENE-CI1.`) 그대로이고, 본문(`mode`·`code`·`participantId`), `Idempotency-Key`(행사 안 유일, 재전송은 같은 결과, 다른 대상·동작이면 `409 CONFLICT`), 권한 `CHECKIN_WRITE`, 행사 `ACTIVE`·행사 기간 안(#901)도 같다. 새 권한 키·ErrorCode는 없다.
3. **도착한 사람만 떠난다.** 지금 `CHECKED_IN`이 아니면 `409 INVALID_STATE_TRANSITION`, `reason: NOT_CHECKED_IN`. 일찍 떠나는 사람만이 아니라 도착한 누구나 기록할 수 있다(급한 귀가). 같은 사람을 다시 기록하면 오류가 아니라 `ALREADY_DEPARTED`다. 떠남이 있는 동안 도착 취소는 `reason: DEPARTED`로 막고, 서버가 도착을 함께 취소할 때(신청 취소·체크인 초기화)는 떠남도 먼저 취소한다. 떠남은 도착 없이 남지 않는다.
4. **"떠날 예정"은 신청 답으로 정한다.** 사람마다 마지막 참석 칸(`AttendedSlots`, 식수와 같은 계산)이 행사의 마지막 칸보다 앞이면 일찍 떠나는 사람이다. 도착했고 기록이 없으며 그 칸의 날짜가 오늘(Asia/Seoul)이거나 지났으면 `DUE`, 아직이면 `LEAVING`이다. 마지막 날 모두 떠나는 것은 표시하지 않는다(소음). 시각이 아니라 날짜로 본다.
5. **운영자 화면(현장 운영).** 보기 탭 옆에 "도착 · 떠남" 전환 하나가 QR 스캔과 명단 단추를 함께 바꾼다. 떠남에서는 도착한 사람만 나오고 칩은 "전체 · 떠날 예정 · 떠남"(수는 현황 응답), 단추는 "떠남"/"떠남 취소"다. 떠남 기록이 있는 사람은 두 모드 모두 "떠남" 칩이다. 떠날 예정인 사람은 "1일차 집회까지"를 보인다. 스캔은 제목이 "떠남 QR 스캔"이고 결과는 "떠남 기록됨"이며 1초 뒤 다음 사람으로 간다(#792와 같음).
   - 🔍 **추천안: 같은 스캔에서 "이미 도착한 사람이면 떠남"으로 자동 판단하지 않는다.** 도착 스캔의 중복은 정상 상황이고 #810이 "이미 체크인됨"을 성공처럼 넘기도록 한다. 자동 판단이면 도착 때 두 번 찍힌 사람이 떠남으로 기록된다. 전환 하나는 한 번 누르면 되고 화면 제목이 모드를 말한다.
6. **조장 화면.** 조원 현황의 조원 줄은 떠남 기록이 있으면 "도착 10:42" 대신 "떠남 13:05"를, "오늘 가는 사람" 줄 끝에 "· 떠남"을 보인다. 조장은 기록하지 않는다.
7. **식수 현황의 "도착"에서 떠난 사람을 뺀다(사용자 결정 2026-12-10).** 도착한 사람에게 떠남 기록이 있으면 **시작 시각이 떠남 기록 시각과 같거나 늦은 칸**부터 그 사람을 `arrived`(그래서 `reflected`)에서 뺀다. 칸의 시작 시각은 식수 현황의 기존 규칙(일정표 작업본의 그 칸 항목 시각, 없으면 기본 시각, 행사 시간대)을 그대로 쓴다. "예정"(`planned`)은 신청 기준이라 그대로다. 화면에 새 숫자·라벨·설명은 더하지 않는다. 떠남을 취소하면 다시 "도착"에 든다.
   - 🔍 **추천안: 떠남 기록 시각 기준, 비교는 칸 시작 시각.** 점심(12:00) 중에 떠난 사람은 그 점심을 먹었으므로 점심 "도착"에 남고, 그 뒤 저녁부터 빠진다. 끼니 시작 1시간 뒤("지난 칸")로 비교하면 식사 시작 직후 떠난 사람이 이미 준비 끝난 끼니에서 빠져 숫자가 흔들린다. 신청 답의 떠나는 칸 기준으로 빼면 "예정보다 일찍 떠난 사람"을 놓친다.
   - 체크인 명단의 도착 상태는 바꾸지 않는다(떠난 사람은 `ARRIVED`, "아직 안 옴"이 아니다). 그래서 명단의 `OVERDUE`와 식수 현황의 다음 끼니 "아직 안 옴"은 그대로 같은 사람이다.

### 범위 밖

- 조별 식수(조장 "식사별 인원")에 떠남 반영. 신청 기준 화면이라 그대로 둔다.
- 행사 "기록"(DEC-094)에 떠남 줄. audit에는 `DEPARTURE_RECORDED`·`DEPARTURE_CANCELLED`가 남는다.
- 참가자 화면(자기 떠남 표시), 조장의 기록, 떠났다가 다시 온 사람의 재도착(지금은 떠남 취소로 되돌린다), `SLOTS` 모드에서 띄엄띄엄 오는 사람의 중간 귀가(마지막 칸만 본다).

### Alternatives

- **도착 테이블에 `point` 열:** 구조 7의 글자 그대로지만 도착을 읽는 쿼리 여덟 곳에 거르기가 필요하고 다른 작업과 충돌한다. 화면·계약은 같은 모양이라 나중에 합칠 수 있다.
- **같은 스캔에서 자동 판단:** §5.
- **떠날 예정을 시각(칸 시작) 기준으로:** 칸 시각은 일정표에서 오지만 떠나는 사람은 칸이 끝난 뒤 언제든 간다. 날짜로 충분하다.

### Consequence

- 식수: `ArrivalSource`가 떠남 기록 시각을 읽고 `MealTally.Person.goneBy`(칸 시작 ≥ 떠남 시각)로 `arrived`에서 뺀다. `MealTallyTest`·`DepartureHttpIT`.
- 서버: `V51__departures.sql`, `event/checkin/Departure*`(서비스·컨트롤러·저장소·매퍼), `ArrivalRoster.Leave`, 현황·명단 `departure`, `WithdrawnCheckIns`가 떠남도 취소, 조장 `checkIn.departedAt`, `EventPurge`.
- 화면: `EventField` 도착·떠남 전환, `FieldRosterRow`·`EventFieldScan` 모드, `ParticipantGroup` 조원 현황.
- 계약: [backend/docs/api.md](../../backend/docs/api.md) "떠남".
- Figma 시안 없음. 기존 보기 탭·칩·버튼을 그대로 썼다.

---

## DEC-118 — 차량 탑승 명단은 숙소와 같은 작업본·공개본 계약으로 "갈 때" 차량에 참가자를 한 대씩 배정하고, 참가자는 홈에서 내 차량·탑승 장소·출발 시각을 체크인 전에 본다

> 2026-12-10 메모: 작업 중에는 DEC-113으로 불렀다. 병렬 PR 여섯 개(#974~#976, #983~#985)가 모두 DEC-113을 써서 통합 순서대로 DEC-118으로 바꿨다. PR #985의 본문·커밋 메시지에 남은 DEC-113은 이 결정을 가리킨다.

**Date:** 2026-12-10

**Status:** PROPOSED (조정 세션 요청 2026-12-10으로 로드맵 7절 "차량 배정과 카풀 짝 맞추기" 범위 밖 중 **차량 배정**을 범위 안에 들인다. 카풀 짝 맞추기는 그대로 범위 밖이다. 상위 [#958](https://github.com/BeomhyunPark/SCENE/issues/958)(#230 하위), 정책 #959·서버 #961·화면 #962. 아래 결정 대기는 추천안으로 만들었고 PR 검토에서 확인받는다. DEC 번호는 병렬 세션과 겹칠 수 있다)

### Context

수련회 출발 전에 차량 담당 운영자가 "누가 몇 호차인지" 정하고, 참가자는 자기 차량·탑승 장소·출발 시각을 알아야 한다. 지금은 신청서의 "이동 수단"(`TRANSPORT_IN`, 보기 `opt_group` "단체 이동 차량")으로 누가 단체 차량을 타는지만 알고, 몇 호차인지는 단체 대화방·종이로 따로 돈다. DEC-085 Consequence가 확장 지점으로 "차량 배정(`RIDE_WRITE`)은 같은 계약 모양의 `ride_*` 테이블과 공통 서버 부품으로 만들고, `night` 자리에 `leg`(가는 길·오는 길)를 둔다"고 적어 두었다. 권한 키 `RIDE_WRITE`는 이미 있다(OWNER·MANAGER 기본, DEC-079 Follow-up).

**누가 언제 쓰는가:** 차량 담당 운영자가 출발 며칠 전 배차판에서 차량을 만들고 단체 차량 이용자를 넣어 공개한다. 참가자는 출발 날 아침 홈에서 "내 차량" 카드를 보고 그 장소로 간다. 접수대·차량 담당은 참가 현황 표·CSV의 `차량` 열로 명단을 뽑는다.

### Decision

1. **작업본은 테이블, 공개본은 스냅샷이다(DEC-085 §1과 같은 계약 모양).** 작업본 `rides`(차량)·`ride_assignments`(사람당 한 행), 공개하면 `ride_publications`에 차량 목록과 차량마다 활성 참가자 id만 담은 JSON 한 행. 행사당 `boardVersion`(`ride_boards`), 차량마다 `version`. 테이블은 숙소·조와 따로 둔다(범용 배정 테이블 없음).
2. **차량 필드:** 이름(1–50자, 같은 방향 안에서 유일, 예: "1호차"), 탑승 장소(0–100자, 참가자에게 보임), 출발 일차(행사 1일차부터, 없음 가능)와 출발 시각(`HH:mm`, 없음 가능), 정원(1–100 또는 없음), 운행 메모(0–200자, **운영자만** 본다: 운전자·인솔자·연락처 등), 순서. 차량은 행사당 100대(잠정). 출발 날짜는 일정표처럼 **일차로 저장**하고 날짜는 행사 시작일에서 계산한다(행사 기간 한 곳에서 정한다).
3. 🔒 **방향(`leg`)은 1월에 "갈 때"(`OUTBOUND`) 하나만 쓴다.** 차량 행과 배정 행에 `leg` 열을 두고(배정 PK에 들어감) 1월 API는 `OUTBOUND`만 받는다. "올 때"(`RETURN`)는 같은 열 값으로 더하며 그때 참가자는 방향마다 차량 하나를 갖는다. → 결정 대기 1.
4. **배정 대상은 활성 참가자이고 이동 수단으로 거를 뿐 막지 않는다.** 배정판은 사람마다 `TRANSPORT_IN` 답(보이는 보기만, `{optionId, label}`)을 준다. **"차량 필요"(`wantsRide`)** 는 답이 `opt_group`(단체 이동 차량)이거나, 이동 수단 질문이 없거나 꺼진 행사의 모든 사람이다. 미배정 수와 공개 확인(`confirmUnassigned`)은 `wantsRide`인 사람만 센다. 다른 이동 수단(자차·집회 차량·대중교통 등)을 고른 사람도 넣을 수 있다(현장에서 바뀐 사람, 인솔자). 숙소의 `NOT_LODGING` 같은 거절은 없다. → 결정 대기 2.
5. **정원 초과는 막지 않고 경고한다(`OVER_CAPACITY`).** (2026-12-25 DEC-166으로 바뀜: 정원을 넘는 배정은 저장하지 않는다) 경고는 차량마다 배정판과 배정 응답에 준다. 공개는 경고로 막지 않는다(DEC-085 결정 대기 6과 같다).
6. **배정·이동·조 단위 일괄 배정은 `POST …/ride-assignments`의 `changes[]` 하나다**(DEC-085 §4·§5와 같다: 사람마다 `fromRideId`, 하나라도 다르면 `409 CONCURRENT_MODIFICATION`과 `conflicts[]`, 이미 목적지면 반영된 것으로 봄, 한 트랜잭션). 조는 조 편성 공개본, `GROUP_WRITE`가 있으면 작업본 조 id도 준다.
7. **숙소에서 뺀 것:** (2026-12-28 DEC-168로 바뀜: 성별을 보인다. 경고는 여전히 없다) 성별 구분·경고, 숙박 판정, "다시 볼 것"(A11), 자동 배정, 배정 초기화, 참가자끼리 보는 명단 범위. 차량은 운영자가 이동 수단 답을 보며 직접 넣는다. 신청을 고쳐 이동 수단이 바뀐 사람은 자동으로 빼지 않고(DEC-045) 배정판에 지금 답으로 보인다. (2026-12-28 DEC-169로 바뀜: 자차로 바꾸면 자동으로 뺀다)
8. **참가자 경로는 `GET /api/v1/participant/rides` 하나다.** (2026-12-30 DEC-176으로 바뀜: 담당·조장에게는 인원 확인 명단을 보인다) 상태 `NOT_ELIGIBLE`·`NOT_PUBLISHED`·`UNASSIGNED`·`ASSIGNED`, 내 차량은 `{name, meetingPoint, departureDay, departureDate, departureTime}`만이다. **같은 차 사람 명단·정원·운행 메모·다른 차량은 주지 않는다.** → 결정 대기 3.
9. 🔒 **차량은 체크인 전에 보인다.** 숙소·조는 도착 체크인 뒤에 보이지만(DEC-110) 차량은 도착 전에 타는 것이라 공개하면 바로 보인다. 알림도 체크인과 상관없이 보낸다.
10. **홈 카드와 갱신.** 홈의 "내 차량" 카드(차량 이름, 탑승 장소, 출발 일시)는 `features.rides`가 켜졌을 때만 있다. `features.rides`는 **차량 공개본이 있을 때만** 있고 켠다(§15)(행사 유형 기본값으로 켜지 않는다: 차량이 없는 수련회도 많다). `participant_feed_versions.rides`·`updates.rides`가 공개(`PUBLISHED`), 공개본에 있던 사람의 신청 취소·되돌리기에서 오른다.
11. **알림 `RIDE_PUBLISHED`(기존 알림함).** 첫 공개는 차량이 정해진 활성 참가자 전원, 그 뒤에는 내 차량이 바뀐 사람(새 배정·이동·빠짐)과 내 차량의 이름·탑승 장소·출발 일시가 바뀐 사람이 받는다. 문구는 내 차량 정보만이고 다른 참가자 이름이 없다. 운영자가 공개할 때 `notify: false`로 끈다. 웹 푸시(DEC-098)는 붙이지 않는다(대상은 공지·일정 변경뿐인 지금 규칙 유지).
12. **참가 현황 표·CSV는 공개본 기준의 `차량` 열**이다(DEC-085 결정 대기 5와 같은 이유: 접수대와 참가자 화면이 같다). 열은 공개본이 있을 때만 `방` 뒤에 있다(§15). 차량이 없는 사람은 빈칸이다.
13. **권한은 있는 키를 쓴다.** 쓰기·공개 `RIDE_WRITE`, 배정판 조회 `RIDE_WRITE` 또는 활성 공간 `OWNER`·`ADMIN`. 새 키는 없다(로드맵 §3-9). 권한 화면 "현장 운영"에 "차량 배정"을 더한다.
14. **행사 상태·기록은 숙소와 같다.** `DRAFT`·`ACTIVE`에서 쓰고 공개, `ENDED`·`ARCHIVED`는 `409`. 공개마다 audit `RIDES_PUBLISHED`(개수만), 배정 변경은 `ride_assignment_logs`(`MOVE`·`RIDE_DELETED`·`WITHDRAWN`). 신청 취소(DEC-084) 트랜잭션이 배정 행을 지우고 이력에 남긴다. 이름·전화·답은 이력·audit에 없다.

15. 🔒 **차량을 쓰지 않는 행사에는 아무 흔적이 없다(사용자 결정 2026-12-10, 조정 세션을 거쳐 전달).** 차량 배차는 이번 수련회에서 쓰지 않을 수도 있다. 기준은 "차량 공개본이 있는가"다.
    - 참가자: 공개본이 없으면 홈·내 정보·알림함에 차량 카드·빈 상태 문구·알림이 없다. `home.features`에 `rides` 키 자체가 없다(공개본이 생기면 `true`로 나타난다). `updates.rides`는 화면에 보이지 않는 숫자라 늘 있다.
    - 참가 현황 표·CSV: 공개본이 없으면 `차량` 열이 없다(표 `rows[].ride`는 `null`, CSV에 열 없음). 공개하면 `방` 뒤에 생긴다. 공개본에 차량이 없는 사람은 빈칸이다(자차로 오는 사람을 "미배정"으로 보이지 않는다).
    - 운영자: 행사 메뉴의 "차량" 한 줄과 권한 화면의 "차량 배정" 한 줄만 더한다. 행사 홈 카드·배지·할 일 안내·다른 화면의 버튼은 더하지 않는다. 공개하지 않으면 기록에도 남지 않는다.
    - 기존 화면 동작·시험은 그대로다(바뀐 기존 시험은 마이그레이션 번호와 `updates` 키 목록뿐).

경로·요청·응답·오류는 [api.md "차량"](../../backend/docs/api.md#차량)에 있다.

### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

| # | 질문 | 선택지 | 추천안 | 영향 |
|---|---|---|---|---|
| 1 | 갈 때·올 때를 나누나 | 갈 때 하나 / 갈 때·올 때 둘 / 차량마다 자유 | **갈 때 하나**, 열(`leg`)은 1월부터 둔다 | 올 때는 부분 참석으로 사람마다 날이 달라 현장에서 다시 짜는 경우가 많다. 필요해지면 `RETURN` 값과 화면 방향 탭만 더한다 |
| 2 | "단체 차량류"의 범위와 다른 이동 수단을 막나 | `opt_group`만 / `opt_group`+집회 차량 / 막음·경고 | `opt_group`만 미배정에 세고, 다른 사람도 넣을 수 있음(경고 없음) | 집회 차량(`opt_shuttle`)은 집회마다 여러 번 오가는 별도 운행이라 이번 배차판에 넣지 않는다. 배정판의 "이동 수단" 거르기로 보고 넣을 수 있다 |
| 3 | 참가자에게 같은 차 사람을 보이나 | 안 보임 / 같은 차 이름·또래 | 안 보임 | 출발 장소·시각이 목적이다. 필요하면 숙소처럼 범위 스위치로 더한다 |
| 4 | 운행 메모를 참가자에게 보이나 | 운영자만 / 참가자에게도 | 운영자만 | 운전자 연락처 등이 들어간다. 참가자에게 보일 말은 탑승 장소 칸에 쓴다 |
| 5 | 출발 시각을 날짜로 저장하나 일차로 저장하나 | 일차+시각 / 날짜+시각 | 일차+시각(일정표와 같다) | 행사 기간을 고치면 출발 날짜가 같이 따라간다 |

### 범위 밖

- 올 때(`RETURN`) 화면, 카풀 짝 맞추기, 집회 차량 회차별 배차, 좌석 번호, 자동 배차, 차량 대상 공지, 같은 차 사람 보기, 현장 체크인 명단의 차량 표시, 웹 푸시.

### Alternatives

- **숙소 테이블에 차량을 같이 저장:** 방과 차량은 사람 묶음·규칙이 다르다(DEC-085 Alternatives와 같다).
- **이동 수단이 단체 차량이 아니면 넣지 못하게 막기:** 인솔자·현장 변경자가 있어 막으면 신청 답을 먼저 고쳐야 한다. 숙소의 숙박 거절과 달리 차량은 잘못 넣어도 해가 적다.
- **체크인 뒤에 보이기(DEC-110):** 차량은 도착 전에 타는 것이라 쓸모가 없다.
- **행사 유형 기본값으로 차량 카드 켜기:** 차량을 안 쓰는 수련회에서 빈 카드가 뜬다.

### Consequences

- 서버(#961): Flyway `V52__rides.sql`(`ride_boards`·`rides`·`ride_assignments`·`ride_assignment_logs`·`ride_publications`, `participant_feed_versions.rides`), `event/ride` 패키지(`RideController`·`ParticipantRideController`·`RideService`·`RideDesk`), `FeedArea.RIDES`, `features.rides`·`updates.rides`, audit `RIDES_PUBLISHED`, 참가 현황 표 `rows[].ride`·`ridePublishedAt`, CSV `차량`, 신청 취소·되돌리기, 행사 영구 삭제 목록.
- 화면(#962): 운영자 `/events/{eventId}/rides`(메뉴 "차량", 숙소 다음), 참가자 홈 "내 차량" 카드, 알림 → 홈, 참가 현황 `차량` 열, 권한 화면 "차량 배정".
- 마이그레이션 번호는 병렬 PR 통합(2026-12-10)에서 V52로 정했다.

---

---

## DEC-119 — 명찰은 운영자가 행사 안에서 한꺼번에 인쇄한다. 이미 있는 데이터만 조합하고 도착 QR 때문에 PARTICIPANT_READ가 있어야 연다

**Date:** 2026-12-10

**Status:** PROPOSED (수련회 전날 인쇄 묶음, 상위 [#230](https://github.com/BeomhyunPark/SCENE/issues/230), 이슈 [#963](https://github.com/BeomhyunPark/SCENE/issues/963). 같은 묶음의 조별·방별 인쇄 명단은 [#960](https://github.com/BeomhyunPark/SCENE/issues/960). 세부는 추천안으로 만들었고 PR 검토에서 확인받는다. 원래 PR #977에서 DEC-113으로 썼으나 통합 PR #996이 DEC-113~118을 먼저 써서 2026-12-10 DEC-119로 다시 매겼다)

### Context

로드맵 J11은 수련회 전날 접수대에 종이가 있게 하라고 한다. 참가자가 오면 이름표를 달고 조·방을 보고 QR을 찍는 흐름에서, 운영진이 명찰을 한꺼번에 뽑을 길이 없다. 명찰에 들어갈 이름·또래·조·도착 QR은 모두 이미 있다.

### Decision

1. **누가 언제.** 수련회 전날 운영진이 참가자 명찰을 한꺼번에 뽑을 때 쓴다. 참가 현황 도구 묶음 옆 "명찰 인쇄"로 행사 안의 인쇄 화면(`/events/{eventId}/participants/name-tags`)을 열고, 브라우저 인쇄(또는 PDF로 저장)로 뽑는다.
2. **한 장에 담는 것.** 이름(가장 크게), 또래, 조, 참가자 도착 QR. 그 밖의 글자는 두지 않는다. 방은 담지 않는다(사용자 결정 2026-12-10). 값이 없는 칸(또래 없음, 조 미공개나 미배정)은 비워 둔다.
3. **이미 있는 데이터만.** 새 테이블·마이그레이션이 없다. 이름·또래는 체크인 명단과 같은 `SUBMITTED` 신청이고, 조는 가장 최근 조 공개본이다(작업본은 읽지 않는다). QR 값은 참가자 본인 화면과 같은 값(`CheckInCodes.issue`)이라 접수대 스캔이 그대로 받는다.
4. **취소된 신청은 뺀다.** 체크인 명단과 같은 규칙이다(DEC-084).
5. **정렬과 거르기.** 조(공개본 순서)별, 그 안에서 이름순, 조 없는 사람은 맨 뒤다. 거르기는 "조 하나만"까지이고 그 밖의 거르기·정렬은 두지 않는다. 인쇄는 한 장에 여섯 명(A4, 2×3).
6. **권한.** 유효 `PARTICIPANT_READ`(OWNER·MANAGER 기본)이거나 조직 OWNER·ADMIN. 응답이 모든 참가자의 도착 QR 값을 담아 `EVENT_READ`만 있는 STAFF 기본으로는 열지 않는다. 새 키를 만들지 않는다.
7. **기록.** 열 때마다 감사 기록 `NAME_TAGS_READ`가 한 줄 남는다(`count`만, 이름·QR 값 없음). 열기 전에는 값이 서버에 저장되지 않는다.
8. **QR 비밀값.** `SCENE_CHECKIN_CODE_SECRET`이 비어 있으면 QR을 만들 수 없어 `404`다(운영자 QR 체크인과 같다). 새 환경 변수는 없다.
9. **참가자 화면의 DEC-110(체크인 뒤에 조·방을 본다)과의 관계.** 명찰은 운영진이 인쇄해 접수대에서 나눠 주는 종이라 체크인 전에도 조를 담는다. 참가자 앱의 공개 시점 규칙은 바꾸지 않는다.

### 사용자 결정 (2026-12-10)

1. 명찰에 조장·부조장 표시는 넣지 않는다(추천안 그대로 확정). → 2026-12-10 Follow-up(#990)에서 바뀌었다: 조장·부조장을 넣고 QR은 뺀다.
2. 명찰에 방은 필요 없다. 화면과 서버 응답에서 방을 뺐다(`room`·`roomsPublishedAt` 없음).

### 결정 대기 (추천안으로 만듦)

1. 한 장에 여섯 명(2×3) 고정이다. 추천: 지금처럼. 필요하면 나중에 크기를 고른다.
2. 조 편성이 공개된 뒤에 뽑는 것을 권한다. 공개 전에는 조 칸이 빈 채로 나온다. 추천: 화면에는 안내 문구를 두지 않고 PR에만 적는다.
3. 응답이 모든 참가자의 도착 QR을 담으므로 `PARTICIPANT_READ`로 연다. 추천: 지금처럼. `CHECKIN_WRITE`까지 요구할지는 사용자가 정한다.

### Alternatives

- 서버가 PDF를 만들기: 한글 글꼴·인쇄 설정이 서버 부담이 되고, 브라우저 인쇄가 이미 PDF 저장을 한다. 쓰지 않는다.
- 참가자 QR을 화면에서 이미 가진 값으로만 만들기: 운영자는 참가자 세션이 없어 값을 받을 길이 없다. 서버가 같은 값을 만들어 주는 한 경로가 필요하다.
- 권한을 `EVENT_READ`로 두기: STAFF가 모든 QR을 받게 된다. 쓰지 않는다.

### Consequences

- 서버: `GET /api/v1/operator/events/{eventId}/name-tags`(`NameTagController`·`NameTagService`), 감사 `NAME_TAGS_READ`. 마이그레이션 없음. 계약은 [api.md "명찰"](../../backend/docs/api.md).
- 화면: `EventNameTags`(인쇄 화면), 인쇄 규칙은 `nameTagPrint.css`(조별·방별 명단과 파일을 나눴다).

### Follow-up (2026-12-10, 명찰 편집기 [#990](https://github.com/BeomhyunPark/SCENE/issues/990), 정책 [#991](https://github.com/BeomhyunPark/SCENE/issues/991))

**Status:** PROPOSED. 고정 레이아웃 명찰(PR #977)은 사용자가 "감각이 없다"며 거절했다. 사용자가 실제 명찰 레퍼런스(세로형 양면)를 주고 Canva·미리캔버스 같은 편집기와 AI를 정했다. 위 Decision의 §2(한 장에 담는 것)·§5(한 장에 여섯 명)·§6~8의 QR 부분을 아래로 바꾼다. 나머지(이미 있는 데이터, 취소 제외, 조는 공개본, 감사 기록)는 그대로다.

1. **누가 언제.** 수련회 전 운영진(PARTICIPANT_READ 또는 조직 OWNER·ADMIN)이 PC에서 명찰 앞·뒷면을 직접 디자인하고, 전날 참가자 전원 명찰을 A4에 양면으로 한꺼번에 인쇄한다. 참가 현황의 "명찰 만들기"로 연다. 편집은 1024px 이상에서만, 휴대폰에서는 미리보기와 인쇄만 한다.
2. **명찰 데이터.** 이름·또래·조(공개본)·조장/부조장(공개본, DEC-112). **QR은 없다**(사용자 결정). 방도 없다. `GET …/name-tags`의 `code`를 빼고 `role`(`LEADER`·`DEPUTY`·null)을 더했다. QR이 없으므로 `SCENE_CHECKIN_CODE_SECRET`이 비어도 열린다.
3. **템플릿.** 행사마다 하나, 서버에 JSON으로 저장하고 낙관적 버전으로 쓴다(`name_tag_templates`, V54). 카드 크기(A6 105×148 기본, 90×55, 100×70, 직접 30~200mm), 앞·뒷면, 요소(고정 글자, 변수 글자, 이미지, 선, 사각형, 시간표). 변수는 `{이름} {조} {역할} {조 역할} {또래} {행사 이름} {조직 이름}`뿐이고 그 밖의 `{…}`는 저장을 거부한다. 같은 정보는 한 곳에서: 이름·조·역할은 명찰 데이터, 행사·조직 이름은 행사 설정을 따른다. 템플릿에는 참가자 정보가 들어가지 않는다.
4. **시간표 블록.** 가장 최근 **공개된** 일정표에서 대상이 전체(`ALL`)인 항목만 그린다. 운영진 전용(`STAFF`)·조장 전용(`LEADERS`)은 넣지 않는다(종이는 모든 참가자에게 같은 것이 나간다). 열=날짜, 행=한 시간, 겹치면 좌우로 나눈다.
5. **이미지.** 배경·로고는 PNG·JPEG·WebP만, 한 장 1.5MB 이하(화면이 줄여서 올린다), 템플릿당 8장. 데이터 URL로 템플릿 안에 둔다. SVG는 받지 않는다(스크립트를 담을 수 있다).
6. **AI.** 「AI로 레퍼런스 따라 만들기」(기존 명찰 사진 앞·뒤 1~2장)와 「AI로 명찰 만들기」(행사 이름·조직 이름·운영자가 쓴 테마·문구로 초안 최대 3개). 참가자 이름 등 명단 데이터는 요청에 넣지 않는다(운영자가 올린 사진 속 글자는 가릴 수 없다 — DEC-104 Follow-up과 같다). 결과는 서버가 템플릿 스키마로 검사해 범위 밖 좌표·모르는 변수·모르는 종류의 요소는 버리고(개수를 기록), 남은 것이 없으면 실패다. 그림은 만들지 않고 배경·로고 자리만 둔다. 결과는 저장하지 않고 편집기에 초안으로 연다(되돌리기 가능). 공통 AI 규칙(키 없으면 비활성, AI 크레딧 #857, 하루 횟수 DEC-099, 홀로그램 버튼 #902)을 따른다.
7. **인쇄.** A4에 카드 실제 크기로 들어가는 만큼(가운데 정렬, 카드 사이 간격 없음), 앞면 쪽에 자르는 선, 앞뒷면이면 앞면 쪽마다 뒤에 긴 변 넘김 기준으로 열을 뒤집은 뒷면 쪽. 앞면만/앞뒷면, 조 하나만, 조별/이름순. 브라우저 인쇄(PDF 저장 포함). 서버는 PDF를 만들지 않는다.
8. **기록.** 템플릿 저장마다 감사 `NAME_TAG_TEMPLATE_UPDATED`(`version`만). AI 호출은 다른 AI 기능처럼 로그에 횟수·토큰만 남기고 사진·글은 남기지 않는다.

#### 결정 대기 (추천안으로 만듦)

| # | 질문 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|
| 1 | 템플릿 저장 권한 | 명찰을 여는 권한(PARTICIPANT_READ)과 같게 | 별도 키가 없다. 좁히려면 EVENT_UPDATE를 더 요구한다 |
| 2 | 조장 전용 일정을 조장 명찰에만 | 넣지 않음(전체 대상만) | 조장 명찰만 다른 뒷면이 필요해진다 |
| 3 | A6처럼 A4를 꽉 채우는 카드의 프린터 여백 | 여백 0 쪽으로 배치하고 인쇄 창에서 "여백 없음" 권장 | 여백 없는 인쇄가 안 되는 프린터는 바깥 3~4mm가 잘린다(배경만) |
| 4 | 이미지 보관 | 템플릿 JSON 안 데이터 URL(1.5MB×8) | 파일 저장소가 필요 없다. 지난 행사 복제(#965)는 JSON 하나만 복사하면 된다 |
| 5 | 지난 행사 템플릿 복제 | 이번엔 없음. api.md에 "복제 대상 후보"로 적음 | #965(PR #976)와 나중에 잇는다 |

#### Consequences

- 서버: `name_tag_templates`(V54 — 통합 PR #996이 V49~V52, #973이 V53을 썼다), `GET·PUT …/name-tag-template`, `GET /name-tag-ai`, `POST …/name-tag-template/ai/reference|suggest`, `NameTagTemplateSchema`(저장·AI 공통 검사), 행사 완전 삭제 목록에 테이블 추가. 계약은 [api.md "명찰 템플릿"](../../backend/docs/api.md).
- 화면: `EventNameTags`(편집·인쇄), `nameTag/`(렌더러 `NameTagCard` 하나를 편집·미리보기·인쇄가 같이 쓴다, mm·pt 단위 DOM/CSS), 글꼴 Noto Serif KR·Black Han Sans(SIL OFL) 추가.

### Follow-up (2026-12-10, 사용자 피드백 — 편집기 다듬기 [#1013](https://github.com/BeomhyunPark/SCENE/issues/1013))

**Status:** PROPOSED. 사용자가 #990 편집기를 보고 세 가지를 짚었다: 왼쪽 "넣기" 패널의 말과 버튼 모양이 어색하고("글자"도 "텍스트"가 맞다), 시간표는 칸 색을 바꿀 수 없고, 인쇄물에 자르는 선 안내가 필요하다.

1. **요소 패널.** 머리말 없이 아이콘 + 짧은 이름 타일 2열(48px)로 둔다: 텍스트 / 참가자 정보 / 배경 / 이미지 / 선 / 사각형 / 시간표. "참가자 정보"는 메뉴로 이름·조·역할·조와 역할·또래·행사 이름·조직 이름을 넣는다. 화면에 "변수"·"넣기"라는 말을 쓰지 않는다(넣는 글은 그대로 `{이름}` 등). 아이콘은 저장소 `Icon.tsx` 세트(20 격자, 1.8 선)에 더했다. AI 버튼 두 개는 아래에 그대로(#902).
2. **시간표 색.** 속성 패널에서 글자색·칸 색·날짜 줄 색·날짜 글자색·선 색을 바꾼다(날짜 글자색은 어두운 날짜 줄에서 날짜가 안 보이지 않게 따로 둔다 — 조정 검토 2026-12-10). 템플릿에 선택 키 `fill`·`headFill`·`headColor`·`stroke`를 더했고, 없으면 기본값(칸 #f3f3f3, 머리 #eeeeee, 선 #999999, 날짜 글자는 일정 글자색)으로 그린다. 마이그레이션은 없다. 서버 스키마 검사(저장·AI 공통)가 `#rrggbb`만 받는다. AI는 칸 색(`fill`)만 정한다.
3. **자르는 선.** 앞면 쪽에만, 카드 경계를 따라 옅은 회색(#b0b0b0) 0.2mm 점선을(처음 #ccc 0.15mm는 화면에서도 거의 안 보여 조금 진하게 — 조정 검토 2026-12-10) 카드 묶음 안에만 긋고, 종이 여백에는 경계와 같은 줄에 재단 표시(크롭 마크, 카드에서 1.5mm 떨어져 최대 6mm)를 둔다. 여백이 3mm보다 좁은 쪽(A6 2×2처럼 A4를 꽉 채우는 카드)은 재단 표시 없이 선만. 인쇄 화면의 "자르는 선" 스위치로 끈다(기본 켬). 뒷면에는 그리지 않는다(재단이 조금 어긋나면 뒷면 선이 보인다).

4. **비율 고정**(사용자 피드백 추가). 이미지·사각형(모서리를 둥글게 한 원 포함)은 모서리 손잡이로 늘릴 때 폭:높이를 지킬 수 있다. 로고·이미지는 기본이 고정이고 Shift를 누른 채 끌면 풀린다. 배경·사각형은 기본이 자유이고 Shift로 고정한다(Canva·Figma와 같다). 속성 패널의 "위치·크기" 옆 자물쇠로 켜고 끄며, 켜져 있으면 폭이나 높이를 입력해도 다른 쪽이 따라온다. 고정 중에는 스냅하지 않는다(비율이 깨진다). 템플릿에 선택 키 `lockRatio`, 없으면 위 기본값이다.

#### 결정 대기 (추천안으로 만듦)

| # | 질문 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|
| 1 | 왼쪽 패널 머리말 | 없음 | "요소"를 붙이면 한 줄 더 생긴다 |
| 2 | 자르는 선 모양 | 카드 경계 옅은 점선 + 여백 재단 표시 | 실선이 더 잘 보이지만 재단이 어긋나면 카드 가장자리에 남는다 |
| 3 | 뒷면 자르는 선 | 그리지 않음 | 뒷면부터 자르는 사람에게는 안내가 없다 |
| 4 | 시간표 날짜 줄 글자색 | 따로 둔다(조정 검토로 바꿈, 기본은 일정 글자색) | 색 칸이 하나 늘지만 어두운 날짜 줄에서도 날짜가 보인다 |
| 5 | 비율 고정 기본값 | 로고·이미지 켬(Shift로 풀림), 배경·사각형 끔(Shift로 고정), 패널 자물쇠 | 사각형도 기본 고정이면 가로로 긴 띠를 만들 때마다 풀어야 한다 |
| 6 | 새 이미지 상자 비율 | 지금처럼 30×20 상자에 "전체 보이기" | 올린 그림의 원래 비율로 상자를 맞추면 고정이 더 자연스럽다. 다음에 할 수 있다 |

## DEC-120 — 행사는 뼈대 메뉴로 시작하고, 조 편성·숙소 같은 기능은 행사마다 켠다. 끈 기능의 데이터는 지우지 않고 숨긴다

**Date:** 2026-12-10

**Status:** PROPOSED (사용자 결정 2026-12-10, 목차 [#1002](https://github.com/BeomhyunPark/SCENE/issues/1002). 서버 저장 #1003·기존 행사 이전 #1004가 이 PR이고, 메뉴 #1005·기능 더하기 화면 #1006·유형 추천 #1007이 뒤따른다. 아래 결정 대기는 이슈의 추천안으로 만들었다.)

### Context

SCENE의 원래 취지는 "행사에 필요한 최소 기능으로 시작해 필요한 것을 더해 간다"이다(PRODUCT_DEFINITION §5.3·§5.4·§6, DEC-009). 하지만 기능을 켜고 끄는 저장(I5 `event_features`)이 만들어지지 않아 "다른 기능 시작"(#266)은 숨겨졌고(#495), #517에서 운영자 메뉴를 늘 전부 보이게 했다. 그 결과 수련회용 기능이 당일 행사·비전트립 같은 모든 행사의 기본 메뉴에 고정되었다. SCENE은 교회·기독교 단체의 시작과 끝이 있는 단기 행사 전반을 위한 앱이고, 수련회는 그중 한 사례다.

**누가 언제 쓰는가:** 행사 OWNER가 행사를 만들고 준비하면서 "이번 행사에는 조 편성과 숙소가 필요하다"고 판단할 때 그 기능을 켠다. 쓰지 않는 기능은 메뉴와 참가자 화면에 나타나지 않는다.

### Decision

1. **뼈대는 기능이 아니다.** 홈, 참가(참가 현황), 공지, 일정표, 운영자, 설정(과 알림·기록)은 모든 행사에 늘 있다. 켜고 끄지 않는다.
2. **켜는 기능은 일곱이다.** `groups`(조 편성), `rooms`(숙소), `meals`(식수 현황), `rides`(차량), `checkin`(현장 체크인·떠남·귀가 확인), `tasks`(준비 업무), `wrapup`(설문·회고). 서버 키는 소문자이고 `event_features`에 켠 기능마다 한 행이다.
3. **끄면 숨기기만 한다.** 끄는 것은 `event_features` 행 하나를 지우는 것이고 조·방·배정·공개본·업무 같은 그 기능의 데이터는 그대로다. 다시 켜면 이전 작업본이 그대로 돌아온다.
4. **끈 기능은 참가자에게도 숨긴다.** 참가자 홈 `features.groups`·`rooms`·`rides`는 그 기능이 켜져 있을 때만 지금 규칙(DEC-080 §2, DEC-118 §15)으로 정한다. 꺼져 있으면 공개본이 있어도 숨긴다(공개본은 남아 있어 다시 켜면 보인다). 도착 QR(`checkin`)과 설문 카드(`wrapup`)도 같다: `features.checkin`·`wrapup`이 꺼져 있으면 숨긴다(#1028).
5. **OWNER만 켜고 끈다.** 행사 OWNER만 갖는 `EVENT_LIFECYCLE`로 판단한다(새 권한 키 없음). 다른 운영자는 읽기만 한다. 보관(`ARCHIVED`) 행사는 바꾸지 못하고, 끝난(`ENDED`) 행사는 설문·회고를 켤 수 있도록 바꿀 수 있다.
6. 🔒 **이미 있는 행사는 전부 켠 상태로 옮긴다(#1004).** 마이그레이션이 모든 기존 행사에 일곱 기능을 켠다. 2027년 1월 수련회를 포함해 배포 전후 운영자 메뉴·참가자 홈이 같다. 운영자가 나중에 쓰지 않는 기능을 끈다.
7. **복제(DEC-115)는 원래 행사의 켠 기능을 가져온다.**
8. **새 행사는 모든 기능이 꺼진 채 시작한다(#1007, 사용자 결정 2026-12-10). → DEC-127에서 준비 업무(`tasks`)만 켠 채 시작하도록 바뀌었다.** 행사를 만들면 뼈대 메뉴만 있다. 기능 더하기 화면이 행사 유형에 맞는 기능을 "추천"으로 먼저 보여 주고(수련회·캠프: 조 편성·숙소·식수 현황·현장 운영, 성경학교: 조 편성·식수 현황·현장 운영, 비전트립: 조 편성·숙소·차량·설문·회고, 단기선교: 조 편성·숙소·설문·회고, 아웃리치: 조 편성·차량·현장 운영, 워크숍: 현장 운영·설문·회고, 기타: 없음. 하루 행사는 숙소를 빼고 추천한다. 처음엔 수련회만이었고 #1209에서 넓혔다, 사용자 2026-12-14), OWNER가 골라 켜거나 "추천 기능 모두 켜기"로 한 번에 켠다. 켠 기능이 하나도 없는 동안 행사 홈은 OWNER에게 기능 더하기로 가는 카드를 보인다. 추천표는 화면(`eventFeatures.ts`)에만 있고 서버는 유형으로 아무것도 켜지 않는다(DEC-003). 복제는 §7대로 원래 행사의 기능을 가져오고, 기존 행사는 §6대로 전부 켠 채 그대로다.
9. **기록.** 켜고 끌 때마다 audit `EVENT_FEATURE_ENABLED`·`EVENT_FEATURE_DISABLED`(`feature`)을 남기고 참가자 피드 `home`을 올려 참가자 홈이 `features`를 다시 읽게 한다. 바뀌지 않는 요청(켠 것을 또 켜기)은 아무것도 남기지 않는다.

경로·응답·오류는 [api.md "행사 기능"](../../backend/docs/api.md#행사-기능)에 있다.

### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

| # | 질문 | 추천안 |
|---|---|---|
| 1 | 기존 행사는 전부 켬 / 데이터가 있는 기능만 켬 | 전부 켬(가장 안전, #1004) |
| 2 | 공개된 조·숙소가 있는데 끄면 참가자 화면에서도 숨기나 | 숨긴다(§4). 끈다는 뜻이 화면마다 같다 |
| 3 | 메뉴 이름 "참가 현황"을 "참가"로 줄이나(#1005) | 그대로 둔다. 화면 제목·도움말과 같은 말을 유지한다 |
| 4 | 현장 운영 화면은 `checkin` 하나에 묶나(#1005) | `checkin` 하나에 묶는다 |

### Relation to #517

#517(2026-12-03)의 "운영자 메뉴는 늘 전부 같게(고르는 화면 없이)"는 이 결정으로 바뀐다. 메뉴는 모든 탭·기기에서 여전히 같지만, 그 기준이 "행사에 저장된 켠 기능"이 된다. `eventLocalState.ts`의 브라우저 저장은 #1005에서 서버 값으로 대신한다.

### Consequences

- 서버(#1003·#1004): Flyway `V55__event_features.sql`, `event/feature` 패키지(`GET·PUT·DELETE …/features`), 행사 상세 `features`, `ParticipantFeatures`가 저장값을 먼저 본다, 복제가 기능을 가져온다, 휴지통 영구 삭제 목록에 `event_features`.
- 화면: #1005(메뉴 뼈대), #1006(기능 더하기), #1007(유형 추천).

---

## DEC-121 — 참가자는 카카오 로그인으로 신청하고 들어오며, 카카오를 못 쓰는 사람은 이름·전화번호·생년월일로 들어온다

**Date:** 2026-12-08

**Status:** CONFIRMED (본인 확인 방식 다섯 가지는 사용자 결정 2026-12-08, [#822](https://github.com/BeomhyunPark/SCENE/issues/822). 그 밖의 세부는 추천안으로 진행했고 아래 "결정 대기"에 적었다) — DEC-078 §2·§3·§5·§9, DEC-084 §5·Follow-up 2026-12-08, DEC-088 §3을 바꾼다. DEC-069·DEC-096을 잇는다

### Context

DEC-078은 참가자가 신청서 끝에서 숫자 6자리를 정하고 이름·전화번호·6자리로 다시 들어오게 했다. 12월에 카카오톡 안 브라우저로 신청한 사람이 1월에 다른 브라우저·휴대폰으로 열면 6자리를 기억해야 하고, 잊으면 운영자가 초기화해 임시 번호를 전해야 한다(A3b). 사용자는 이 일이 많을 것으로 보고 본인 확인을 카카오 로그인으로 바꾸기로 했다. 행사 주소는 단체 카톡방에 올라가므로(DEC-096) 참가자는 대부분 카카오 계정이 있다. DEC-078 §9가 "본인 확인 방식은 갈아 끼울 수 있게 둔다"고 미리 정했다. 작업 단위는 [#823](https://github.com/BeomhyunPark/SCENE/issues/823)(이 결정)·[#824](https://github.com/BeomhyunPark/SCENE/issues/824)(서버)·[#825](https://github.com/BeomhyunPark/SCENE/issues/825)(화면)·[#826](https://github.com/BeomhyunPark/SCENE/issues/826)(카카오 설정 문서)이다.

### Decision

**1. 본인 확인은 카카오 로그인이 기본이다 (사용자 결정 1).** 카카오 OpenID Connect의 인가 코드 방식이다. SCENE은 카카오에서 **회원번호(ID 토큰의 `sub`) 하나만** 받는다. 닉네임·이메일·전화번호·프로필은 동의항목으로 받지 않는다(비즈 앱 심사가 없다). 카카오의 access·refresh token은 저장하지 않는다(DEC-069와 같다).

**2. 신청 흐름 — 카카오 먼저, 그다음 신청서.**
- 신청서 화면(`/apply/…`, 짧은 주소 `/e/{code}`에서도 같다)은 처음에 **"카카오로 신청하기"** 버튼 하나와 작은 글자 "카카오 없이 신청하기", "이미 신청했다면 들어가기"를 보인다.
- 카카오에서 돌아오면 서버가 그 행사에서 이 회원번호의 참가자를 찾는다.
  - 지금 `SUBMITTED` 신청이 있으면 참가자 세션을 열고 **참가자 홈**으로 보낸다(이미 신청한 사람).
  - 없고 신청을 받는 중이면 **신청서**로 보낸다. 카카오에서 확인한 회원번호는 서버가 60분 동안만 기억하고(쿠키 `SCENE_KAKAO`, 아래 6) 신청서 제출에서 쓴다. 신청서에는 숫자 6자리·생년월일 칸이 없다. 제출하면 세션이 열려 바로 들어간 상태다(DEC-078 §3과 같다).
  - 없고 신청을 받지 않으면 들어오기 화면으로 보내고 "이 카카오 계정으로 낸 신청이 없어요"를 보인다.
- 취소된 사람(DEC-084)이 같은 카카오로 오면 `SUBMITTED`가 없으므로 신청서로 가고, 제출하면 DEC-084 §5의 재신청 복귀(`restored: true`)다. "6자리가 맞으면"이 "같은 카카오 회원번호면"으로 바뀐다.

**3. 들어오기 화면.** **"카카오로 들어가기"** 버튼 하나와 작은 글자 "카카오 없이 들어가기"다. 누르면 이름·전화번호·생년월일 칸이 열린다. 카카오 버튼이 하는 일은 신청서의 카카오 버튼과 같다(서버가 2절대로 홈·신청서·안내 중 하나로 보낸다). 화면은 버튼 두 개를 나누지 않고 같은 주소(`GET /public/events/{eventId}/kakao`)를 연다.

**4. 한 행사에서 카카오 계정 하나 = 참가자 한 명 (사용자 결정 4).** `participants.kakao_user_id`(카카오 회원번호)에 행사별 유일 제약을 둔다(`kakao_user_id`가 있는 행만). 다른 사람 몫(자녀, 부모님)은 한 카카오로 여러 번 신청하지 않고 **운영자가 직접 추가한다**(DEC-088 §3, 아래 8). **전화번호 하나 = 참가자 한 명**(DEC-078 §1, `participants_phone_key`)도 그대로다. 카카오로 제출했을 때:

| 이 카카오의 참가자 | 이 전화번호의 참가자 | 결과 |
|---|---|---|
| 없음 | 없음 | 새 참가자(카카오 연결) `201` |
| 없음 | 있음 | `409 APPLICATION_ALREADY_EXISTS`. 그 전화의 신청은 다른 카카오나 생년월일로 낸 것이라 이어 붙이지 않는다 |
| 있음 | 같은 참가자 | 같은 사람의 다시 내기: 수정 받기가 켜져 있으면 새 revision `200`(DEC-078 §5), 취소된 사람이면 재신청 복귀 `200`(DEC-084 §5) |
| 있음 | 다른 참가자이거나 없음 | `409 APPLICATION_ALREADY_EXISTS`. 전화번호를 바꾸려면 운영자가 고친다(DEC-088 §2) |

**5. 예외는 생년월일이다 (사용자 결정 2).** 카카오를 안 쓰거나 로그인이 안 되는 사람은 **이름 + 전화번호 + 생년월일**로 신청하고 들어온다. 숫자 6자리를 직접 정하는 방식을 대신한다.

| 항목 | 규칙 |
|---|---|
| 신청 | "카카오 없이 신청하기"를 누르면 신청서 끝에 생년월일 칸이 하나 있다(필수, 두 번 넣지 않는다). 8자리 숫자 `YYYYMMDD`로 보낸다. 화면은 `2005.03.15`·`2005-03-15`처럼 넣어도 숫자만 모은다 |
| 받지 않는 값 | 실제 날짜가 아니거나 1900-01-01보다 이르거나 오늘보다 늦으면 `400 VALIDATION_FAILED`(`errors[0].field` = `birthDate`) |
| 저장 | bcrypt 해시(`participants.birth_date_hash`)만 저장한다. 요청 본문·응답·오류 본문·로그·audit·CSV·운영자 화면 어디에도 나오지 않는다. 운영자도 생년월일을 볼 수 없다 |
| 들어오기 | `POST /public/events/{eventId}/participant-sessions` `{ name, phone, birthDate }`. 무엇이 틀렸는지, 그 전화의 신청이 있는지, 그 사람이 카카오로 신청했는지 구분하지 않고 같은 `401 PARTICIPANT_LOGIN_FAILED`다 |
| 잠금·시도 제한 | **DEC-078 §2의 6자리 규칙을 그대로 쓴다.** 전화번호별 연속 5번 실패 → 잠금(24시간 안 5분·30분·24시간), IP 들어오기 실패 10분 300번, 공개 신청 10분 1,000번. 맞히거나 운영자가 다시 정하면 처음으로 돌아간다. 설정 이름(`scene.participant.*`)도 같다 |
| 같은 전화의 다시 내기 | 생년월일이 맞으면 수정(새 revision) 또는 재신청 복귀다(DEC-078 §5, DEC-084 §5의 "6자리"를 "생년월일"로). 틀리거나 그 전화가 카카오로 신청한 참가자면 `409 APPLICATION_ALREADY_EXISTS`이고 생년월일 실패로 센다 |

남는 위험(받아들임): 생년월일은 6자리보다 경우의 수가 훨씬 적고 가까운 사람은 안다. 또래를 알면 한 해 365가지라 하루 약 15번의 잠금 단계로도 몇 주면 맞힐 수 있고, 생일을 아는 사람은 한 번에 맞힌다. 그래서 **예외 경로로만** 둔다. 카카오로 신청한 사람은 생년월일을 저장하지 않으므로 이 경로로 들어갈 수 없다. 남이 들어와 고친 것은 지금처럼 수정 이력(`changes`)과 운영자 알림(I3)으로 되돌린다.

**6. 카카오 로그인의 기술 계약.**
- 시작 `GET /api/v1/public/events/{eventId}/kakao` → `302` 카카오 인가 주소(`response_type=code`, `scope=openid`, `state`, `nonce`). 서버는 `state`·`nonce`를 10분 동안 메모리에 두고, 같은 브라우저에서 돌아왔는지 확인하는 쿠키 `SCENE_KAKAO_STATE`(HttpOnly, Secure, SameSite=Lax, 경로 `/api/v1/public/kakao`, 10분)를 준다.
- 돌아오기 `GET /api/v1/public/kakao/callback?code&state` → 쿠키와 `state`가 맞을 때만 인가 코드를 토큰으로 바꾼다(`client_id`=REST API 키, `client_secret`, `redirect_uri`). ID 토큰은 카카오 JWKS로 서명을 확인하고 `iss`(`https://kauth.kakao.com`), `aud`(REST API 키), `exp`, `nonce`를 검사한다. 어느 하나라도 틀리면 들어오기 화면 `?kakao=failed`로 보낸다(카카오 응답 내용은 화면·로그에 남기지 않는다). 사용자가 동의를 취소하면 `?kakao=cancelled`.
- 결과에 따라 `302`: 홈(`/participate/{eventId}`, 세션 쿠키 `SCENE_PSESSION`), 신청서(`/apply/{eventId}/{formId}?kakao=1`, 쿠키 `SCENE_KAKAO`), 들어오기 화면(`?kakao=not_found`). `SCENE_KAKAO`는 HttpOnly, Secure, SameSite=Lax, 경로 `/api/v1/public`, 60분이고 값은 서버 메모리의 확인 기록을 가리키는 난수다(회원번호가 아니다). 제출에 성공하면 지운다. 60분이 지나거나 서버가 다시 뜨면 신청서 제출이 `401 AUTHENTICATION_REQUIRED`이고 화면은 "카카오로 다시 확인해 주세요"와 카카오 버튼을 보인다(쓴 답은 화면에 남는다).
- 신청서 제출 본문은 `{ answers, kakao: true }`(카카오) 또는 `{ answers, birthDate }`(예외)다. 둘 다 없으면 `400 VALIDATION_FAILED`(`errors[0].field` = `birthDate`).
- 카카오 시작도 공개 신청과 같은 IP 한도(10분 1,000번)를 쓴다.
- 설정: `scene.kakao.client-id`·`client-secret`·`redirect-uri`(홈서버 `.env`의 `SCENE_KAKAO_CLIENT_ID`·`SCENE_KAKAO_CLIENT_SECRET`·`SCENE_KAKAO_REDIRECT_URI`). 비어 있으면 운영 서버의 카카오 버튼은 들어오기 화면 `?kakao=unavailable`("지금은 카카오로 들어갈 수 없어요")로 돌아온다. `local`·`test` 프로필에서 비어 있으면 **가짜 카카오**(서버 안의 작은 화면, 회원번호를 직접 넣는다)가 같은 토큰 검사를 거쳐 동작한다. 설정 순서는 [카카오 로그인 설정](../devops/kakao-login.md)이다.
- **운영자 카카오 로그인(사용자 결정 5)** 은 이번 범위 밖이다. 카카오와 말하는 부분(인가 주소 만들기, 코드 교환, ID 토큰 검사, 가짜 카카오)은 `identity/kakao`에 참가자와 상관없이 두고, 참가자 흐름(`event/participant/kakao`)은 그것을 부른다. 운영자 로그인을 붙일 때는 같은 카카오 앱에 Redirect URI 하나를 더하고 운영자 세션을 여는 처리만 새로 만든다.

**7. 6자리·임시 번호가 어떻게 바뀌는가.** 사용자 결정 3에 따라 신청은 카카오 로그인이 운영 서버에서 될 때까지 열지 않으므로(12/15 고정 아님) 실제 참가자가 6자리로 신청한 적이 없다. 그래서 6자리 경로를 남겨 두지 않고 뺀다(두 방식이 섞이지 않게).

| 전에 (DEC-078·084·088) | 이제 |
|---|---|
| 신청서 끝에서 6자리를 두 번 넣어 정함 | 카카오면 칸 없음, 카카오 없이면 생년월일 한 칸 |
| 이름·전화번호·6자리로 들어오기 | 카카오 버튼, 예외는 이름·전화번호·생년월일 |
| 내 정보의 "숫자 6자리 바꾸기"(`PUT /participant/pin`) | 없앰 |
| 운영자 "6자리 초기화" → 임시 번호 한 번 보임(`POST …/pin-reset`, A3b) | 운영자 **"생년월일로 들어오게 하기"**(`PUT …/participants/{participantId}/sign-in`, 아래 8) |
| 임시 번호로 들어오면 새 번호를 정해야 함(`403 PARTICIPANT_PIN_CHANGE_REQUIRED`) | 없앰. 임시 세션이 없다 |
| 운영자 직접 추가 → 임시 번호(`temporaryPin`) | 생년월일(선택)을 함께 넣는다(아래 8) |
| 취소 "다시 신청 막기" → 6자리를 아무도 모르는 값으로 | 카카오 연결과 생년월일을 지운다. 낸 사람이 카카오로도 생년월일로도 되살릴 수 없다 |
| 취소한 사람은 같은 전화·6자리로 다시 신청 | 같은 카카오(또는 같은 전화·생년월일)로 신청서를 다시 낸다 |
| `PARTICIPANT_PIN_WEAK`, `PARTICIPANT_PIN_CHANGE_REQUIRED` | 오류 코드를 지운다 |

데이터: V56이 `kakao_user_id`·`birth_date_hash`를 더한다. `pin_hash`·`pin_temporary` 열은 지우지 않고(옛 코드로 되돌릴 수 있게) 더 쓰지 않는다. 리허설 참가자의 `pin_temporary`는 `false`로 바꾼다(임시 세션을 풀 경로가 없어졌으므로). 리허설 참가자는 카카오·생년월일이 없어 들어오지 못한다(신청을 열기 전에 지운다, DEC-078 §1과 같다).

**8. 운영자의 길 — 예외 사람과 직접 추가.**
- **"생년월일로 들어오게 하기"** `PUT /api/v1/operator/events/{eventId}/participants/{participantId}/sign-in` `{ birthDate }` → `204`. 운영자가 본인(또는 보호자)에게 들은 생년월일을 넣는다. 그 참가자의 생년월일 해시를 바꾸고, **카카오 연결을 풀고**, 세션을 모두 끊고, 그 전화의 잠금을 푼다. effective `PARTICIPANT_WRITE`, audit `PARTICIPANT_SIGN_IN_RESET`(detail `{ participantId, kakaoUnlinked }`, 생년월일 없음). 쓰는 때:
  - 카카오 계정을 바꿨거나 카카오 로그인이 안 되는 사람
  - 생년월일을 잘못 적어 들어오지 못하는 사람
  - 남의 전화번호로 들어온 장난 신청: 운영자가 "다시 신청 막기"로 취소한 뒤, 진짜 주인의 생년월일로 이 일을 하면 주인이 "카카오 없이 신청하기"로 같은 전화·생년월일을 넣어 자기 답으로 돌아온다(DEC-084 §5의 임시 번호 자리)
- **직접 추가**(DEC-088 §3)는 본문에 `birthDate`(선택)를 더한다. 넣으면 그 사람은 이름·전화번호·생년월일로 들어온다. 비우면 들어올 수 없고(도착 체크인은 운영자가 명단에서 한다, DEC-071) 나중에 위 일로 넣는다. 응답에서 `temporaryPin`을 뺀다: `201 { applicationId, participantId, revision: 1 }`.
- 운영자가 넣는 생년월일도 저장은 해시뿐이고 다시 보이지 않는다. 화면은 저장 뒤 칸을 비운다.

**9. 화면 문구.** 들어오기 실패 "이름, 전화번호, 생년월일을 다시 확인해 주세요. 신청을 취소했다면 운영진에게 물어봐 주세요."(DEC-084 §6을 잇는다). 참가자 직접 취소(DEC-084 Follow-up 2026-12-08)의 확인 창·취소 뒤 문구는 "다시 오게 되면 신청서를 다시 내 주세요."이고 "같은 전화번호와 숫자 6자리"를 뺀다. 신청 완료 화면은 "다음에는 아래 주소에서 카카오로 들어와요."(예외면 "이름, 전화번호, 생년월일로")다.

**10. 카카오톡 안 브라우저.** 단체방 주소를 카카오톡에서 열면 카카오톡 안 브라우저다. 시작·돌아오기는 모두 같은 창의 일반 이동(`302`)이고 팝업·새 창·JavaScript SDK를 쓰지 않는다. 쿠키는 모두 우리 주소의 쿠키(SameSite=Lax)라 카카오에서 돌아오는 이동에도 붙는다. 카카오톡 안에서는 카카오 계정 로그인이 이미 되어 있어 동의 화면만 보일 것으로 기대하지만, **실제로 그렇게 보이는지는 확인하지 못했다**(운영 서버 설정 뒤 휴대폰으로 확인한다). 세션 쿠키는 지금처럼 `Max-Age`가 있어 다른 날 다시 열어도 들어가 있다. 다른 브라우저로 옮기면 카카오 버튼 한 번이다.

**11. 개인정보.** 처리 안내(`/privacy`) "수집하는 정보"에 "카카오로 신청한 사람: 카카오 회원번호(카카오 계정을 가리키는 번호, 닉네임·이메일·전화번호는 받지 않음)", "카카오 없이 신청한 사람: 생년월일(들어올 때 본인 확인용, 알아볼 수 없게 바꿔 저장)"을 더한다. 회원번호는 운영자 화면·CSV·로그·audit에 나오지 않는다. 행사 데이터를 지울 때(DEC-056·057) 참가자 행과 함께 지워진다.

### 결정 대기 (추천안으로 진행함)

| # | 질문 | 추천안(적용) | 다른 안 | 영향 |
|---|---|---|---|---|
| 1 | 운영자 초기화 때 생년월일은 누가 넣나 | 운영자가 본인에게 듣고 넣는다(저장은 해시, 다시 안 보임) | 운영자는 연결만 풀고 본인이 처음 들어올 때 생년월일을 정한다 | 다른 안은 운영자가 생년월일을 듣지 않지만, 풀린 동안 이름·전화번호를 아는 사람이 먼저 정해 가로챌 수 있다 |
| 2 | 카카오로 신청한 사람도 생년월일을 예비로 받나 | 받지 않는다(카카오 사람은 카카오로만, 막히면 운영자가 8절) | 모두에게 생년월일 칸 | 신청서가 한 칸 짧고 생년월일을 덜 모은다. 대신 카카오가 막힌 사람은 운영자를 거친다 |
| 3 | 운영자 직접 추가한 사람이 카카오로 들어오는 길 | 이번에는 없다(생년월일로 들어온다) | 카카오로 이어 붙이기(이름·전화번호 확인) | 이어 붙이기는 이름·전화번호를 아는 사람이 가로챌 수 있어 비밀 값이 하나 더 필요하다 |
| 4 | 카카오 확인을 기억하는 시간(신청서 쓰는 동안) | 60분, 서버 메모리 | DB에 저장 | 서버가 다시 뜨면 신청서 쓰던 사람이 카카오를 한 번 더 누른다. 수련회 당일은 배포를 멈춘다 |
| 5 | 카카오 회원번호의 저장 모양 | 원래 값(행사별 유일) | 해시 | 운영자 카카오 로그인·다른 행사에서 같은 사람을 알아볼 때 그대로 쓴다. 화면·CSV·로그에는 없다 |
| 6 | 생년월일 형식 | 8자리 숫자 한 칸 | 날짜 고르기(`type=date`) | 카카오톡 안 브라우저마다 날짜 고르기 모양이 달라 숫자 칸이 가장 덜 헷갈린다 |

### 범위 밖

- 운영자 카카오 로그인(결정 5, 같은 `identity/kakao`를 쓴다), 카카오톡 메시지·알림톡, 카카오 계정의 닉네임·전화번호 받기.
- 운영자 직접 추가한 사람의 카카오 연결(결정 대기 3), 참가자가 스스로 카카오를 바꾸는 화면.

### Alternatives

- **6자리를 남기고 카카오를 더하기:** 두 방식이 섞이고 잠금·초기화를 두 벌 지켜야 한다. 사용자가 "처음부터 카카오로만"을 골랐다.
- **문자 인증:** 비용과 발신 번호 등록이 필요하다(DEC-078 범위 밖과 같다).
- **카카오 JavaScript SDK:** 카카오톡 안에서 앱 전환이 더 매끄러울 수 있지만 외부 스크립트를 페이지에 싣고, 결국 서버에서 같은 코드 교환을 해야 한다. 인가 코드 이동만으로 충분하다.
- **Spring `oauth2Login`에 카카오를 더하기:** 운영자 세션(`SCENE_SESSION`)과 HttpSession에 기대므로 참가자 세션과 섞인다. 참가자는 상태 없는 쿠키 세션이라 흐름을 직접 둔다. ID 토큰 검사는 Spring의 `NimbusJwtDecoder`를 쓴다.

### Consequence

- 서버: `identity/kakao`(`KakaoOidc`, `KakaoOidcClient`, `FakeKakaoOidc`, `KakaoIdTokens`), `event/participant/kakao`(시작·돌아오기·확인 기록), `PublicApplicationService`(카카오·생년월일), `ParticipantSessionService`(생년월일), `ParticipantSignInResetService`, V56. 계약은 [backend/docs/api.md](../../backend/docs/api.md) "카카오 로그인"·"참가자 세션"이다.
- 보안: [Security / Privacy](../architecture/security-privacy-v0.1.md#3-participant-access) §3을 이 결정으로 고친다.
- 화면: 신청서(카카오 먼저), 들어오기(카카오 + 카카오 없이), 내 정보(6자리 바꾸기 뺌), 취소 문구, 운영자 직접 추가·"생년월일로 들어오게 하기", 개인정보 처리 안내.
- 신청 열기는 사용자가 카카오 앱을 만들고 홈서버 `.env`를 채운 뒤 운영 서버에서 카카오 로그인을 확인한 다음이다.

### Evidence

사용자 결정 2026-12-08([#822](https://github.com/BeomhyunPark/SCENE/issues/822) 본문 1~5). 근거 자료: DEC-069(Google OIDC 구조), DEC-078 §1~§3·§5·§9, DEC-084 §5·§6·Follow-up 2026-12-08, DEC-088 §3, DEC-096, 로드맵 A1~A3b·A12.

---

## DEC-122 — 운영자 행사 홈의 "다음 할 일"은 코드 규칙이 행사 상태를 읽어 늘 보이고, 운영자가 누를 때만 AI가 같은 후보 중에서 순서와 이유를 고른다

**Date:** 2026-12-11

**Status:** PROPOSED (사용자 결정 2026-12-11 두 가지, 목차 [#1075](https://github.com/BeomhyunPark/SCENE/issues/1075). 서버 [#1076](https://github.com/BeomhyunPark/SCENE/issues/1076)이 이 PR이고 화면 [#1077](https://github.com/BeomhyunPark/SCENE/issues/1077)이 뒤따른다. "늘 보이는 것은 코드 규칙, 누르면 AI"는 조정 세션의 해석이라 사용자 확인이 남았다. 아래 결정 대기는 추천안으로 만들었다.) — DEC-120 §5·§8, DEC-066, DEC-099·100·103을 잇는다

### Context

사용자가 원하는 것(2026-12-11)은 처음 보는 사람도 운영할 수 있는 행사 운영 시스템이다. 새 행사는 기능 일곱이 모두 꺼진 채 시작하고(DEC-120 §8) 운영자가 "기능 더하기"를 스스로 찾아야 한다. 유형별 추천은 고정표라 행사의 실제 상태(숙박 신청이 들어왔는데 숙소가 꺼져 있음 등)를 보지 않는다. AI 기능은 모두 각 화면 안의 버튼이라 행사 전체를 보고 "지금 무엇을 하면 되는지" 말해 주는 것이 없다.

**누가 언제 쓰는가:** 운영자가 행사 홈을 열었는데 다음에 무엇을 해야 할지 모를 때, 홈 맨 위 "다음 할 일"에서 할 일과 그 일을 시작하는 버튼을 본다. 순서가 헷갈리면 "AI에게 물어보기"를 누른다(DEC-193부터는 AI에게 묻기 창에서 묻는다).

### Decision

1. **기능 켜기는 안내가 제안하고 버튼 한 번으로 한다(사용자 결정 1).** 예: "숙박 신청이 21명 있어요 → [숙소 배정 시작]". 누르면 기존 `PUT …/features/{feature}`로 그 기능이 켜지고 그 화면으로 간다. 시스템이 묻지 않고 켜지 않는다(DEC-120 유지). 기능을 켜는 항목은 켤 수 있는 행사 OWNER(`EVENT_LIFECYCLE`, DEC-120 §5)만 받는다.
2. **늘 보이는 목록은 코드 규칙이 만든다.** `GET …/next-steps`가 행사 상태를 읽어 할 일을 우선순위대로 최대 3개 돌려준다. AI를 부르지 않으므로 무료이고 누르지 않아도 보인다. 각 항목은 고정된 행동 키(`action`), 근거 숫자(`count`), 켜야 하는 기능 키(`feature`)뿐이고 문구는 화면이 만든다. 할 일이 없으면 빈 목록이다("미완료"라고 말하지 않는다, DEC-025).
3. **규칙은 코드에 실제로 있는 데이터로만 판단하고, 숫자는 기존 집계를 그대로 쓴다.** 신청 집계(`total`, 숙박·식사 질문 여부), 체크인 요약(미도착 = 현장 운영 칩과 같은 계산), 일정표 board(공개 전 변경 수, 홈과 같은 합), 조·숙소·차량 작업본의 `publication`(미배정·숙박 대상·차량 필요·공개 전 변경), 신청서 상태(DEC-095), 설문·회고·개인정보 지우기 읽기다. 새로 세지 않으므로 같은 숫자가 다른 화면과 다르게 보이지 않는다. 표 전체(언제·숫자·권한·가는 화면)는 [api.md "다음 할 일"](../../backend/docs/api.md#다음-할-일)에 있다.
   - 준비 중(이 순서대로): 행사 첫날~마지막 날 → 행사 운영 시작(DEC-111) / 기간이 지남 → 행사 종료 / 날짜·장소 없음 → 행사 정보 / 신청 0명이고 신청서 미설정 → 신청서, 설정했는데 신청 상태가 닫힘 → 신청 받기 / 일정 0개 → 일정표, 공개 전 변경 → 공개 / 조 꺼짐·신청 있음 → 조 편성 시작, 켜짐 → 미배정 배정 → 공개 / 숙박을 묻고 숙박 대상이 있는데 숙소 꺼짐 → 숙소 시작, 켜짐 → 배정 → 공개 / 교통을 묻고 차량이 필요한 사람이 있는데 차량 꺼짐 → 차량 시작, 켜짐 → 배정 → 공개 / 식사를 묻는데 식수 꺼짐 → 식수 현황 / 시작 7일 전부터 체크인 꺼짐 → 현장 체크인 / 전날 → 인쇄본(조·숙소를 공개했을 때)·명찰.
   - 진행 중: 미도착 n명 → 현장 운영(체크인이 꺼져 있으면 켜기). 기간이 지나면 행사 종료.
   - 종료: 설문 열기 → 회고 → 개인정보 지우기(DEC-113).
   - **꺼진 기능 하나는 제안 한 줄(사용자 결정 2026-12-11, 캡처 검토 뒤).** 같은 기능을 켜는 항목이 둘 이상이면 순서상 첫 항목 하나만 낸다. 설문·회고가 꺼진 종료 행사에서 "설문·회고 시작"이 두 줄(설문 열기·회고 쓰기) 나오던 것을 설문 열기 한 줄로 줄이고, 회고 쓰기는 켠 뒤에 나온다. 다른 기능은 꺼져 있을 때 이미 항목이 하나뿐이지만 같은 규칙이 코드에서 함께 지킨다.
4. **AI는 운영자가 버튼을 눌렀을 때만 실행한다(사용자 결정 2).** `POST …/next-steps/ask`가 같은 상태와 규칙이 만든 후보 전부를 Claude API에 한 번 보내 후보 중 최대 3개의 순서와 항목마다 한 줄 이유를 받는다. 홈을 열 때 자동으로 부르지 않는다.
   - AI는 후보 밖의 행동을 만들 수 없다. 후보에 없는 키·같은 키의 두 번째·빈 이유는 코드가 버리고(DEC-103 방식), 숫자와 기능 키는 후보의 값을 쓴다.
   - 보내는 것은 행사 종류·기간 일수·시작까지 남은 날·상태·켠 기능·신청 인원 수·후보(행동 키, 코드에 고정된 설명, 개수)뿐이다. 행사 이름·장소·참가자·운영자 이름·연락처·자유 입력 글은 보내지 않는다.
   - 기존 AI 장치를 그대로 쓴다: `scene.ai` 설정(키가 없으면 `404`, 읽기 응답 `askAvailable: false`로 화면이 버튼을 숨김), 하루 상한(기능 `NEXT_STEPS`), AI 크레딧(#857), 공통 `AnthropicClients`. 로그에는 결과·토큰·시간만 남긴다. 표 변경 없음.
   - 아무것도 저장하지 않고 스스로 상태를 바꾸지 않는다(DEC-066: AI는 제안, 사람이 확정). 후보가 없으면 부르지 않는다.
   - **물어보기는 행사 OWNER만 한다(사용자 결정 2026-12-11).** 기능 켜기와 같은 기준(유효 `EVENT_LIFECYCLE`)이고 아니면 `403`이다. 다른 운영자에게도 버튼은 보이되 비활성화다. 읽기 응답의 `askAllowed`가 이 값을 알려 주고 화면은 권한을 따로 계산하지 않는다(`askAvailable`은 키 여부 그대로, 누구에게나 같다).
5. **운영자마다 자기가 할 수 있는 항목만 받는다.** 각 행동의 권한(예: 숙소 배정 `ROOM_WRITE`, 현장 체크인 `CHECKIN_WRITE`)이 없으면 그 항목은 없다. 꺼진 기능이 필요한 항목은 OWNER에게만 간다(§1).
6. **준비 중 순서는 참가자에게 보일 것을 먼저, 현장 준비를 뒤에 둔다(사용자 결정 2026-12-11, 캡처 검토 뒤).** 일정표 공개와 조·숙소·차량 편성·공개가 체크인 준비 제안보다 먼저 온다. 행사 5일 전 캡처에서 "현장 체크인"이 맨 위였던 것을 바꾼 것이다. 운영진만 보는 식수 현황은 그 사이, 체크인·전날 인쇄본·명찰은 맨 뒤다. 진행 중의 미도착 체크인은 그대로 맨 위다.
7. **개인정보 지우기는 설문과 회고가 끝난 뒤에만 보인다(사용자 결정 2026-12-11).** 설문이 열려 있는 동안은 보이지 않는다. 설문·회고(`wrapup`)를 켠 행사는 "설문 열기"(연 적 없고 답할 사람이 있음)나 "회고 쓰기"(회고 글이 비어 있음)가 남아 있는 동안 보이지 않는다. 판단은 행사 상태로 하고 읽는 사람의 권한과 상관없다. "설문 열기"는 설문을 실제로 열 수 있을 때(참가자 세션 기간 안)만 남은 일로 본다. 기간이 지나 열 수 없게 되면 그 줄도 사라지고 개인정보 지우기를 막지 않는다. **경계:** 설문·회고를 켜지 않은 행사에서는 그 둘이 켜기 제안일 뿐이라 개인정보 지우기를 막지 않는다. 그래서 설문·회고를 쓰지 않는 행사에서 개인정보 지우기가 영영 안 나오는 일은 없다(이때도 순서는 설문·회고 제안 뒤다).

8. **준비 일정의 시기도 알려 준다(#1187, 상위 #1184, 2026-12-14).** 데이터 빈칸만이 아니라 "지금 해야 할 때"인 일을 같은 규칙표에 더한다. 표·마이그레이션은 없다.
   - **마감 지난·곧 마감인 업무**(`TASKS_OVERDUE`·`TASKS_DUE`): 준비 업무가 켜진 행사에서 열린 업무(`TODO`·`DOING`) 중 마감일이 지났거나 3일 안인 것. 내가 담당자인 업무와, 업무를 쓸 수 있으면(`TASK_WRITE`) 담당자가 없는 업무를 센다. 추천 준비 일정(DEC-127)으로 넣은 업무는 담당자 없이 시작하므로 이것을 빼면 초보 운영자에게 아무것도 나오지 않는다. 마감 지난 것이 있으면 그 한 줄만, 없을 때 곧 마감인 것 한 줄이다. 행사 정보 바로 다음, 신청서보다 앞이다.
   - **운영진 초대**(`INVITE_OPERATORS`): 행사 운영진이 OWNER 혼자이고 대기 중인 초대가 없을 때 OWNER에게. 일정표 다음에 둬서 혼자 준비하는 사람이 일찍 본다. 대기 중 초대는 만료됐어도 운영자 화면에 보이므로 보낸 것으로 친다. 뺀 항목 4("몇 명이 필요한가")는 여전히 정하지 않고 "혼자인가"만 본다.
   - **참가자 안내 공지**(`SEND_NOTICE`): 신청이 있고 시작 7일 전부터 전날까지, 그 7일 전 0시 이후 발행한 전체 대상 공지가 없을 때 `NOTICE_WRITE`가 있는 사람에게. 공지 본문은 판단하지 않고(뺀 항목 3) 발행 여부와 시각만 본다. 참가자에게 보일 것의 끝(차량 다음), 식수·현장 준비 앞이다.
   - 화면 문구는 한 문장에 숫자 하나다: "마감이 지난 업무가 n개 있어요", "곧 마감인 업무가 n개 있어요", "함께 준비할 운영진을 초대하세요", "참가자 n명에게 안내 공지를 보내세요". 안내·팁 문장은 붙이지 않는다(사용자 선호 2026-12-14).

### 결정 대기 (추천안으로 진행, PR 검토에서 확인)

| # | 질문 | 추천안(지금 만든 것) | 다른 안 | 영향 |
|---|---|---|---|---|
| 1 | "늘 보이는 것은 코드 규칙, 누르면 AI" 해석이 맞나 | 그렇게 만들었다 | 열 때마다 AI | 비용이 들고 사용자 결정 2와 어긋난다 |
| 2 | "행사가 가까운데 체크인 꺼짐"의 가까움 | 시작 7일 전부터 | 14일, 전날만 | 도착 QR은 참가자에게 미리 보이므로 일주일이면 안내할 시간이 있다 |
| 3 | 조 편성은 모든 유형에 제안하나 | 신청이 있으면 유형과 상관없이 제안(이슈 규칙표 그대로) | 수련회만 | 당일 행사에도 "조 편성 시작"이 나온다. "이 행사에는 안 씀"을 저장할 곳이 없어(아래 뺀 항목 1) 계속 나온다. 순서가 뒤라 앞의 일이 남아 있으면 3개 안에 들지 않는다 |
| 4 | ~~물어보기는 누가 하나~~ | 사용자 결정(2026-12-11)으로 정해짐: 행사 OWNER만(§4) | — | — |
| 5 | 진행 중에 보이는 일 | 미도착·행사 종료만 | 조·숙소 공개 전 변경도 | 현장에서는 체크인이 먼저다. 공개는 각 화면이 이미 알린다 |

**규칙표에서 뺀 항목과 이유** (판단할 데이터가 코드에 없다)

| # | 뺀 항목 | 없는 데이터 | 만들려면 |
|---|---|---|---|
| 1 | "이 행사에는 조·숙소를 안 씀"으로 제안 숨기기 | 운영자가 제안을 거절했다는 기록 | 행사별 숨김 저장(새 표나 `event_features`에 상태 추가) |
| 2 | 숙박을 묻지 않는 여러 날 행사의 "숙소 시작" | 숙박 질문이 없으면 숙박 여부가 `UNKNOWN`이라 숙박 대상인지 모른다 | 신청서에 숙박 질문을 넣으면 규칙이 그대로 잡는다 |
| 3 | 신청 안내 공지·짧은 주소를 공유했는지 | 공유했는지의 기록이 없다(공지 본문은 자유 글이라 판단하지 않는다) | 주소 복사·공유 기록 |
| 4 | 운영진을 더 초대할지 | 행사에 몇 명이 필요한지의 기준 | 유형별 기준 결정. OWNER 혼자일 때의 초대는 §8에서 더했다 |
| 5 | 회비·입금 확인 | 재정 기능이 없다(`FINANCE_*` 키만 있음) | 재정 기능 |
| 6 | 설문 닫기 | 설문에 마감 시각이 없고, 응답률 기준이 정해지지 않았다 | 마감 규칙 결정 |
| 7 | 준비 업무(직접 넣은 업무) 남은 것 | 업무는 운영자가 넣는 것이라 무엇이 필요한지는 규칙이 판단하지 못한다. 홈의 "준비 업무" 칸이 이미 보인다 | 마감일이 있는 업무의 마감 지남·임박은 §8에서 더했다 |
| 8 | 행사 보관 | 개인정보를 지운 뒤 보관할지는 단체마다 다르다 | 보관 시점 결정 |

### Alternatives

- **유형별 고정 추천표를 늘리기(#1007 방식):** 행사의 실제 상태를 보지 못한다.
- **AI가 늘 목록을 만들기:** 열 때마다 비용이 들고, 숫자를 지어낼 수 있다. 규칙이 숫자를 정하고 AI는 순서와 이유만 고른다.
- **AI가 기능을 켜게 하기:** 사용자 결정 1과 DEC-066에 어긋난다.
- **숫자를 이 경로에서 새로 세기:** 같은 숫자가 화면마다 달라질 수 있다. 기존 읽기를 그대로 부른다.

### Consequences

- 서버: `backend/src/main/java/app/scene/event/nextstep/`(`NextSteps` 규칙, `NextStepAsk`, `NextStepModel`·`AnthropicNextStepModel`, `NextStepController`). `TaskSuggest`의 행사 종류·기간·시기 낱말 함수를 공개해 같이 쓴다. 표·마이그레이션 없음.
- 계약: [api.md "다음 할 일"](../../backend/docs/api.md#다음-할-일).
- 되돌리기: `ANTHROPIC_API_KEY`를 비우면 물어보기만 꺼지고 읽기는 그대로다. 화면(#1077)이 경로를 부르지 않으면 아무 영향이 없다.
- 확인하지 못한 것: 실제 API 호출(키 없음)과 한국어 이유의 품질, 화면(#1077), 실제 서버 클릭.

## DEC-123 — 조직에 혼자 남은 멤버는 나갈 수 있고, 나가면 조직을 삭제한다. 진행 중인 행사가 있으면 막는다

**Date:** 2026-12-11

**Status:** PROPOSED (사용자 결정 2026-12-11, [#1108](https://github.com/BeomhyunPark/SCENE/issues/1108). "진행 중" = `lifecycle_status = ACTIVE`는 조정 세션의 해석이다. 캡처 확인이 남았다.) — DEC-034 "마지막 Owner도 이탈할 수 없다"와 DEC-097 "조직 삭제는 범위 밖"을, 남은 멤버가 없는 경우에 한해 바꾼다

### Context

DEC-034는 마지막 Owner의 이탈을 막는다. 다른 멤버에게 책임을 넘기라는 뜻이었지만, 멤버가 본인 한 명뿐이면 넘길 사람이 없다. 조직 삭제도 없어서(DEC-097 범위 밖) 혼자 만든 조직을 그만 쓰려는 사람이 "마지막 대표 관리자예요"에 영원히 갇혔다.

**누가 언제 쓰는가:** 혼자 조직을 만들었다가 그만 쓰거나 새로 만들고 싶은 사람이 조직 정보의 "조직에서 나가기"를 누를 때.

### Decision

1. **활성 멤버가 본인 한 명뿐이면 나갈 수 있고, 나가면 조직을 삭제한다.** 조직과 그 안의 행사(준비 중·종료·보관·휴지통 모두), 신청·참가자·조·숙소·차량·일정·업무·공지 등 행사 데이터, 멤버 행, 대기 중인 조직 초대, 조직 알림, AI 사용량·한도가 함께 지워진다. 이 경우에는 DEC-034·DEC-063의 이탈 차단(`HANDOVER_NOT_ACCEPTED`·`LAST_OWNER`·`OWNER_ROLE_HELD`·`RESPONSIBILITY`)을 보지 않는다. 넘겨받을 멤버가 없기 때문이다.
2. **진행 중인 행사(`ACTIVE`)가 있으면 막는다(`409 ACTIVE_EVENT`).** 화면은 그 행사 이름을 보여 준다. 행사를 마친 뒤 나갈 수 있다.
3. **다른 활성 멤버가 한 명이라도 있으면 지금 규칙 그대로다.** `LEFT`가 된 예전 멤버는 세지 않는다.
4. **삭제는 한 번 확인한다.** 화면은 "나가면 조직이 삭제돼요"와 "되돌릴 수 없어요"를 보이고 "조직 삭제하고 나가기"를 누를 때만 지운다. 서버는 본문의 `deleteSpace: true`가 있어야만 지운다. 미리보기 뒤에 누가 들어와 상태가 바뀌면 지우지 않는다.
5. **나간 뒤에는 행사 목록으로 간다.** 다른 조직이 없으면 기존 "아직 들어간 조직이 없어요" 화면이고, 거기서 새 교회·단체를 등록할 수 있다(DEC-097).

### Alternatives

- **조직을 지우지 않고 주인 없는 조직으로 남기기:** 아무도 들어갈 수 없는 데이터가 서버에 남는다. 사용자가 조직째 삭제로 정했다.
- **진행 중 행사도 같이 삭제:** 신청을 받거나 현장 운영 중인 참가자가 갑자기 막힌다. 사용자가 막기로 정했다.
- **별도 "조직 삭제" 메뉴:** 쓰는 장면이 "혼자 남아 나가기" 하나라서 나가기 흐름 안에 둔다.

### Consequences

- 서버: `MembershipLeaveService`가 활성 멤버 수를 보고 삭제 경로로 간다. `SpaceDeletion`이 지우고, 행사 쪽은 휴지통 영구 삭제와 같은 테이블 목록(`EventPurge.TABLES`)을 쓰는 `SpaceEventPurge`가 지운다. `space_id`가 있는 표가 새로 생기면 스키마 검사 테스트가 실패한다.
- 동시성: 조직 행을 `FOR UPDATE`로 잠근 뒤 다른 멤버 수를 다시 센다. 조직 초대 수락도 같은 행을 먼저 잠그므로, 동시에 수락한 사람이 있으면 그 수락이 먼저 끝나 일반 이탈 규칙으로 가거나, 삭제 뒤에 수락이 "초대를 찾을 수 없음"으로 끝난다. 행사 행도 모두 잠가 그사이 진행 중으로 바뀐 행사가 없게 한다.
- 감사 기록(`audit_logs`)은 남긴다. 조직에 외래 키가 없고 이름·전화번호를 담지 않으며, 휴지통 영구 삭제(#888)도 남긴다. 삭제 사실은 `SPACE_DELETED`(`deletedEvents`) 한 줄로 남는다.
- 조직을 나갔지만 행사를 남겨 둔 협력자(DEC-063 keep)는 활성 멤버가 아니므로 세지 않는다. 그 행사가 진행 중이 아니면 조직과 함께 지워진다.
- 계약: [api.md 공간 탈퇴](../../backend/docs/api.md#공간-탈퇴), [api-architecture v0.1](../architecture/api-architecture-v0.1.md).


## DEC-124 — 조직에서 나갈 때 맡은 업무는 그만 보는 행사에서만 막는다

**Date:** 2026-12-11

**Status:** PROPOSED (사용자 결정 2026-12-11, [#1126](https://github.com/BeomhyunPark/SCENE/issues/1126). 캡처 확인이 남았다.) — DEC-060·DEC-062의 이탈 차단 `RESPONSIBILITY`가 "열린 업무가 하나라도 있으면 막는다"던 것을 바꾼다

### Context

조직에서 나갈 때 행사마다 "계속 보기"(행사 협력자로 남기)와 "그만 보기"를 고른다. 그런데 맡은 업무(`TODO`·`DOING`)가 있으면 무엇을 골라도 나가기가 막혔다. 계속 보는 행사에서는 운영자 행과 업무 담당이 그대로 남으므로 업무가 끊기지 않는다. 사용자: "그건 그만 보기 할 때나 막아야지."

**누가 언제 쓰는가:** 조직에서 나가면서 일부 행사는 협력자로 계속 돕는 운영자가 "어떤 행사를 계속 볼까요?"에서 고를 때.

### Decision

1. **`RESPONSIBILITY`는 그만 보는 행사의 열린 업무만 본다.** 그만 보는 행사는 유지 목록(`keepEventIds`)에 없는 행사와, 유지할 수 없는 행사(Event OWNER이거나 수락된 인수인계가 있는 행사)다.
2. **계속 보는 행사의 업무는 그대로 남는다.** 담당이 지워지지 않고 감사 기록도 남지 않는다.
3. **미리보기는 고르기 전이라 유지할 수 없는 행사의 열린 업무만 막는다.**
4. **화면은 열린 업무가 있는 행사를 계속 보기로 고정한다.** "그만 보기"는 고를 수 없고 그 줄에 "맡은 업무 N건이 있어 계속 봐야 해요."를 보인다. 그사이 업무가 생겨 서버가 `409 RESPONSIBILITY`를 주면 기존 차단 화면을 보인다.

### Consequences

- 서버: `MembershipLeaveService`의 차단 판정이 그만 보는 행사만 센다. 차단 순서(`HANDOVER_NOT_ACCEPTED` → `LAST_OWNER` → `OWNER_ROLE_HELD` → `RESPONSIBILITY`)와 `keepEventIds` 검사는 그대로다.
- 계약: [api.md 공간 탈퇴](../../backend/docs/api.md#공간-탈퇴), [api-architecture v0.1](../architecture/api-architecture-v0.1.md).

## DEC-125 — 조 자동 편성은 권한자가 정한 "같은 조에 두지 않을 두 사람" 짝을 피하고, 짝은 사유 없이 저장하며 행사 OWNER와 OWNER가 권한을 준 사람만 본다

**Date:** 2026-12-11

**Status:** PROPOSED (규칙 1–4는 사용자 결정 2026-12-11. 화면 문구와 피할 수 없을 때의 처리는 추천안으로 만들었고 PR 검토에서 확인받는다. 상위 [#1102](https://github.com/BeomhyunPark/SCENE/issues/1102), 정책 [#1103](https://github.com/BeomhyunPark/SCENE/issues/1103), 서버 [#1104](https://github.com/BeomhyunPark/SCENE/issues/1104), 화면 [#1105](https://github.com/BeomhyunPark/SCENE/issues/1105))

### Context

자동 편성(DEC-103)은 성별·또래·새가족·참석 구간만 보고 나눈다. 그런데 교제·다툼·가족처럼 두 사람을 한 조에 두지 않아야 할 사정이 있고, 운영자는 지금 자동 편성 뒤에 기억에 기대어 손으로 떼어 놓는다. 이 사정은 매우 민감해서 사유가 남거나 다른 운영자에게 보이면 안 된다.

### Decision

1. **짝만 저장한다.** "이 두 사람은 같은 조에 두지 않는다"는 두 참가자 id뿐이다. 사유·메모·분류·만든 사람 칸은 없다(`group_separations`). 같은 두 사람은 순서와 관계없이 한 번만 저장된다.
2. **자동 편성에서만 쓴다.** 누가 자동 편성을 누르든 짝을 피한다. 일반 조원을 손으로 옮길 때(끌어 놓기, 골라서 보내기)는 짝을 보지 않고 확인·경고·표시 없이 그대로 된다.
2-1. **조장·부조장과는 반드시 떼어 놓는다(사용자 결정 2026-12-11 "짝을 지었으면 조장 부조장도 안되게 해야지", 같은 날 정정).** 자동 편성은 짝이 조장 또는 부조장인 조에 그 사람을 절대 넣지 않는다(AI 결과·코드 분배·인원 보정 모두). 넣을 조가 하나도 없으면 그 사람은 미배정으로 남긴다. "조장 정하기"는 **키가 있는 사람만** 막는다: 짝인 두 사람을 한 조의 조장과 부조장으로 함께 정하면 `400 VALIDATION_FAILED`(`reason: NOT_ALLOWED_TOGETHER`)이고 화면은 "같은 조 피하기로 정한 두 사람이에요. 한 조의 조장·부조장으로 함께 정할 수 없어요."를 보인다. 키가 없는 운영자는 짝이 없을 때와 똑같이 저장되고 응답·문구에 차이가 없다.
2-2. **권한자 편성판 경고(같은 날 사용자 지시).** 권한 없는 사람이 손으로 옮기거나 조장·부조장으로 정해 짝이 같은 조가 되면 결과는 그대로 둔다. 키가 있는 사람의 편성판(조별 카드·간단히 보기·크게 보기)에는 그 조 머리에 "같은 조 피하기 N쌍" 칩, 두 사람 줄에 경고 표시(누르면 상대 이름)가 보인다. 권한자가 손으로 옮길 때도 경고만 보이고 이동은 막지 않는다. 관리 창 목록은 "같은 조 · N조"이고 둘이 그 조의 조장·부조장이면 "(조장·부조장)"을 붙인다. 경고는 짝 목록(권한자 전용 경로)과 편성판 배치로 화면에서 계산하며, 권한 없는 사람의 편성판 응답(`group-board`)과 화면에는 아무것도 더하지 않는다.
3. **보는 사람.** 짝 보기·추가·삭제는 새 권한 키 `GROUP_SEPARATION_MANAGE`가 있는 운영자만 한다. 행사 `OWNER`는 기본으로 갖고, 다른 운영자는 `OWNER`가 운영 멤버 화면의 권한 창("같은 조 피하기")에서 사람별로 켤 때만 갖는다. 공간 `OWNER`·`ADMIN`도 키 없이는 보지 못한다. 넘긴 뒤(인수인계가 끝난) OWNER는 다른 키와 같이 `GRANT`로만 갖는다.
   - 이 키는 **부여 전용 키**(`Permission.grantOnly()`)다. DEC-079 Follow-up 2026-11-20의 "새 키는 MANAGER가 기본으로 갖는다"에서 빠진다. OWNER 전용 키(`ownerOnly()`, 누구에게도 줄 수 없음)와는 다른 개념이다: 부여 전용 키는 `GRANT`할 수 있다.
4. **권한 없는 운영자에게는 흔적이 없다.** 편성판·조 카드·자동 편성 결과 줄·응답 필드·오류 코드·개수 어디에도 짝이 드러나지 않는다. 짝 경로는 키가 없으면 `403 FORBIDDEN`(짝이 있든 없든 같은 응답)이다. 자동 편성 응답의 `apartTogether`는 키가 있는 사람에게만 붙는다.
5. **관리 창.** 편성판 미배정 목록 머리에 키가 있는 사람에게만 "같은 조 피하기" 버튼이 보인다. 창에는 짝 목록(두 이름, 각자 지금 조 또는 미배정, 같은 조면 "같은 조"), 짝 빼기, 두 사람을 골라 짝 더하기가 있다. 안내는 한 줄 "자동 편성할 때 두 사람을 다른 조에 나눠요. 손으로 옮길 때는 막지 않아요."다.
6. **자동 편성이 피하는 방식.** AI에는 지금처럼 임시 번호만 간다: 둘 다 미배정이면 두 번호를 "같은 조 금지 쌍"으로, 한 사람이 이미 조(조장·부조장·기존 조원)에 있으면 남은 사람 번호와 그 조 번호를 "넣지 않을 조"로 보낸다. 돌아온 결과에 겹침이 남으면 코드가 겹치지 않는 조로 옮긴다(결과를 버리지 않으므로 `method`는 `AI`로 남는다). 코드 분배는 겹침이 가장 적은 조를 먼저 고르고, 인원 보정은 겹침을 새로 만들지 않는다.
7. **피할 수 없으면.** 조장·부조장과의 짝은 2-1대로 미배정으로 남기고, 그 밖의 짝은 가능한 만큼 피하고 나머지는 같은 조에 둔다. 이때 인원 차이가 1보다 클 수 있다(짝이 인원 균형보다 먼저다). 키가 있는 사람의 결과 줄에만 "조장·부조장과 짝이라 N명은 미배정으로 남겼어요."·"같은 조를 피하지 못한 짝이 N쌍 있어요."를 더한다(응답 `apartLeft`·`apartTogether`). 다른 운영자의 결과 줄은 짝이 없을 때와 같은 꼴이고, 남은 사람은 미배정 수에만 섞여 보인다.
8. **남기지 않는 것.** 짝 추가·삭제는 audit·편성 이력·서버 로그를 남기지 않는다. 자동 편성 로그는 지금처럼 행사 id·방식·대체 이유·넣은 수·토큰·시간뿐이다. 신청 취소(운영자·참가자)는 그 사람의 짝을 지우고 되살려도 돌아오지 않는다. 개인정보 삭제(DEC-113)와 행사 완전 삭제도 지운다.

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | 피할 수 없을 때 | 자동 편성을 막음 / 가능한 만큼 피하고 권한자에게 수만 알림 | **사용자 결정(2026-12-11)으로 정해짐**: 조장·부조장과의 짝은 반드시 지키고 갈 조가 없으면 미배정으로 남김(2-1). 그 밖의 짝은 가능한 만큼 + 수만 | 버튼은 늘 결과를 낸다. 권한자는 결과 줄의 수와 관리 창의 "같은 조" 표시로 확인한다 |
| 2 | 신청 취소 뒤 되살림 | 짝도 되살림 / 지움 | 지움(사용자 지시 "취소 시 정리") | 되살린 사람의 짝은 다시 더한다 |
| 3 | 권한자 화면의 손 이동 표시 | 없음 / 권한자에게만 경고 | **사용자 결정(2026-12-11)으로 정해짐**: 권한자에게만 편성판 경고(2-2), 이동은 막지 않음 | 권한 없는 사람이 만든 겹침도 권한자는 편성판에서 바로 본다 |

### Alternatives

- **사유 칸(교제·다툼·가족 등):** 민감정보가 쌓이고 유출 시 피해가 크다. 사용자 결정으로 두지 않는다.
- **MANAGER 기본으로 주기:** 운영팀 모두가 보게 된다. 사용자 결정으로 OWNER와 OWNER가 고른 사람만.
- **모두에게 손 이동 경고·조장 지정 차단:** 권한 없는 운영자 화면에서 짝이 드러난다(사용자가 거부). 경고와 차단은 권한자에게만 둔다.
- **AI 결과에 겹침이 있으면 코드 분배로 바꾸기:** 결과 줄의 "기본 규칙으로" 문구로 짝이 있다는 것이 드러날 수 있어, 결과를 고쳐 쓴다.

### Consequences

- 바뀐 결정: DEC-079 Follow-up 2026-11-20의 "새 키는 MANAGER가 기본으로 갖는다"에 부여 전용 키 예외를 더했다. DEC-103 §4·§5·§7에 짝을 더했다(각 자리에 메모).
- 서버: `Permission.GROUP_SEPARATION_MANAGE`·`grantOnly()`, `RoleDefaults`, `V57__group_separations.sql`, `event/group/separation/`, `event/group/auto/`(`AssignModel.Apart`·`Away`, `Distribution.Apart`·`repair`, `GroupAutoAssign.Result.apartTogether`), 신청 취소·개인정보 삭제·행사 삭제 표 목록. 계약: [api.md "같은 조 피하기"](../../backend/docs/api.md#같은-조-피하기).
- 화면: `frontend/src/components/GroupSeparations.tsx`, `frontend/src/api/groupSeparations.ts`, 권한 창 항목(`operatorPermissions.ts`), 자동 편성 결과 줄(`groupAutoAssign.ts`). 캡처: [docs/test_results/group-separation](../test_results/group-separation/README.md).
- 되돌리기: 코드를 되돌리고 표를 지운다. 짝은 다른 데이터와 이어지지 않는다.

## DEC-126 — 조 자동 편성에 성비(남녀 섞기·안 섞기)·조장 기준 나이·조원 나이 폭 옵션과 "꼭 같은 조" 짝을 두고, 한 창에서 정해 실행한다

**Date:** 2026-12-11

**Status:** PROPOSED (규칙 1–6은 사용자 결정 2026-12-11. 성별을 모르는 사람의 처리와 화면 문구는 추천안으로 만들었고 PR 검토에서 확인받는다. 상위 [#1134](https://github.com/BeomhyunPark/SCENE/issues/1134), 정책 [#1135](https://github.com/BeomhyunPark/SCENE/issues/1135), 서버 [#1136](https://github.com/BeomhyunPark/SCENE/issues/1136), 화면 [#1137](https://github.com/BeomhyunPark/SCENE/issues/1137))

### Context

자동 편성(DEC-103)은 조마다 남녀를 고르게, 또래는 섞어 나눈다. 수련회에 따라 남자조·여자조로 나누거나, 조장보다 나이 많은 조원을 피하거나, 한 조의 나이 차를 좁히고 싶을 때가 있고, 운영자는 지금 자동 편성 뒤에 손으로 다시 옮긴다.

### Decision

1. **성비.** "남녀 섞기"(기본, 지금 동작)와 "안 섞기". 안 섞기면 한 조에는 조장과 같은 성별만 넣는다(남자조·여자조). 조장의 성별 답이 없으면 그 조는 성별 제한이 없다.
2. **조장 기준 나이.** 끄기 / "조장보다 어린 사람만"(조장보다 늦게 태어난 사람) / "조장보다 N살 많은 것까지"(N = 0–5, 0은 "조장과 같은 해까지"; 화면 라벨은 "조장보다 어리게"·"N살 위까지"). 예: 조장 97, N=2면 95년생까지 그 조에 들어갈 수 있다. 기준은 조장뿐이고 부조장은 아니다.
3. **조원 나이 폭.** 끄기 / "N살 이내"(0은 "같은 또래만"). 한 조 안에서 가장 많은 사람과 가장 어린 사람의 출생연도 차이가 N 이하다. 조장·부조장·이미 조에 있는 사람도 포함한다. 2와 함께 켤 수 있다.
4. **또래 읽기.** 또래 답을 출생연도로 읽는 규칙은 화면 정렬(`cohort.ts`)과 같다: 네 자리는 그대로, 두 자리는 올해 끝 두 자리보다 크면 19xx, 아니면 20xx(2026년: 97 → 1997, 01 → 2001). 서버는 `Asia/Seoul` 기준 올해로 읽는다.
5. **모르는 값.** 또래를 모르는 사람(응답 없음·숫자가 아님)은 나이 조건(2·3)을 따지지 않고 배정한다. 조장 또래를 모르면 그 조는 2를 따지지 않는다. 나이 폭은 또래를 아는 사람끼리만 잰다.
6. **절대 어기지 않는다.** 옵션은 균형보다 먼저인 조건이다. 맞출 조가 없는 사람은 미배정으로 남기고, 결과 줄에 "조건에 맞는 조가 없어 N명은 미배정으로 남겼어요."를 더한다(응답 `conditionLeft`, 옵션이 하나라도 켜져 있으면 모든 운영자에게). 인원 차이는 1보다 클 수 있다(예: 여자 조장 조가 하나뿐이면 여자가 모두 그 조로).
7. **같은 조 피하기와 함께.** 짝 규칙(DEC-125)은 그대로다. 옵션으로는 갈 조가 있는데 그 조가 모두 짝이 조장·부조장인 조라서 남은 사람은 `conditionLeft`가 아니라 `apartLeft`(권한자 전용)로 센다. 그래서 `conditionLeft`는 짝이 없을 때와 같은 뜻이고 권한 없는 사람에게 짝 때문에 남은 수가 섞이지 않는다.
8. **AI와 코드.** AI에는 지금처럼 임시 번호만 간다. 옵션이 켜지면 사람마다 갈 수 있는 조 번호(`<only>`)와 규칙 낱말(`<rules>`: "남녀 나눔", "나이 폭 N")을 더한다. 나이 폭이 켜지면 또래 코드는 순서를 담는다(`Y0`가 가장 이른 해, 숫자는 해 차이, 연도가 아닌 답은 `Z1`…): 실제 또래 글자는 여전히 가지 않는다. 돌아온 결과에 위반이 있으면 코드가 허용되는 조로 옮기고(`method: AI` 유지), 옮겨도 위반이 남으면 결과를 버리고 코드 분배(`RULE`)를 쓴다. 코드 분배는 갈 수 있는 조가 적은 사람부터, 허용되는 조 가운데 짝 겹침·나이 범위 넓어짐·인원·성별·또래가 적은 조로 넣는다. 인원 보정도 허용되는 조로만 옮긴다.
9. **옵션은 행사에 하나.** 옵션은 `group_auto_options`(행사당 한 줄)에 있고 편성판 응답(`autoOptions`)으로 모든 운영자에게 같은 값이 보인다. 자동 편성을 옵션과 함께 실행할 때 저장한다(창에서 취소하면 저장하지 않음). 사람 정보는 없다.
10. **화면(사용자 지시 2026-12-11).** "자동 편성"(AI 키가 있으면 "AI로 자동 편성") 버튼은 바로 실행하지 않고 "자동 편성" 창을 연다. 순서: ① 성비 [섞기 | 안 섞기] ② 조장 기준 나이 [끄기 | 조장보다 어리게 | N살 위까지] + N 스테퍼(0–5, 0은 "조장과 같은 해까지") ③ 조원 나이 폭 스위치 + "N살 이내" 스테퍼(0–10) ④ 꼭 같은 조 "N쌍" + [관리](창 안에서 목록·빼기·두 사람 골라 더하기를 펼침) ⑤ 같은 조 피하기 "N쌍" + [관리] — `GROUP_SEPARATION_MANAGE`가 있는 사람에게만, 없으면 섹션 자체가 없고 짝 경로를 부르지 않는다 ⑥ "미배정 N명을 조 M개에 나눠요." + [취소] [자동 편성 시작]. 창은 저장된 값으로 열리고, 결과는 창을 닫고 편성판 알림에 문장마다 줄을 바꿔 보인다. 웹은 가운데 창, 휴대폰(600px 미만)은 아래에서 올라오는 시트다(`ConfirmDialog`의 `sheet`). 조장이 빈 조가 있어도 창은 열려 짝을 관리할 수 있고, [자동 편성 시작]만 막히며 요약 줄이 "조마다 조장을 먼저 정해 주세요."가 된다. 같은 조 피하기 관리는 이 창으로 옮겨, 편성판 미배정 목록 머리의 "같은 조 피하기" 버튼(DEC-125 §5)은 없앴다(같은 것을 두 곳에 두지 않음). 권한자의 편성판 경고(DEC-125 §2-2)는 그대로다. 기존 SegmentedControl·Switch·Button·ConfirmDialog와 같은 조 피하기 목록 모양을 쓴다(스테퍼 컴포넌트는 없어서 Button 두 개로 만든다).
11. **꼭 같은 조(사용자 요청 2026-12-11).** 두 사람을 자동 편성에서 반드시 같은 조에 넣는다. 짝이 사람을 공유하면 이어진 묶음 전체가 한 조다.
    - **비밀 아님.** 조 편성 권한(`GROUP_WRITE`)이 있으면 누구나 보고 더하고 뺀다. 짝만 저장한다(`group_togethers`, 사유 없음). 같은 조 피하기(DEC-125)와 표·경로·권한·화면 섹션이 따로라 비밀 짝이 섞여 보이지 않는다.
    - **코드가 먼저 넣는다.** 묶음은 AI에 보내지 않고 코드가 조를 골라 먼저 넣는다(그 뒤 사람들에게는 이미 조에 있는 사람이다). 묶음의 누군가가 이미 조에 있으면 나머지를 그 조로 넣는다(인원 보정보다 우선). 아무도 없으면 옵션을 지키는 조, 그다음 인원이 적은 조.
    - **옵션보다 우선.** 옵션을 지키는 조가 없으면 옵션을 어기고 함께 넣고, 결과에 "조건 예외로 함께 넣은 짝이 N쌍 있어요."(응답 `togetherExceptions`). 나이 범위 계산에서는 이렇게 예외로 들어간 사람을 빼, 다른 사람의 조건이 그 때문에 막히지 않게 한다.
    - **같은 조 피하기가 우선.** 묶음 안 두 사람이 피하기 짝이거나, 갈 수 있는 조가 모두 묶음 누군가의 피하기 짝이 조장·부조장인 조라면 묶음의 미배정 사람은 미배정으로 남긴다. 이 수는 `apartLeft`(권한자 전용)에만 들어가고, 권한 없는 사람에게는 이유 없이 미배정 수에만 보인다.
    - **넣을 조가 없으면.** 묶음이 이미 두 조에 나뉘어 있거나, 미배정 묶음 인원이 한 조 몫(전체 인원 ÷ 조 수, 올림)보다 크면 묶음의 미배정 사람을 모두 남기고 "함께 넣을 조가 없어 꼭 같은 조 N명은 미배정으로 남겼어요."(응답 `togetherLeft`).
    - **손 이동은 막지 않는다.** 편성판의 떨어진 짝 표시는 이번에 만들지 않았다(결정 대기 3). 신청을 취소한 사람의 짝은 지우지 않고 읽기에서만 빠지며, 신청이 되살아나면 다시 보인다. 개인정보 삭제·행사 완전 삭제는 지운다.

### 결정 대기 (추천안으로 만듦)

| # | 질문 | 선택지 | 추천안(지금 만든 것) | 영향 |
|---|---|---|---|---|
| 1 | "안 섞기"에서 성별 답이 없는 사람 | 아무 조나 / 성별 제한 없는 조(조장 성별 모름)에만, 없으면 미배정 | 제한 없는 조에만, 없으면 미배정 | "조장과 같은 성별만"을 어기지 않는다. 운영자가 결과 줄의 수를 보고 손으로 넣는다 |
| 2 | N의 범위 | 화면 조장 기준 0–5·나이 폭 0–10 / 더 넓게 | 조장 기준 0–5(사용자 지시), 나이 폭 0–10. 서버는 0–20·0–30까지 받음 | 넓혀야 하면 화면 상한만 바꾼다 |
| 3 | 편성판의 떨어진 "꼭 같은 조" 표시 | 없음 / 두 사람 줄에 "짝" 표시 | 이번에는 없음(창의 목록에 "같은 조 · N조"·"1조 · 미배정"으로 보임) | 필요하면 같은 조 피하기 경고처럼 더한다 |

### Alternatives

- **옵션을 실행할 때만 받고 저장하지 않기:** 다른 운영자·다음 실행에서 값이 달라진다("같은 정보는 한 곳에서"). 저장한다.
- **조건을 못 맞추면 가장 가까운 조에 넣기:** 사용자 결정으로 어기지 않고 미배정으로 남긴다.
- **AI 결과에 위반이 있으면 바로 코드 분배:** 고칠 수 있는 결과까지 버리게 된다. 옮겨서 고치고, 안 될 때만 버린다. 옵션은 비밀이 아니라 `RULE`로 바뀌어도 드러날 것이 없다.

### Consequences

- 서버: `V58__group_auto_options.sql`, `V59__group_togethers.sql`, `event/group/AutoOptions`, `GroupBoard.autoOptions`, `GroupService.saveAutoOptions`, `event/group/together/`, `event/group/auto/`(`Distribution.Rules`, `AssignModel.Only`·`Request.rules`, `GroupAutoAssign.Result.conditionLeft`·`togetherLeft`·`togetherExceptions`, `GroupAutoAssign.year`). 행사 완전 삭제는 두 표를 지운다. 개인정보 삭제는 `group_togethers`를 지우고 `group_auto_options`는 남긴다(사람 정보 없음). 계약: [api.md "조 자동 편성"](../../backend/docs/api.md#조-자동-편성), [api.md "꼭 같은 조"](../../backend/docs/api.md#꼭-같은-조).
- 화면: `frontend/src/components/GroupAutoOptions.tsx`, `PairManager.tsx`, `frontend/src/api/groupAutoAssign.ts`(결과 문장), `groupTogethers.ts`, `groups.ts`(`autoOptions`). 캡처는 저장소에 넣지 않고 PR에 붙인다.
- DEC-103 §4(모델에 가는 것)·§6(인원 보정)·§7(규칙 분배)에 옵션이 더해졌다. DEC-125 §5의 관리 창 진입점이 편성판 버튼에서 자동 편성 창의 섹션으로 바뀌었다(창 내용·문구·권한은 같음).
- 되돌리기: 코드를 되돌리고 표를 지운다. 옵션은 다른 데이터와 이어지지 않는다.

---

## DEC-127 — 새 행사는 준비 업무를 켠 채 시작하고, 추천 업무에 "행사 며칠 전까지"를 붙여 준비 일정으로 보인다

**Date:** 2026-12-14

**Status:** PROPOSED (사용자 승인 2026-12-14, 상위 [#1184](https://github.com/BeomhyunPark/SCENE/issues/1184), 이 결정은 [#1186](https://github.com/BeomhyunPark/SCENE/issues/1186))

### Context

SCENE은 행사를 처음 맡은 사람도 앱이 이끄는 대로 준비할 수 있어야 한다(사용자 2026-12-14: "똑똑한 사람이 써야 잘 쓰는 앱"이 되면 안 된다). 그런데 DEC-120 §8로 새 행사는 준비 업무까지 꺼진 채 시작해, 업무 추천은 "기능 더하기"를 아는 사람만 볼 수 있었다. 추천 업무에는 마감이 없어 무엇을 먼저, 언제까지 해야 하는지 알 수 없었다. 랜딩은 "D-40 장소 계약, D-30 신청서 열기" 같은 날짜별 안내를 약속하고 있었다.

**누가 언제 쓰는가:** 행사를 처음 맡은 운영자가 행사를 만든 직후 홈의 "추천 준비 일정 보기"를 눌러, 행사 날짜에 맞춰 마감이 붙은 업무 목록을 한 번에 넣는다.

### Decision

1. **새 행사는 `tasks`를 켠 채 만든다.** 준비는 모든 행사의 시작이라 기능이 아니라 뼈대에 가깝다. 다른 여섯 기능은 DEC-120 §8대로 꺼진 채이고, 유형으로 켜지는 것은 여전히 없다(DEC-003). 운영자는 기능 더하기에서 준비 업무를 끌 수 있다. 복제(DEC-115)와 기존 행사는 그대로다.
2. **추천 업무는 공통 뼈대 + 유형별 업무다.** 공통 뼈대: 장소 확정(60일 전, 숙박 행사는 180일 전, 사용자 2026-12-14), 역할 나누기(45), 신청 받기 시작(30), 준비물·모이는 곳 공지(7), 최종 인원 확인(3), 전날 점검(1). 유형별 업무와 숙박 행사의 숙소 확정(90)이 사이에 들어가고, 이른 것부터 보인다. 표는 화면(`ai/taskSuggestions/templates.ts`)에만 있다.
3. **날짜는 단언이 아니라 귀띔이다(사용자 2026-12-14).** 화면이 시작일에서 그 날 수만큼 뺀 날을 "1월 19일쯤"으로만 보이고(이미 지난 날이면 오늘), 그 날을 마감으로 넣는다. 설명 문장은 두지 않는다. 시작일이 없으면 날짜 없이 넣는다. 넣은 뒤에는 보통 업무와 같다(마감을 고칠 수 있다).
4. **업무가 하나도 없으면 추천을 전부 골라 둔다.** "선택한 업무 추가" 한 번으로 준비 일정이 들어간다. 필요 없는 것은 체크를 빼면 된다. 업무가 있는 행사에서 다시 열면 아무것도 골라 두지 않는다.
5. **업무가 없는 동안** 준비 업무 화면은 빈 달력을 숨기고 추천을 먼저 보이며, 홈의 준비 업무 카드에 "추천 준비 일정 보기" 버튼을 둔다.
6. **행사 만들기는 질문 두 단계, 원하면 AI 추천 한 단계다(#1185, 사용자 승인 2026-12-14).** ① "어떤 행사예요?" 유형 카드 8개 중 하나를 누르면 다음으로 간다(유형 필수). ② "언제, 어디서 해요?" 행사명·시작일·종료일(필수)·장소, 지난 행사에서 가져오기(선택). 시작일을 고르면 종료일이 비었거나 더 이르면 같은 날로 따라온다. ②의 끝에서 AI 버튼 "준비 일정 추천받고 만들기"(주 버튼) 또는 글자 버튼 "추천 없이 만들기"(바로 만들고 홈으로)를 고른다. AI를 못 쓰거나 지난 행사에서 가져올 때는 "행사 만들기" 하나다. 만들기 화면에는 §2의 기본 추천을 보이지 않는다(사용자 2026-12-14). ③ AI를 고르면 행사를 먼저 만든 뒤 업무 추천(DEC-100, 같은 엔드포인트·같은 크레딧)을 받아 "준비 일정"으로 모두 골라 둔 채 보이고, "업무 넣기 (N)"가 고른 업무만 넣는다. "건너뛰기"는 업무 없이 홈으로 간다. 추천에 실패하면 행사는 남고 "다시 추천받기"를 보인다. 업무가 없는 행사의 첫 업무 추천 응답은 무료다: 공간 크레딧을 확인하지도 깎지도 않고, 그 뒤 추천부터 크레딧을 쓴다(사용자 2026-12-14). AI를 쓸 수 없거나 지난 행사에서 가져올 때는 AI 버튼이 없다(업무는 복제가 가져온다). 화면에 설명 문장은 두지 않는다(사용자 2026-12-14). 서버 계약은 그대로라 API로는 날짜·유형 없이도 만들 수 있다.
7. **날짜가 없어 막힌 자리에서 바로 날짜를 넣는다(#1188, 사용자 승인 2026-12-14).** 일정표(기간 없음)와 신청서 설정(신청 열기 꺼짐)은 "행사 설정"으로 보내지 않고 그 자리에 시작일·종료일·"날짜 저장"을 둔다. 저장은 행사 PATCH 그대로이고, 저장하면 화면이 새 기간으로 이어진다. EVENT_UPDATE가 없으면 예전처럼 한 줄만 보인다.
8. **지난 회고가 다음 준비 일정 추천에 들어간다(#1202, 사용자 2026-12-14 "알아서 진행").** 업무 추천(DEC-100)은 같은 공간에서 같은 유형으로 가장 최근에 끝난 행사(ENDED·ARCHIVED, 휴지통 제외)의 회고를 앞 2,000자까지 연락처를 가려 함께 보낸다. 모델은 회고에서 아쉬웠던 점을 막는 업무를 먼저 넣는다. 이름은 보내지 않는다(사용자 2026-12-14 "이름은 빼야지"): 그 행사 참가자·공간 멤버 이름(성 뺀 이름도)과 호칭 앞 단어를 `[이름]`으로 바꾼다(`NameMask`). 명단에 없고 호칭도 없는 이름은 못 잡을 수 있다. 화면·DB는 그대로다(복제 출처를 따로 저장하지 않으므로 "같은 유형의 최근 행사"로 고른다). 2026-12-23부터 그 행사명도 함께 보내고, 긴 회고는 "다음에는"과 "아쉬운 점"을 먼저 남긴다(#1359, DEC-100 Follow-up).
9. **행사 개요(목적·대상·예산)를 받아 준비 일정 추천에 쓴다(#1208, 사용자 승인 2026-12-14).** 세 칸 모두 선택이고 비워도 된다. 행사 만들기 ② "언제, 어디서 해요?"의 장소 아래에 "목적 (선택)"·"대상 (선택)"·"예산 (선택)"(만 원 단위)을 두고, 행사 설정 > 행사 정보에서 같은 저장 버튼으로 고친다. 설명 문장은 두지 않는다. 만들 때 하나라도 채우면 행사를 만든 직후 저장하고(실패해도 행사는 남는다) 그 다음 AI 추천을 부른다. 업무 추천은 목적·대상을 연락처를 가려, 예산은 "약 300만 원"처럼 대략 크기로 보내고, 모델은 거기 맞춰 업무를 고른다. 저장은 새 표 `event_overviews`(V62)라 기존 행사·쿼리는 그대로이고, 개요가 없는 행사(2월 수련회 포함)는 전과 같다. 복제는 개요를 가져오지 않는다(새 행사의 목적·예산은 다시 정한다).

### Alternatives

- **행사를 만들 때 서버가 업무를 자동으로 넣기:** 운영자가 모르는 업무가 생기고, 유형으로 서버가 무엇을 만드는 셈이라(DEC-003) 하지 않았다. 한 번 누르기로 넣는다.
- **준비 업무를 계속 꺼 두고 홈에서 켜기를 권하기:** 처음 쓰는 사람이 한 단계를 더 알아야 한다.

### Consequences

- 서버: `OperatorEventCommandService#create`가 `tasks`를 켠다. DB 변경 없음. 기존 행사(2027년 1월 수련회 포함)는 바뀌지 않는다.
- 화면: `templates.ts`(`daysBefore`), `dueDate.ts`, `TaskSuggestionPanel`, `EventTasks`(빈 달력 숨김), `EventHome`(버튼). 계약: [api.md "행사"](../../backend/docs/api.md) `features`.
- 되돌리기: 코드만 되돌리면 된다. 이미 만든 행사의 `tasks`는 기능 더하기에서 끈다.


## DEC-128 — 신청서 자동 질문과 설정 카드 예시의 장소 문구는 행사 유형을 따르고, 수련회·유형 없는 행사는 지금 문구 그대로다

**Date:** 2026-12-15

**Status:** PROPOSED (사용자 승인 2026-12-15 "최대한 꼼꼼하게 할 수 있는 거 다해", 상위 [#1223](https://github.com/BeomhyunPark/SCENE/issues/1223), 이 결정은 [#1224](https://github.com/BeomhyunPark/SCENE/issues/1224))

### Context

SCENE은 시작과 끝이 있는 교회 행사 모두를 위한 앱인데, 신청서 설정 카드(DEC-070)가 만드는 질문은 수련회를 전제했다. 성경학교·비전트립·워크숍을 만들어도 참가자는 "수련회장에 언제 도착하나요?", "수련회장에 어떻게 가세요?", 보기 "수련회장에서 숙박하지 않아요"를 보고, 운영자는 설정 카드의 "참가자에게 이렇게 보여요" 예시와 통근자 숙박 제외 설명에서 같은 문구를 봤다. 문구는 서버 `FormPreset`과 화면 예시·목업에 따로 적혀 있었다. 행사 유형은 #1185(2026-12-14)부터 만들 때 꼭 고르고, 그 전에 만든 행사는 유형이 비어 있을 수 있다. 유형은 만든 뒤 바꿀 수 없다.

**누가 언제 쓰는가:** 성경학교·비전트립 같은 행사의 운영자가 신청서 설정 카드에서 "질문 만들기"를 누를 때, 그리고 그 신청서를 여는 참가자(보호자)가 도착·출발·숙박·이동 질문을 읽을 때.

### Decision

1. **장소 문구는 유형으로 고른다.** `RETREAT`는 "수련회장", `CAMP`는 "캠프장"이다. 나머지 유형(비전트립·아웃리치·단기선교·성경학교·워크숍·기타)은 "행사 장소" 같은 말을 끼우지 않고 장소를 빼고 묻는다: "언제부터 참석하나요?"·"언제까지 참석하나요?"(보기 "…부터"·"…까지"), "언제부터/언제까지 참석할 예정인가요?", "숙박하지 않아요", 부분 참석 메모 설명 "중간에 나갔다가 다시 오거나 숙박하지 않는다면 적어 주세요.", "갈 때 어떻게 가세요?"·"올 때 어떻게 오세요?"(이어지는 "갈 때/올 때 어느 동네에서…"와 같은 말), 집회 차량 설명 "교회에서 출발하는 차량입니다."·"교회로 돌아오는 차량입니다.".
2. **유형이 없는 행사는 수련회 문구 그대로다.** 유형을 꼭 받기 전에 만든 행사는 수련회를 전제로 만든 것이고 2월 수련회도 그중 하나일 수 있어서, 지금 보이는 문구를 바꾸지 않는다.
3. **바뀌는 것은 문구뿐이다.** 질문 키, 보기 id, 조건, 답 유형, 필수 여부, 집계는 유형과 상관없이 같다. 서버가 유형으로 문구를 고르는 것은 권한·검증·전이가 아니므로 DEC-003과 맞는다.
4. **문구 표는 한 벌이다.** 서버는 `PresetWording.java`, 화면은 같은 문자열의 `presetWording.ts`(설정 카드 예시·통근자 설명·목업 서버가 함께 씀)다. 화면 테스트가 두 파일의 문자열을 순서까지 비교해 어긋나면 실패한다.
5. **저장된 질문은 운영자가 다음에 설정을 저장할 때(또는 기간 변경으로 설정이 다시 맞춰질 때) 따라온다.** 운영자가 고친 문구는 DEC-070대로 그대로 둔다. 마이그레이션은 없다.
6. **설정 카드의 기본 묶음은 그대로다.** 새 신청서의 중그룹·셀은 이미 꺼진 채 시작하고, 또래·집회 이름은 바꾸지 않는다.

### Alternatives

- **"행사 장소에 언제 도착하나요?"처럼 중립 장소 낱말 넣기:** 문장이 어색하고 비전트립에서는 장소가 하나가 아니다.
- **유형이 없는 행사도 중립 문구:** 2월 수련회가 유형 없이 만들어졌다면 운영자가 설정을 한 번 저장할 때 참가자 질문이 바뀐다. 유형을 나중에 넣을 길도 없다.
- **저장된 질문을 한꺼번에 다시 쓰기(데이터 변경):** 운영 중인 신청서 문구를 운영자 모르게 바꾼다.

### Consequences

- 서버: `PresetWording`(새), `FormPreset.generate`가 문구를 받고, `OperatorFormService`가 행사 유형으로 고른다. DB·API 모양 변경 없음. 계약: [api.md "신청서 설정"](../../backend/docs/api.md) 문구 항목.
- 화면: `SetupCard`가 `eventType`을 받아 예시·통근자 설명을 바꾸고, 목업 `formPreset.ts`도 같은 표를 쓴다.
- 2월 수련회: 유형이 `RETREAT`이든 비어 있든 문구는 한 글자도 바뀌지 않는다.
- 되돌리기: 코드만 되돌리면 된다. 그 사이 중립 문구로 저장된 질문은 다음 설정 저장 때 수련회 문구로 돌아간다.

## DEC-129 — 신청서에 보호자·아이 정보·해외 질문 묶음을 한 번에 넣고, 넣은 뒤에는 보통 질문과 같다

**Date:** 2026-12-15

**Status:** PROPOSED (사용자 승인 2026-12-15 "최대한 꼼꼼하게 할 수 있는 거 다해", 상위 [#1223](https://github.com/BeomhyunPark/SCENE/issues/1223), 이 결정은 [#1225](https://github.com/BeomhyunPark/SCENE/issues/1225))

### Context

신청서 질문은 수련회 기준이다(DEC-070 자동 질문: 성별·소속·참석·이동). 성경학교·캠프는 아이가 신청하므로 보호자와 학년·알레르기·사진 동의를 받아야 하고, 비전트립·단기선교는 항공권 발권에 여권 영문 이름과 만료일이 필요하다. 지금은 운영자가 "직접 질문 추가"로 질문마다 유형·보기를 하나씩 만들어야 해서, 처음 맡은 사람은 빠뜨리거나 연락처를 전화 형식이 아닌 글자로 받아 연락처 보호(#332)를 놓친다.

**누가 언제 쓰는가:** 성경학교·캠프·비전트립·단기선교 운영자가 신청서 설정의 "받을 정보" 아래 "질문 묶음 추가"를 눌러 묶음 이름 하나를 골라, 그 행사에 늘 필요한 질문 세 개를 한 번에 넣는다.

### Decision

1. **묶음은 세 개이고 표는 화면(`formBuilder/questionBundles.ts`)에만 있다.** 서버·DB는 그대로다. 묶음을 고르면 화면이 기존 질문 추가 API(`POST …/forms/{formId}/fields`)를 질문마다 한 번씩 부른다. 넣은 뒤에는 보통 직접 만든 질문(`CUSTOM`)이라 고치고, 순서를 바꾸고, 지울 수 있다.
   - **보호자:** 보호자 이름(단답형, 필수) · 보호자 관계(드롭다운 부·모·조부모·기타, 필수) · 비상 연락처(단답형 전화 형식, 필수) — DEC-141에서 비상 연락처를 빼고 전화를 "보호자 전화"로 바꿨다
   - **아이 정보:** 학년(드롭다운 미취학·초1~초6·중1~중3, 필수) — DEC-141에서 "나이·학년"(4세~7세·초1~중3)으로 바꿨다 · 알레르기·복용약(서술형, 선택) · 사진 촬영·게시 동의(예/아니요, 필수)
   - **해외:** 여권 영문 이름(단답형, 필수, 자리 표시 "예: HONG GILDONG") · 여권 만료일(날짜, 필수, 범위 없음) · 비상 연락처(보호자와 같은 질문)
2. **유형은 순서만 정한다(DEC-003).** 성경학교·캠프는 보호자·아이 정보가, 비전트립·단기선교는 해외가 위에 오고 구분선 아래에 나머지가 있다. 맞는 유형이 없는 행사(수련회·유형 없는 기존 행사 포함)는 세 묶음을 구분선 없이 보인다. 어느 행사에서나 모든 묶음을 넣을 수 있다.
3. **같은 제목의 질문은 다시 넣지 않는다.** 제목(공백 무시)이 같은 질문이 이미 있으면, 숨긴 질문이라도 건너뛴다. 그래서 보호자와 해외를 둘 다 넣어도 비상 연락처는 하나다. 묶음의 질문이 모두 있으면 메뉴에서 그 묶음이 꺼진다. 중간에 실패하면 넣은 질문은 남고, 다시 고르면 빠진 것만 넣는다.
4. **민감한 답은 앱이 이미 주는 보호를 그대로 받는다.** 새 보호 장치는 만들지 않았다.
   - 비상 연락처는 전화 형식(`format: PHONE`)이라 연락처 권한(`PARTICIPANT_CONTACT_READ`)이 없는 사람에게는 값이 가지 않고, 내보내기에서도 빠진다(#332, #1019).
   - 제목에 보호자·연락처·알레르기·복용약·여권이 들어 있어 시트 AI 채팅(#856)에 값이 나가지 않는다(`PrivateLabels`). 화면 쪽 목록(`sheetChat.ts`)에 서버와 같게 "여권"을 더했다. 학년·사진 동의는 분류 값이라 나간다.
   - 질문별로 조장 등 일부 운영자에게 숨기는 설정은 지금 앱에 없다(전화 형식 질문의 연락처 권한이 유일한 구분이다).
   - 알레르기·복용약을 고칠 때는 기존 민감정보 경고(fieldPrivacy)가 그대로 보인다.
5. **여권번호는 받지 않는다.** 고유식별정보라 법령 근거나 별도 동의 없이 받을 수 없고(fieldPrivacy `UNIQUE_ID`), 유출되면 피해가 크다. 항공권 예약에는 영문 이름·만료일로 충분하고, 번호가 필요하면 여행사·항공사에 본인이 직접 낸다.
6. **사진 동의는 "동의 체크"가 아니라 예/아니요다.** 필수 동의 체크는 동의하지 않으면 신청을 못 하게 되므로(DEC-069), 거절해도 신청할 수 있게 답만 필수로 했다.
7. **화면에는 버튼 이름 "질문 묶음 추가", 묶음 이름, 그 아래 묶음에 든 질문 이름만 둔다.** 이름만으로는 무엇이 들어가는지 알 수 없어 질문 이름을 보여 준다(2026-12-24). 설명 문장은 없다. 메뉴는 기존 `RowMenu`(DS Menu 37:47)이고 구분선 한 줄을 더할 수 있게 했다.

### Alternatives

- **묶음을 서버 프리셋(DEC-070 `presetKey`)으로 만들기:** 마이그레이션과 서버 분기가 필요하고, 넣은 뒤 지울 수 없는 자동 질문이 된다. 운영자가 자유롭게 고치는 편이 맞아 화면에서 보통 질문으로 넣는다.
- **유형에 맞는 묶음을 행사를 만들 때 자동으로 넣기:** 모르는 질문이 생기고 유형으로 내용을 정하는 셈이라(DEC-003) 하지 않았다.
- **비상 연락처를 이름·관계·전화 세 칸으로:** 해외 묶음은 "가장 단순한 것"으로 하라는 요청에 따라 전화 한 칸으로 했다. 누구 연락처인지는 보호자 묶음이 따로 받는다.
- **여권 만료일 최소값을 행사 종료일로:** 갱신 중인 사람이 신청하지 못하게 되므로 범위를 두지 않았다. 운영자가 표에서 만료일을 보고 확인한다.

### Consequences

- 서버·DB·API 변경 없음. 기존 행사(2027년 2월 수련회 포함)는 운영자가 묶음을 고르지 않는 한 그대로다.
- 화면: `formBuilder/questionBundles.ts`, `EventRegistrationSetup`(메뉴·`addBundle`), `RowMenu`(`separated`), `sheetChat.ts`("여권").
- 되돌리기: 코드만 되돌리면 된다. 이미 넣은 질문은 보통 질문으로 남는다.

---

## DEC-130 — 보호자 한 명이 같은 전화번호·같은 카카오로 여러 사람을 신청한다. 한 행사에서 사람은 "전화번호 + 이름"(카카오면 "카카오 + 이름")이다

**Date:** 2026-12-15

**Status:** PROPOSED (사용자 승인 2026-12-15 "최대한 꼼꼼하게 할 수 있는 거 다해", 상위 [#1223](https://github.com/BeomhyunPark/SCENE/issues/1223), 이 결정은 [#1226](https://github.com/BeomhyunPark/SCENE/issues/1226)) — DEC-078 §1·§5, DEC-121 §4를 바꾼다

### Context

DEC-078 §1은 행사 안에서 전화번호 하나를 참가자 한 명으로, DEC-121 §4는 카카오 계정 하나를 참가자 한 명으로 정했다(`participants_phone_key`, `participants_kakao_user`). 수련회처럼 본인이 신청하는 행사에서는 맞지만, 성경학교·캠프는 보호자가 아이 몇 명을 자기 전화와 자기 카카오로 신청한다. 지금은 둘째부터 "이미 신청이 있어요"(`409 APPLICATION_ALREADY_EXISTS`)로 막히고, 운영자가 직접 추가해도 같은 전화라 막힌다. DEC-121 §4는 "다른 사람 몫은 운영자가 직접 추가"로 피했지만 직접 추가도 같은 전화를 받지 않았다.

**누가 언제 쓰는가:** 성경학교·캠프 신청 기간에 부모가 카카오톡 단체방 주소를 열어 첫째를 신청한 뒤 완료 화면의 "한 명 더 신청하기"로 둘째를 같은 전화번호로 신청하고, 행사 중에는 카카오로 들어와 한 화면에서 아이들의 체크인 QR·조·숙소·차량을 이름 아래에 모두 본다(2026-12-15 사용자: "누구로 볼까아니라 같이 볼 수 있으면 좋은데 형제자매는..?").

### Decision

1. **한 행사에서 사람은 전화번호 + 이름이다.** 카카오로 신청한 사람은 카카오 계정 + 이름이기도 하다. 같은 전화·같은 카카오에 이름이 다르면 다른 사람이고, 같은 전화(또는 같은 카카오)에 같은 이름이면 같은 사람이다(한 사람이 두 번 신청할 수 없다). 이름 비교는 NFC로 맞추고 공백을 모두 빼고 영문을 소문자로 바꾼 값(`participants.name_key`)이다: "김 하늘"과 "김하늘"은 같은 사람이다.
2. **데이터(V65).** `participants.name_key`를 더하고 기존 행은 같은 규칙으로 채운다. 유일 제약을 `(space_id, event_id, phone_key, name_key)`(`participants_phone_name_key`)와 `(space_id, event_id, kakao_user_id, name_key) WHERE kakao_user_id IS NOT NULL`(`participants_kakao_user_name`)로 바꾸고, 전화·카카오만으로 찾는 색인은 따로 둔다. 기존 행은 전화·카카오가 이미 유일하므로 새 제약을 늘 지킨다. 지우는 데이터는 없다. 이전 코드로 되돌려도 새 열을 비워 둔 채 들어간다(새 열은 NULL 허용).
3. **공개 신청.** DEC-121 §4의 표를 "이 카카오 + 이 이름", "이 전화 + 이 이름"으로 읽는다. 카카오: 같은 카카오·같은 이름의 사람이 있으면 그 사람의 다시 내기(전화도 같아야 한다), 없고 같은 전화·같은 이름의 사람이 있으면 `409`, 둘 다 없으면 새 참가자. 생년월일: 같은 전화·같은 이름의 사람이 있으면 생년월일이 맞을 때만 수정·재신청 복귀(틀리면 `409`, 잠금 횟수에 든다), 없으면 새 참가자다. **DEC-078 §5의 "이름이 달라도 수정으로 처리"는 없어진다**: 같은 전화에 다른 이름이면 새 사람이다. 이름을 고치려면 참가자가 "내 정보 > 고치기"로 고친다.
4. **들어오기(생년월일).** 전화번호와 이름으로 사람 한 명을 고르고 그 사람의 생년월일을 확인한다. 화면은 그대로다(이름 칸이 이미 있다). 실패는 지금처럼 하나의 `401 PARTICIPANT_LOGIN_FAILED`이고 잠금은 전화번호별 그대로다(같은 전화의 아이들이 잠금을 함께 쓴다).
5. **카카오 세션은 가족 전체다.** 카카오로 들어온 세션은 그 행사에서 같은 카카오 계정의 지금 신청한(`SUBMITTED`) 사람 모두(가족)를 함께 본다. 카카오 로그인이 계정을 이미 확인했기 때문이다. 고르는 화면("누구로 볼까요?")과 "다른 사람으로 보기"는 없다. 카카오에서 돌아오면 지금처럼 `/participate/{eventId}`로 가고 세션은 가장 먼저 신청한 사람의 것이다.
   - 서버: 개인 경로(체크인 QR, 내 조·조원 한 명, 숙소, 차량, 내 신청 읽기·고치기·취소, 설문, 알림)는 `?participantId=`로 가족 중 한 사람을 고를 수 있다. 서버가 그 사람이 같은 행사·같은 카카오이고 지금 신청한 사람인지 확인하고, 아니면 `404`다(다른 카카오, 다른 행사, 취소한 사람, 생년월일 세션의 형제). 매개변수가 없으면 세션의 사람이다. `me`·`home`·`updates`·푸시 구독·"한 명 더 신청하기"는 세션의 것이라 매개변수를 읽지 않는다.
   - `home.family`가 가족 목록(이름과 id, 먼저 신청한 순서)이다. 한 명뿐이면 한 줄이고 화면은 전과 똑같다(이름 머리글 없음, 요청도 같음).
   - `updates`의 `checkIn`은 가족 중 가장 새 체크인 기록, `application`은 가족의 revision 합이라 어느 아이가 바뀌어도 화면이 다시 읽는다. 한 명이면 그 사람 값 그대로다.
6. **화면.** 함께 쓰는 것(행사, 지금·다음 일정, 최신 공지, 설문, 알림함)은 한 번, 개인 카드(도착 QR, 내 차량, 내 조, 숙소)는 아이마다 이름 머리글 아래에 둔다(설명 문장 없음). 도착 QR은 이름마다 위아래로 쌓인다. 내 조 탭은 아이마다 "{이름}님의 조", 숙소 화면은 아이마다 내 방(전체 방 배정표는 한 번), 내 정보는 아이마다 신청 내용과 자기 고치기·신청 취소를 둔다. 보호자가 다른 아이를 취소해도 세션은 그대로이고 그 아이만 목록에서 빠진다(세션의 사람을 취소하면 지금처럼 나간다).
   - **생년월일 세션은 한 사람이다.** 이름·전화·생년월일로 들어오면 그 한 사람의 생년월일만 확인했으므로 가족은 자기 자신뿐이고, 형제의 `participantId`는 `404`다. 보호자는 다른 아이를 볼 때 로그아웃하고 그 아이로 들어온다. 생년월일을 정해 주면 카카오 연결이 지워지므로(DEC-121 §8) 생년월일로 열 수 있는 사람은 카카오 가족이 되지 않는다. 전화번호만으로 다른 사람의 이름을 알려 주는 길은 없다.
7. **"한 명 더 신청하기".** 신청 완료 화면과 내 정보(신청을 받는 동안만)에 버튼 하나를 둔다. 설명 문장은 두지 않는다. 카카오 세션이면 서버가 같은 카카오의 신청 확인(`SCENE_KAKAO`, 60분)을 다시 주고(`POST /participant/people/apply`), 화면은 전화번호를 채운 새 신청서를 연다. 생년월일이면 전화번호만 채운 새 신청서(그 사람의 생년월일 칸은 비어 있다)를 연다. 낸 뒤의 세션은 새 사람의 것이다.
8. **운영자.** 직접 추가·신청 고치기는 같은 전화·같은 이름만 "이미 있는 사람"이다(`409`, 직접 추가는 그 신청을 가리킨다). 같은 전화에 다른 이름은 새 사람으로 들어가고, 고치기에서 같은 전화의 다른 사람 이름으로 바꾸면 `409`다. 문구: "같은 이름과 전화번호의 참가자가 있어요."
9. **전화번호로 사람을 찾던 다른 곳.** 도착 체크인 검색(뒤 4자리)은 목록을 돌려주므로 같은 전화의 두 아이가 모두 나오고 따로 체크인된다. 명단·CSV·명찰·조 편성·알림·개인정보 정리는 참가자 id로 다룬다.
10. **푸시.** 휴대폰(endpoint) 구독 행은 지금처럼 세션의 사람에게 붙는다. 보낼 때 받는 사람이 카카오 가족이면 그 카카오의 다른 사람이 켠 휴대폰에도 보낸다(받는 사람이 지금 신청한 사람일 때만). 같은 알림이 아이 둘에게 가도 휴대폰에는 한 번 간다. 지금 푸시로 나가는 종류는 공지·일정 게시·일정 변경뿐이라 모두 함께 쓰는 알림이고, 아이 이름을 붙일 개인 푸시(조·방 배정)는 아직 없다(알림함에만 남는다). 그런 종류를 푸시로 보내게 되면 "김첫째 · 조가 정해졌어요"처럼 이름을 앞에 붙인다.

### Alternatives

- **보호자 계정을 따로 두고 아이를 그 아래에:** 맞는 모양이지만 표·세션·운영자 화면 전부가 바뀐다. 2월 수련회 전에 넣기에는 크다.
- **같은 카카오면 이름과 상관없이 같은 사람(지금):** 성경학교·캠프에서 보호자가 막힌다.
- **생년월일 세션에도 같은 전화의 다른 아이를 보여 주기:** 한 아이의 생년월일만 아는 사람이 같은 전화의 다른 아이 이름과 화면까지 본다. 하지 않았다.
- **"누구로 볼까요?"로 한 명씩 고르기(이 PR의 첫 안):** 형제자매를 같이 보지 못하고 바꿀 때마다 세션을 새로 연다. 사용자 의견(2026-12-15)으로 가족을 함께 보는 쪽으로 바꿨다.
- **아이마다 세션 쿠키를 따로 두기:** 쿠키 하나에 한 세션이라 휴대폰 하나에서 함께 볼 수 없다.
- **가족 전체를 한 응답으로 주는 새 경로:** 카드마다 경로·캐시·갱신 규칙이 이미 있어, 같은 경로에 `participantId`만 더하는 쪽이 작다.

### Consequences

- 서버: V65, `ParticipantSecrets.nameKey`, `ParticipantRepository`(전화·카카오로 여럿, 이름으로 하나), `PublicApplicationService`, `ParticipantSessionService`, `OperatorApplicationEditService`, 새 `ParticipantFamily`(가족, `?participantId=` 확인), `ParticipantSessionCookie.require`(가족 한 사람)·`requireSession`(세션의 사람), `ParticipantHomeService`(`family`·`applyFormId`, 가족 `updates`), `ParticipantPeopleService`·`ParticipantPeopleController`(한 명 더 신청하기), 푸시 받는 사람 찾기(`PushSubscriptionMapper.findForParticipants`). 계약: [api.md "참가자 세션"](../../backend/docs/api.md)의 "가족".
- 화면: `PublicApply`(완료 화면 버튼, 전화번호 채우기), `family.tsx`·`familyContext.ts`(`EachMember`, `useMemberId`), 홈·내 조 탭·숙소 화면·내 정보(아이마다), 개인 읽기 훅(`?participantId=`, 캐시 키 끝에 붙임), 운영자 직접 추가·고치기 문구.
- 2월 수련회: 기존 참가자는 전화·카카오가 하나씩이라 들어오기·신청·운영 화면이 전과 같다. 달라지는 것은 내 정보에 "한 명 더 신청하기"가 신청을 받는 동안 보이는 것, 같은 전화로 다른 이름을 내면 수정이 아니라 새 사람이 되는 것이다.
- 한계: 함께 쓰는 카드(공지·일정·알림함·설문)는 세션의 사람 기준이라, 다른 아이에게만 간 공지(그 아이의 조 대상 등)나 그 아이의 알림함 줄은 보이지 않는다. 설문도 세션의 사람 것만 답한다. 생년월일 세션은 아이마다 따로 들어온다. 잠금은 전화번호별이라 같은 전화의 아이들이 함께 잠긴다. 운영자가 한 번의 고치기로 이름과 전화를 함께 바꾸는데 중간 상태가 같은 전화의 다른 사람과 겹치면 `409`이고 두 번에 나눠 고친다.

## DEC-131 — 행사마다 시간대를 정하고, 행사 날짜·시각은 그 시간대로 계산한다. 기록 시각과 공간 한도는 한국 시간 그대로다

**Date:** 2026-12-15

**Status:** PROPOSED (사용자 승인 2026-12-15 "최대한 꼼꼼하게 할 수 있는 거 다해", 상위 [#1223](https://github.com/BeomhyunPark/SCENE/issues/1223), 이 결정은 [#1227](https://github.com/BeomhyunPark/SCENE/issues/1227))

### Context

SCENE은 모든 시각을 한국 시간(`Asia/Seoul`)으로 계산했다. 비전트립처럼 해외에서 하는 행사는 일정표의 "지금" 줄, 첫날 운영 시작, 신청 마감 같은 "행사 날짜가 언제 바뀌는가"가 현지와 몇 시간씩 어긋났다. 캄보디아(UTC+7)에서는 현지 밤 10시에 이미 다음 날이 되고, 미국에서는 하루가 거의 통째로 밀린다. 운영자가 시차를 머릿속으로 빼서 일정을 넣는 것도 실수가 나기 쉽다.

**누가 언제 쓰는가:** 해외 행사(비전트립 등)를 맡은 운영자가 행사 설정 > 행사 정보에서 "시간대"를 현지로 한 번 고른다. 그 뒤 운영자와 참가자는 일정·신청 기간을 현지 시각 그대로 넣고 본다.

### Decision

1. **`events.time_zone`(V66)을 둔다.** IANA 시간대 id(예: `Asia/Phnom_Penh`)이고 기본값은 `Asia/Seoul`이다. 기존 행사는 기본값으로 채워져 전과 똑같이 동작한다. 서버는 IANA 지역 id만 받는다(`+09:00`, `KST`, `UTC+9`, 모르는 id, 빈 값은 400 `VALIDATION_FAILED`, `field = timeZone`).
2. **행사 시각은 행사 시간대로 계산한다.** 행사 날짜(시작일·종료일과 "오늘"), 일정표 항목 시각과 "지금·다음", 준비 업무의 날짜·시각, 신청 기간(`opensAt`·`closesAt`의 오프셋, 종료일 다음 0시 마감), 식사 칸, 체크인 가능한 날·출발 처리, 다음 할 일, 운영 시작(첫날 자동 시작 포함)·재개·DRAFT 되돌리기, 참가자 세션 만료(종료일+8일), 생년월일이 "오늘 이후"인지, 회고 초안 재료의 날짜, 업무 추천의 오늘, 조 자동 편성의 나이 기준 연도.
3. **기록 시각과 공간 한도는 한국 시간 그대로다.** 신청 제출 시각 표시, 명단 내보내기 파일 이름, 공지·체크인 기록 시각, 초대 메일 만료 표기, 공간 AI 크레딧 월 한도(`AiCredits`, 결제일 0시 기준), AI 일일 호출 한도(`AiDailyCalls`)는 `Asia/Seoul`이다. 행사 하나가 아니라 공간·계정에 속하는 값이기 때문이다.
4. **화면:** 행사 설정 > 행사 정보에 "시간대" 선택(같은 저장 버튼)을 둔다. 기본은 "한국 (서울)"이고, 목록은 한국어 나라 이름 + 짧은 UTC 오프셋("캄보디아 · UTC+7")이다. 행사 만들기 화면은 그대로다(API는 `timeZone`을 선택으로 받는다).
5. **시간대가 서울이 아니면** 운영 일정표·참가자 일정·신청 기간 제목 옆에 작은 "현지 시각" 태그만 보인다. 설명 문장은 두지 않는다. 시간대 이름은 태그의 title로 보인다.
6. **시간대를 바꾸면** 일정·업무의 벽시계 시각(예: 2일차 09:30)은 그대로 두고, 신청 기간의 `opensAt`·`closesAt`은 같은 순간으로 두고 새 오프셋으로 보인다. 신청이 들어온 뒤에도 바꿀 수 있고, 참가자 일정 피드를 새로 알린다. 복제는 시간대를 가져간다.

### Alternatives

- **서울 시간을 유지하고 운영자가 시차를 계산해 넣기:** 지금 상태다. "지금" 줄·첫날 시작·마감이 현지와 어긋나는 문제를 풀지 못한다.
- **일정 항목마다 시간대:** 이동일(인천 출발·현지 도착)을 정확히 적을 수 있지만, 입력이 무거워지고 한 행사 안에서 "오늘"이 둘이 된다. 항목은 현지 벽시계로 적는다.
- **운영자 브라우저 시간대 쓰기:** 운영자가 한국에 있으면 해외 행사가 여전히 서울 기준이 되고, 사람마다 결과가 달라진다.

### Consequences

- DB: V66 `events.time_zone varchar(64) NOT NULL DEFAULT 'Asia/Seoul'`(추가만). 계약: [api.md "행사"](../../backend/docs/api.md) `timeZone`(만들기·상세·수정·복제), 일정표 응답 `timeZone`.
- 서버: `EventZone`, `EventLocation`/`EventRow`/`EventProfile`의 `zone()`, `RegistrationWindow`, `NextSteps`, `CheckInDay`, `DraftReturn`, `ScheduleService`, 참가자 세션 쿼리(`AT TIME ZONE e.time_zone`) 등. `ApplicationExportService`·`AiCredits`·`AiDailyCalls`는 그대로 서울이다.
- 화면: `eventTimeZone.ts`, `LocalTimeTag`, `EventInfoForm`(시간대 선택), `registrationPeriod.ts`, `scheduleNow.ts`와 "오늘"을 쓰는 화면들. 목업도 시간대를 지원한다.
- 2월 수련회(2027-02-25~27)를 포함한 기존 행사는 `Asia/Seoul`이라 계산·화면이 바뀌지 않는다(태그도 보이지 않는다).
- 되돌리기: 코드만 되돌리면 서울로 돌아간다. 컬럼은 남겨도 무해하다.

## DEC-132 — 회비는 행사마다 켜는 기능이고, 운영자는 금액·입금 안내·마감을 정해 사람마다 입금 확인을 누르며, 참가자는 홈에서 내 금액과 상태를 본다

**Date:** 2026-12-15

**Status:** PROPOSED (사용자 승인 2026-12-15 "최대한 꼼꼼하게 할 수 있는 거 다해", 상위 [#1223](https://github.com/BeomhyunPark/SCENE/issues/1223), 이 결정은 [#1228](https://github.com/BeomhyunPark/SCENE/issues/1228))

### Context

수련회·캠프·비전트립처럼 돈을 걷는 행사는 지금 회비를 신청서 완료 안내에 계좌를 적고, 입금 확인은 운영자 각자의 엑셀이나 은행 앱 메모로 한다. 누가 냈는지 한 곳에 없어서 "확인 전" 사람에게 다시 연락하기 어렵고, 참가자는 자기가 냈는지 확인됐는지 알 수 없다. 다음 할 일(DEC-122)의 규칙표에서도 "재정 기능이 없다(`FINANCE_*` 키만 있음)"로 빠져 있었다. 돈은 민감해서 조장처럼 행사를 보는 모든 운영자가 볼 일은 아니다.

**누가 언제 쓰는가:** 회비를 맡은 운영자(보통 행사 OWNER나 회계 담당 MANAGER)가 신청이 들어오기 시작할 때 금액·입금 안내·마감을 한 번 정하고, 은행 앱에서 입금을 볼 때마다 회비 화면에서 그 사람의 "입금 확인"을 누른다. 마감 전에는 "확인 전"만 걸러 연락한다. 참가자는 홈에서 얼마를 어디로 언제까지 보내는지 보고 계좌를 복사한다.

### Decision

1. **회비는 행사 기능 `fees`(표시 이름 "회비")다(DEC-120).** V67이 `event_features`의 키 CHECK에 `fees`를 더한다. **기존 행사에는 `fees` 행을 넣지 않는다**: 2월 수련회를 포함한 모든 기존 행사는 회비가 꺼진 채이고 메뉴·참가자 홈·CSV·변경 기록이 전과 같다. 새 행사도 꺼진 채 시작한다(DEC-127의 `tasks`만 켠다). 끄면 숨기기만 하고 설정·확인 기록은 남는다.
2. **추천(DEC-120 §8)에 회비를 더한다:** 수련회·캠프·비전트립·단기선교·워크숍. 성경학교(보호자가 내는 경우가 많아 사람 단위 확인이 맞지 않는다)·아웃리치·기타는 더하지 않는다. 추천은 기능 더하기 화면의 표시일 뿐 아무것도 켜지 않는다(DEC-003).
3. **권한은 있던 키 `FINANCE_READ`(회비 보기)·`FINANCE_WRITE`(입금 확인)를 쓴다.** OWNER·MANAGER는 기본으로 갖고(DEC-079), STAFF는 기본으로 없으며 OWNER가 사람별로 줄 수 있다(조장은 회비를 보지 않는다). 행사 역할이 없는 공간 OWNER·ADMIN도 `403`이다(돈은 행사 운영자만). 운영자 권한 편집 화면은 회비가 켜진 행사에서만 "회비" 묶음을 보인다. 보기 권한이 없으면 변경 기록에서도 회비 줄이 빠진다.
4. **설정은 행사당 하나:** 금액(원, 정수, 0–1억, 비울 수 있음), 입금 안내(300자, "은행 계좌번호 예금주"처럼 한 줄), 마감(날짜). 금액을 정하기 전에는 참가자 홈에 회비 카드가 없다.
5. **대상은 지금 `SUBMITTED` 신청이 있는 사람이다.** 신청을 취소한 사람은 목록·합계에서 빠지고, 되돌리면 전에 누른 확인이 그대로 돌아온다(확인 행을 지우지 않는다).
6. **사람마다 "입금 확인" 한 번 누르기.** 누르면 확인한 사람·시각이 남고 다시 누르면 취소다. 사람마다 금액(형제 할인·부분 참가 같은 조정)과 메모(100자)를 둘 수 있고, 금액을 비우면 행사 금액으로 돌아간다. 부분 입금·환불·영수증은 다루지 않는다(받은 금액을 따로 적지 않고, 확인한 사람의 금액을 받은 것으로 센다).
7. **화면(운영자 "회비")** 은 위에 설정 한 줄(금액·입금 안내·마감·저장), 그 아래 합계 한 줄 "확인 n/m명 · 받은 금액 · 남은 금액", 전체/확인 전/확인됨 필터와 이름 검색, 사람 목록(이름·기수·금액·메모·확인한 사람과 시각·입금 확인 스위치·수정)이다. 설명 문장은 두지 않는다. 쓰기 권한이 없거나 보관한 행사는 칸·스위치가 잠기고 저장·수정 버튼이 없다.
8. **참가자 홈 "회비" 카드:** 내 금액(조정했으면 내 금액), 입금 안내(계좌번호가 보이면 "계좌 복사"), 마감, 상태 "확인 전"/"입금 확인됨". 메모·다른 사람·확인한 운영자는 보이지 않는다. 확인하면 다음 갱신 확인(20–30초) 안에 바뀐다(`updates.fee`). 알림은 보내지 않는다.
9. **기록:** 입금 확인·취소는 audit(`FEE_CONFIRMED`·`FEE_UNCONFIRMED`)로 남고 변경 기록의 "신청" 묶음에 "입금 확인"·"입금 확인 취소"로 보인다. 설정 변경·사람 금액 변경은 audit만 남긴다(`FEE_SETTINGS_UPDATED`·`FEE_AMOUNT_CHANGED`, 값 없이 바뀐 필드 이름만). 메모 본문은 어디에도 남기지 않는다.
10. **CSV:** 회비가 켜져 있고 내려받는 사람에게 `FINANCE_READ`가 있으면 신청자 CSV 끝에 `회비 확인` 열(`확인` 또는 빈칸)이 붙는다. 꺼져 있으면 열 구성이 전과 같다.
11. **행사 상태:** `ENDED`에도 확인할 수 있다(늦게 들어온 입금). `ARCHIVED`는 읽기만 한다.
12. **복제(DEC-115)는 입금 안내만 가져온다.** 금액·마감·확인은 새 행사에서 다시 정한다. 개인정보 삭제는 사람별 확인 행(메모 포함)을 지우고 설정은 남긴다. 휴지통 영구 삭제는 둘 다 지운다.

### Alternatives

- **data-model v0.1의 Fee(부과)·Payment(금전 흐름, VOID/REFUND) 장부:** 부분 입금·환불까지 맞지만, 교회 행사 운영자가 지금 하는 일은 "이 사람 냈다" 체크다. 장부를 만들면 화면이 은행 앱을 다시 만드는 일이 되고, 2월 전에 검증할 수 없다. 확인 상태 한 행으로 시작하고 장부가 필요해지면 새 표로 더한다(아래 Consequences).
- **신청서의 운영 메모에 "입금" 적기:** 지금 쓰는 방식이고 합계·필터·참가자 상태가 없다.
- **`APPLICATION_MANAGE`로 회비를 열기:** 신청을 다루는 사람이 모두 돈을 보게 된다. 이미 있던 `FINANCE_*` 키가 이 경계다.
- **은행 거래 내역 붙여넣기·자동 대조:** 이번 범위 밖. 이름이 다른 입금자(부모가 보냄)를 맞추는 규칙부터 정해야 한다.

### Consequences

- DB: `V67__event_fees.sql` — `event_features` CHECK 다시 만들기(값 추가만), 새 표 `event_fee_settings`(행사당 한 행)·`event_fee_payments`(행사·참가자당 한 행). 기존 행은 바꾸지 않는다.
- 서버: `event/fee`(`FeeController`·`ParticipantFeeController`·`FeeService`), 참가자 홈 `features.fees`·`updates.fee`, 변경 기록, 신청자 CSV, 복제, 휴지통·개인정보 삭제. 계약: [api.md "회비"](../../backend/docs/api.md).
- 화면: `EventFees`, 참가자 `FeeCard`, 기능 카탈로그·메뉴(지갑 아이콘), 권한 편집의 "회비" 묶음, 목업.
- **2월 수련회 영향:** 회비가 꺼진 채라 메뉴·참가자 화면·CSV가 그대로다. 수련회 추천에 회비가 들어가서 그 행사의 기능 더하기 화면에만 "수련회에 추천해요"에 회비 하나가 꺼진 스위치로 보인다. OWNER가 켜지 않으면 아무것도 바뀌지 않는다.
- 하지 않은 것: 참가 현황 표·운영 시트의 회비 열, 다음 할 일(DEC-122) 규칙, 확인 알림, 부분 입금·환불, 보호자 납부(성경학교), 항공권 같은 개인별 다른 비용 항목(비전트립)의 여러 항목.
- 되돌리기: 기능을 끄면 숨는다. 코드를 되돌려도 두 표와 CHECK 값은 남아도 해가 없다.

## DEC-133 — 떠남 기록에 "데려간 사람"을 자유 글자로 남기고, 화면은 성경학교·캠프에서만 묻는다

**Date:** 2026-12-15

**Status:** PROPOSED (사용자 승인 2026-12-15 "최대한 꼼꼼하게 할 수 있는 거 다해", 상위 [#1223](https://github.com/BeomhyunPark/SCENE/issues/1223), 이 결정은 [#1229](https://github.com/BeomhyunPark/SCENE/issues/1229))

### Context

성경학교·캠프에서는 아이가 혼자 집에 가지 않는다. 보호자가 데리러 오고, 교사는 누구에게 아이를 넘겼는지 나중에 답할 수 있어야 한다. 떠남 기록(DEC-117)은 언제·누가(운영자) 기록했는지만 남겨 "누가 데려갔는지"를 적을 곳이 없었다. 보호자 정보(Child Domain의 Guardian)는 아직 표가 없고, 신청서의 보호자 질문(#1225)도 아직 병합되지 않았다.

**누가 언제 쓰는가:** 성경학교·캠프 귀가 시간에 현장 운영의 떠남 화면을 든 교사가, 아이를 데리러 온 사람을 보고 "엄마"·"할머니 김영희"처럼 적은 뒤 떠남을 기록한다. 나중에 같은 화면의 떠남 줄에서 누가 데려갔는지 본다.

### Decision

1. **떠남 기록에 선택 값 `pickedUpBy`(데려간 사람)를 둔다.** 자유 글자 1–50자, 앞뒤 공백을 지우고 빈 글자는 없음이다. 이름이든 관계든 적힌 그대로 둔다. 직접 기록과 QR 기록이 같다. 저장은 `departures.picked_up_by`·`departure_logs.picked_up_by`(V68, 더하기만, 기존 행은 `null`)다.
2. **서버는 유형을 보지 않는다(DEC-003).** 어느 행사든 값을 받고 돌려준다. **화면은 행사 유형이 성경학교(`BIBLE_SCHOOL`)·캠프(`CAMP`)일 때만 묻는다.** 행사마다 켜는 스위치는 두지 않는다: 아이 귀가는 유형으로 정해지고, 설정을 하나 더 알아야 하는 일을 만들지 않는다. 다른 유형은 지금처럼 한 번 눌러 바로 기록한다. 값이 있는 기록은 어느 유형에서든 보인다.
3. **묻는 자리.** 명단 줄·조별·데스크톱 상세의 "떠남"은 작은 창("○○ 님 떠남")을 열어 "데려간 사람" 칸과 엄마·아빠·할머니·할아버지 칩을 보이고 "떠남 기록"으로 기록한다. 비워도 기록된다. 떠남 QR 스캔은 카메라 위에 같은 칸을 두고, 적어 둔 값을 다음 스캔에 함께 보내며 기록되면 비운다. 설명 문장은 두지 않는다.
4. **보이는 자리.** 기록된 줄은 "떠남 · 엄마 · 12월 15일 14:05 · 운영자"로, 값이 없으면 전처럼 "떠남 12월 15일 14:05 · 운영자"다. 데스크톱 상세에는 "데려간 사람" 줄, QR 결과에는 이름 아래 "데려간 사람 엄마"가 붙는다. 인쇄본·내보내기는 떠남을 싣지 않으므로 그대로다.
5. **고치기·취소.** 같은 사람에게 다시 보내면 `ALREADY_DEPARTED`로 처음 값을 그대로 둔다(덮어쓰지 않는다). 고치려면 떠남을 취소하고 다시 기록한다. 취소해도 현재 행에는 값이 남고(`method`·`departedAt`처럼) 다시 기록하면 새 값으로 바뀐다. 기록(`departure_logs`)은 `DEPARTED` 행에만 값을 둔다(DB CHECK).
6. **개인정보.** 데려간 사람은 개인정보다. 행사 개인정보 삭제(DEC-113)가 `departures`·`departure_logs` 행을 통째로 지우므로 함께 지워진다(`PrivacyCleanupHttpIT`가 그 이름이 어느 표에도 남지 않는지 본다). 삭제 뒤에도 남는 audit detail에는 넣지 않는다. 행사 복제는 떠남을 가져오지 않는다(DEC-115 그대로).

### Alternatives

- **보호자(Guardian) 표와 잇기:** 보호자 등록·인증이 먼저 있어야 하고, 현장에는 등록 안 된 친척이 오기도 한다. 지금은 적힌 그대로 남긴다.
- **신청서의 "보호자 이름" 답을 칩으로 보이기:** 질문(#1225)이 아직 없고, 명단 응답에 답을 싣는 일이 따로 필요하다. 병합된 뒤 후속으로 본다.
- **행사마다 켜는 스위치:** 성경학교·캠프 운영자가 스위치를 찾아야 하고, 수련회 등은 지금 그대로라 얻는 것이 없다.
- **관계 고르기(엄마/아빠/…)만 받기:** "할머니 김영희"처럼 이름까지 적는 경우를 담지 못한다. 칩은 입력을 줄이는 도움으로만 둔다.

### Consequences

- 서버: V68, `DepartureService`(`pickedUpBy` 검사·저장), `Departure`·`RosterDeparture`에 `pickedUpBy`. 계약: [api.md "떠남"](../../backend/docs/api.md#떠남).
- 화면: `FieldPickup`(칸·칩·창), `EventField`(유형 규칙·창), `EventFieldScan`(스캔 칸), `fieldCheckInRecord`(줄 문구). 목업 스토어도 같은 규칙이다.
- 2월 수련회: 유형이 수련회라 화면은 그대로다. 기존 떠남 행은 `null`이라 보이는 것이 바뀌지 않는다.
- 되돌리기: 화면만 되돌리면 묻지 않는다. 컬럼은 비워 두면 된다.



## DEC-135 — 카카오 가족은 도착 QR 하나로 함께 체크인하고, 현장 운영은 여러 명을 골라 한 번에 도착·떠남을 기록한다

**Date:** 2026-12-15

**Status:** PROPOSED (사용자 승인 2026-12-15 "최대한 꼼꼼하게 할 수 있는 거 다해", 상위 [#1223](https://github.com/BeomhyunPark/SCENE/issues/1223), 이 결정은 [#1242](https://github.com/BeomhyunPark/SCENE/issues/1242)) — DEC-071(QR 값), DEC-130 §6(가족의 도착 QR), DEC-133 §3(떠남을 묻는 자리)에 더한다

### Context

성경학교·캠프의 아이들은 대개 휴대폰이 없다. 교사는 현장 운영에서 이름을 한 명씩 눌러 도착(직접 체크인)·떠남을 기록하고, 보호자 한 명이 카카오로 아이 여럿을 신청하면(DEC-130) 홈에 아이마다 도착 QR이 따로 쌓여 접수처가 아이 수만큼 찍어야 한다. 사용자(2026-12-15): "아이들은 현실적으로 QR 찍기가 힘든데?", "그래도 기능은 넣어놓고 쓸지말지 결정하면 되겠다".

**누가 언제 쓰는가:** 성경학교 첫날 아침 보호자가 아이 둘을 데리고 와 휴대폰의 가족 QR 하나를 접수처에 보이면 교사가 한 번 찍어 두 아이를 함께 도착으로 기록하고, 귀가 때 같은 QR로 "엄마"를 적어 함께 떠남을 기록한다. 휴대폰이 없는 반은 반 교사가 현장 운영 조별 명단에서 "선택"으로 반 아이들을 골라 한 번에 도착·떠남을 기록한다.

### Decision

1. **가족 QR.** 카카오 가족(DEC-130 §5, 지금 신청한 사람이 둘 이상)의 홈은 아이마다 쌓던 도착 QR 대신 "도착 QR" 카드 하나를 가족 공통 카드 다음에 둔다. 카드에는 가족 QR 하나와 아이 이름 줄(도착하면 "도착 확인됨 · 시각")이 있고, 이름 줄의 작은 "QR" 버튼이 그 아이의 QR을 펼친다(한 아이만 오거나 늦게 오는 날). 아이마다 둔 차량·조·숙소 카드는 그대로 이름 아래에 있다. 한 사람이면 화면은 전과 같다. 설명 문장은 더하지 않는다.
2. **값과 확인.** 가족 값은 `SCENE-CF1.` + base64url(세션 사람(기준) id 16바이트 ‖ HMAC-SHA256(`checkin-family|1|{eventId}|{기준 id}|{카카오 계정}|0`) 앞 16바이트)이다. 한 사람 값(`SCENE-CI1.`, `checkin|1|…`)과 서명 입력이 달라 서로의 값으로 통하지 않는다. 카카오 계정은 서명에만 들어가고 값에는 없다. 서버는 값을 저장하지 않는다. 찍을 때 기준 사람이 그 행사에 있고 카카오가 연결돼 있으며 서명이 맞아야 하고(아니면 `404`, 한 사람 QR과 같다), **사람은 찍는 그때의 가족**(같은 카카오 계정의 지금 신청한 사람, 먼저 신청한 순서)으로 읽는다. 그래서 값을 보인 뒤 취소한 아이는 기록되지 않고, 카카오 연결이 바뀌거나 지워진 기준의 값은 더 통하지 않으며, 다른 계정의 사람은 어떤 경우에도 기록되지 않는다. 생년월일 세션에는 가족 값이 없다.
3. **여러 명 경로.** `POST …/check-ins/batch`·`POST …/departures/batch`는 가족 QR(또는 한 사람 QR)이나 고른 사람 id 목록(1–200명)을 받는다. 권한·본문·행사 상태·날짜·행사 행 잠금은 한 명 경로와 같고, 사람마다 한 명 경로와 같은 순서로 판정한다. `Idempotency-Key`는 요청 하나에 하나이고 사람마다 그 키에서 만든 키(`B1:` + 키의 SHA-256 + 사람 id)로 이력을 남긴다. 그래서 다시 보내면 사람마다 재전송이고, 이력·audit은 지금처럼 사람마다 한 줄이다. 한 사람이 안 되는 경우(신청 취소, 떠남에서 도착 전)는 그 사람의 결과로 돌려주고 다른 사람은 그대로 기록한다. 한 명 경로는 바뀌지 않는다(가족 값을 받지 않는다).
4. **데스크 스캔.** 스캔 화면은 그대로이고 가족 QR을 읽으면 여러 명 경로로 보낸다. 결과는 "체크인됨 2명"(떠남은 "떠남 기록됨 2명")과 이름마다 한 줄(조·방, "이미 체크인됨"·"신청 취소됨"·"이미 떠남"·"도착 전")이다. 이름을 맞춰 볼 수 있게 가족 결과는 저절로 넘어가지 않고 "다음 스캔"을 기다린다. 성경학교·캠프 떠남 스캔의 "데려간 사람"은 그 가족 모두에게 같이 들어간다.
5. **명단에서 여러 명.** 현장 운영 명단(전체·조별) 위에 작은 "선택" 버튼을 둔다(체크인 권한이 있고 쓸 수 있을 때만). 누르면 줄마다 고르는 칸이 생기고 도착에서는 아직 안 온 사람, 떠남에서는 도착하고 아직 안 떠난 사람만 고를 수 있다. 조별 명단은 펼친 조에 "조 전체", 전체 명단은 "모두"로 보이는 사람을 한 번에 고른다. 아래 줄의 "n명 도착"·"n명 떠남"으로 한 번에 기록하고, 성경학교·캠프 떠남은 "n명 떠남" 창에서 데려간 사람을 한 번 묻는다. 끝나면 "도착 3 · 이미 1 · 신청 취소 1"처럼 요약 한 줄만 보이고 선택을 닫는다.
6. **유형.** 서버는 유형을 보지 않는다(DEC-003). 가족 QR은 가족이 있으면 어느 유형이든 보이고, "선택"도 어느 유형이든 있다. 데려간 사람을 묻는 것만 DEC-133대로 성경학교·캠프다.

### Alternatives

- **가족 값에 아이 id를 모두 넣고 서명:** 값을 보인 뒤 취소하거나 카카오 연결이 바뀐 아이도 값이 살아 있는 동안 기록된다. 찍을 때 가족을 다시 읽는 쪽이 DEC-130 §5와 같은 규칙이고 값도 한 사람 값과 같은 길이다.
- **아이마다 QR만 두기(지금):** 아이 수만큼 찍는다. 아이 QR은 이름 줄의 "QR"로 남겨 둔다.
- **아이 QR을 아예 없애기:** 한 아이만 오는 날 가족 QR이 안 온 아이까지 도착으로 남긴다. 그래서 펼치는 버튼으로 남겼다.
- **스캔한 뒤 아이를 골라 빼기:** 접수처 화면에 고르는 단계가 하나 더 생긴다. 안 온 아이는 그 아이 QR로, 잘못 기록되면 명단에서 취소한다.
- **화면이 한 명 경로를 여러 번 부르기:** 오프라인·확인 안 됨이 사람 수만큼 생기고 일부만 기록된 상태가 남는다. 경로 하나가 한 트랜잭션으로 사람마다 결과를 준다.

### Consequences

- 서버: `CheckInCodes`(가족 값), `FamilyCheckIns`(가족 값 읽기·찍을 때 가족), `ParticipantFamily.submitted`, `CheckInService.checkInBatch`·`DepartureService.departBatch`(한 사람 판정을 같은 코드로), 새 경로 `GET /api/v1/participant/check-in/family`. 마이그레이션 없음(사람별 키는 지금 `idempotency_key` 100자 안이다). 계약: [api.md "여러 명 한 번에"](../../backend/docs/api.md#여러-명-한-번에)·[가족 QR](../../backend/docs/api.md#get-apiv1participantcheck-infamily).
- 화면: `FamilyCheckInCard`(홈), `EventFieldScan`(가족 결과), `EventField`·`FieldRosterRow`·`FieldGroups`(선택), `FieldPickup`(여러 명 창), `useCheckInQueue`(여러 명 요청). 목업 스토어도 같은 규칙이다.
- 2월 수련회: 참가자는 카카오 계정마다 한 사람이라 홈은 그대로다. 현장 운영에는 "선택" 버튼 하나가 더해지고 누르지 않으면 전과 같다. 한 명 경로·한 사람 QR은 그대로다.
- 가족 QR은 도착 QR과 같은 캐시 키 아래에 있어 오프라인 사본(B6)에 함께 남고, 로그아웃·다른 로그인에서 함께 지워진다.
- 한계: 여러 명 기록을 한 번에 취소하는 길은 없다(한 명씩 취소한다). 가족 QR 결과에서 아이 한 명을 빼는 단계는 없다(안 온 아이는 그 아이 QR이나 명단으로 기록한다).

## DEC-134 — 차량 배정판에서 항공편도 만들고 배정한다 (갈 때·올 때 × 차량·항공편 구간)

**Date:** 2026-12-15

**Status:** PROPOSED (사용자 승인 2026-12-15 "최대한 꼼꼼하게 할 수 있는 거 다해", 상위 [#1223](https://github.com/BeomhyunPark/SCENE/issues/1223), 이 결정은 [#1230](https://github.com/BeomhyunPark/SCENE/issues/1230))

### Context

비전트립·단기선교는 버스보다 비행기가 먼저다. 운영자는 누가 어느 편(갈 때 KE689, 올 때 KE690)을 타는지 정하고 참가자에게 편명과 출발·도착 시각을 알려야 하는데, 지금은 차량 배정판(DEC-118)이 "갈 때" 차량 하나만 다뤄 스프레드시트와 단톡방으로 따로 알렸다. 사용자 2026-12-15: "비전트립은 항공권 등등.. 되게 까다로울텐데". 2월 수련회(2027-02-25~27)는 차량 배정판을 그대로 쓰므로 수련회 화면과 값은 바뀌면 안 된다.

**누가 언제 쓰는가:** 비전트립·단기선교 운영자가 항공권을 끊은 뒤(보통 출발 한두 달 전) 차량 배정판에서 갈 때·올 때 항공편을 넣고 사람을 배정해 공개한다. 참가자는 출발 전 홈 카드에서 편명과 출발·도착 공항·시각을 본다.

### Decision

1. **항공편은 차량의 한 종류다.** `rides.kind`(`VEHICLE`·`FLIGHT`, 기본 `VEHICLE`)를 더하고(V69), 기존 행은 모두 `VEHICLE`이다. 항공편의 `name`은 편명, `meetingPoint`는 출발 공항, `departureDay`·`departureTime`은 출발이다. 도착은 새 열 `arrival_point`·`arrival_day`·`arrival_time`(항공편만, 차량은 늘 비어 있고 보내면 거절)이다. 정원은 차량 1–100, 항공편 1–500이다.
2. **구간 = (갈 때·올 때) × (차량·항공편), 참가자는 구간마다 하나에 탄다.** 공항까지 버스, 갈 때 비행기, 올 때 비행기, 공항에서 버스를 한 사람이 모두 탈 수 있다. `ride_assignments` 기본 키에 `kind`를 더했다(기존 행은 `VEHICLE`, 지우거나 고치는 행 없음). 구간 순서는 갈 때·차량 → 갈 때·항공편 → 올 때·항공편 → 올 때·차량이다. 이로써 DEC-118이 남겨 둔 "올 때"(`RETURN`)도 항공편·차량 모두 열린다.
3. **기본 구간은 갈 때·차량이다.** 배정판 조회·배정·순서 요청에서 `leg`·`kind`를 빼면 기본 구간이라 기존 화면·요청은 그대로 같은 결과다. "쓰는 구간"은 차량이 하나 이상 있는 구간이고, 없으면 기본 구간 하나다. 그래서 항공편을 만들지 않는 행사(2월 수련회 포함)의 수·공개 확인·알림은 전과 같다.
4. **대상과 수.** 차량 구간의 대상은 DEC-118 그대로 "차량 필요"(`wantsRide`)인 사람이고, 항공편 구간은 활성 참가자 모두다(비행기는 모두 탄다). 배정판 위 숫자·공개 확인의 미배정 수는 쓰는 구간의 합이고, 구간별 수는 `lanes`로 따로 준다.
5. **공개는 한 번에.** 공개본 하나가 모든 구간을 찍는다(구간별 공개 없음). 다시 공개할 때 바뀐 것을 세는 기준도 모든 구간이다.
6. **알림은 사람마다 하나.** 바뀐 구간이 하나면 지금 문구 그대로 낱말만 "차량"/"항공편"으로 바꾸고, 항공편 본문은 `KE689 · ICN → PNH · 3월 2일 (화) 10:30 · 도착 13:20`(도착 날짜는 다른 날일 때만)이다. 둘 이상이면 "차량·항공편이 정해졌어요"/"… 배정이 바뀌었어요" + "홈에서 확인해 주세요"다.
7. **참가자 카드는 하나.** 기존 "내 차량" 카드에 탄 것을 구간 순서로 모두 보인다(같은 정보는 한 곳, 카드를 늘리지 않음). 제목은 내 차량 / 내 항공편 / 내 차량·항공편, 갈 때·올 때가 둘 다 있을 때만 "갈 때"·"올 때"를 붙인다. 항공편은 편명과 출발·도착(공항 · 날짜 시각)이다. API는 `myRides`(구간 순서)를 더하고 `myRide`는 그 첫 항목으로 남긴다.
8. **운영자 화면.** 항공편을 만드는 선택지(종류: 차량/항공편, 방향: 갈 때/올 때)는 유형이 비전트립·단기선교(`VISION_TRIP`·`SHORT_TERM_MISSION`)인 행사의 추가 양식에만 둔다. 다른 유형은 지금 양식 그대로다. 유형은 화면의 기본값만 정하고 서버는 유형으로 막거나 켜지 않는다(DEC-003). 구간이 둘 이상이면 판 위에 "구간" 전환을 둔다. 항공편 카드는 비행기 아이콘, 편명, "ICN 10:30 → PNH 13:20", 좌석 수다. 항공편 구간에는 "이동 수단" 거르기·표시를 두지 않는다(신청서 교통 답은 차량 이야기다). 설명 문장은 두지 않는다.
9. **메뉴 이름은 "차량"으로 둔다.** 메뉴·기능 이름(`rides` = 차량)은 모든 행사가 함께 쓰고 메뉴는 행사 유형을 모르므로, 수련회 메뉴를 바꾸지 않으려고 그대로 둔다. 비전트립·단기선교 행사의 배정판 머리만 "차량·항공편 현황"이다.
10. **시각은 쓴 그대로다.** 출발 시각은 출발 공항, 도착 시각은 도착 공항의 현지 시각을 운영자가 적은 대로 저장·표시하고 서버는 시간대를 바꾸지 않는다. 행사별 시간대는 따로 다루는 PR(#1223의 다른 하위 이슈)에서 더한다. 도착 일차도 출발 일차와 같은 규칙(행사 기간 안)이다.
11. **이름·제한.** 이름은 같은 방향(`leg`) 안에서 종류와 상관없이 겹칠 수 없다(V52 `rides_name_per_leg` 그대로). 100대 제한은 행사 전체다.
12. **표·CSV.** 참가 현황 표의 `ride`는 구간 순서의 `segments`를 더하고 `name`은 이름을 " · "로 잇는다(구간이 하나면 전과 같은 값). CSV `차량` 열도 이은 이름이다. 인쇄본(전날 인쇄본 등 `EventPrint`)에는 차량이 없어 바꿀 것이 없다.

### Alternatives

- **항공편 표를 따로 두기(`flights`, `flight_assignments`):** 공개본·알림·참가자 카드·표·이력을 모두 한 벌 더 만들어야 하고, 참가자에게 같은 "이동" 정보가 두 곳에 생긴다. 차량과 같은 모양이라 열을 더하는 쪽을 골랐다.
- **방향마다 하나만(버스와 비행기 중 하나):** 공항까지 버스 + 비행기가 흔해서 맞지 않다.
- **한 사람이 같은 구간에 여러 편(경유):** 지금은 직항 한 편으로 두고, 경유는 메모에 적는다. 필요하면 구간 안 순서를 더하는 방식으로 넓힌다.
- **메뉴 이름을 "이동"으로 바꾸기:** 수련회 운영자가 익숙한 이름이 바뀐다.

### Consequences

- 서버: V69(`rides.kind`·도착 열·정원 규칙, `ride_assignments` 기본 키·외래 키에 `kind`, `ride_assignment_logs.kind`). 모두 더하기이고 기존 값은 기본값으로 채워진다. 계약: [api.md "차량"](../../backend/docs/api.md) "구간".
- 화면: `EventRides`(구간 전환, 추가 양식 선택지, 항공편 카드), `RideCard`(여러 구간), `rideColumn`(segments), 목업 서버 `rideBoardStore`.
- 2월 수련회: 항공편을 만들지 않으면 배정판·참가자 카드·알림·표·CSV가 전과 같다.
- 되돌리기: 코드를 되돌려도 V69 열은 남는다(기본값이라 무해). 항공편을 만든 행사는 항공편을 지우면 된다.

## DEC-136 — 참가자 화면의 조·숙소는 켠 기능만 보고 보인다 (#1304)

- **결정(사용자 2026-12-21):** `ParticipantFeatures`가 행사 유형(`RETREAT`·`CAMP`)으로 조·숙소를 기본으로 보이던 규칙을 없앤다. 조(`groups`)·숙소(`rooms`)는 행사에 저장된 기능이 켜져 있으면 보이고, 꺼져 있으면 게시되어 있어도 숨는다. 아이가 자지 않는 행사는 숙소를 켜지 않으므로 숙소가 보이지 않는다.
- **수련회:** 기능을 켠 수련회는 전과 같이 게시 전에도 조·숙소가 보인다. 기능을 끈 수련회는 숨는다(전에는 `event_features`가 먼저라 이미 그랬다).
- **바뀌는 곳:** 기능을 켠 채 게시 전인 종류 없는 옛 행사(#1004로 기능이 전부 켜진 행사)는 참가자 홈에 빈 조·숙소가 새로 보인다. 서버가 유형으로 나누던 마지막 규칙이 사라진다(DEC-003).
- **되돌리기:** 서버만 바꾼다. DB 변경 없음.

## DEC-193 — 어느 화면에서나 행사 전체에 묻고, AI는 한 창으로 모은다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: "행사 전체에 묻기같은경우는 챗봇처럼 아이콘 띄워놓고 어느화면에 가도 쓸 수 있으면 좋겠네", 시안에서 "하나로 모으기" 선택, "껏다 켰는데 내역 싹 사라져있고 이럼 좀 곤란하잖아". [#1524](https://github.com/BeomhyunPark/SCENE/issues/1524))

**누가 언제 쓰는가:** 운영자가 어느 화면을 보다가 "아직 안 온 사람 누구야?", "아직 안 끝난 할 일 뭐야?", "3호차 몇 명이야?"가 궁금할 때. 전에는 그 답이 있는 화면을 알아야 하고, 두 화면에 걸친 것은 스스로 맞춰 봐야 했다.

### Decision

1. **행사 안 모든 운영자 화면에 아이콘 하나를 둔다.** PC는 오른쪽 아래, 휴대폰은 하단 메뉴 오른쪽 끝이다. 휴대폰에서 본문 위에 띄우면 현장 운영의 체크인 버튼을 가려서 메뉴에 붙였다. 화면을 옮겨도 창과 대화가 그대로다.
2. **AI는 이 창 하나로 모은다.** 홈의 참가자 빠른 수정 칸(DEC-179), 다음 할 일의 "AI에게 물어보기"(DEC-122), 참가 현황 시트의 "AI에게 부탁하기"(#856)를 옮기고 원래 버튼은 뺀다. 글을 쓰는 화면 안의 AI(공지 다듬기, 일정표 만들기 등)는 그 자리에 둔다.
3. **AI는 무엇을 찾을지만 고르고, 찾는 것은 서버가 묻는 사람의 권한으로 한다.** 화면이 쓰는 읽기 서비스를 그대로 불러서 권한과 숫자가 화면과 같다. 볼 수 없는 것은 볼 수 없다고 답한다. 팀 STAFF는 자기 팀의 할 일과 일정, 공지만 묻는다.
4. **이름은 AI로 보내지 않는다**(DEC-163 §4). 명단과 운영진의 이름은 "[사람1]"로 바꾸고, 답에 이름을 붙이는 것은 서버다. 이 창에서 이어지는 시트 부탁(#856)도 전에는 적은 그대로 보냈지만 이제 같이 바꾼다. 신청 답과 인원도 보내지 않는다. 연락처와 건강 답은 묻더라도 답하지 않는다.
5. **답에는 그 화면으로 가는 길을 붙인다.** 사람·할 일 줄을 누르면 그 상세가 열린다. 고치기와 시트에 넣기는 지금처럼 확인을 거쳐야 저장한다.
6. **대화는 서버에 저장한다.** 운영자·행사마다 하나이고 본인에게만 보인다. 창을 닫거나 앱을 껐다 켜도, 로그아웃하거나 다른 기기에서 열어도 이어진다. 최근 100개까지 두고 "새 대화"를 누르면 비운다. DEC-162 §2·§3(그 브라우저에만 저장, 30일)을 이 결정이 바꾼다.
7. **대화는 그 안의 사람과 함께 지워진다.** 참가자를 삭제하면 그 사람이 나온 물음이, 행사의 개인정보를 지우면 그 행사의 대화가, 운영진에서 빠지거나 탈퇴하면 본인의 대화가 지워진다. 권한이 줄면 예전 답도 가린다.
8. **하루 상한은 다른 AI 기능의 5배다**(행사 150번, 공간 500번). 짧은 물음이 이어지기 때문이다. 크레딧은 같은 풀에서 쓴다.

### Consequences

- DB에 표 `event_ask_turns` 하나가 는다(V106).
- 명단에 없는 이름은 적힌 그대로 AI에 간다. 처리방침 2번·5번·9번에 적었다.
- 브라우저에만 있던 예전 시트 AI 대화는 옮기지 않고 지운다.
- 홈에 AI 버튼이 없다. 처음 쓰는 사람은 아이콘으로 찾는다.

### Alternatives considered

- **행사 자료를 AI에 보내고 답을 쓰게 하기:** 이름과 답이 밖으로 나가고, 숫자를 틀리게 셀 수 있어 쓰지 않는다.
- **AI 버튼을 원래 자리에도 남기기:** 같은 일을 하는 입구가 둘이 되어 사용자가 고르지 않았다.
- **대화를 그 기기에만 두기:** DEC-162의 방식이다. 로그아웃하거나 다른 기기로 열면 사라져 사용자가 원하지 않는다.

---

## DEC-192 — 행사 전에 가짜 참가자로 접수를 연습한다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 큰 기능 다섯 개 중 "1, 3, 5 좋네"의 3번, 시안을 본 뒤 "시안대로 만들기". [#1523](https://github.com/BeomhyunPark/SCENE/issues/1523))

**누가 언제 쓰는가:** 접수를 맡은 봉사자 둘이 행사 며칠 전에. 한 명은 휴대폰이나 PC에 참가자 QR을 띄우고, 한 명은 접수 화면으로 찍는다.

### Decision

1. **현장 운영의 "아직 체크인할 수 없어요" 자리에 "접수 연습"을 둔다.** 행사 운영을 시작하기 전이거나 시작일 전일 때만 보인다.
2. **연습은 서버로 보내지 않고 기기에도 저장하지 않는다.** 가짜 참가자와 도착 기록은 열어 둔 화면에만 있다. 그래서 실제 도착 기록·숫자·알림에 섞일 수 없다. 기기마다 따로 연습하고, 다시 열면 처음부터다.
3. **접수 화면은 실제와 같은 부품을 쓴다.** QR 스캔, 이름·전화 끝자리로 찾기, 체크인 취소가 같은 모양과 같은 말로 움직인다. 조와 방은 행사가 그 기능을 켰을 때만 나온다.
4. **가짜 참가자는 여섯 팀이다.** 보통 참가자, 휴대폰이 꺼진 사람, 가족 QR, 취소한 신청, 조가 없는 사람을 만난다.
5. **실제 체크인이 열리면 연습은 닫히고 현장 운영으로 넘어간다.** 행사 날 연습 화면에서 진짜 참가자를 받는 일을 막는다. 연습 중에는 "연습 중" 띠가 늘 보인다.
6. 연습에서 실제 참가자의 QR을 찍으면 "연습용 QR이 아니에요"라고 하고 아무것도 기록하지 않는다. 실제 접수에서 연습 QR을 찍으면 서버가 모르는 값이라 "이 행사의 QR이 아니에요"가 나온다.
7. 귀가 연습은 넣지 않는다. 가장 붐비는 도착만 연습한다(시안 카드에서 귀가까지 넣는 안을 고르지 않음).

### Alternatives

- **날짜 제한을 풀고 서버에 연습 기록을 따로 저장:** 도착 여부는 식수·다음 할 일·참가자 화면이 함께 읽는다. 한 곳이라도 거르지 못하면 실제 숫자가 틀린다.
- **지금처럼 리허설 행사를 따로 만들기:** 봉사자를 초대하고 신청을 넣고 나중에 지워야 한다.

### Consequences

- 서버와 DB 변경은 없다. 화면: `EventFieldPractice.tsx`, `fieldPractice.ts`, 주소 `/events/:eventId/field/practice`.
- 접수대 여러 곳의 숫자가 서로 맞춰지는 것과 인터넷이 끊겼을 때는 연습할 수 없다.

---

## DEC-191 — 작년 기획서로 새 행사를 만든다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 새 기능 후보를 보고 "1, 3, 5 좋네", 시안을 본 뒤 "시안대로 만들기". [#1526](https://github.com/BeomhyunPark/SCENE/issues/1526))

**누가 언제 쓰는가:** 해마다 비슷한 행사를 여는 교회의 담당자가 새 행사를 처음 만들 때. 작년 기획서는 있지만 SCENE에는 지난 행사가 없어 행사 복사(DEC-115)를 쓸 수 없다.

### Decision

1. **"새 행사 만들기" 첫 화면 맨 위에 "기획서로 만들기"를 둔다.** PDF, 사진, 붙여넣은 글을 받는다. 서버에 AI 키가 없으면 보이지 않는다.
2. **이름과 연락처는 기기에서 가리고 보낸다.** PDF는 기기에서 글자와 그 위치를 읽어 이름과 연락처를 검은 칸으로 덮고, 덮은 쪽 그림만 보낸다. 칸에는 `이름1`, `연락처1`이 적혀 있어 AI는 번호로만 옮기고, 원래 이름은 기기에서 다시 넣는다. 붙여넣은 글도 같다. 사진과 스캔한 PDF는 연락처만 자동으로 가리고, 이름은 운영자가 쪽을 열어 직접 가린다.
3. **AI는 적힌 것만 옮긴다.** 행사 정보, 일정, 할 일, 신청서 질문을 읽는다. 없는 일정이나 할 일을 더하지 않는다. 모델의 답은 서버 코드가 저장할 수 있는 모양인지 한 번 더 본다.
4. **지난 날짜는 새로 고른다.** 기획서의 시작일이 지났으면 시작일을 비워 두고, 같은 요일로 맞춘 날짜 하나를 눌러서 고를 수 있게 한다. 할 일 날짜는 행사 며칠 전인지로 다시 계산하고, 행사명의 연도도 따라 바뀐다. 아직 지나지 않은 날짜면 그대로 넣는다.
5. **"행사 만들기"를 눌러야 저장한다.** 왼쪽에서 기획서를 보며 오른쪽에서 뺄 것을 뺀다. 저장은 화면이 이미 쓰는 요청(행사, 행사 개요, 일정표 한꺼번에 넣기, 할 일, 신청서 예시)을 차례로 부른다. 행사를 만든 뒤 하나가 실패하면 행사는 두고 남은 것부터 다시 넣는다.
6. **신청서는 기획서에 신청서 내용이 있을 때만 만든다.** 질문은 쓰던 구글 폼 옮기기(DEC-175)와 같은 규칙으로 앱의 기본 질문에 잇는다. 이름, 연락처, 개인정보 동의는 늘 들어간다.
7. **행사를 만들 수 있는 사람만 쓴다.** 플랜의 행사 수가 찼으면 읽기 전에 알린다.

### Alternatives

- **PDF 파일을 그대로 AI에 보내기:** 이름과 연락처를 가릴 수 없다.
- **PDF의 글자만 뽑아 보내기:** 표로 된 일정과 업무표의 칸이 섞여 어느 날의 일정인지 알기 어렵다.
- **빠진 할 일을 AI가 채우기:** 기획서에 있던 일과 AI가 지어낸 일이 섞인다. 할 일 추천(DEC-100)은 행사를 만든 뒤 따로 쓴다.

### Consequences

- 호칭 없이 한 번만 나오는 이름은 놓칠 수 있다. 보내기 전에 쪽을 열어 더 가릴 수 있다.
- 한 번 읽을 때 AI 크레딧을 쓴다. 넣는 양은 20쪽, 글 30,000자로 막는다. 하루 횟수는 행사가 아직 없어 조직 기준으로만 센다.
- 한글 파일(.hwp)은 PDF로 저장하거나 글을 붙여 넣는다.
- 시각이 적혀 있지 않은 일정은 시각을 넣어야 일정표에 들어간다.
- DB 변경은 없다. 기능별 모델은 `SCENE_AI_MODELS_EVENTPLAN`으로 바꾼다.

---

## DEC-190 — AI가 행사마다 포스터를 새로 디자인하고 명찰부터 현수막까지 잇는다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: "디자인 하기 품이 많이 드니까 그게 상황상 안되는 교회도 있을거잖아 그런교회를 위해서 만들어주는거 … 디자인 필요한 모든곳에 연계 되게끔", 시안을 보고 "GPT 2.5와 함께 만들기". 병합은 "작업 모두 끝나는대로 알아서 커밋 푸시 머지 배포". [#1528](https://github.com/BeomhyunPark/scene/issues/1528))

**누가 언제 쓰는가:** 디자인할 사람이 없는 교회의 운영자가 행사를 알리기 시작할 때 포스터를 만들고, 며칠 전 인쇄물을 준비할 때 명찰·책자·표지를 같은 디자인으로 맞춘다.

### Decision

1. **행사 메뉴에 "디자인"을 둔다.** 원하는 느낌, 주제, 말씀을 적거나 비워 두고 누르면 시안 세 개가 나온다. 고르고, 말로 고치고, "이 디자인으로 바꾸기"를 누르면 끝이다.
2. **미리 만든 것을 고르게 하지 않는다.** 행사마다 장면, 주제, 글자 자리, 색을 AI가 새로 정한다(사용자: "우리가 미리 만들어두는거 고르는건 사용자들에 대한 기만임").
3. **두 AI가 나눠 맡는다.** Claude가 대충 쓴 한 줄을 서로 다른 장면 세 개로 바꾸고, GPT Image 2.5가 글자 없는 그림을 그리고, Claude가 그 그림을 보고 글자를 놓는다. 한 줄만 그림 AI에 그대로 주면 흔한 포스터가 나왔다.
4. **글자는 앱이 얹는다.** 행사 이름·날짜·장소는 앱에 있는 값이라 틀리지 않고(행사 이름에 든 장소는 다시 쓰지 않는다), 날짜를 바꾸면 다음에 그릴 때 따라 바뀐다. 화면이 진짜 글꼴로 재어 넘치면 줄이고, 묻히면 색을 바꾸고, 그래도 안 되면 다시 놓게 한다.
5. **바꾸면 이어진다.** 포스터는 신청 화면·책자·안내 표지가, 카드는 메신저 링크가 그대로 읽는다. 명찰과 큰 화면은 그 화면의 템플릿으로 저장되어 거기서 더 고칠 수 있다. 안내 표지의 색은 이 디자인의 대표색이 된다. 현수막은 파일로 받는다. 운영자가 직접 꾸민 것이 있으면 바꾸기 전에 한 번 묻는다.
6. **OpenAI에는 장면 설명만 보낸다.** 행사 이름, 날짜, 장소, 사람 이름은 보내지 않는다. 참가자 화면에는 AI 이야기를 하지 않는다.
7. **그림 키가 없으면 메뉴가 없다.** 키를 넣고 서버를 다시 시작하면 보인다.
8. **조금 고치는 것은 AI 없이 직접 한다(2026-12-31).** 포스터·명찰·카톡 카드·현수막의 글자를 끌어서 옮기고, 크기·글꼴·색을 바꾸고, 빼거나 다시 넣는다. 크레딧이 들지 않는다(사용자: "조금 수정하고싶은데 또 말하면 돈쓰고 답답함 내가 수정가능해야 좋지"). 제목은 여러 줄이어도 한 덩이로 움직인다. 글꼴과 색은 같은 글이 놓인 모든 곳에서 함께 바뀌고, 자리와 크기는 모양마다 따로다. 날짜·장소 같은 글의 내용은 행사 정보에서만 바꾼다. 재단에 잘릴 가장자리로는 나가지 않는다.
9. **"다운로드"는 사진이 먼저다(2027-01-02).** 사용자: "ai 디자인 만든거 사진 다운이 잘 안되네". 카톡으로 보내거나 주보에 넣을 사진은 바로 나오고, 인쇄소에 보낼 파일은 "인쇄용"을 골라 크기와 파일을 정한다. iPhone과 카톡 안 브라우저에서는 공유 창의 "이미지 저장"으로 사진 앱에 들어간다.
10. **작은 글씨는 문단이 아니라 짧은 줄의 묶음이다(2027-01-02).** 사용자: "저렇게 주저리주저리 글씨는 뭐냐 개못생겼다". 행사 이름은 굵게, 장소와 교회는 가늘고 한 단계 작게 둔다. 한 줄은 글자 크기의 18배까지이고, 길면 사람이 끊어 읽는 데서 세 줄까지 나눈다("… 연합회 주최 / 제42회 겨울 수련회"). 줄이 늘면 묶음째 자리를 잡고, 제목이나 옆 글에 닿으면 함께 줄인다. 자르지 않는다. 장소에 도로명 주소가 있으면 "가평 푸른숲수련원"처럼 지역과 건물 이름만 쓴다. 직접 수정한 글자는 크기와 굵기, 줄을 바꾸지 않는다.
11. **만드는 일은 화면을 나가도 이어진다(2027-01-02).** 다른 메뉴를 보거나 휴대폰 화면이 꺼져 답을 받지 못해도 멈춘 것으로 보지 않는다. 다시 들어오면 만들고 있는 시안, 쓰는 디자인, 이어서 만들던 디자인 순서로 연다.
12. **글자 배치는 잘 만든 포스터에서 배운다(2027-01-02).** 실제 행사 포스터에서 되풀이되는 배치 다섯 가지(제목과 날짜가 위아래로 꽉, 맨 위 나란한 세 칸, 옆으로 세운 이름, 세로 제목 한 기둥, 귀퉁이에 나눈 제목)와 크기 비율을 AI에게 가르친다. 사용자가 보고 "음 괜찮네"라고 했다. 운영자에게 고르게 하지 않는다: 그림을 보고 AI가 고르고 자리는 그림에 맞춰 새로 정한다. 그림도 비우는 자리가 시안 셋마다 다르게 한다. 처음 시험에서 15장면 중 14장면이 위만 비어 제목이 모두 위로 몰렸다. 교회 이름이 행사 이름이나 장소에 들어 있으면 다시 쓰지 않는다. 현수막은 따로 가르친다(사용자: "현수막 디자인 레퍼런스는 좀 보충 해야할거 같은데"): 제목이 높이를 채우고, 행사 이름·날짜·장소는 한 선에 세 층으로 쌓고, 글자 묶음이 그림의 주인공 바로 앞에서 끝난다.
13. **현수막은 끝에서 끝까지 그림이다(2027-01-02).** 사용자: "우리 현수막 디자인은 너무 한쪽에만 디자인이 쏠려있어 현수막은 양옆으로 넓어서 한쪽이 단색만 있고 너무 허전하잖?" 가로 그림을 오른쪽에 두고 나머지를 한 색으로 채우던 것을 그만두고, 현수막만의 장면을 따로 짓고 그 그림을 한 장 더 그린다: 볼거리를 양 끝에 나누거나 주인공을 한가운데에 세우고, 글자는 그 사이의 잔잔한 자리에 크게 앉힌다. 그림값이 한 장 더 든다. 전에 만든 시안의 현수막은 그대로 둔다.
14. **안내 표지는 테두리를 그리고 정보를 가운데에 둔다(2027-01-02).** 사용자: "안내 표지 같은경우에는 디자인이 한쪽 포스터 한쪽 정보가 아니라 테두리를 비슷한 디자인을 하고 가운데 정보가 오는게 좋아", 시안을 보고 "오 그래 이게 맞아". 포스터와 같은 화풍·색·소재로 네 가장자리만 그린 그림을 한 장 더 그리고, 방 이름·명단·화살표는 비어 있는 가운데에 모은다. 명단이나 설명이 없는 표지는 이름이 한가운데에 온다. 글자색은 그림에 맞춰 정해져 있어 고르지 않는다. 그림값이 한 장 더 들지만 가로·현수막·표지 그림을 한꺼번에 그려 기다리는 시간은 늘지 않는다. 직접 올린 포스터와 전에 만든 시안의 표지는 그대로 둔다.
15. **책자 뒤표지는 앞표지의 그림이 이어진 것이다(2027-01-02).** 사용자: "저 디자인 뒤에 무슨 그라데이션인데 그냥 저 그림이 뒤쪽까지 연결되었으면 좋곘는데?" 앞표지를 그대로 둔 채 그 왼쪽을 이어 그린 펼친 표지 그림을 한 장 더 그리고, 왼쪽 절반을 뒤표지로 쓴다. 접히는 선에서는 앱이 앞표지의 색에 맞춘다. 전에 만든 시안이거나 이어 그린 그림이 앞표지와 맞지 않으면 글자 없는 포스터 그림을 거울처럼 이어 붙인다. 이 그림 하나 때문에 디자인 전체가 멈추지 않는다. 그림값이 한 장 더 들지만 다른 그림과 함께 그려 기다리는 시간은 늘지 않는다. 직접 올린 포스터의 뒤표지는 색을 잇던 그대로다.
16. **"열기"는 보고 있는 디자인을 연다(2027-01-02).** 사용자: "이 화면에서 책자 쪽 열기 눌렀는데 이 디자인으로 안되고 무슨 이상한 디자인 나옴", "열기눌렀을 때 명찰쪽 가지긴하는데 백지만 나옴". 아직 쓰지 않는 디자인이면 "이 디자인으로 바꾸고 열까요?"라고 묻고 바꾼 뒤에 열고, 쓰는 중이면 바로 연다. 직접 꾸민 것이 있으면 5번처럼 먼저 묻는다. 안내 표지와 큰 화면은 공개한 장소·방이나 집회 일정이 없어도 예시로 보고 고친다("공개한 장소없는거랑 디자인 고치는거랑 … 뭔상관?"). 큰 화면의 "열기"는 일정표가 아니라 디자인 편집으로 간다. 연 화면의 뒤로 가기는 디자인으로 돌아온다.

### Alternatives

- **Claude가 그림까지 그리기(SVG):** 새 가입이 없고 결과도 좋았지만 한 번에 5분이 넘고 사람과 동물이 약하다.
- **Gemini로 그리기:** 견본을 비교하고 사용자가 고르지 않았다.
- **그림 AI가 글자까지 쓰기:** 한글과 날짜가 틀릴 수 있고, 날짜가 바뀌면 처음부터 다시 그려야 한다.

### Consequences

- 서버: V104 `event_design_drafts`(새 표 하나, 더하기만). 계약: [api.md "AI 디자인"](../../backend/docs/api.md). 밖으로 나가는 연결 `api.openai.com`이 생긴다.
- 개인정보처리방침에 OpenAI를 더한다.
- 디자인 하나를 끝까지 만들면 모델을 열 번쯤 부른다. 크레딧과 하루 상한은 다른 AI 기능과 같다.
- 파일을 받는 버튼은 앱 전체에서 "다운로드"라고 쓴다(2026-12-31 사용자. 전에는 "받기", "내려받기"가 섞여 있었다).
- 현수막과 포스터의 "다운로드"는 인쇄 업체가 받는 규격으로 낸다(크기, 여백, 해상도, CMYK, 글자는 외곽선). 업체마다 다른 값은 겹치는 쪽으로 정했고 근거는 [print-shops.md](print-shops.md)에 있다. 그림을 벡터로 바꾸면 사진 같은 그림이 조각나서, 그림은 화질을 키우고 글자만 벡터로 넣는다. 화질 키우기는 사용자의 기기에서 돌아 크레딧이 들지 않는다.
- Safari(iPhone의 모든 브라우저)에서는 화질 키우기에 그래픽 장치를 쓰지 않는다. 그래픽 장치용 런타임이 조각마다 메모리를 흘려 탭이 꺼진다(WebKit 304810).
- 실제 OpenAI 연결은 2026-12-31 운영에서 사용자가 확인했다(시안 셋에 75초). 그 녹화를 보고 고쳤다: 아직 만들지 않은 명찰·카드·큰 화면·현수막은 빈칸 대신 보이지 않고, 그림에 테두리를 그리지 않는다.

---

## DEC-189 — 선택 특강은 일정 하나 안에 두고, 참가자가 앱에서 고른다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 새 기능 제안에 "7번 좋고", 시안을 보고 "시안대로 만들기", 완성 화면을 보고 "이대로 병합". [#1519](https://github.com/BeomhyunPark/SCENE/issues/1519))

**누가 언제 쓰는가:** 같은 시간에 특강 여럿을 여는 수련회·세미나에서, 운영자는 행사 전에 특강마다 정원을 두고 신청을 받을 때, 참가자는 듣고 싶은 특강을 고르고 당일에 어디로 가는지 볼 때. 전에는 종이나 구글 폼으로 받고, 같은 순간에 누르면 정원을 넘었다.

### Decision

1. **특강은 일정 하나 안에 둔다.** 특강마다 이름·강사·장소·정원만 적는다. 시각은 일정에서만 정한다. 일정 고치기 맨 위 "선택 특강"으로 들어가고, 프로그램 분류이거나 이미 특강이 있는 일정에만 보인다. 새 메뉴는 만들지 않는다.
2. **신청서 질문이 아니다.** 참가 신청을 받는 동안에는 특강이 정해지지 않은 때가 많아, 신청이 끝난 뒤 앱에서 고른다.
3. **"신청 받기" 스위치 하나로 열고 닫는다.** 일정이 시작하면 저절로 닫힌다. 알림은 운영자가 열 때 고르거나 "알림 보내기"를 누를 때만, 아직 고르지 않은 사람에게 간다. 일정표를 공개하기 전에는 아무도 고를 수 없다.
4. **정원은 넘지 않는다.** 마지막 자리를 여럿이 함께 눌러도 먼저 닿은 사람까지만 받는다. 찬 특강은 "마감"이고 대기는 없다. 운영자가 직접 넣을 때도 정원 안에서만 넣는다. 정원을 신청한 수보다 줄여도 빠지는 사람은 없다.
5. **한 사람이 일정마다 하나를 고르고, 닫히기 전까지 바꿀 수 있다.** 고른 특강이 참가자 일정에서 그 일정 자리에 나온다. 아직 고르지 않았을 때만 홈에 카드가 뜬다. 가족은 아이마다 고른다.
6. **행사 정원(DEC-158)과 따로다.** 자리를 기다리는 사람은 고르지 못하고, 참가를 취소하면 특강 자리도 빈다. 그날 오지 않는 부분 참석자에게는 고르라고 하지 않지만, 고르는 것은 막지 않는다.
7. 고른 사람이 있는 특강을 지우면 그 사람들이 다시 골라야 하므로 한 번 묻는다. 그 밖에 고친 것은 저절로 저장하고 바로 보인다. 일정표를 다시 공개하지 않아도 된다.

### Consequences

- 서버: V102 `schedule_choices`·`schedule_choice_picks`(새 표 둘, 더하기만). 계약: [api.md "선택 특강"](../../backend/docs/api.md).
- 참가자 알림 `SCHEDULE_CHOICE`("선택 특강을 골라 주세요")가 생긴다.
- 행사를 복사하면 특강 목록을 가져오되 강사는 비우고 닫힌 채로 둔다. 고른 사람은 가져오지 않는다. 개인정보 정리는 둘 다 지운다.
- 참가자 일정 응답의 문장이 늘어나는 것은 열린 특강을 아직 고르지 않은 사람뿐이다.
- 되돌리기: 코드를 되돌려도 표는 남고 쓰이지 않는다.

---

## DEC-188 — 참가자 질문에 AI가 답변을 쓰고, 등록은 운영자가 한다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 제안 목록에서 "5번 ㅇㅋ", 시안을 본 뒤 결정 카드 "가리고 보내기". [#1518](https://github.com/BeomhyunPark/SCENE/issues/1518))

**누가 언제 쓰는가:** 질문·답변을 맡은 운영자가 "수건 챙겨야 하나요?"처럼 이미 공지나 일정에 있는 것을 물은 질문에 답할 때. 지금은 공지와 일정표를 다시 열어 찾고 옮겨 적는다.

### Decision

1. **답변 칸이 비어 있을 때만 "AI로 답변 쓰기"가 보인다.** AI가 쓴 글은 답변 칸에 들어가고, 운영자가 고쳐서 "답변 등록"을 눌러야 참가자에게 간다. 쓰던 글을 덮지 않는다.
2. **근거는 참가자 모두가 이미 앱에서 볼 수 있는 것뿐이다.** 행사 날짜·장소, 전체 공지, 공개한 일정, 자주 묻는 질문. 답변은 자주 묻는 질문으로 모두에게 올라갈 수 있어서 조장 공지나 골라 보낸 공지는 쓰지 않는다. 초안 아래에 근거를 보이고, 누르면 원문이 펼쳐진다. 근거가 없으면 초안을 내지 않고 "공지와 일정에 없는 내용이에요."만 보인다.
3. **참가자가 직접 쓴 글은 AI에 보내지 않는다는 원칙(DEC-163)에 이 기능만 예외를 둔다.** 운영자가 누른 질문 하나만 보낸다. 질문한 사람은 보내지 않고, 글 속 명단 이름·전화·이메일·긴 번호는 가린다. 건강 낱말(알레르기, 약, 임신 등)이 있으면 버튼을 보이지 않고 서버도 거절한다. 낱말로 거르므로 돌려 쓴 말은 잡지 못한다.
4. **참가자 화면은 바꾸지 않는다**(사용자 2026-12-30). AI에 보내는 정보는 처리방침 9번에 적는다.
5. DB 변경은 없다.
6. **화면에서는 "초안"이라고 하지 않고 "답변"이라고 한다**(사용자 2026-12-30: "AI로 초안 쓰기라니까 뭔가 답변같지가 않네"). 글도 자료를 옮긴 안내문이 아니라 담당자가 직접 건네는 답장처럼 쓴다.
7. **2027년 1월 7일(한국 날짜)부터 저절로 켜진다**(사용자 2026-12-31, 결정 카드 "답변 쓰기만 1월 7일부터"). 참가자가 쓴 글이 처음으로 AI에 가는 기능이라, 처리방침 14번의 약속("불리하게 바뀌는 내용은 시행 7일 전부터")에 맞춰 12월 31일에 먼저 알린다. 그 전에는 버튼을 보이지 않고 서버도 거절한다. 함께 낸 나머지 기능은 그대로 둔다.

### Alternatives considered

- **AI 없이 비슷한 공지·일정만 찾아 주기:** 질문 글이 밖으로 나가지 않지만 답변은 직접 써야 한다. 사용자가 고르지 않음.
- **질문이 오면 자동으로 초안 만들기:** 쓰지 않을 초안에도 크레딧이 들고, 운영자가 누르지 않은 질문까지 나간다.

---

## DEC-187 — 방문·차량·식탁·장소에 붙이는 종이를 한 디자인으로 한꺼번에 찍는다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 새 기능 제안에 "4번 좀 더 디벨롭해서 더 좋게 해보자 명찰 만들기랑 비슷해보여서 좋네", 시안을 보고 "시안대로 모두 만들기". 병합은 "작업 모두 끝나는대로 알아서 커밋 푸시 머지 배포". [#1516](https://github.com/BeomhyunPark/scene/issues/1516))

**누가 언제 쓰는가:** 행사 전날이나 당일 아침, 현장을 준비하는 운영자가 숙소 방문·버스 앞유리·조 식탁·복도에 종이를 붙일 때. 전에는 한글이나 파워포인트로 방마다 한 장씩 만들었다.

### Decision

1. **현장 운영의 인쇄본에 "안내 표지"를 더한다.** 방·차량·조·장소를 고르면 이미 디자인이 채워진 표지가 모두 보이고, 체크한 것만 한꺼번에 인쇄한다.
2. **적힌 것은 다시 입력하지 않는다.** 방·차량·조는 가장 최근 공개본에서, 장소는 공개한 일정표의 전체 공개 항목에서 읽는다. 일정표에 없는 곳(화장실, 주차장)만 직접 더한다. 화살표는 장소마다 고른다.
3. **디자인은 일곱 가지다: 포스터, 명찰과 같게, 해돋이, 밤하늘, 잎사귀, 무지개, 흑백.** 앞의 둘은 그 행사에 포스터(DEC-174)나 명찰이 있을 때 보인다. AI 디자인을 쓰면 포스터는 같은 화풍의 테두리가 되고(DEC-190 §14), 명찰 그림에 주제 글씨가 들어 있어 겹치므로 명찰과 같게는 보이지 않는다. 배경 그림은 사진 파일이 아니라 앱이 그리는 벡터라 색 하나를 바꾸면 하늘·산·잎 색이 같이 바뀌고 크게 찍어도 깨지지 않는다. 디자인과 색은 네 종류가 같이 쓴다.
4. **직접 꾸미기는 명찰 편집기를 그대로 쓴다.** 한 번 고치면 그 종류의 모든 표지에 적용된다. 다른 디자인을 골라도 꾸민 것은 남아 다시 고를 수 있다.
5. **방문은 누구나 지나가므로 명단에는 이름과 조 이름만 쓴다.** 또래·성별·전화는 없다. 명단은 끌 수 있고, 아이 행사(신청서에 아이 질문으로 시작하는 종류)는 꺼진 채로 시작한다.
6. **크기는 A4, A5(한 장에 둘), 접어 세우기다.** 접어 세우기는 조 식탁용이고 가운데를 접으면 양쪽에서 읽힌다.
7. 고른 것은 저절로 저장한다. 다른 운영자가 먼저 바꿨으면 최신 내용을 보이고 알린다.

### Alternatives

- **네 종류의 디자인을 따로 고르기:** 같은 것을 네 번 고르게 된다. 다르게 하고 싶으면 그 종류만 직접 꾸미면 된다.
- **배경 그림을 사진으로 싣기:** 색을 바꿀 수 없고 A4로 찍으면 흐려지며 앱이 무거워진다.

### Consequences

- 서버: 인쇄본 응답에 공개한 차량(`rides`)이 더해졌다. 항공편과 카풀은 빠지고 기사 메모는 나가지 않는다. 저장은 행사 디자인(V105)의 `signs`, `sign-room`, `sign-ride`, `sign-group`, `sign-place`이고 새 이관은 없다. 계약: [api.md "안내 표지"](../../backend/docs/api.md).
- 명찰 템플릿에는 명단·화살표·그림 요소를 저장할 수 없다(표지에서만).
- 해돋이·밤하늘·포스터는 종이 전체에 색을 찍어 잉크를 많이 쓴다. 아낄 때는 흑백이나 잎사귀를 고른다.

---

## DEC-186 — 집회장 큰 화면에는 집회 이름과 시간만 띄우고, 디자인은 명찰처럼 바꾼다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 시안을 보고 "그냥 집회 시간만 하면되지 다음 일정이나 이런건 좀 호들갑임", 디자인 범위는 "명찰처럼 모두 바꾸기". 완성 화면을 보고 "ㅇㅋ". [#1512](https://github.com/BeomhyunPark/SCENE/issues/1512))

**누가 언제 쓰는가:** 방송팀이나 준비팀이 집회 전에 노트북을 빔프로젝터에 연결할 때. 참가자는 집회장에서 시작까지 남은 시간을 확인한다. 전에는 따로 구한 카운트다운 영상을 틀거나 말로 알렸다.

### Decision

1. **집회 이름과 시간만 띄운다.** 시작 전에는 남은 시간과 "19:30 시작", 시작한 뒤에는 "19:30–21:30". 지금 순서, 다음 일정, 담당은 넣지 않는다.
2. **시간은 일정표를 따른다.** 새로 적는 것은 없다. 일정 시각을 바꾸면 열어 둔 화면도 30초 안에 바뀐다.
3. **큐시트의 "큰 화면" 버튼으로 새 창에 연다.** 큐시트를 볼 수 있는 사람은 열 수 있다.
4. **디자인은 행사마다 하나이고 명찰 편집기로 바꾼다.** 배경, 글꼴, 색, 글자 크기와 위치를 모두 바꿀 수 있다. 고치는 사람은 일정표를 고칠 수 있는 준비팀이다. 고친 적이 없으면 기본 디자인이 나온다. 기본 배경은 직접 그린 그림이다(`scripts/draw-hall-dawn.py`).
5. **1시간 잠금은 이 화면을 덮지 않는다.** 몇 시간 동안 아무도 누르지 않는 화면이고 개인정보가 없다. 다른 화면의 잠금과 서버의 잠금은 그대로다. 잠긴 뒤에도 받아 둔 시각으로 계속 센다. 잠긴 상태에서 새로 열면 큐시트에서 다시 로그인한다.

### Consequences

- 서버: V105 `event_designs`(새 표 하나, 더하기만). 행사와 종류마다 디자인 하나를 버전과 함께 저장한다. 안내 표지(DEC-187)도 같은 표를 쓴다. 계약: [api.md "행사 디자인 저장", "집회장 큰 화면"](../../backend/docs/api.md).
- 명찰 편집기는 `profile`로 다른 디자인에도 쓴다. 명찰 화면은 그대로다.

---

## DEC-185 — 공지에 사진을 넣는다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 시안을 보고 "이대로 만들기", 완성된 화면을 보고 "이대로 병합". [#1508](https://github.com/BeomhyunPark/SCENE/issues/1508))

**누가 언제 쓰는가:** 운영자가 집합 장소나 주차 안내처럼 글로 설명하기 어려운 곳을 사진으로 알릴 때. 참가자는 그 공지를 열어 사진을 보고 찾아간다.

### Decision

1. **공지 하나에 사진 5장까지, 넣은 순서대로 보인다.** 공지 쓰기의 "사진" 칸 한 곳에서 넣고 뺀다.
2. **참가자는 글 아래에서 전체 너비로 이어서 보고, 누르면 크게 본다.** 운영자 상세에서는 작게 보인다. 공지 목록에는 사진 표시가 없다.
3. **사진은 그 공지를 받는 사람에게만 보인다.** 사진 주소를 알아도 공지와 같은 판정(DEC-082·178)을 거친다. 보관한 공지의 사진은 참가자에게 닫힌다.
4. **사진을 바꾸는 것은 공지 내용을 고친 것이다.** "수정됨"이 붙고, 수정 알림을 보낼지는 글과 같이 고른다.
5. **기기에서 줄여 보낸다.** 긴 변 1,568px JPEG로 다시 만들어, 찍은 위치 같은 사진 속 정보는 서버로 가지 않는다.
6. **개인정보를 지울 때 사진도 지운다(DEC-113·153).** 사진에 사람이 찍혀 있을 수 있어서다. 공지 글은 남는다.

### Alternatives

- **사진을 먼저 올리고 공지에 붙이기:** 올리기만 하고 저장하지 않은 사진이 남아 따로 치워야 한다. 공지 저장 요청에 함께 보낸다.
- **본문 사이에 사진 끼우기:** 편집기가 필요하고, 글만 쓰는 대부분의 공지가 복잡해진다.

### Consequences

- 서버: 표 `notice_photos`(V101), 계약은 [api.md "공지 사진"](../../backend/docs/api.md#공지-사진).
- 되돌리기: 옛 서버는 표를 읽지 않으므로 글만 보인다. 행사를 영구 삭제하면 공지와 함께 지워진다. 옛 서버의 개인정보 지우기는 이 표를 모르므로 되돌린 채 오래 두지 않는다.
- 처리방침에 공지 사진의 수집과 지우는 때를 적는다.

---

## DEC-184 — 행사가 끝나면 도착 QR 자리에 참가자가 저장할 "간직할 추억" 이미지가 나온다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 새 기능 제안에 "다 해보자", 시안에서 "흰 테두리" 선택, 이름은 "간직할 한 장 말고 간직할 추억". [#1509](https://github.com/BeomhyunPark/SCENE/issues/1509))

**누가 언제 쓰는가:** 참가자가 행사를 마치고 돌아가는 길에. 전에는 끝난 뒤에도 쓸모없는 도착 QR 칸이 홈에 남아 있었다.

### Decision

1. **행사가 종료되면(`ENDED`·`ARCHIVED`) 도착 QR 카드 대신 나온다.** 마지막 날이 지나도 운영자가 종료하기 전이면 귀가 확인에 쓰는 QR을 그대로 둔다. 체크인 기능을 끈 행사에도 나온다.
2. **이미지에는 행사 이름, 날짜, 장소, 우리 조가 담긴다.** 인화한 사진 같은 흰 테두리 모양이다. 단톡방에 올릴 수 있는 이미지라 사람 이름은 본인 것도 넣지 않는다. 조가 없거나 아직 공개되지 않은 사람의 이미지에는 조가 빠진다.
3. **그림은 행사 포스터(DEC-174)다.** 포스터를 따로 받지 않는다. 없으면 새벽 언덕 그림이다.
4. **이미지는 참가자 휴대폰에서 그린다.** 서버에 저장하지 않는다.
5. 아이폰은 공유 창의 "이미지 저장"으로, 다른 기기는 파일로 받는다. 카카오톡 안의 브라우저는 화면에서 만든 파일을 저장하지 못해서, 공유 창도 열 수 없으면 버튼이 "브라우저로 열어 저장"으로 바뀐다.
6. 아이 여럿을 신청한 보호자는 조를 쓰는 행사면 아이마다 한 장, 아니면 한 장이다. 정원 대기 중이던 사람에게는 나오지 않는다.

### Consequences

- 서버: `GET /participant/home`의 `event.posterId`. DB 변경 없음.
- 화면: `cards/KeepsakeCard`, `keepsakeImage`(그리기), `components/saveFile`(저장).
- 참가자는 행사가 끝나고 7일까지 들어올 수 있으므로(DEC-078) 그 안에 저장해야 한다.

---

## DEC-183 — 행사가 끝나면 결과 보고서를 뽑는다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 새 기능 후보를 보고 "8번뺴고 다 해보자", 시안을 본 뒤 "결재란 없이 만들기". [#1507](https://github.com/BeomhyunPark/SCENE/issues/1507))

**누가 언제 쓰는가:** 행사를 맡은 사람이 행사를 마치고 교회에 결과를 낼 때. 참가 인원, 정산, 설문, 회고가 모두 앱에 있는데도 문서에 다시 옮겨 적었다.

### Decision

1. **종료하거나 보관한 행사의 회고 화면에 "결과 보고서" 버튼을 둔다.** 메뉴는 늘리지 않는다. 회고를 읽을 수 있는 사람이 열 수 있다.
2. **새로 입력하는 것은 없다.** 행사 정보와 개요, 신청·도착 체크인, 정산표, 설문 결과, 회고 글을 그대로 가져온다. 고칠 것은 원래 화면에서 고친다.
3. **참가 인원, 수입·지출, 설문, 평가 가운데 넣을 것을 고른다.** 내용이 없는 부분과 꺼 둔 기능은 처음부터 나오지 않는다. 고른 상태는 저장하지 않는다.
4. **수입·지출은 `FINANCE_READ`가 있는 사람에게만 보인다.** 합계는 정산표와 같은 계산이다.
5. **참가자 이름과 설문에 직접 쓴 글은 넣지 않는다.** 설문은 점수 평균, 예·아니요 비율, 많이 고른 보기 다섯 개까지다.
6. **결재란은 넣지 않는다.** 교회마다 칸이 다르다.
7. **A4로 인쇄하거나 PDF로 저장한다.** 브라우저 인쇄를 쓴다.
8. **개인정보를 삭제한 뒤(DEC-113)에도 뽑을 수 있다.** 신청·참석 수는 삭제할 때 남긴 숫자로 센다. 회비를 받은 행사는 누가 냈는지도 함께 지워지므로 수입과 잔액을 뺀다. 모자란 합계를 내지 않기 위해서다. 성별 인원과 설문도 나오지 않는다.
9. DB 변경은 없다.

### Consequences

- 읽는 것 가운데 하나라도 실패하면 보고서를 그리지 않는다. 한 부분이 빠진 채 제출되지 않게 하기 위해서다.
- 날마다 체크인하는 행사의 참석은 하루라도 도착한 사람 수다. 도착 기록은 한 사람에 하나라서, 뒷날의 도착을 취소하면 그 사람은 빠진다.

---

## DEC-181 — 참가자에게 나눠 줄 책자를 앱에 있는 내용으로 인쇄한다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 새 기능 제안에 "8번뺴고 다 해보자", 시안을 고친 뒤 "시안대로 만들기". [#1497](https://github.com/BeomhyunPark/SCENE/issues/1497))

**누가 언제 쓰는가:** 행사 며칠 전, 인쇄물을 맡은 운영자가 참가자에게 나눠 줄 책자를 만들 때. 전에는 앱에 있는 일정을 한글이나 워드로 다시 옮겼다.

### Decision

1. **현장 운영의 인쇄본에 "책자"를 더한다.** 넣을 것을 고르면 옆에 펼친 모양이 보이고, 고른 것은 저장하지 않는다.
2. **싣는 것은 표지, 일정표, 나눔 질문, 비상 연락이다.** 접어 묶으려면 쪽 수가 4의 배수여야 해서 남는 쪽은 메모가 된다. 일정은 가장 최근 공개본에서 전체 공개인 것만 싣는다.
3. **조와 숙소는 싣지 않는다.** 휴대폰에 나오고 막판에 바뀌는 정보다(사용자: "굳이 숙소정보를 왜넣음 ? 조랑"). 종이로 돌면 체크인 뒤에 보여 주는 규칙(DEC-110)도 지킬 수 없다. 그래서 책자에는 참가자 이름이 없다.
4. **나눔 질문은 조 모임 일정의 설명이다.** 한 줄이 질문 하나다. 따로 적는 칸을 두지 않아 참가자 휴대폰의 일정에도 같은 질문이 보인다.
5. **앞뒤 표지는 한 디자인이다**(사용자: "표지 뒷장도 앞면과 같은 디자인으로"). 앞표지는 주소·QR 창의 포스터(DEC-174)이고 뒤표지는 포스터 왼쪽 가장자리 색을 이어 그린다. AI 디자인이면 앞표지의 그림이 뒤표지까지 이어진다(DEC-190 §15). 포스터가 없으면 한 가지 바탕에 행사 이름·날짜·장소를 쓴다. 비상 연락은 안쪽 마지막 쪽에 둔다.
6. **A4에 접어 묶는 쪽 순서를 앱이 맞춘다.** 인쇄소에 맡길 때는 A5 한 쪽씩 뽑는다.

### Alternatives

- **나눔 질문 칸을 따로 저장하기:** 휴대폰에 보이지 않게 할 수 있지만 DB가 바뀌고, 운영자가 모임 내용을 두 곳에 적게 된다.
- **포스터를 뒤표지에 한 번 더 싣거나 흐리게 넣기:** 제목이 두 번 나오거나 글자 자국이 남는다.

### Consequences

- 화면만 바뀐다(`frontend/src/booklet`). 서버와 DB는 그대로다. 공개한 일정 응답에 이미 있던 `description`·`category`·`koreaTime`을 화면이 읽기 시작한다.
- 일반 프린터는 종이 끝까지 찍지 못해 표지 둘레에 흰 테두리가 조금 남을 수 있다.

---

## DEC-180 — 행사 전에 참석을 다시 확인받고, 답이 없는 사람에게만 다시 알린다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 버튼은 "변경사항 있음 없음이 더낫지 않냐", 화면 시안을 본 뒤 "이대로 만들기". [#1510](https://github.com/BeomhyunPark/SCENE/issues/1510))

**누가 언제 쓰는가:** 행사 일주일 전쯤 운영자가 숙소·차량·식사 인원을 정하기 전에, 신청한 사람에게 신청 내용이 그대로인지 묻는다. 참가자는 휴대폰에서 버튼 하나를 누른다.

### Decision

1. **버튼은 "변경 없음"과 "변경 있음" 두 개다.** 참가자 홈의 행사 카드 바로 아래에 있다. "변경 있음"을 누르면 내 신청이 열리고 "신청 고치기"와 "신청 취소"가 나란히 나온다. 취소는 원래의 신청 취소와 같다.
2. **운영자가 시작한다.** 행사 7일 전부터 "지금 할 일"에 뜨고, 14일 전부터 참가 현황의 "참석 확인" 버튼으로도 시작한다. 마감일은 행사 4일 전이 기본이고 시작일 전날까지 고를 수 있다. 시작하면 앱 알림이 가고, 단톡방에 보낼 문구를 복사할 수 있다.
3. **상태는 넷이다.** 변경 없음, 수정 완료, 수정 전(변경 있음을 누르고 아직 고치지 않음), 답변 대기. 버튼을 누르지 않아도 신청을 고치면 수정 완료다. 전화로 듣고 운영자가 고쳐 준 것은 "변경 있음"을 누른 사람만 수정 완료로 바꾼다.
4. **마감일까지는 신청이 열린다.** 신청 수정을 닫아 둔 행사도 고치기와 취소가 된다. 변경이 있는지 물어 놓고 고칠 수 없으면 안 되기 때문이다. 마감 뒤에는 원래 설정대로 돌아간다.
5. **다시 알리기는 답변 대기인 사람에게만 간다.**
6. **묻지 않는 사람:** 자리를 기다리는 사람(DEC-158)과 확인을 시작한 뒤 새로 신청한 사람. 형제가 한 계정이면(DEC-130) 아이마다 답한다.

### Alternatives

- **"그대로 가요 / 바뀌었어요 / 못 가요" 세 개:** 처음 제안이다. 무엇이 바뀌었는지는 신청서에서 고치면 되므로 사용자가 두 개로 줄였다.
- **답을 신청서 질문으로 저장:** 신청 답과 섞이고 신청 이력에 남는다. 따로 둔다.
- **마감 뒤 답이 없는 사람을 자동으로 취소:** 못 본 사람이 빠진다. 하지 않는다.

### Implementation

- 서버: V99 `event_attendance_checks`·`attendance_check_answers`, 운영자·참가자 `attendance-check`. 계약: [api.md "참석 확인"](../../backend/docs/api.md).
- 화면: 참가 현황 `AttendanceCheckBar`, 참가자 홈 `AttendanceCheckCard`, 내 신청 `MeTab`.
- 되돌리기: 코드를 되돌려도 V99 표는 남는다(비어 있으면 무해).

---

## DEC-179 — 한 줄로 적으면 참석·차량·방을 한 번에 고친다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 제안 목록에 "다해보자", 시안을 본 뒤 "만들어서 1월에 배포". 이름은 "참가자 빠른 수정"으로 골랐다. [#1494](https://github.com/BeomhyunPark/SCENE/issues/1494))

**누가 언제 쓰는가:** 참가 명단을 맡은 운영자가 행사 직전이나 당일에 "하늘이 내일 저녁에 온대" 같은 연락을 받았을 때. 전에는 신청서를 열어 참석을 고치고, 차량 화면에서 내리고, 숙소 화면에서 다시 확인해야 했고 하나를 빠뜨리기 쉬웠다.

### Decision

1. (DEC-193이 바꿈: 칸을 AI에게 묻기 창으로 옮김) **행사 홈 한 곳에 "참가자 빠른 수정" 칸을 둔다.** 참가 현황에는 표를 고치는 AI(#856)가 이미 있어 두지 않는다. 팀 STAFF, 미배정 운영자, 끝난 행사, 신청한 사람이 없는 행사에는 보이지 않는다.
2. **고치는 것은 참석, 차량, 방이다.** 조는 고치지 않는다. 못 온다는 말이면 신청 취소(DEC-084)를 대신 보인다.
3. **바뀔 것을 먼저 보여 주고 확인한 것만 저장한다.** 한 사람씩 "전 → 후"를 보이고 줄마다 뺄 수 있다. 그대로인 것도 회색으로 보인다. 저장은 전부 되거나 하나도 안 되고, 바로 되돌릴 수 있다.
4. **AI는 말을 읽기만 하고, 무엇이 따라 바뀌는지는 서버 규칙이 정한다.** 새 참석과 맞지 않게 된 차량과 숙박이 없어진 방을 서버가 찾아 미배정으로 바꾸자고 한다. 정원·성별·숙박 검사는 배정판과 같다(DEC-166·167).
5. **한 가지로 정해지지 않으면 묻는다.** 같은 이름, 때를 말하지 않은 날짜, 갈 때와 올 때를 보기로 묻고 짐작하지 않는다. 보기를 고르는 것은 AI를 다시 부르지 않는다(누구인지 고를 때는 그때 처음 부른다).
6. **명단의 이름은 AI로 보내지 않는다**(DEC-163 §4). 서버가 명단에서 찾아 "[사람1]"로 바꾸고, 명단에 있는 이름이 없으면 부르지 않는다. 차량·방·조 목록과 행사 이름도 보내지 않는다.
7. **공개는 따로 한다.** 공개한 적 있는 배정이 바뀌면 그 화면으로 가는 버튼을 보인다.
8. **이 기능만 끄는 서버 설정을 둔다**(`SCENE_ONELINE_ENABLED=false`). 1월에 실제 문장으로 시험하고 결과가 나쁘면 이 기능만 끈다.
9. DB 변경은 없다.

### Consequences

- 명단에 없는 이름은 적힌 그대로 AI에 간다. 처리방침 9번에 적었다.
- 참석을 날짜와 시각으로 받는 옛 신청서와 부분 참석이 없는 신청서에서는 참석을 고칠 수 없고 차량과 방만 고친다.

### Alternatives considered

- **확인 없이 바로 저장:** 잘못 읽었을 때 명단이 조용히 틀어져서 쓰지 않는다.
- **AI에 명단과 배정판을 보내 바뀔 것까지 정하게 하기:** 이름을 보내지 않는 원칙과 맞지 않고, 정원 같은 규칙은 서버가 더 정확하다.

---

## DEC-178 — 공지를 조·차량·숙소·회비 미납자에게 골라 보내고, 안 읽은 사람에게 다시 알린다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 새 기능 제안에 "다해보자", 시안을 본 뒤 "회비 미납자로 해줘 워딩을", 완성된 화면을 본 뒤 "이대로 병합" 선택. [#1502](https://github.com/BeomhyunPark/SCENE/issues/1502))

**누가 언제 쓰는가:** 운영자가 "3호차 타는 곳이 바뀌었어요"처럼 일부에게만 필요한 소식을 보낼 때, 그리고 보낸 공지를 아직 읽지 않은 사람에게 한 번 더 알릴 때.

### Decision

1. **공개 대상에 조·차량·숙소와 "회비 미납자"를 더한다(DEC-082 확장).** 여러 개를 고르면 그중 하나라도 해당하는 사람이 받는다. 전체·참가자는 이미 모두를 담고 있어 함께 고르지 않는다. 조장·운영진·팀과는 함께 고를 수 있다.
2. **받는 사람은 읽을 때마다 가장 최근 공개본으로 정한다.** 조장 공지와 같은 규칙이다. 새 공개본에서 3호차로 옮겨 온 사람에게는 보이고, 옮겨 간 사람에게는 보이지 않는다. 알림은 발행할 때 해당하는 사람에게만 간다. 공개한 적 없는 조·차량·숙소는 고를 수 없다.
3. **회비 미납자는 회비 화면의 "미납"과 같은 기준이고, 낼 금액이 0원인 사람은 뺀다.** 입금을 확인하면 그 공지는 보이지 않는다. 고르기, 읽음 수, 다시 알리기는 `FINANCE_READ`가 있는 운영자에게만 열린다. 읽음 수의 전체 수가 곧 미납 인원이기 때문이다.
4. **참가자 화면에는 누구에게 보낸 공지인지 쓰지 않는다.**
5. **고르면 받는 참가자 수를 "참가자 N명"으로 보인다.** 두 번 골라진 사람은 한 번만 센다.
6. **발행한 공지에 "안 읽은 N명에게 다시 알리기"를 둔다.** 지금 대상이면서 읽지 않은 사람에게 처음과 같은 알림을 다시 보낸다. 공지의 버전과 수정 시각은 그대로다. 안 읽은 사람의 이름은 보이지 않는다(D6).
7. **가족(DEC-130)은 함께 본다.** 한 카카오 계정의 두 아이 중 하나라도 해당하면 보호자 화면에 보이고, 한 번 읽으면 두 아이 모두 읽은 것으로 남는다.

### Alternatives

- **발행할 때 받는 사람을 고정하기:** 차량을 옮긴 사람에게 옛 차량 공지가 남고 새 차량 공지는 보이지 않는다.
- **사람을 한 명씩 고르기:** 연락은 전화가 빠르고, 고르는 화면이 커진다.

### Consequences

- 서버: `notices.audience`에 `GROUP`·`RIDE`·`ROOM`(`ids`)과 `UNPAID`를 더 담는다. DB 변경은 없다. 계약은 [api.md "공지"](../../backend/docs/api.md#공지).
- 되돌리기: 옛 서버는 모르는 종류를 아무에게도 보이지 않게 처리하므로, 코드를 되돌려도 골라 보낸 공지가 다른 참가자에게 보이지 않는다.
- 카풀 차(DEC-170)는 고르는 목록에 없다.
- 입금을 확인한 사람의 알림함에는 이미 받은 알림이 남는다. 누르면 볼 수 없는 공지라고 나온다. 조장에서 내려온 사람의 조장 공지와 같다.

---

## DEC-177 — 집회 큐시트는 일정 하나 아래에 두고, 집회 중에 함께 넘긴다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 새 기능 제안에 "다해보자", 시안을 보고 "진행 버튼까지 만들기". 병합은 "작업 모두 끝나는대로 알아서 커밋 푸시 머지 배포". [#1498](https://github.com/BeomhyunPark/SCENE/issues/1498))

**누가 언제 쓰는가:** 집회를 맡은 준비팀이 집회 전에 순서와 담당을 정할 때, 집회 중에 방송팀·찬양팀이 휴대폰으로 지금 순서와 다음 순서를 확인할 때. 전에는 종이나 카톡으로 돌리고 앞이 길어지면 뒤 시각을 다시 계산해 알렸다.

### Decision

1. **큐시트는 일정 하나에 하나다.** 일정 고치기 맨 위 "큐시트"로 들어간다. 집회 분류이거나 이미 순서가 있는 일정에만 보인다. 새 메뉴는 만들지 않는다.
2. **칸은 순서·담당·길이·메모다. 시각은 적지 않는다.** 시작 시각은 일정표에서만 정하고, 순서마다의 시각은 길이로 계산한다. 일정의 끝을 넘으면 "5분 초과"를 보인다. 일정표의 끝 시각을 바꾸지는 않는다.
3. **집회 중에는 한 사람이 "다음"을 누르고 모두가 같은 순서를 본다.** 지금 순서와 남은 시간, 다음 순서와 시각이 아래에 나온다. 순서가 실제로 시작한 때부터 뒤 시각을 다시 계산하고, 처음 계획보다 늦으면 "4분 늦음"을 보인다. 잘못 누르면 "이전"으로 되돌린다. 두 사람이 함께 눌러도 한 번만 넘어간다.
4. **고치고 넘기는 사람은 일정표를 고칠 수 있는 준비팀이다.** 일정의 공개 대상에 든 팀은 읽기만 한다. 참가자에게는 보이지 않고 공개·알림과도 상관없다.
5. **다른 집회의 순서를 복사할 수 있다.** 비어 있을 때만 나온다. 행사를 복사하면 순서도 가져오고 담당은 비운다.
6. 고친 것은 저절로 저장한다. 다른 운영자가 먼저 고쳤으면 최신 내용을 보여 주고 알린다.

### Consequences

- 서버: V98 `schedule_cue_sheets`(새 표 하나, 더하기만). 계약: [api.md "큐시트"](../../backend/docs/api.md).
- 집회 중에는 4초, 그 밖에는 30초마다 다시 읽는다. 따로 여는 연결은 없다.
- 1시간 동안 누르지 않으면 잠기는 규칙은 이 화면에도 그대로다.
- 되돌리기: 코드를 되돌려도 표는 남고 쓰이지 않는다.

---

## DEC-176 — 버스 출발 전과 이동 전에 휴대폰으로 인원을 센다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 기능 목록을 보고 "다해보자", 시안을 본 뒤 "시안대로 만들기". 실제 운영 서버와 휴대폰 확인은 남음, [#1496](https://github.com/BeomhyunPark/SCENE/issues/1496))

**누가 언제 쓰는가:** 차량 담당이 버스가 떠나기 직전에, 조장이 장소를 옮기기 직전에 휴대폰으로 명단을 눌러 가며 몇 명이 왔고 누가 안 왔는지 확인한다. 지금은 종이 명단이나 단톡방으로 센다.

### Decision

1. **차량마다 담당을 한 명 정한다.** 운영자가 차량 카드에서 그 차에 탄 사람 중 고른다(`ride_leads`, V97). 바로 저장되고 참가자에게 다시 공개하지 않아도 된다. 다른 차로 옮기면 담당에서 빠진다. 카풀 차에는 담당이 없다.
2. **담당은 그 차에 탄 모두를, 조장과 부조장은 같은 차에 탄 자기 조원을 센다.** 표시는 하나라 담당이 누른 것과 조장이 누른 것이 합쳐진다. 조장과 부조장은 내 조에서 조 전체도 따로 센다. 귀가한 사람은 조 인원에서 빠진다.
3. **DEC-118 §8을 바꾼다.** 참가자에게는 같은 차 사람을 보이지 않았으나, 담당에게는 이름·또래·조 이름을, 조장과 부조장에게는 같은 차에 탄 자기 조원을 보인다. 담당에게는 도착 체크인 전에도 조 이름이 보인다(DEC-110의 예외). 다른 참가자에게는 전처럼 보이지 않고, 주소를 알아도 같은 `404`다.
4. **전화번호는 안 온 사람 것만, 누를 때 한 명씩 준다.** 참가자가 보면 `privacy_logs`에 `CONTACT_VIEW`(`PARTICIPANT_HEADCOUNT`)를 같은 트랜잭션에서 남긴다(DEC-083 §4와 같음). 운영자는 `PARTICIPANT_CONTACT_READ`가 있어야 하고 `APPLICANT_CONTACTS_VIEWED`를 남긴다. 명단에는 번호가 없다.
5. **도착 체크인과 다르다.** 인원 확인은 도착 기록·식수·통계를 바꾸지 않는다. 여러 번 세는 것이라 마지막으로 누른 뒤 6시간이 지나면 저절로 비워지고, "다시 세기"로 바로 비울 수도 있다. 비워지는 것은 누른 사람이 세는 범위뿐이다.
6. **운영자는 차량 카드에서 차마다 "38/40"을 보고 같은 명단을 연다.** 보기는 차량 배정판과 같고, 누르기와 담당 정하기는 `RIDE_WRITE`가 있어야 한다. 종료하거나 보관한 행사에서는 바꿀 수 없다.
7. 공개한 명단으로 센다. 배정판에서 옮겼어도 공개 전이면 참가자가 아는 차 그대로다.
8. 개인정보를 정리하거나 참가자·행사를 지우면 담당과 표시도 함께 지운다.

### Consequences

- 표시는 누르는 즉시 보이고 뒤에서 저장한다. 저장에 실패하면 되돌리고 알린다. 열어 둔 명단은 5초마다 다시 읽는다.
- 인터넷이 끊긴 동안에는 셀 수 없다.

---

## DEC-175 — 쓰던 구글 폼을 신청서로 옮긴다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 새 기능 후보를 보고 "다해보자", 시안을 본 뒤 "이대로 만들기". [#1499](https://github.com/BeomhyunPark/SCENE/issues/1499))

**누가 언제 쓰는가:** 지금까지 구글 폼으로 신청을 받던 교회의 담당자가 SCENE에서 첫 신청서를 만들 때. 이미 만들어 둔 질문과 보기를 하나씩 다시 치지 않는다. 같은 조직의 지난 행사는 행사 복사(DEC-115)를 쓴다.

### Decision

1. **"신청서 예시" 창 맨 위에 "쓰던 구글 폼 옮기기"를 둔다.** 캡처 5장까지나 복사한 글을 넣고 "AI로 질문 만들기"를 누른다. 서버에 AI 키가 없으면 보이지 않는다.
2. **AI는 적힌 것만 옮긴다.** 질문, 설명, 보기, 필수, 기타 칸, 답에 따라 이어지는 질문, 신청서 위의 안내 글을 읽는다. 없는 질문을 더하지 않는다. 모델의 답은 서버 코드가 신청서가 담을 수 있는 모양인지 한 번 더 본다.
3. **앱이 원래 묻는 것은 앱의 질문으로 바꾼다.** 이름, 전화, 또래, 성별, 소속, 참석 일정, 숙박, 이동 방법, 개인정보 동의가 여기에 든다. 그래야 식수·차량·조 편성이 답을 읽는다. 이름과 전화는 쓰던 말("아이 이름")을 그대로 둔다. 답의 모양이 맞지 않거나 이 행사의 신청서에 자리가 없으면 따로 질문으로 남긴다.
4. **확인을 눌러야 저장한다.** 왼쪽에서 질문을 체크로 고르고 오른쪽에서 참가자 화면을 본다. 이름, 전화, 개인정보 동의는 폼에 없었어도 늘 들어간다. 저장은 신청서 예시(#1385)와 같은 길이고, 이미 질문이 있으면 바꿀지 한 번 묻는다. 신청이 들어온 신청서에는 쓸 수 없다.
5. **옮길 수 없는 조건은 풀고 필수에서 뺀다.** 앱의 기본 질문(참석 일정, 성별 등)의 답에 이어지던 질문은 모두에게 보이되 답하지 않아도 된다.
6. **개인정보:** 캡처의 전화번호와 이메일은 일정표 사진과 같이 기기에서 가린 뒤 보낸다(#884). 글의 연락처는 자리표시로 바꾼다. 행사 이름과 참가자 정보는 보내지 않고, 넣은 글과 캡처는 저장하지 않는다.

### Alternatives

- **구글 폼 링크를 넣으면 바로 읽기:** 구글이 남의 폼을 읽도록 정식으로 여는 방법이 없다. 페이지를 긁어 오면 언제든 막힐 수 있어 넣지 않는다.
- **구글 계정을 이어 폼 가져오기:** 계정 권한을 받아야 하고 심사가 필요하다. 신청서 하나를 옮기는 데 과하다.

### Consequences

- 한 번 누를 때 AI 크레딧을 쓴다. 넣는 양은 캡처 5장, 글 10,000자, 질문 60개로 막는다.
- 파일을 올리는 질문은 앱에 없어 옮기지 않는다. 표로 된 질문은 행마다 질문 하나가 된다.
- 세로로 긴 캡처는 글자가 뭉개지지 않게 기기에서 여러 장으로 자른다.
- DB 변경은 없다. 기능별 모델은 `SCENE_AI_MODELS_FORMIMPORT`로 바꾼다.

---

## DEC-174 — 행사 링크를 올리면 그 행사의 카드가 뜨고, 포스터는 주소·QR 창에서 넣는다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 새 기능 제안에 "다해보자", 카톡 카드·신청 첫 화면·주소·QR 창 시안을 보고 "이대로 만들기". [#1495](https://github.com/BeomhyunPark/SCENE/issues/1495))

**누가 언제 쓰는가:** 운영자가 신청 링크를 단톡방에 올릴 때. 전에는 어느 행사든 똑같은 SCENE 카드가 떠서 링크만으로는 무슨 행사인지 알 수 없었다.

### Decision

1. **카드의 제목은 행사 이름, 설명은 날짜와 장소다.** 운영자가 따로 쓰는 문구는 없다. 행사 정보를 고치면 카드도 따라간다.
2. **포스터는 한 장이고, 넣는 곳은 주소·QR 창 하나다.** 링크를 복사하는 자리에서 카드가 어떻게 뜨는지 보면서 넣는다. 행사 정보를 고칠 수 있는 사람(`EVENT_UPDATE`)이 넣고, 다른 운영자에게는 카드 모습이 보인다. 포스터가 없으면 SCENE 기본 사진이다.
3. **카드 사진에는 포스터를 통째로 넣는다.** 카카오톡은 가로로 긴 사진을 쓰고 세로 사진은 가운데를 잘라 쓴다. 그래서 2:1 바탕(포스터를 흐리게 한 것) 가운데에 포스터 전체를 놓은 사진을 운영자 기기에서 함께 만든다.
4. **신청 첫 화면 맨 위에 포스터가 크게 나온다.** 누르면 더 크게 보인다. 질문에 답하는 화면에는 나오지 않아 질문이 바로 시작한다.
5. **사람에게는 전과 같은 앱이 열린다.** 메신저의 링크 읽는 프로그램만 서버가 만든 작은 페이지를 받고, 그 요청이 실패하면 전처럼 SCENE 카드가 뜬다.
6. 신청이 닫힌 뒤에도 카드는 행사 이름을 보인다. 지난 행사를 복사해도 포스터는 옮기지 않는다(지난 날짜가 적혀 있다).

### Consequences

- 서버: V96(`event_posters`), `event/sharecard`. 계약은 [api.md "링크 미리보기와 포스터"](../../backend/docs/api.md). nginx가 User-Agent로 링크 읽는 프로그램을 가린다(`frontend/nginx.conf`). 목록에 없는 메신저에는 전처럼 SCENE 카드가 뜬다.
- 카카오톡은 한 번 읽은 주소의 카드를 한동안 기억한다. 이미 올렸던 주소는 포스터를 넣은 뒤에도 얼마간 옛 카드가 뜰 수 있다.
- 포스터는 행사 영구 삭제 때 지운다. 참가자 정보 삭제 때는 남는다.

---

## DEC-173 — 신청서 질문을 순서도로 보고 끌어서 고친다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: 손그림과 함께 "플로우차트 이런느낌인데", "순서도 안에서 드래그나 이런걸로 수정 가능할까?", 시안을 본 뒤 "끌기까지 한 번에 만들기", "질문이 너무 많을 때 접기 기능도 넣어줘". 화면 캡처를 본 뒤 "ㅇㅇ". [#1490](https://github.com/BeomhyunPark/SCENE/issues/1490))

**누가 언제 쓰는가:** 행사 담당자가 PC에서 신청서를 만들 때. 셀리더와 엘더처럼 답에 따라 받는 질문이 다르면 누가 무엇을 받는지 목록만으로는 보기 어렵다.

### Decision

1. **질문 목록 위에 "목록 | 순서도"를 둔다.** 기본은 목록이다. 좁은 화면(1024px 미만)에는 목록만 있다.
2. **순서도는 저장된 질문 순서와 표시 조건(DEC-068)으로 그린다.** 따로 저장하는 그림이나 섹션은 없다. 공통 질문 칸, 갈라지는 질문, 답마다 한 칸, 다시 공통 질문 칸 순서다. 이어질 질문에서 또 갈라지면 그 안에서 같은 모양으로 그린다.
3. **보기가 5개 이상이면 이어질 질문이 없는 답은 "그 밖의 답" 한 칸으로 모은다.** 신청이 끝나는 보기에는 "여기서 끝"을 붙이고 다음으로 잇는 선을 긋지 않는다.
4. **⊕를 누르면 그 자리에 질문을 더한다.** 편집 칸은 목록에서 쓰는 것과 같고, 열려 있을 때만 오른쪽에 나온다. 참가자 화면 미리보기는 목록에서 본다.
5. **질문을 끌면 순서가 바뀌고, 다른 답의 칸에 놓으면 표시 조건도 그 답으로 바뀐다.** 갈라지는 질문을 옮기면 이어진 질문이 함께 간다.
6. **옮길 수 없는 칸은 끄는 동안 흐려지고 놓아도 바뀌지 않는다.** 기본 질문은 공통 질문 칸 안에서만 움직이고, 동의는 맨 뒤에 고정이다(DEC-148). 신청이 들어온 뒤에는 표시 조건이 잠기므로 같은 칸 안 순서만 바꾼다. 조건은 앞 질문만 가리킨다.
7. **칸마다 접을 수 있다.** 접으면 이름과 질문 수만 남는다. 접은 상태는 저장하지 않는다.
8. 선을 끌어 잇는 기능은 넣지 않는다. 서버와 DB 변경은 없다.

### Consequences

- 다른 답으로 옮기기는 표시 조건 저장과 순서 저장 두 요청이다. 뒤의 요청이 실패하면 앞의 것만 저장된 상태를 화면에 그대로 보여 주고 알린다.
- 터치로는 끌 수 없다. 화면을 미는 동작과 겹치기 때문이며, 목록의 위아래 버튼을 쓴다.

---

## DEC-172 — 다른 조직에 속해 있어도 내 조직을 하나 만들 수 있다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: "근데 조직에 속해있으면 내 조직 못 만들어?", 푸는 제안에 "ㅇㅇ". [#1489](https://github.com/BeomhyunPark/SCENE/issues/1489)) — DEC-097 §1·§6의 "어느 조직에도 속하지 않은 사람만"을 바꾼다

**누가 언제 쓰는가:** 다른 교회의 멤버로 초대받아 돕던 사람이 자기 교회·단체도 SCENE으로 준비하려 할 때. 전에는 내 조직을 먼저 만들고 초대를 받으면 둘 다 가질 수 있는데, 초대를 먼저 받으면 그 조직에서 나가야 만들 수 있었다.

### Decision

1. **막는 기준은 "대표 관리자(`OWNER`)로 있는 조직이 있는가"다.** 다른 조직의 `ADMIN`·`MEMBER`는 하나 만들 수 있다. 이미 `OWNER`인 조직이 있으면 전처럼 `409 CONFLICT`다.
2. **행사 목록에서 남의 조직과 내 조직을 나눠 보인다.** 내가 대표가 아닌 조직의 목록에는 "OO의 행사" 제목과 내 역할(멤버·관리자)을 늘 붙인다(사용자 2026-12-30: "저 행사 자체가 내 조직의 행사같은 느낌이야"). 그 아래 따로 떨어진 "내 조직"에 "새 교회·단체 등록"을 둔다(같은 날: "거기 숨어있으면 만들기 어렵지 않나"). 협력 중인 행사만 있는 사람도 같다. 계정 메뉴의 조직 목록 아래에도 같은 말을 둔다. 만들 수 없는 사람에게는 어디에도 보이지 않는다. 등록 화면은 DEC-097의 것을 그대로 쓴다.
3. **만들면 새 조직으로 바뀐다.** 전에 속한 조직의 역할은 그대로다.
4. DB 변경은 없다.

---

## DEC-171 — 일정 시간이 바뀌면 뒤 일정도 함께 미룰 수 있다

**Date:** 2026-12-30

**Status:** CONFIRMED (사용자 2026-12-30: "점심 전 특강시간이 30분정도 늘어날 것 같아서 전체를 뒤로 미루거나 휴식시간을 줄이고 일부만 뒤로 미루는것 처럼요!". 화면 캡처를 본 뒤 "배포 고". [#1482](https://github.com/BeomhyunPark/SCENE/issues/1482))

**누가 언제 쓰는가:** 운영자가 일정표를 짜다가, 또는 행사 당일에 한 순서가 길어져 그날 뒤 일정을 다시 맞춰야 할 때. 전에는 뒤 일정을 하나씩 열어 고쳤다.

### Decision

1. **일정 고치기에서 시간을 바꾸면 "뒤 일정"이 나온다.** 같은 날 뒤에 일정이 있을 때만 보인다. 새 화면이나 버튼은 만들지 않는다.
2. **고르기 전에는 아무것도 따라 움직이지 않는다.** 기본은 "그대로"다. "30분씩 미루기"는 그날 뒤 일정을 모두 같은 만큼 옮긴다. 시간을 줄이면 "당기기"가 된다.
3. **"휴식 줄이기"는 쉬는 시간과 빈 시간이 늦어진 만큼을 먼저 흡수한다.** 다 흡수한 뒤의 일정은 움직이지 않는다. 휴식은 분류가 자유 시간이거나 제목에 휴식·쉬는 시간·자유 시간이 있는 일정이고, 10분보다 짧게 줄이지 않는다. 다른 일정의 길이는 바꾸지 않는다. 다른 선택과 결과가 같으면 보이지 않는다.
4. **저장하기 전에 바뀔 시각을 보여 주고, 하나씩 뺄 수 있다.** 자정을 넘는 일정은 옮기지 않고 그렇게 표시한다.
5. **한 번에 저장하고 한 번에 공개한다.** 그사이 다른 운영자가 뒤 일정을 고쳤으면 아무것도 저장하지 않는다. 알림도 한 번이다.
6. 다른 날 일정은 건드리지 않는다. DB 변경은 없다.

---

## DEC-170 — 카풀은 차량 배정판에서 운전자 차에 태운다

**Date:** 2026-12-28

**Status:** PROPOSED (사용자 2026-12-28: "카풀 골랐더라도 매치 실패하는 경우가 있잖아 이건 어떻게 해결할래?", "차량 쪽에 동네 ~~동 . 이런거 넣어놓으면 되지?", 묶음 이름 "카풀 희망"·"카풀 가능 차량", 질문 "어느 동네에서 타는 게 편하세요?". 나머지는 추천안)

**누가 언제 쓰는가:** 신청이 모인 뒤 차량 담당 운영자가 카풀을 고른 사람을 태워 줄 사람과 이어 줄 때. 지금은 카풀을 고른 사람이 미배정에 나오지 않아 짝을 못 찾아도 아무도 모른다.

### Decision

1. **카풀을 고른 사람도 차량이 필요한 사람이다.** 태울 때까지 미배정에 세고, 맨 위 "카풀 희망" 묶음에 동네와 함께 보인다. 조별 묶음에서는 빠진다. 짝이 없으면 버스에 태우면 된다.
2. **동승자를 태울 수 있다고 한 운전자의 차가 "카풀 가능 차량"에 나온다.** 이름·동네·자리 수·전할 말은 운전자의 신청서 답 그대로다. 운영자가 다시 적거나 고치지 않는다.
3. **자동으로 짝지어 주지 않는다.** 동네 이름만으로 가까운지 알 수 없다. 카풀 희망자를 고르면 막대에 운전자 차가 먼저 나오고, 동네로도 찾을 수 있다. 자리 수를 넘겨 태울 수 없다(DEC-166).
4. **운전자가 답을 바꾸거나 취소하면 그 차가 사라지고, 탄 사람은 미배정으로 돌아온다.** 운전자가 되돌리면 그사이 다른 차에 타지 않은 사람은 그 차에 그대로 있다.
5. **카풀을 고르면 동네를 묻는다.** 새 질문 `CARPOOL_PICKUP`(필수). 신청서 설정 2판부터 있다. 이미 만든 신청서에는 설정을 다시 저장할 때 붙고, 그 전 신청자는 "동네 없음"이다. 이동 지원 질문 두 개도 같은 말투로 고친다.
6. **공개하면 탄 사람에게 "93 박건우 차"와 동네가 보인다.** 아무도 안 탄 차는 공개하지 않는다. 연락처는 주지 않고, 알림에는 이름 없이 "카풀"로 쓴다. → 결정 대기: 운전자에게 태울 사람을 보여 줄지, 서로 연락처를 보여 줄지.
7. **운전자 이름은 저장하지 않는다.** 차량 행과 공개본에는 참가자 id만 두고 읽을 때 이름을 붙인다. 참가자를 삭제하면 그 차도 없어진다(V95, 더하기만).
8. 갈 때만 있다. 신청서가 자차·카풀 자리를 갈 때만 묻는다.

---

## DEC-169 — 신청을 자차로 바꾸면 차량에서 자동으로 내린다

**Date:** 2026-12-28

**Status:** PROPOSED (사용자 2026-12-28: 자차로 바꿔도 차에 남는다는 설명과 "실수로 바꾼 사람" 이유를 듣고 "실수로 자차로 바꾼다는게 더웃기지 않냐". 자동으로 내리자는 뜻으로 읽었다. DEC-118 §7의 "자동으로 빼지 않는다"를 자차만 바꾼다)

**누가 언제 쓰는가:** 차량을 짠 뒤 참가자가 자차로 가기로 하고 신청을 고쳤을 때. 차량 담당 운영자가 명단을 훑어 찾아 빼지 않아도 자리가 빈다.

### Decision

1. **갈 때 답을 자차로 바꾸면 내린다.** 참가자가 고치든 운영자가 고치든 같다. 직접 운전해 온 사람은 직접 돌아가므로 올 때 차량에서도 내린다. 항공편은 건드리지 않는다.
2. **전부터 자차인 사람은 건드리지 않는다.** 운영자가 일부러 태웠다면 그 사람이 다른 답을 고쳐도 남는다.
3. **카풀·대중교통 등으로 바꾼 사람은 지금처럼 남는다.** 카풀은 짝을 못 찾는 경우가 있어 따로 정한다(DEC-170).
4. **공개한 명단은 다음 공개 때 바뀐다.** 다른 배정 변경과 같다.
5. 단체 차량으로 되돌리면 미배정에 다시 나온다. 전에 탄 차로 저절로 돌아가지 않는다.
6. 이력 원인 `ANSWER_CHANGED`를 더한다(V94, 더하기만).

---

## DEC-168 — 차량 배정은 조별로 묶어 보고, 조째 옮긴다

**Date:** 2026-12-28

**Status:** CONFIRMED (사용자 2026-12-28: "이름칸이 너무 큰거같고", "사람이 일일히 한명씩 옮겨야하며.. 몇조인지 정보도 없고.. 남녀 구분도 안되어있고.. 헷갈리네", 시안을 보고 "B 좌우" 선택. DEC-118 §7의 "성별 구분을 뺀다"를 바꾼다. [#1478](https://github.com/BeomhyunPark/SCENE/issues/1478))

**누가 언제 쓰는가:** 차량 담당 운영자가 출발 며칠 전 조 단위로 차량을 나누고, 자리가 모자란 조만 몇 명씩 다른 차로 옮길 때.

### Decision

1. **사람을 조별로 묶는다.** 미배정과 차량 카드 모두 같다. 조 줄을 누르거나 끌면 그 조가 한 번에 움직이고, 이름은 작은 칸이라 한 명씩도 고른다. 조가 나뉘어 타면 "5/9명"으로 보인다. 따로 있던 "조 단위로 태우기" 칸은 없앤다.
2. **조를 공개하기 전에도 묶인다.** `GROUP_WRITE`가 있으면 조 편성 작업본, 없으면 공개본의 조를 쓴다. 전에는 공개본만 봐서 조를 공개하기 전에는 조 이름도 조 단위 배정도 없었다.
3. **성별을 보인다.** 이름 앞 점과 조·차량의 남녀 인원이다. 경고나 막는 규칙은 두지 않는다. 성별을 묻지 않는 행사에는 점도 숫자도 없다.
4. **넓은 화면은 왼쪽 미배정, 오른쪽 차량이다.** 미배정을 내려도 차량이 옆에 남는다. 좁은 화면은 차량이 위다. 차량 카드는 조 줄만 보이고 펼치면 이름이 보인다.
5. **고른 뒤 차량을 한 번 누르면 태운다.** 아래 막대에 차량이 바로 있다. 카드마다 있던 보내기 버튼과 끌어 놓기 안내 칸은 없앤다. 정원 규칙은 DEC-166 그대로다.
6. **거르기는 이름과 이동 수단만 둔다.** 배정 상태와 조는 화면 자리와 묶음으로 보이므로 뺀다. 이름 검색은 차량에 탄 사람도 찾는다.
7. 숙소와 조 편성 화면은 바꾸지 않는다. DB 변경은 없다.

---

## DEC-167 — 숙소 방도 정원을 넘겨 배정하지 못한다

**Date:** 2026-12-25

**Status:** CONFIRMED (사용자 2026-12-25: "숙소 방도 차량처럼 정원을 넘으면 배정을 막을까요?"에 "ㅇㅋ". DEC-085 §7의 정원 부분을 바꾼다. [#1469](https://github.com/BeomhyunPark/SCENE/issues/1469))

**누가 언제 쓰는가:** 숙소 담당 운영자가 배정판에서 사람을 방에 넣거나 옮길 때.

### Decision

1. **정원을 넘는 배정은 저장하지 않는다.** 끌어 놓기, 골라 보내기, 조 단위로 넣기 모두 같고, 자리가 모자라면 아무도 넣지 않는다. 서버도 막는다. 정원을 비워 둔 방은 제한이 없다.
2. **이미 든 사람보다 정원을 낮추는 것은 받는다.** "정원 초과" 표시가 남고 사람은 저절로 빠지지 않는다. 전부터 정원을 넘긴 방도 같다.
3. **성별은 그대로 경고만 한다.** 가족·부부 방처럼 일부러 섞는 경우가 있다(DEC-085).
4. 차량·항공편(DEC-166)과 같은 말과 같은 색을 쓴다. DB 변경은 없다.

---

## DEC-166 — 차량·항공편은 정원을 넘겨 배정하지 못한다

**Date:** 2026-12-25

**Status:** CONFIRMED (사용자 2026-12-25: "차량 배정할 때 정원이 넘어도 차에 배정이 되네..? 좀 바꿔야할거같아", "해당 차량에 배정된 사람들 전체선택할 수 있는 기능이 없네". DEC-118 §5를 바꾼다. [#1465](https://github.com/BeomhyunPark/SCENE/issues/1465))

**누가 언제 쓰는가:** 차량 담당 운영자가 출발 전에 사람을 차량에 나눠 태울 때, 그리고 한 차에 탄 사람을 통째로 다른 차로 옮기거나 뺄 때.

### Decision

1. **정원을 넘는 배정은 저장하지 않는다.** 끌어 놓기, 골라 보내기, 조 단위로 태우기 모두 같고, 자리가 모자라면 일부만 태우지 않고 아무도 태우지 않는다. 서버도 막아 두 운영자가 마지막 자리에 동시에 넣어도 한 명만 탄다. 항공편 좌석도 같다. 정원을 비워 두면 제한이 없다.
2. **이미 탄 사람보다 정원을 낮추는 것은 받는다.** 더 작은 차로 바뀌었을 때 먼저 정원을 고치고 사람을 옮길 수 있게 하고, 옮길 때까지 카드에 "정원 N명을 넘었어요"를 보인다. 전부터 정원을 넘긴 차량도 그대로 두고 같은 표시를 보인다.
3. **차량 카드에 "전체 선택"을 둔다.** 그 차량에 탄 사람을 한 번에 고르고 기존 보내기·미배정으로 빼기를 쓴다.
4. 숙소 방의 정원은 이번에 바꾸지 않는다(이어서 DEC-167에서 막는다). DB 변경은 없다.

---

## DEC-165 — 운영자 개인 설정은 "설정" 창 한곳에서 바꾼다

**Date:** 2026-12-25

**Status:** CONFIRMED (사용자 2026-12-25: "알림 설정, 다크모드 설정 등 좀 흩어져 있는거 같아 설정에서 만질 수 있게 바꿔야할거같은데", 시안을 본 뒤 "작업하는거 다되면 머지해". [#1461](https://github.com/BeomhyunPark/SCENE/issues/1461))

**누가 언제 쓰는가:** 운영자가 다크 모드, 알림, 이름처럼 자기만의 설정을 바꿀 때 왼쪽 아래 계정 메뉴의 "설정"을 연다.

### Decision

1. **보던 화면 위에 창 하나로 연다.** PC는 가운데 창, 휴대폰은 화면 전체. 주소는 바뀌지 않는다.
2. **모으는 것:** 이름, 이메일, 다크 모드, 이 기기에서 알림 받기, 행사별 알림, AI 사용 내역으로 가는 줄, 다른 기기 모두 로그아웃, 계정 삭제. DEC-161의 "다른 기기 모두 로그아웃"과 계정 삭제도 계정 메뉴에서 이 창으로 옮긴다.
3. **계정 메뉴에 남는 것:** 조직 바꾸기, 설정, 다른 계정으로 로그인, 로그아웃.
4. **알림 종류는 지금처럼 행사마다 따로 저장한다.** 창에서 행사를 골라 바꾸고, 행사 안에서 열면 그 행사가 먼저 보인다. 행사 알림 화면의 "알림 설정" 버튼도 이 창을 연다.
5. **여럿이 함께 쓰는 행사 설정과 조직 정보는 섞지 않는다.** 행사 메뉴의 "설정"은 "행사 설정"으로 부른다.
6. 참가자 화면은 설정이 "알림 받기" 하나라 그대로 둔다. DB 변경은 없다.

---

## DEC-164 — 운영자는 AI 사용 내역을 화면 하나에서 본다

**Date:** 2026-12-25

**Status:** CONFIRMED (사용자 2026-12-25: "사용자가 자기가 AI 썼던 내역 볼 수 있으면 좋지 않을까?", "간단하게 하자는거지", "팝업 말고 화면으로", "어느 행사인지 모르잖아". [#1462](https://github.com/BeomhyunPark/SCENE/issues/1462))

**누가 언제 쓰는가:** 운영자가 자기가 어떤 AI를 썼는지 다시 볼 때, 조직 대표 관리자가 이번 달 크레딧이 어디에 쓰였는지 볼 때.

### Decision

1. 설정의 "AI 사용 내역"에서 들어가는 화면(`/ai-usage`)에 날짜별로 기능, 행사, 시각, 쓴 사람, 크레딧만 보인다. 맨 위에 이번 달 남은 크레딧을 둔다.
2. 대표 관리자는 조직 전체를, 다른 운영자는 자기가 쓴 것만 본다.
3. `ai_usage`에 누른 사람(`user_id`)을 더한다(V93). 그 전 기록은 이름 없이 대표 관리자에게만 보인다.
4. AI에 보낸 글과 받은 글은 저장하지 않는다. 참가자 정보가 섞일 수 있고, 쓰기로 한 결과는 이미 할 일이나 일정표에 있다.
5. 개인정보 처리방침 2번의 운영자 항목에 AI 기능을 쓴 기록을 더한다.

---

## DEC-163 — AI는 정해진 순서 없이, 누른 순간 행사에 있는 내용을 함께 참고한다

**Date:** 2026-12-25

**Status:** CONFIRMED (사용자 2026-12-25: "따로노는 느낌이 아니라 따로 노는게 맞지", "사용자가 무조건 그 순서에 따른다는 보장이 있어?", 카드에서 "공지 빼고 5개" 선택. [#1457](https://github.com/BeomhyunPark/SCENE/issues/1457))

**누가 언제 쓰는가:** 운영자가 할 일, 일정표, 체크리스트, 다음 할 일, 회고의 AI 버튼을 누를 때. 이미 앱에 넣은 내용을 다시 적지 않아도 답에 반영된다.

### Decision

1. **순서를 정하지 않는다.** 어느 버튼을 먼저 눌러도 되고, 그 순간 있는 것만 참고한다. 없으면 전과 같다. 버튼과 화면은 바꾸지 않는다.
2. **더 참고하는 것**
   - 할 일 추천: 일정표, 신청 인원 수 (DEC-100)
   - 일정표 새로 짜기: 할 일 제목, 같은 종류 지난 행사의 회고 (DEC-149)
   - 체크리스트 추천: 일정표, 같은 팀의 다른 할 일 제목
   - 다음 할 일: 마감이 지났거나 가까운 할 일 제목 5개까지 (DEC-122)
   - 회고 초안: 설문 집계, 예산과 분류별 지출 합계, 마감을 넘긴 할 일 제목, 자주 묻는 질문 (DEC-101)
3. **누른 사람이 볼 수 있는 것만 보낸다.** 팀 STAFF에게 준비팀 할 일을, `FINANCE_READ`가 없는 사람에게 지출을 보내지 않는다.
4. **참가자 이름·연락처와 참가자가 직접 쓴 글(설문 주관식, 보낸 질문)은 보내지 않는다.** 지출의 가게·결제한 사람·메모도 보내지 않는다. 합계와 예산 차이는 서버가 계산한다.
5. **보내는 양에 상한을 둔다**(사용자 2026-12-25: "토큰이 너무 많이 소모되고 그러면 안좋을거같아"). 일정 40줄, 할 일 30개, 한 칸 40자, 일정표에 쓰는 회고 800자, 급한 할 일 5개, 설문 10문항, 자주 묻는 질문 5개까지.
6. 개인정보 처리방침 9번을 함께 고친다. DB 변경은 없다.

### Alternatives

- **정해진 순서대로 이어 주기:** 사용자가 그 순서를 따른다는 보장이 없어 하지 않는다.
- **공지 다듬기도 일정표와 견주기:** 다른 점을 알려 줄 새 화면 자리가 필요해 이번에는 뺀다.

---

## DEC-162 — 참가 현황 표는 신청서 질문을 모두 열로 보이고, AI와 나눈 대화는 그 기기에 남긴다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: "AI기능 쓰고 끄면 채팅내역이 사라짐", "컬럼이 안뚫려있어서 굳이 AI한테 부탁해서 컬럼 뚫어야함". 캡처와 속도 수정을 본 뒤 "ㅇㅇ")

**누가 언제 쓰는가:** 참가 현황을 보는 운영자가 신청서로 받은 답(티셔츠 크기, 섬기고 싶은 곳 등)을 바로 표에서 읽고, AI에게 부탁한 일을 닫았다 열어도 이어서 부탁한다.

### Decision

1. **신청서 질문은 처음부터 모두 열이다.** 정해진 열 뒤에 신청서 순서로 붙는다. 전에는 필터·분류에는 있으면서 표에는 숨겨져 있었다. 동의 문항, 신청서에서 숨긴 질문, 운영 메모·수정됨 표시·제출 시각은 지금처럼 "숨긴 열 보이기"에 둔다. 목록 보기와 엑셀도 같은 열을 쓴다. 버튼은 늘리지 않는다(DEC-091 Follow-up).
2. (2·3은 DEC-193이 바꿈: 서버에 저장) **AI 대화는 운영자·행사마다 하나이고 그 브라우저에만 저장한다.** 부탁 글에 참가자 이름이 들어갈 수 있어 서버와 다른 운영자에게 보내 두지 않는다. 표에서 읽은 미리보기 값은 저장하지 않는다.
3. **지우는 때:** "새 대화", 로그아웃·탈퇴, 같은 브라우저에 다른 운영자가 로그인할 때, 마지막 대화에서 30일이 지난 뒤 운영자 화면을 열 때.
4. **남아 있던 제안은 지금 열을 따라간다.** 그 사이 열을 옮기거나 숨겨 글자(A, B…)가 바뀌어도 부탁할 때의 열을 가리킨다.

### Alternatives

- **대화를 서버에 저장:** 다른 기기에서도 이어지지만 이름이 든 글이 하나 더 쌓이고 행사 삭제·보관 기간 처리가 늘어난다. 필요하다는 말이 있으면 다시 본다.
- **열 고르기 버튼:** 2026-11-26에 겹친다고 뺀 "+ 열 보기"를 되살리게 되고, 받은 답을 보려면 여전히 한 번 더 눌러야 한다.

---

## DEC-161 — 처음 보는 기기에서 로그인하면 본인에게 알리고, 계정 메뉴에서 다른 기기를 한 번에 로그아웃한다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: 넣는 쪽 "ㅇㅋ", 시안에서 "알림 + 다른 기기 로그아웃" 선택)

**누가 언제 쓰는가:** 운영자가 모르는 곳에서 자기 계정으로 SCENE에 로그인했을 때 바로 알고, 본인이 아니면 그 자리에서 끊는다.

### Decision

1. **로그인은 막지 않고 알리기만 한다.** 로그인 단계는 늘리지 않는다.
2. **평소 쓰는 기기에서는 울리지 않는다.** 로그인한 브라우저를 기억하고, 처음 보는 브라우저일 때만 한 번 알린다. 계정의 첫 로그인은 알리지 않는다.
3. **알림은 본인에게만:** "이 기기에서 알림 받기"를 켠 휴대폰에 "새 기기 로그인 · Windows · Chrome", 메일이 켜져 있으면 Google 주소로 같은 내용을 보낸다.
4. **계정 메뉴 "다른 기기 모두 로그아웃":** 지금 쓰는 브라우저만 남기고 나머지 로그인과 그 기기들의 휴대폰 알림을 끊는다. 끊긴 기기는 다시 로그인하면 새 기기로 알린다. 잠긴 화면에서는 할 수 없다. 접속 기록에 남는다.

### Alternatives

- **로그인 때 추가 확인:** 로그인 단계를 늘리는 것을 사용자가 원하지 않음.
- **알림만:** 로그인이 400일 유지라 Google 비밀번호를 바꿔도 이미 들어온 기기는 그대로여서 끊을 방법이 필요했다.

---

## DEC-160 — 비상 연락은 운영자가 넣은 줄만 참가자 홈 맨 아래에 보이고, 행사가 끝나면 숨긴다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: 시안 "너무 좋다", 카드 자리 "맨아레 ㄱ")

**누가 언제 쓰는가:** 행사 중에 참가자나 보호자가 아이가 다쳤거나 길을 잃었을 때 담당자·숙소·병원에 바로 전화한다. 해외 행사에서는 현지 경찰·구급·영사콜센터에 건다.

### Decision

1. **운영자가 직접 넣는다.** 행사 설정 "비상 연락"에 이름·전화·주소를 한 줄씩 넣는다. 병원·긴급 번호를 앱이 찾거나 지어내지 않는다. "+ 담당자·숙소·가까운 병원" 버튼은 이름 칸만 채운 줄을 더한다. 해외 행사(행사 시간대가 한국이 아님)에는 "+ 영사콜센터"가 있고 외교부 24시간 번호 +82-2-3210-0404를 채운다.
2. **한 줄에 전화 하나.** 줄마다 전화 버튼 하나(누르면 바로 걸기), 주소가 있으면 지도 버튼. 주소만 있는 줄도 된다.
3. **기능 켜기 없음.** 줄이 하나라도 있으면 참가자 홈 맨 아래에 카드가 생긴다. 없으면 흔적이 없다.
4. **보이는 사람과 기간.** 그 행사에 로그인한 참가자만 본다(신청 링크·공개 화면에는 없음). 행사가 끝나면(`ENDED`·`ARCHIVED`, 또는 마지막 날 다음 0시) 참가자 홈에서 사라진다. 참가자 정보 삭제(DEC-113, DEC-153 자동 삭제 포함) 때 함께 지운다. 행사 복사로 옮기지 않는다.
5. **인터넷이 끊겨도 보인다.** home 응답에 실려 기존 오프라인 저장(#549)에 같이 남는다.
6. **기록.** 저장은 audit `EMERGENCY_CONTACTS_UPDATED`에 줄 수만 남긴다.

### Alternatives

- **앱이 가까운 병원·현지 긴급 번호를 찾아 채움:** 틀린 번호가 들어갈 수 있다. 영사콜센터만 나라와 상관없이 같은 번호라 버튼으로 둔다.
- **카드를 행사 머리 바로 밑에:** 급할 때 찾기는 쉽지만 매일 열 때마다 걸린다. 사용자가 맨 아래를 골랐다.

### Implementation

- 서버: V91 `event_emergency_contacts`, `GET·PUT /operator/events/{id}/emergency-contacts`, `participant/home`의 `emergencyContacts`. 계약: [api.md "비상 연락"](../../backend/docs/api.md).
- 화면: 행사 설정 `EmergencyContactsForm`, 참가자 홈 `EmergencyCard`.
- 되돌리기: 코드를 되돌려도 V91 표는 남는다(비어 있으면 무해).

---

## DEC-159 — 회계 맡은 사람이 영수증을 찍는 즉시 올리고, 행사가 끝나면 정산표를 받는다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: "6번 너무 좋다", "회계역할 하는 사람이 영수증을 받는 즉시 계속 찍어서 올려두는거지". 사진 보관은 카드에서 "행사 끝나고 1년 뒤 사진만 삭제". 시안 확인. [#1422](https://github.com/BeomhyunPark/SCENE/issues/1422). 화면은 PR 검토에서 확인받는다)

**누가 언제 쓰는가:** 행사 회계를 맡은 운영자가 행사 준비부터 끝날 때까지 영수증을 받을 때마다 휴대폰으로 찍고, 행사가 끝나면 PC에서 정산표와 영수증 사진 묶음을 받아 교회에 낸다.

### Decision

1. **행사 기능 `expenses`(지출)로 켠다.** 기본은 꺼짐이다. 권한은 회비와 같은 `FINANCE_READ`·`FINANCE_WRITE`이고 새 권한을 만들지 않는다.
2. **찍으면 바로 기기 대기열에 들어간다.** 연결이 약하거나 끊겨도 사진은 기기에 남고, 연결되면 차례로 올린다. 같은 사진이 두 번 올라가지 않게 기기가 만든 번호(`clientId`)로 막는다.
3. **사진은 서버에 저장하고 AI가 날짜·가게·합계·분류를 읽는다.** 사람이 고칠 수 있다. AI가 확신하지 못하거나 못 읽으면 "확인 필요"로 남긴다. AI 하루 제한을 넘어도 사진은 저장된다.
4. **낸 사람을 적으면 돌려줄 돈이 된다.** 행사 돈으로 냈는지, 누가 먼저 냈는지만 묻는다.
5. **정산표는 들어온 돈 − 나간 돈이다.** 들어온 돈은 회비 기능이 켜졌으면 확인된 회비를 그대로 쓰고(다시 입력하지 않는다), 교회 지원 같은 돈은 직접 더한다. 나간 돈은 분류별 합계다. 예산은 적으면 막대로만 보인다.
6. **사진은 행사가 끝나고 참가자 정보 자동 삭제(DEC-153) 때 함께 지운다.** 금액·가게 표는 행사와 함께 남는다. 행사를 영구 삭제하면 모두 지운다.

### Alternatives

- **사진을 저장하지 않고 AI로 읽기만:** 정산할 때 증빙이 남지 않는다.
- **사진을 계속 보관:** 영수증에 카드번호 일부와 이름이 찍혀 있어 오래 둘 이유가 없다.
- **지출 전용 권한:** 회비를 보는 사람이 곧 회계라 권한 창만 복잡해진다.

### Consequences

- 서버: `V90__event_expenses.sql`, `event/expense/*`, nginx 영수증 경로만 본문 5MB. 계약은 [api.md](../../backend/docs/api.md#지출).
- 화면: `EventExpenses.tsx`, `receiptQueue.ts`(IndexedDB). 권한 창은 켠 기능에 따라 "회비"·"지출"·"회비·지출" 묶음 이름이 바뀐다.
- AI 한 장에 Sonnet 약 2크레딧, 기본 모델(Opus) 약 3크레딧. `SCENE_AI_MODELS_RECEIPTREAD`로 바꿀 수 있다.
- 처리방침에 영수증 사진 수집·AI 처리·보관 기간을 적는다.

---

## DEC-158 — 정원은 하나만 두고, 넘치면 확정과 대기로 나눈다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: "하는 방식이 교회마다 추첨도 있고 막 대기도 있고", 확정·대기 두 상태와 정하는 방법 셋으로 묶자는 제안에 "ㅇㅇ 4번도 ㅇㅋ". 시안 확인 뒤 "이대로 만들기", 남녀·또래별 정원은 넣지 않음. [#1425](https://github.com/BeomhyunPark/SCENE/issues/1425). 화면은 PR 검토에서 확인받는다)

**누가 언제 쓰는가:** 숙소·차량 때문에 받을 수 있는 사람이 정해진 행사의 운영자가 신청을 열기 전에 신청서 설정에서. 신청이 넘친 뒤에는 참가 현황에서 대기를 보고 확정하거나 추첨을 뽑는다. 참가자는 신청할 때와 홈에서 자기가 확정인지 대기인지 본다.

### Decision

1. **정원은 행사에 하나다.** 몇 명까지와 정하는 방법만 정한다. 정원이 없는 행사(지금까지의 모든 행사)는 그대로 모두 받는다.
2. **정하는 방법은 셋이다.** 먼저 온 순서는 정원까지 확정하고 그 뒤는 대기로 줄을 세운다. 추첨은 모두 대기로 받았다가 운영자가 한 번 뽑는다. 뽑는 때는 따로 묻지 않고 신청 기간을 쓴다. 직접 고르기는 모두 대기로 받고 운영자가 한 사람씩 확정한다.
3. **대기는 신청의 상태(`WAITING`)다.** 확정(`SUBMITTED`)만 식수·조 편성·숙소·차량·체크인·회비·집계·내려받기에 들어간다. 대기는 참가 현황 표 밖의 "대기 N" 목록에만 있다.
4. **가족은 함께 다룬다.** 같은 카카오 계정이나 같은 전화번호로 낸 사람들은 추첨에서 한 덩어리로 뽑히고, 자리가 날 때도 함께 들어갈 자리가 있어야 들어간다. 들어갈 수 없으면 줄이 거기서 멈춰 뒷사람이 앞지르지 않는다.
5. **자리가 나면 줄이 움직인다.** 먼저 온 순서와 뽑은 뒤의 추첨은 취소가 나오거나 정원을 늘리면 대기 1번부터 확정되고, 확정된 사람에게 알림이 간다. 직접 고르기는 운영자가 확정할 때만 움직인다.
6. **운영자는 정원을 넘겨 확정할 수 있다.** 확정하기(추첨 전에는 미리 확정)는 운영자가 정한 일이라 막지 않는다. 운영자가 직접 추가한 참가자와 되돌린 신청도 확정이다.
7. **마지막 한 자리에 두 사람이 동시에 내도 한 사람만 확정된다.** 정원 행을 잠그고 차례로 센다.
8. **추첨은 한 번만 뽑고, 언제 누가 뽑았는지 남긴다.** 참가 현황에 날짜와 이름이 보이고 감사 기록에 남는다. 방법을 바꾸면 추첨은 처음부터다.
9. **정원을 없애면 대기 중인 사람이 모두 확정된다.**

### Alternatives

- **남녀·또래별 정원:** 숙소 때문에 필요한 교회도 있지만 1차에는 넣지 않았다(사용자 선택).
- **대기를 신청과 따로 두는 표:** 신청 상태를 세는 곳이 70곳이 넘어, 상태 하나를 더하는 편이 대기를 한 번에 빼기 쉽다.
- **추첨 시각을 따로 입력:** 신청 마감과 같은 값을 두 번 정하게 된다.

### Consequences

- DB: V89가 `applications` 상태에 `WAITING`을, `event_capacities`와 `participants.wait_rank`를 더한다.
- 감사 기록에 `CAPACITY_UPDATED`·`CAPACITY_REMOVED`·`CAPACITY_DRAWN`·`SEAT_CONFIRMED`가 생긴다.
- 참가자 알림 `SEAT_CONFIRMED`("자리가 확정됐어요")가 생긴다.
- 대기 중인 참가자는 홈에서 도착 QR·조·방·차량·회비 대신 "내 자리"를 본다.

---

## DEC-157 — 참가자 질문은 본인과 운영진만 보고, 운영자가 고른 것만 이름 없이 모두에게 보인다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: "2번은 넣자", 결정 카드 "본인과 운영진만", 시안 확인)

**누가 언제 쓰는가:** 참가자가 준비물·출발 시각·먼저 귀가 같은 것을 운영진 카톡 대신 앱에서 물을 때, 그리고 운영진이 같은 질문에 여러 번 답하지 않으려 할 때.

### Decision

1. **기능 더하기의 '질문'(`questions`)으로 켠다.** 기존 행사와 새 행사 모두 꺼진 채다(V88).
2. **참가자 화면은 공지 탭 안 [공지 | 질문]이다.** 아래 탭 5개와 홈 카드는 그대로다. 질문 쓰는 칸 아래에는 "운영진에게만 보여요." 한 줄만 둔다.
3. **질문은 쓴 사람과 `PARTICIPANT_READ`(명단을 보는 권한)가 있는 운영자만 본다.** OWNER·MANAGER는 기본, STAFF는 사람별 GRANT로만. 질문에는 건강·집안 사정이 섞일 수 있어서 명단과 같은 권한으로 둔다.
4. **자주 묻는 질문은 운영자가 고른 것만, 운영자가 고친 문장으로, 이름 없이 모든 참가자에게 보인다.** 답할 때 "자주 묻는 질문에도 올리기"를 고르거나 따로 쓴다.
5. **알림:** 새 질문은 운영자 알림 한 줄(새 질문이 오면 숫자가 오른다, 글 내용 없음)과 휴대폰 알림. 알림 설정의 '참가자 질문'으로 끈다. 첫 답이 오면 참가자 알림함과 휴대폰 알림 "질문에 답변이 왔어요". 답을 고칠 때는 다시 알리지 않는다.
6. **지우기:** 질문은 참가자 삭제, 개인정보 삭제, 보관 기간 자동 삭제 때 함께 지운다. 자주 묻는 질문은 이름 없는 운영자 문장이라 남는다.

### Alternatives

- **모든 질문을 참가자 모두에게 공개:** 사용자가 고르지 않음. 건강·가정 사정이 그대로 보인다.
- **참가자 탭 하나 더(질문 탭):** 탭이 6개가 되고 공지와 자리가 겹친다.
- **메뉴에 답 안 한 수 숫자:** 알림 숫자와 같은 정보를 두 곳에 보여서 넣지 않음.

---

## DEC-156 — 운영자 화면은 1시간 쓰지 않으면 잠그고, 명단은 용도와 암호를 받아 내려준다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: "1시간으로 하고 다시 구글로그인시켜". [#1406](https://github.com/BeomhyunPark/SCENE/issues/1406))

**누가 언제 쓰는가:** 교회 운영진이 공용 PC나 휴대폰을 켜 둔 채 자리를 비울 때, 그리고 명단을 엑셀로 받아 방 배정·회비 확인에 쓸 때.

### Decision

1. **로그인은 400일 그대로, 화면만 잠근다.** 1시간 동안 쓰지 않으면 운영자 화면을 덮고 "Google로 다시 로그인"을 보인다. 작은 창에서 로그인하면 쓰던 화면이 그대로 돌아온다.
2. **계속 쓰는 중이면 잠그지 않는다.** 누르기·입력·쓰기 요청(현장 체크인 스캔 포함)이 사용이다. 자동 새로고침은 사용이 아니다.
3. **잠겨도 휴대폰 알림은 온다.** 알림 구독은 건드리지 않는다.
4. **명단·설문 내려받기는 용도와 6자 이상 파일 암호를 받는다.** 파일은 그 암호로만 열리고, 누가 언제 무슨 용도로 누구를 받았는지 처리 기록에 남는다.
5. **처리 기록 2년, 권한·변경 기록 3년은 지우거나 고치지 못한다**(V86).

### Alternatives

- **로그인 자체를 짧게:** 휴대폰 알림과 현장 운영이 끊긴다.

---

## DEC-155 — 삭제 요청과 탈퇴는 화면에서 처리하고, 법으로 남길 기록만 따로 보관했다가 지운다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: 삭제 요청이 오면 현황판에서 지우게, "db 직접 건드리는건 싫어서". 앱에 탈퇴 기능이 없다는 지적과 "지금부터 유료로 할걸 상정하고 하는게 낫지". 참가자 한 명 삭제는 "지들이 알아서 할일이지" → 교회 행사 화면. [#1394](https://github.com/BeomhyunPark/SCENE/issues/1394). 화면은 PR 검토에서 확인받는다. DEC-123·DEC-151을 넓힌다)

**누가 언제 쓰는가:** 운영자가 앱을 그만 쓸 때 계정 메뉴에서. 앱을 만든 사람이 운영자에게서 삭제 요청을 받았을 때 조직 현황에서. 참가자가 교회에 자기 정보를 지워 달라고 했을 때 그 행사의 Owner가 신청자 상세에서.

### Decision

1. **계정 삭제는 사람과 이어지는 것을 모두 지운다.** Google 연결(이메일), 조직·행사에서 쓰던 이름, 세션, 알림 구독, 받은 알림, 그 주소로 온 초대가 바로 지워진다. 행사 접근은 나가기와 같이 회수하고 맡은 할 일에서 빠진다. `users` 행은 남기고 이름을 "삭제된 계정"으로 바꾼다. 누가 무엇을 했는지 가리키는 칸이 60곳 가까이 있어서다. 같은 Google 계정으로 다시 들어오면 빈 새 계정이 된다.
2. **혼자 남은 조직은 계정과 함께 지운다(DEC-123).** 진행 중인 행사가 있으면 막는다.
3. **조직이나 행사에 Owner가 없어지면 막는다.** 다른 멤버가 있는 조직의 유일한 대표, 다른 Owner가 없는 행사의 Owner, 넘겨받는 중인 행사가 있으면 먼저 넘겨야 한다. 앱을 만든 사람도 이 막힘을 넘지 않는다.
4. **조직 현황에서는 운영자 계정과 조직만 지운다.** 이메일로 계정을 찾고, 이름은 가린 채 보인다. 찾는 값은 접속 기록에 남지 않게 본문으로 보낸다. 지우기 전에 한 번 더 묻고, 조직은 이름을 다시 입력해야 지운다.
5. **참가자 한 사람 삭제는 그 교회가 한다.** 참가자 정보는 교회가 받은 것이라 SCENE이 찾아 지우지 않는다. 신청자 상세 맨 아래 "참가자 삭제"는 DEC-113과 같은 사람(넘김이 끝나지 않은 행사 Owner, 또는 조직 대표)만 쓰고, 한 번 더 묻는다. DEC-113이 행사 전체에 하는 일을 그 사람에게만 한다: 신청·답변·체크인·조·방·차량·회비·설문·세션·그 사람을 부른 운영자 알림, 명단 시트에서 그 사람 줄의 칸까지 지운다. 공개한 조·방·차량 편성은 id만 들고 있어 그대로 두면 그 사람이 빠져 보인다.
6. **법으로 남겨야 하는 기록만 `retained_records`에 따로 둔다.** 전자상거래법 시행령 제6조(2026.12.1 시행)대로 계약·청약철회 5년, 대금결제·공급 5년, 불만·분쟁 3년이다. 앱은 이 표를 읽지 않고, 기간이 지난 행은 한 시간마다 지운다. 지금은 결제가 없어 옮겨지는 기록은 약관 동의 기록(`terms_agreements`)뿐이다. 그 동의는 조직의 것이라 조직이 지워질 때 옮기고, 조직이 남아 있는 동안 계정만 지우면 그대로 둔다. 결제가 생기면 그 표가 `RetentionSource`를 구현해 같은 길로 넘긴다.

### Alternatives

- **`users` 행까지 지우기:** 행사 기록 60곳을 비우거나 바꿔야 하고, 누가 했는지가 사라진 기록이 남는다.
- **탈퇴 뒤 모든 정보를 일정 기간 분리 보관:** 법이 정한 기록 말고는 남길 근거가 없다.
- **참가자를 조직 현황에서 전화번호로 찾아 지우기:** 처음엔 이렇게 만들었지만, 참가자 요청은 교회가 처리할 일이라 뺐다. SCENE이 모든 교회의 참가자를 번호로 찾을 수 있는 길도 없어진다.
- **Manager도 지우기:** 되돌릴 수 없는 일이라 행사 전체 삭제(DEC-113)와 같은 사람으로 묶는다.

### Consequences

- DB: V84가 `retained_records`를 더한다.
- 감사 기록에 `ACCOUNT_DELETED`(공간 없음), `PARTICIPANT_DELETED`가 생긴다. 이름·이메일·전화번호는 없다.
- 다른 운영자에게 이미 간 알림 문장에 지운 운영자의 이름이 들어 있으면 그 문장은 남는다.

---

## DEC-153 — 참가자 개인정보는 행사가 끝나고 정한 기간이 지나면 저절로 지운다

**Date:** 2026-12-24

**Status:** PROPOSED (사용자 2026-12-24: "참가자 관련 개인정보 보관 기한도 설정하고 안내해야". 기본 1년·더 짧게 고르기·동의 칸 표시는 추천이고 화면 캡처로 확인받는다. [#1395](https://github.com/BeomhyunPark/SCENE/issues/1395). DEC-113을 넓힌다)

**누가 언제 쓰는가:** 행사 OWNER가 행사 설정에서 보관 기간을 고르고, 참가자가 신청서 동의 칸에서 얼마나 남는지 본다. 지우는 일은 서버가 한다.

### Decision

1. **기준은 행사 마지막 날이다.** 그날로부터 보관 기간(기본 12개월)이 지난 날, 서버가 DEC-113의 "개인정보 삭제"와 같은 행을 지운다. 행사 상태(준비 중·운영 중·종료·보관)와 상관없다. 마지막 날이 없는 행사와 휴지통 행사(30일 뒤 통째로 지움)는 건드리지 않는다.
2. **OWNER는 6·3·1개월로 줄일 수 있다.** 처리방침의 "1년 안에"를 넘지 않게 12개월이 가장 길다. 신청한 사람이 있으면 지금보다 긴 기간은 고를 수 없다. 그 사람들은 짧은 기간에 동의했다.
3. **지우기 7일 전에 행사 OWNER에게 알린다.** 알린 지 7일이 지나야 지운다. 기간을 바꾸면 지우는 날은 오늘부터 7일 뒤보다 앞당겨지지 않고, 다시 알린다. 지운 뒤에도 알린다(행사 알림도 지우는 행에 들어 있어 지운 다음에 남긴다).
4. **배포하는 날 이미 있던 행사는 30일 뒤부터 지운다.** V83이 모든 행사에 지울 수 있는 가장 이른 날을 30일 뒤로 적는다. 오래전에 끝난 행사도 예고 없이 지워지지 않는다.
5. **신청서 동의 칸이 법이 묻는 네 가지를 보인다**(개인정보 보호법 제15조 2항: 목적·항목·보유 기간·거부할 권리와 불이익). 목적은 지금처럼 질문 설명에 있고, 나머지는 화면이 그린다. 일반 동의에는 "이름·전화번호 등 이 신청서에 적는 답을 수집해요. 행사가 끝나고 1년 뒤 삭제해요. 동의하지 않으면 신청할 수 없어요."(카카오 없이 신청하면 생년월일도 이름에 든다), 건강 정보·보호자처럼 따로 받는 동의에는 뒤의 두 문장만 붙는다. 생년월일 칸은 동의 위로 옮긴다. 목적 문장은 "…에만 사용해요."로 바꾸고, V83이 이미 만든 신청서의 자동 문장도 고친다(사용자 2026-12-24 "사용해요"). 저장된 문구가 아니라서 이미 만든 신청서도 같게 보이고, 기간을 줄이면 바로 바뀐다.

### Alternatives

- **조직마다 한 번 정하기:** 행사마다 성격이 달라 행사 설정에 둔다. 신청서 동의도 행사 단위다.
- **종료한 행사만 지우기:** 종료를 누르지 않은 행사는 영영 남는다.
- **동의 문구에 기간을 저장하기:** 이미 만든 신청서는 고쳐지지 않고, 기간을 바꾸면 문구와 어긋난다.

### Consequences

- DB: V83이 `events.privacy_retention_months`(1·3·6·12), `privacy_delete_not_before`, `privacy_warned_at`을 더하고 `event_privacy_cleanups.executed_by`를 비워 둘 수 있게 한다(저절로 지운 기록). 저절로 지운 일은 사람이 없어 `audit_logs`에 남기지 않고 `event_privacy_cleanups` 행이 기록이다.
- 서버 작업 `PrivacyRetentionJob`이 한 시간마다 돈다. 백업에는 지운 뒤 30일 더 남는다(DEC-113).

---

## DEC-152 — 조직 현황은 지금 챙길 곳을 먼저 보이고, 사람 이름은 늘 가린다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: "다넣어", "운영 대응 담당자가 보는 대시보드 느낌", 이름을 눌러 보는 기능은 "연락필요없어". [#1392](https://github.com/BeomhyunPark/SCENE/issues/1392). 화면은 PR 검토에서 확인받는다. DEC-151을 넓힌다)

**누가 언제 쓰는가:** 앱을 만든 사람이 지인 테스트와 운영 중에 화면을 열자마자, 막힌 사람과 오류 난 조직을 찾을 때.

### Decision

1. **챙길 곳이 맨 위다.** 지난 7일의 서버 오류, 그리고 지난 7일 안에 들어왔다가 신청서를 만들기 전에 나간 조직과 사람이다. 신청서를 만든 뒤에는 신청 여는 날을 기다리는 것일 수 있어 넣지 않는다.
2. **사람 이름은 서버에서 가려서 보낸다.** `김*늘`처럼 보이고, 푸는 기능은 없다. 이메일은 보내지 않는다. 가린 이름을 알아낼 수 있으므로 이름 검색도 없앤다. 조직·행사 이름은 그대로다.
3. **조직을 누르면 한 일이 시간순으로 보인다.** 10분 넘게 빈 사이를 적는다. 누가 했는지는 보이지 않는다.
4. **오류는 어디서 났는지만 남긴다.** 경로 모양, 오류 이름, 코드 위치, 횟수다. 오류 문장과 보낸 값은 저장하지 않는다. 90일 동안 다시 나지 않으면 지운다.
5. **새 조직이 생기면 그 계정의 휴대폰으로 알린다.** 조직 이름만 보낸다.
6. **기능 사용 수는 사람이 직접 켠 행사만 센다.**

### Alternatives

- **그 조직으로 대신 들어가 보기:** 다른 조직의 참가자 명단까지 보게 된다.
- **이름을 누르면 한 명만 보이기:** 연락할 일이 없어 필요하지 않다.

### Consequences

- DB: V81이 `events.created_at`, `forms.created_at`, `forms.first_opened_at`, `app_errors`를 더한다. 기존 행사와 신청서의 만든 때는 알 수 없어 비어 있다.
- 서버가 5xx로 답한 것만 모은다. 화면 코드가 브라우저에서 멈춘 것은 아직 모으지 않는다.

---

## DEC-151 — 앱을 만든 사람만 모든 조직의 현황을 보는 숨은 화면을 둔다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: "히든 화면 나를 위해 하나 만들어줄래? DB 조회하긴 귀찮아서", "내계정으로만 열리고 url 없으면 못들어감". 진행 정도·마지막 접속·AI 비용을 함께 넣기로 함. [#1390](https://github.com/BeomhyunPark/SCENE/issues/1390). 화면은 PR 검토에서 확인받는다)

**누가 언제 쓰는가:** 앱을 만든 사람이 지인 테스트와 운영 중에, 어느 조직이 어디서 멈췄는지 보고 물어보거나 고칠 곳을 찾을 때.

### Decision

1. **계정과 주소가 둘 다 맞아야 열린다.** 서버 설정의 Google 계정 하나와 비밀 주소다. 하나라도 틀리거나 비어 있으면 없는 주소와 똑같이 보인다. 두 값은 저장소에 적지 않는다.
2. **보기 전용이고 참가자 정보는 없다.** 조직·행사·조직 대표 이름과 개수만 읽는다. 이름, 연락처, 답변은 서버가 보내지 않는다.
3. **멈춘 곳을 보인다.** 행사 만들기 → 신청서 만들기 → 신청 열기 → 첫 신청 → 일정 공개. 조직은 가장 많이 나아간 행사를 따른다.
4. **조직을 나누는 보호 장치는 그대로다.** 조직을 가로질러 읽는 조회는 `watch` 패키지에만 있고, 운영자 화면의 권한에는 새 역할이 생기지 않는다.

### Alternatives

- **앱 관리자 역할을 DB에 두기:** 쓰는 사람이 한 명이고, 역할을 주고 빼는 화면까지 필요해진다.
- **주소만 숨기기:** 주소는 기록이나 공유로 새어 나갈 수 있다.

---

## DEC-150 — 신청서는 행사 종류에 맞는 예시에서 골라 시작하고, 자동 질문은 답끼리 어긋나지 않게 묻는다

**Date:** 2026-12-24

**Status:** CONFIRMED (사용자 2026-12-24: "예시 몇개 만들어 놓고 갖다 쓸수 있게", "맞는 예시만 보여주되 맞는 예시에서 예시를 한 5개정도", 허점은 "ㅇㅇ 고치고". 상위 [#1383](https://github.com/BeomhyunPark/SCENE/issues/1383), 허점 [#1384](https://github.com/BeomhyunPark/SCENE/issues/1384), 예시 [#1385](https://github.com/BeomhyunPark/SCENE/issues/1385). 화면은 PR 검토에서 확인받는다. DEC-070 §3과 그 Follow-up의 합승, DEC-143 §1·§3, DEC-146 §1을 고친다)

**누가 언제 쓰는가:** 참가 신청서를 처음 만드는 운영자가 "신청서 만들기"를 누를 때. 무엇을 어디까지 물어야 할지 모르므로 완성된 신청서를 참가자 화면 그대로 보고 고른다.

### Decision

1. **"신청서 만들기"는 예시 창을 연다.** 행사 종류에 맞는 예시만 다섯 개쯤, 서로 다른 모양으로 보인다. 하나를 통째로 가져온 뒤 필요 없는 질문을 끈다. 날짜가 없는 행사는 전처럼 바로 만든다.
2. **신청이 들어오기 전에는 "신청 열기" 옆의 "신청서 예시 가져오기"로 다른 예시로 바꿀 수 있다.** 지금 질문이 사라지므로 한 번 묻는다. 신청이 들어온 뒤에는 버튼이 없다. 처음에는 질문 목록 머리글의 작은 "예시"였는데 눈에 띄지 않아 옮겼다(사용자 2026-12-24).
3. **예시는 새 질문 방식이 아니다.** 신청서 설정·질문 묶음·직접 질문의 조합이고 `formExamples.ts` 한 파일에 있다. 가져온 뒤에는 저장된 값만 쓴다(DEC-003).
4. **운영에 바로 쓰지 않는 개인 질문은 예시에 넣지 않는다.** 알레르기·복용약은 아이에게만 묻는다.
5. **자동 질문의 규칙을 고친다.**
   - 자차로 온 사람은 자차로 가므로 오는 길을 묻지 않는다(그대로). 카풀로 온 사람은 따로 갈 수 있으므로 묻고, 오는 길 보기에 카풀을 더한다.
   - 함께 출발해 따로 돌아오는 것도, 그 반대도 부분 참석이다. 갈 때와 올 때 단체 차량을 따로 판단하고, 참가자 화면은 도착·출발을 고른 뒤에 이동과 숙박을 묻는다. 고른 기간의 양끝은 "처음부터"·"끝까지"로 읽는다.
   - 교회 차량만 받으면 "따로 이동해요"가 있다. 단체 이동 차량만 받으면 탈 수 있는 사람에게만 묻는다.
   - 같은 날 왔다 가는 사람에게는 숙박을 묻지 않는다. 숙박을 묻는 신청서는 부분 참석 메모에서 숙박을 또 묻지 않는다.
   - 구분은 맨 앞에서 묻고, 또래(나이·학년)는 참가자에게만 묻는다. 교사에게는 "아이 이름"·"보호자 전화"가 "이름"·"전화"로 보인다.
   - 알레르기나 복용약이 있다고 한 아이에게만 내용과 건강 정보 동의를 묻는다. 해외 행사는 여권이 있을 때만 여권 정보를 묻고, 비상 연락처는 누구인지 함께 받는다.
6. **이미 만든 신청서는 바뀌지 않는다.** 신청서 설정에 규칙 번호 `version`을 둔다. 없으면 예전 규칙(1)이고 설정을 다시 저장해도 그대로다. 신청 전에 예시로 바꾸면 지금 규칙(2)이 된다. 지난 행사를 복사한 신청서도 원본의 규칙을 따른다.

### Alternatives

- **모든 종류의 예시를 한꺼번에 보이기:** 맞지 않는 예시까지 읽어야 한다. 사용자가 맞는 것만 다양하게 보이는 쪽을 골랐다.
- **예시를 서버에 저장하기:** 운영자가 예시를 고치지 않으므로 화면 표로 충분하다.
- **예전 신청서도 새 규칙으로 바꾸기:** 신청을 받는 중인 신청서의 질문이 저절로 바뀐다.

### Consequences

- DB: V80이 `fields_system_shape`를 풀어 `COHORT`가 조건을 가질 수 있다. 저장된 값은 바뀌지 않는다.
- 서버: `FormSetup.version`, `FormPreset`·`FormSetupPlan`의 규칙, 집계의 오는 길. 계약은 [api.md](../../backend/docs/api.md).
- 화면: `ExampleDialog.tsx`, `formExamples.ts`, 참가자 화면 `apply/screenFields.ts`. 예시마다 모든 답 조합을 따라가는 `formExamples.test.ts`가 허점을 막는다.

---

## DEC-149 — 일정표를 AI가 새로 짠다. 예전 일정표나 메모를 넣으면 참고하고, "붙여넣기"는 같은 화면의 "그대로 옮기기"가 된다

**Date:** 2026-12-24

**Status:** PROPOSED (사용자 요청 2026-12-24: "붙여넣기 기능을 좀 더 디벨롭해서 AI로 일정표 만들기", "예전에 했었던 행사 일정표 붙여넣으면 참고도 하는거지". 화면은 PR 검토에서 확인받는다. 작업 [#1376](https://github.com/BeomhyunPark/SCENE/issues/1376))

### Context

[DEC-104](#dec-104--일정표-붙여넣기는-운영자가-붙여-넣은-일정표-글을-claude-api로-한-번-보내-일차별-항목-초안을-받고-코드가-시각일차를-검사한-표에서-운영자가-골라-작업본에-더한다)의 붙여넣기는 이미 있는 일정표를 옮기기만 한다. 일정표가 아직 없는 운영자는 빈 표에서 하나씩 만들어야 한다. 예전 일정표를 붙여 넣어도 날짜와 기간이 다르면 기간 밖 줄을 손으로 고쳐야 했다.

### Decision

1. **누가 언제.** `SCHEDULE_WRITE`가 있는 운영자가 일정표를 처음 짤 때 일정표의 "AI로 만들기"를 누른다. 화면 안에서 **"새로 짜기"**(기본)와 **"그대로 옮기기"**(DEC-104 그대로)를 고른다. 주소는 그대로 `/events/{eventId}/schedule/paste`다. 둘을 운영자가 고르는 이유: AI가 알아서 판단하면 옮기려던 일정표에 없는 일정이 섞일 수 있다.
2. **새로 짜기는 아무것도 넣지 않아도 된다.** 예전 행사 일정표(글·사진)나 이번 행사 메모를 넣으면 그것을 먼저 따른다. 메모가 지난 일정표보다 앞선다. 지난 일정표는 흐름·시각·이름만 본으로 삼고 이번 일차에 맞추며, 지난 사람 이름과 주제는 옮기지 않는다.
3. **보내는 것:** 행사 이름·종류·장소·일차·날마다 모이는지·행사 낱말(DEC-142)·행사 개요의 목적과 대상·이미 있는 일정(시각과 제목)·넣은 글과 사진. 글은 모두 `ContactMask`로 연락처를 가린다. 참가자·운영자 정보는 보내지 않는다. 돌아온 줄의 연락처는 지운다. DEC-104가 보내지 않기로 한 "이미 있는 일정"은 새로 짤 때만 보낸다. 겹치지 않게 짜려면 필요하다.
4. **모르는 것은 지어내지 않는다.** 내용을 알 수 없는 시간은 "오전 프로그램"처럼 넓은 말로 둔다. 장소·강사·교통편은 자료에 있을 때만 쓴다.
5. **한 줄씩 바로 보인다**(#1363과 같은 방식). 줄마다 DEC-104 §3의 코드 검사를 거친다. 끊기면 받은 줄은 남고, 크레딧은 끝까지 받았을 때만 차감한다.
6. **저장은 DEC-104 §4 그대로다.** 고른 줄만 작업본에 더하고 공개하지 않는다. 겹치는 줄은 "이미 있음"으로 빼 둔다(§5).
7. **모델 설정·상한은 기능 이름 `SCHEDULE_DRAFT`로 따로 둔다**(`SCENE_AI_MODELS_SCHEDULEDRAFT`). DB 변경은 없다.

### Consequences

- 서버: `event/schedule/paste/ScheduleDraft`·`ScheduleDraftModel`·`AnthropicScheduleDraftModel`. 할 일 추천이 쓰던 한 건씩 보내기는 `app.scene.ai`의 `AiEventStream`·`FinishedItems`로 옮겨 같이 쓴다. 화면: `SchedulePaste.tsx`. nginx: 사진을 받는 주소에 `schedule-draft/stream`을 더했다.
- 확인하지 못한 것: 실제 AI 답의 품질과 걸리는 시간(작업 환경에 키가 없다). 배포 뒤 운영 로그 `schedule draft ok … firstMs= ms=`와 실제 사용으로 본다.

### Follow-up 2026-12-24 — 빈칸 대신 눌러서 답한다 ([#1414](https://github.com/BeomhyunPark/SCENE/issues/1414))

사용자: "그냥 공란 하나 딱 있어서 뭘 해야할지 막막한거 같은 느낌이야". "새로 짜기"의 첫 화면을 질문으로 바꾼다.

1. 묻는 것은 셋이다: 시간, 꼭 넣을 것, 하루 일정(여유 있게·보통·알차게). 모두 건너뛸 수 있다. 날짜·장소·시간대는 행사 정보를 쓰고 다시 묻지 않는다.
2. 시간은 행사 시간대에 따라 다르다. 국내 행사는 모이는 시간과 마치는 시간, 해외 행사는 가는 편과 오는 편의 출발 시각이다. 비행기는 항공권에 적힌 시각 하나만 넣으면 한국 시간과 현지 시간을 둘 다 보여 준다(사용자: "한국시간 현지시간 둘다 보여주는 거어때").
3. "꼭 넣을 것"에는 통상적인 것만 두고 나머지는 직접 추가한다. 모임과 조는 행사 낱말(DEC-142)을 따른다. "경건회"처럼 쓰지 않는 교회도 많은 말은 버튼에 두지 않고, AI도 자료나 답에 있을 때만 쓴다(사용자: "이 말을 안쓰는 교회도 많아").
4. 메모는 작은 칸으로 줄이고, 예전 일정표는 버튼을 눌러 따로 붙여 넣는다. AI에는 둘을 구분해 보낸다.

---

## DEC-148 — 동의 문항은 신청서 맨 끝에 둔다

**Status:** CONFIRMED (사용자 2026-12-24: "개인정보 수집 및 이용 문항 같은 경우는 무조건 마지막을 고정해주셈")

**누가 언제 쓰는가:** 운영자가 신청서에 질문을 더하거나 순서를 바꿀 때, 참가자가 신청할 때.

### Decision

1. **`동의 체크` 질문은 모두 맨 끝이다.** 일반 개인정보 동의가 가장 마지막이고, 보호자·건강 정보 동의는 그 앞이다.
2. **운영자는 동의 질문을 옮기거나 그 아래로 다른 질문을 내릴 수 없다.**
3. **다른 질문의 조건이 가리키는 동의는 제자리에 둔다.** 조건은 앞 질문만 가리킨다.

### Consequences

- DB 변경은 없다. 저장된 순서는 그대로 두고 읽을 때 동의를 끝으로 보낸다. 이미 만든 신청서에도 바로 적용된다.

## DEC-147 — 날짜로 받는 부분 참석에서 고른 날을 모두 참석으로 볼지는 운영자가 정한다

**Status:** CONFIRMED (사용자 2026-12-23: "저거는 사용자가 그렇게 할지 말지 의사결정해서 할 문제지", 이 결정은 #1355. DEC-074 Follow-up 2026-12-21의 `DAYS`를 고친다)

**누가 언제 쓰는가:** 성경학교·워크숍처럼 날마다 오가는 행사의 운영자가 신청서 설정에서 부분 참석을 받을 때.

### Decision

1. **설정 카드에서 둘 중 하나를 고른다.** "날짜만 묻고, 그날은 모두 참석으로 집계"(`DAYS`, 처음 값)와 "날짜마다 참석할 프로그램도 묻기"(`DAY_SLOTS`). 신청이 들어온 뒤에는 바꿀 수 없다(DEC-074 §6).
2. **`DAY_SLOTS`는 고른 칸만 센다.** `MEALS`에 날마다 칸을 보여 주고, 도착·출발 시각과 숙박하는 밤은 묻지 않는다. 부분 참석자는 `DAYS`처럼 0박이다.
3. **도착~출발로 받는 행사(수련회·캠프)는 그대로다.**

### Alternatives

- **옛 `SLOTS`를 다시 고르게 하기:** 날마다 집에 가는 행사에서도 도착·출발 시각과 숙박하는 밤을 묻게 된다.

### Consequences

- DB 변경은 없다(신청서 설정 JSON의 `attendance.mode` 값 하나). 저장된 신청서는 바뀌지 않는다.
- 날짜 수 × 칸이 50개를 넘는 행사는 `DAY_SLOTS`를 저장할 수 없다. 기간을 늘려 넘치면 `DAYS`로 바뀐다(#1336).

## DEC-146 — 신청서를 만들면 행사에 맞는 질문과 개인정보 동의가 바로 생기고, 동의 문구는 그 행사가 하는 일만 말한다

**Status:** CONFIRMED (사용자 2026-12-22 "그대로 하고 나머지 다 고쳐버려", 12/22 전체 점검 목록 2·3·7·8·11번, 이 결정은 #1344. DEC-070·DEC-129·DEC-140을 고친다)

**누가 언제 쓰는가:** 행사를 만든 운영자가 "신청서 만들기"를 누를 때. 그대로 "신청 열기"를 눌러도 동의와 필요한 질문이 빠지지 않는다.

### Decision

1. **"신청서 만들기"가 질문까지 만든다.** 종류의 처음 값(DEC-140)으로 신청서 설정을 바로 저장한다. 넓은 화면은 설정을 옆에 열어 두어 고칠 수 있게 하고, 휴대폰은 만든 질문 목록을 보여 준다. 날짜가 없는 행사는 날짜를 넣고 "질문 만들기"를 누를 때 같은 일을 한다.
2. **질문이 없는 신청서는 열기 전에 질문부터 만든다.** 설정을 저장한 적이 없고 개인정보 동의도 없는 신청서에서 "신청 열기"나 신청 기간 저장을 누르면 설정을 열고 "질문을 먼저 만들어 주세요."라고 말한다. 동의까지 직접 만든 신청서와 이미 신청을 받은 신청서는 그대로 열린다. 화면에서만 막고 서버 규칙은 두지 않는다.
3. **성경학교·캠프는 보호자·아이 정보 묶음을 처음부터 넣는다.** `eventKinds.ts`의 `startBundles`가 정한다. 해외 묶음은 전처럼 제안만 한다. 나이나 학년을 기본 질문으로 묻는 행사에는 "나이·학년"을 또 넣지 않는다. 개인정보 동의는 맨 끝에 둔다.
4. **동의 문구는 행사가 하는 일만 말한다.** 조 편성을 켰으면 "반 배정"처럼 행사의 낱말로, 숙박·식사·이동은 기능을 켰거나 신청서에서 물을 때만 넣고, "현장 확인 등"으로 끝낸다. 수련회와 종류 없는 행사의 문구는 전과 같다. 운영자가 고친 문구는 바꾸지 않는다.
5. **신청서 설정에서 겹치거나 못 쓰는 칸을 뺀다.** 기본 질문이 이미 "소속"인 워크숍에는 두 번째 "소속"을 보이지 않는다(켜 둔 신청서에는 "소속 단위"로 보인다). 부분 참석을 받지 않는 종류에는 도착·출발 시점에 맞는 차량 설정을 보이지 않는다.

### Alternatives

- **서버가 동의 없는 신청서를 거절하기:** 이미 쓰는 신청서를 닫았다 다시 열 때 막힐 수 있어 화면에서만 안내한다.
- **기능을 켤 때마다 동의 문구 바꾸기:** 신청을 받는 중에 동의 내용이 저절로 바뀐다. 설정을 저장하거나 행사 낱말을 바꿀 때만 맞춘다.

### Consequences

- DB 변경 없음. 이미 만든 신청서는 설정을 다시 저장할 때 동의 문구만 새로 맞춘다.
- 질문은 여러 요청으로 만든다. 중간에 끊기면 만든 데까지 남고, 빠진 묶음은 "질문 묶음 추가"로 넣는다.

---

## DEC-140 — 행사 종류마다 "틀"을 하나 두고, 제안과 처음 값은 모두 거기서 나온다

**Status:** CONFIRMED (사용자 2026-12-21: "만드는 사람이 무슨 행사를 골랐냐에 따라 어떻게 제안하고 만들어질지가 더 중요하다", 상위 #1296, 이 결정은 #1297)

**누가 언제 쓰는가:** 행사를 만드는 운영자가 종류를 고른 뒤 기능을 켜고 신청서를 처음 만들 때. 수련회가 아닌 행사(성경학교, 비전트립, 워크숍 등)에서 수련회용 질문을 하나씩 끄지 않아도 된다.

### Decision

1. **종류별 틀은 한 파일이다.** `frontend/src/api/eventKinds.ts`가 종류마다 제안할 기능, 신청서 설정의 처음 값, 질문 문구가 부르는 장소, 먼저 보이는 질문 묶음, 팀 이름 제안, 데려간 사람을 묻는지, 이틀 이상일 때 숙소 업무를 제안하는지를 적는다. 기능 추천·신청서 문구·질문 묶음·팀 제안·귀가 인계·준비 업무 템플릿은 종류를 직접 읽지 않고 이 표를 읽는다.
2. **틀은 제안과 처음 값만 정한다(DEC-003 그대로).** 운영자가 신청서 설정을 저장하면 그 뒤로는 저장된 값만 쓴다. 서버는 종류로 나누지 않는다.
3. **수련회와 종류 없는 옛 행사는 전과 같다.** 신청서 설정의 처음 값, 문구, 추천 기능, 준비 업무가 그대로이고 테스트(`setupStart.test.ts`)로 고정한다.
4. **신청서의 숙박·이동은 켠 기능을 따른다.** 수련회 밖의 종류는 숙소를 켰을 때만 "통근자 숙박 제외 받기"가, 차량을 켰을 때만 "운영하는 이동 수단"이 보이고 켜진 채 시작한다. 함께 이동하는 비전트립·단기선교와 워크숍은 이동 수단을 묻지 않는다. 아이 행사는 부모가 데려오고 데려가므로(사용자 2026-12-21) 성경학교는 이동 수단을 묻지 않고, 캠프는 차량을 켰을 때 "단체 이동 차량"만 켜진 채 시작한다. 이미 켜 둔 신청서에서는 끌 수 있도록 계속 보인다.
5. **일차별 칸의 처음 모양은 종류가 정한다.** 수련회·캠프는 전과 같고(첫날 저녁·집회로 시작), 성경학교·아웃리치·워크숍·기타는 날마다 점심, 비전트립·단기선교는 날마다 세 끼다.
6. **부분 참석은 성경학교·비전트립·단기선교·기타에서 꺼진 채 시작한다.**
7. **성경학교는 이틀 이상이어도 "숙소 확정" 업무를 제안하지 않고 장소 예약도 앞당기지 않는다.**

### Alternatives

- **서버가 종류별 기본 설정을 내려 주기:** DEC-003과 어긋나고, 지금은 처음 값만 필요해서 화면 표로 충분하다.
- **종류마다 신청서 화면을 따로 만들기:** 같은 설정 카드를 종류 수만큼 유지해야 한다.

### Consequences

- DB·서버 변경 없음. 이미 만든 신청서는 바뀌지 않는다.
- 날짜를 바꿔 서버가 일차 표를 다시 맞출 때(DEC-092) 새로 생기는 가운데 날은 서버의 수련회 모양을 따른다. 화면에서 확인하고 저장한다.
- 남은 것(#1296의 다른 하위 이슈): 낱말(또래·집회·조·조장) 저장, 참가자 구분, 날마다 도착·귀가, 아이 정보 묶음, 동의 문구.

---

## DEC-141 — 아이 정보는 나이부터 묻고, 보호자 전화는 한 번만 받고, 형제는 보호자 답을 이어 받는다

**Date:** 2026-12-21

**Status:** PROPOSED (사용자 2026-12-21 "토큰 넉넉하니까 싹 고치자", 상위 [#1296](https://github.com/BeomhyunPark/SCENE/issues/1296), 이 결정은 [#1298](https://github.com/BeomhyunPark/SCENE/issues/1298). DEC-129·DEC-130을 고친다)

**누가 언제 쓰는가:** 유치부·초등부 성경학교나 캠프 운영자가 "질문 묶음 추가"로 보호자·아이 정보를 넣을 때, 그리고 보호자가 첫째를 신청한 뒤 "한 명 더 신청하기"로 둘째를 신청할 때.

### Decision

1. **아이 정보의 학년 질문은 "나이·학년"이다.** 보기는 4세·5세·6세·7세, 초1~초6, 중1~중3이다. 미취학 한 칸으로는 유치부를 나눌 수 없었다. 이미 "학년" 질문이 있는 신청서에는 다시 넣지 않는다. 반은 묻지 않는다. 반은 운영자가 조 편성으로 정한다(낱말 "반·교사"는 #1302).
2. **보호자 묶음은 보호자 이름·관계 두 개다.** 보호자는 신청서의 기본 질문 "전화"에 자기 번호를 쓰므로 비상 연락처를 따로 묻지 않는다. 묶음을 넣을 때 기본 질문의 제목이 아직 처음 그대로("전화")면 "보호자 전화"로 바꾼다. 같은 식으로 아이 정보를 넣을 때 "이름"은 "아이 이름"이 된다. 운영자가 이미 고친 제목은 그대로 둔다. 해외 묶음의 비상 연락처는 그대로다.
3. **"한 명 더 신청하기"는 전화와 보호자 답을 채워서 연다(DEC-130 §7 확장).** 전화, "보호자"로 시작하는 질문, 비상 연락처의 답만 넘긴다. 질문은 제목(공백 무시)으로, 드롭다운 답은 보기 문구로 맞춘다. 아이 이름·나이·알레르기 같은 아이 자신의 답은 넘기지 않는다. 넘긴 답은 고칠 수 있다.
4. **화면에 설명 문장은 늘리지 않는다.** 바뀐 것은 질문 제목과 보기뿐이다.

### Consequences

- DB·서버·API 변경 없음. 제목 바꾸기는 기존 질문 수정 API(PATCH …/fields/{fieldId})를 쓴다.
- 이미 만든 신청서(2027년 2월 수련회 포함)는 운영자가 묶음을 다시 고르지 않는 한 그대로다. 묶음을 고르지 않은 신청서의 "한 명 더 신청하기"는 전처럼 전화만 채운다.
- 화면: `formBuilder/questionBundles.ts`(`baseRewording`, `bundleDone`), `EventRegistrationSetup`(`addBundle`), `apply/carryOver.ts`, `PublicApply`, `participant/MeTab`.
- 되돌리기: 코드만 되돌리면 된다. 이미 넣은 질문과 바뀐 제목은 보통 질문처럼 남는다.

## DEC-145 — 소속 단위 이름과 일차별 식사·예배 칸을 운영자가 정한다

**Status:** CONFIRMED (사용자 2026-12-21: "지금은 너무 우리 수련회 위주로 하드코딩 되어있는거같아", 칸은 "칸을 직접 추가하고 이름 정하기"를 고름, #1320)

**누가 언제 쓰는가:** 성경학교나 다른 교회 청년부 행사를 만드는 운영자가 신청서 설정을 처음 채울 때. 성경학교는 반, 청년부는 목장·순을 쓰고, 하루가 아침부터 시작하지 않거나 간식·오전 예배가 있다.

### Decision

1. **소속은 체크 하나("소속")와 단위 이름이다.** 첫 단위(저장 키 `middleGroup`)와 아래 단위(`cell`)의 이름을 `middleGroupWord`·`cellWord`로 신청서 설정에 저장한다. 비어 있으면 중그룹·셀이다. 질문 제목·설명, 조 편성 필터가 이 이름을 따른다.
2. **일차 표의 칸은 `columns`로 저장한다.** 칸마다 키·이름·종류·시각. 기본 네 칸(`breakfast`·`lunch`·`dinner`·`worship`)은 이름과 시각만 바꾸고 뺄 수 있고, 새 칸은 `c…` 키로 식사(식수에 셈) 또는 예배(식수에 안 셈)를 고른다. 칸은 시각 순이고 최대 6칸, 체크한 칸은 모두 합쳐 50개까지다.
3. **보기 id는 `opt_d<일차>_<칸 키>`다.** 이름을 바꿔도 받은 답이 그대로 이어진다. 새 칸 키는 무작위라 뺀 칸의 답이 새 칸으로 넘어가지 않는다.
4. **처음 값은 종류가 정한다(DEC-140 표).** 성경학교는 소속 "반", 예배(10:00)·점심 두 칸. 나머지 종류는 중그룹·셀, 네 칸 그대로다.
6. **단위마다 받는 방식을 고른다(사용자 2026-12-21: "둘다 직접 적을수도있고").** "직접 적기"(목록 없음, 짧은 답)와 "목록에서 고르기"(운영자가 적은 목록). 처음은 직접 적기로, 이전과 같다.
7. **새가족 보기는 선택이다(사용자 2026-12-21: "새가족 자체가 그룹이 있는 교회도 있고").** `newcomerOption`이 켜져 있으면 첫 목록 끝에 "새가족"(예전 "새가족 (등반X)")이 붙고 고르면 새가족으로 분류한다. 교회에 새가족 그룹이 따로 있으면 목록에 적고 이 선택을 끈다. 없으면 켠 값(이전 설정)이고, 아이 행사(성경학교·캠프)는 꺼진 채 시작한다.
5. **DB 변경 없음.** 신청서 설정 JSON에 들어가고, 기본값과 같으면 키를 쓰지 않아 수련회·종류 없는 행사의 저장 내용은 이전과 같다.

### Alternatives

- **네 칸 그대로 두고 이름만 바꾸기:** 간식, 하루 두 번 예배를 담을 수 없다(사용자가 고르지 않음).
- **일정표 항목에서 칸을 만들기:** 일정표는 신청서보다 늦게 채워지는 일이 많고, 신청 전에 칸이 정해져야 한다.

### Consequences

- 부분 참석 범위·식수·도착 현황은 칸 순서를 설정에서 읽는다(`MealSlots.order(days, id)`).
- 이미 만든 신청서의 "새가족 (등반X)" 보기는 다음 설정 저장 때 "새가족"으로 바뀐다(운영자가 고친 이름은 그대로). 보기 id(`opt_newcomer`)는 같아 받은 답과 분류는 그대로다.

## DEC-144 — 며칠짜리 낮 행사는 도착·귀가를 날마다 받는다. 행사마다 저장하고, 성경학교만 날마다로 시작한다

**Date:** 2026-12-21

**Status:** PROPOSED (사용자 2026-12-21 "수련회는 수련회대로 깨지지 않게, 다른 행사는 다른 행사대로 할 수 있게 싹 다 고쳐", "토큰 넉넉하니까 싹 고치자". 상위 [#1296](https://github.com/BeomhyunPark/SCENE/issues/1296), 이 결정은 [#1305](https://github.com/BeomhyunPark/SCENE/issues/1305))

### Context

도착 체크인(DEC-071)과 떠남(DEC-117)은 참가자당 행 하나(`checkins_one_per_participant`, `departures_one_per_participant`)라 행사 전체에 한 번만 남는다. 사흘짜리 낮 성경학교는 아이가 날마다 아침에 오고 오후에 보호자와 집에 가는데, 둘째 날부터는 "이미 체크인"이라 기록할 수 없다(12/21 유치부 성경학교 점검). 2월 수련회(2027-02-25~27)는 한 번 도착해 끝날 때 떠나므로 지금 그대로여야 한다. 1/31 뒤에는 DB를 바꾸지 않는다.

**누가 언제 쓰는가:** 성경학교 교사가 날마다 아침 현장 운영 화면에서 아이를 도착 체크하고, 오후에 데려간 사람을 적어 귀가를 누른다. 그 화면의 수는 그날 것이다.

### Decision

1. **행사마다 `events.check_in_daily`(V77, 기본 `false`).** `true`면 도착·떠남을 행사일마다 한 번씩 받는다. 행사 상세 `checkInDaily`, 만들기·수정 `PATCH`로 정한다.
2. **유형은 처음 값만.** 화면이 성경학교를 만들 때만 `true`를 보낸다. 서버는 유형을 보지 않는다(DEC-003). 복제는 원래 행사 값을 가져온다. V77은 이미 있는 며칠짜리 성경학교 중 도착 기록이 없는 행사만 `true`로 둔다.
3. **표는 그대로, 날은 기록 시각으로.** 현재 행 하나를 날마다 다시 쓰고 날마다의 기록은 이력에 남는다. 오늘은 행사 시간대의 오늘 0시부터이고 그 전 기록은 지난 날 기록이다. 그래서 `checkins`·`departures`·이력 표와 제약은 바뀌지 않는다.
4. **오늘 것만 센다.** 현장 운영 현황·명단, 식수·도착 상태, 참가 현황 표의 도착, 조장 화면, 참가자 QR 화면이 오늘 도착·떠남만 본다. 오늘 온 사람은 모두 그날 귀가 예정이다. 조·방 공개처럼 "한 번이라도 왔는가"를 보는 곳은 그대로다.
5. **지난 날 기록은 고치지 않는다.** 취소는 `409 OTHER_DAY`다.
6. **화면.** 행사 설정의 행사 정보에 "도착·귀가"(행사 동안 한 번 / 날마다)를 둔다. 현장 운영을 켠 이틀 이상 행사이고, 날마다로 정했거나 유형이 수련회·없음이 아닐 때만 보인다. 현장 운영 머리에 그날 날짜("7월 21일")만 둔다. 설명 문장은 두지 않는다.

### Alternatives

- **행에 `event_day` 열을 더하고 하루 한 행:** 참가자당 하나 제약과 그 행을 읽는 모든 곳(조·표·식수·공개)을 바꿔야 하고, 수련회 행도 손대게 된다. 기록 시각으로 날을 정하면 표를 그대로 둘 수 있다.
- **유형으로 서버가 정하기(성경학교면 날마다):** DEC-003과 어긋나고, 낮 캠프·워크숍은 운영자가 고를 수 없다.
- **3월로 미루기(계획 3단계):** 사용자가 1월 전에 모두 고치기로 했고, DB 변경은 1/31 전이어야 한다.

### Consequences

- 서버: V77(`events.check_in_daily`). `CheckInDay.since`, `CheckInToday`. 계약: [api.md "날마다 도착·귀가"](../../backend/docs/api.md).
- 화면: `EventInfoForm`(도착·귀가 선택), `EventCreate`(성경학교면 날마다), `EventField`(그날 날짜), 목업 서버.
- 2월 수련회와 유형 없는 행사: `false`라 모든 읽기·쓰기가 전과 같다.
- 되돌리기: 코드를 되돌려도 V77 열은 남는다(무해). 날마다 행사는 마지막 기록이 현재 행이라 한 번 방식으로도 읽힌다.

## DEC-143 — 신청서가 "참가자/교사·스태프"를 먼저 묻고, 교사는 보호자·아이 질문 없이 신청해 조장·부조장이 된다. 부조장도 조원 현황을 본다

**Status:** CONFIRMED (계획 문서의 2단계 항목, 상위 #1296, 이 결정은 #1303. 사용자 2026-12-21 "싹 고치자")

**누가 언제 쓰는가:** 성경학교·캠프 운영자가 아이와 교사를 같은 신청 링크로 받을 때. 교사는 "교사·스태프"를 고르면 보호자 이름·관계, 학년, 사진 동의를 묻지 않는다. 운영자는 조 편성의 조장 정하기에서 교사를 먼저 보고 반 교사(조장)와 보조 교사(부조장)로 정한다. 부조장 교사도 휴대폰에서 반 아이들 도착·귀가를 본다.

### Decision

1. **구분은 신청서 질문 하나다.** 신청서 설정의 "참가자·교사 구분"을 켜면 자동 질문 `ROLE`("구분", 보기 "참가자" `opt_participant`·"교사·스태프" `opt_staff`, 필수)이 이름·전화·또래 바로 뒤에 생긴다. 답이 저장되는 곳은 그 답 하나다(성별 `GENDER`와 같은 방식). 따로 참가자 표에 칸을 두지 않아 운영자가 같은 것을 두 번 정하지 않는다. 운영자가 신청 상세에서 답을 고치면 구분도 바뀐다. DB 표 변경은 없다.
2. **종류가 처음 값을 정한다(DEC-140).** 성경학교·캠프는 켜진 채, 나머지와 수련회·종류 없는 행사는 꺼진 채 시작한다. 수련회 신청서 설정과 질문은 전과 같다.
3. **보호자·아이 질문은 참가자에게만.** 구분이 있는 신청서에 질문 묶음 "보호자"·"아이 정보"를 더하면 아이에 관한 질문(보호자 이름, 보호자 관계, 학년, 사진 촬영·게시 동의)은 구분 = 참가자일 때만 보인다(DEC-068 조건). 비상 연락처와 알레르기·복용약은 교사에게도 묻는다. 묶음을 먼저 넣고 구분을 나중에 켜도 같은 조건이 붙는다. 신청이 들어온 신청서는 조건을 바꿀 수 없어서(DEC-068) 붙이지 않는다.
4. **구분을 끄면 모두에게 다시 묻는다.** 신청 전이면 구분을 가리키는 조건을 지우고 구분 질문을 없앤다. 신청이 들어온 뒤에는 조건이 답과 함께 저장되어 있어 끌 수 없다(`FIELD_LOCKED`, 화면은 체크를 막는다).
5. **조 편성.** 편성판 참가자에 `staff`가 붙고 화면은 조장·부조장이 아닌 교사에게 "교사·스태프"를 표시한다. 조장 정하기 후보 목록은 교사를 먼저 보인다. 자동 편성(DEC-103)은 미배정 교사를 넣지 않는다. 교사는 손으로 넣는다. 식수·명찰·신청자 목록에는 다른 참가자와 같이 잡힌다.
6. **부조장도 조원 현황을 본다.** 반에 교사가 둘이면 둘 다 같은 아이들을 돌본다. DEC-112 §7을 바꿔 부조장도 `leaderView`와 조원 상세(연락처 열람 기록 포함, DEC-083)를 받고, 체크인 전에도 내 조를 본다(DEC-110 §3 예외). `leaderView.members[].me`가 읽는 사람을 가리킨다. `leader`는 그대로 조장 표시다.

### Alternatives

- **참가자 표에 구분 칸(`participants.role`) 추가:** 답과 칸 두 곳을 맞춰야 하고, 운영자 수정·신청 수정·추가 신청마다 따로 써야 한다. 성별처럼 답을 읽는 쪽이 한 곳에서 정한다는 원칙에 맞다.
- **교사는 운영 멤버로만 두기:** 식수·명찰·조 편성에 같이 잡혀야 해서 명단 안 구분을 골랐다(계획 문서 추천).
- **신청서를 둘로 나누기:** 행사마다 신청서 하나(DEC-068)를 바꿔야 한다.

### Consequences

- 서버: `FormSetup.roles`(없으면 저장된 값, 처음엔 false), 자동 질문 `ROLE`, 구분을 끌 때 조건 풀기(`FormSetupPlan.released`), 편성판 `participants[].staff`, 자동 편성에서 교사 제외, 부조장 `leaderView`·조원 상세·체크인 전 공개. 계약은 [api.md](../../backend/docs/api.md).
- 화면: `eventKinds.ts`의 `form.roles`, 신청서 설정의 "참가자·교사 구분", 질문 묶음 조건(`questionBundles.ts`), 편성판·조장 정하기의 "교사·스태프", 참가자 조원 현황(부조장).
- 구분 보기 이름은 운영자가 바꿀 수 있지만 편성판 표시는 "교사·스태프"로 고정이다.

## DEC-142 — 행사마다 낱말(또래·집회·조)을 저장하고 모든 화면이 그 낱말을 따른다

**Status:** CONFIRMED (사용자 2026-12-21: "그냥 토큰 넉넉하니까 싹 고치자", 상위 #1296, 이 결정은 #1302)

**누가 언제 쓰는가:** 성경학교·캠프·비전트립·워크숍을 만드는 운영자와 그 행사의 참가자. 성경학교 교사는 "반·교사·나이·예배"로, 비전트립은 "팀·팀장"으로 화면을 본다.

### Decision

1. **낱말 셋을 행사에 저장한다.** 나이 표기(또래·나이·학년·소속), 모임 칸(집회·예배·세션·모임), 묶음 이름(조·조장, 반·교사, 팀·팀장). `events`의 세 칸(V75)이고 빈 값은 또래·집회·조다.
2. **처음 값은 종류가 정한다(DEC-140 표).** 캠프 학년·모임·조, 성경학교 나이·예배·반, 비전트립·단기선교·아웃리치 또래·모임·팀, 워크숍 소속·세션·조. 수련회·기타·종류 없는 행사는 또래·집회·조로 지금과 같다. 행사 설정에서 바꿀 수 있다.
3. **서버는 저장된 낱말만 읽는다(DEC-003).** 새 신청서의 나이 질문, 신청서 설정이 만드는 집회 칸 질문, 기본 조 이름, 조 편성 공개 알림이 낱말을 따른다.
4. **화면은 앱이 쓴 문장만 바꾼다.** 사람이 적은 이름(조 이름, 참가자 이름)은 그대로다. 조사도 낱말에 맞춘다("조가" → "반이").
5. **신청이 들어온 뒤에는 나이 표기를 바꿀 수 없다.** 이미 받은 답의 뜻이 바뀌기 때문이다. 모임 칸과 묶음 이름은 언제든 바꿀 수 있고, 묶음 이름을 바꾸면 기본 이름 조("1조")만 새 낱말("1반")로 바뀐다.

### Alternatives

- **종류를 보고 화면마다 낱말을 고르기:** 서버가 종류로 나누게 되고(DEC-003과 어긋남), 수련회를 고른 행사에서 "반"을 쓰고 싶을 때 방법이 없다.
- **낱말을 자유 입력으로 받기:** 조사와 신청서 질문 형식(나이는 숫자, 학년은 글)을 맞출 수 없다.

### Consequences

- 이미 만든 행사는 모두 또래·집회·조다.
- 비전트립·아웃리치처럼 참가자 묶음이 "팀"인 행사에서 조 편성과 운영진 팀 기능(#1273)을 함께 켜면, 운영진 쪽은 "운영팀"으로 보인다(사용자 2026-12-21). 그런 종류에는 운영진 팀 기능을 추천하지 않는다. "준비팀"은 팀을 정하지 않은 업무의 이름이라 쓰지 않는다.
- 명찰 템플릿의 자리 표시(`{조}`·`{또래}`)와 AI 공지 다듬기에 넘기는 받는 사람 이름은 아직 기본 낱말이다.
