# SCENE 프로젝트 문서

이 디렉터리는 제품·설계 결정의 baseline이다. 교회 Event의 준비·참가·현장 운영을 지원하며, 상시 교적·목양·출석관리 중심의 Church Management System(CMS)을 목표로 하지 않는다.

실행되는 서버는 [backend/](../backend/)다. 소스 위치는 [백엔드 소스 안내](../backend/docs/source-guide.md), 지금 받는 HTTP는 [Operator API](../backend/docs/api.md)를 본다. 아래 설계 문서에 남은 "implementation 전"은 그 문서를 적을 때의 상태다.

## Documents

- [Project Context](product/PROJECT_CONTEXT.md)
- [Product Definition](product/PRODUCT_DEFINITION.md) · [Product Decisions](product/PRODUCT_DECISIONS.md)
- [역할별 접근·작업 권한 검토 결과](product/access-policy-review.md)
- [Owner·위임·탈퇴 검토](product/owner-handover-review.md)
- [조직 생성·가입·초대 검토 결과](product/organization-entry-review.md)
- [조 편성 저장·공개·참가자 안내 검토 결과](product/group-publication-review.md)
- [조 편성 변경·동시 수정·실패 복구 검토 결과](product/group-change-recovery-review.md)
- [행사 종료·보관·재개 검토 결과](product/event-lifecycle-review.md)
- [Export·보존·삭제·복구 검토 결과](product/data-retention-export-review.md)
- [신청서 질문 유형·조건부 질문 검토](product/form-question-types-review.md)
- [운영자 사이드바 메뉴 목적지 정리](product/operator-sidebar-menus-review.md)
- [2027년 1월 수련회 로드맵](product/retreat-2027-roadmap.md) (수련회는 2027-02-25~27로 옮겨졌다)
- [수련회 준비 점검과 확장 분석 (2026-12-13)](product/2026-12-13-readiness-and-expansion.md)
- [Research와 원문 Artifact](product/RESEARCH.md)
- [Figma Workspace Governance](design/figma-workspace-governance.md)
- [Architecture와 소스 우선순위·검토 필요사항](architecture/architecture-v0.1.md)
- [Data Model](architecture/data-model-v0.1.md) · [Security / Privacy](architecture/security-privacy-v0.1.md)
- [API Architecture와 OPEN 항목](architecture/api-architecture-v0.1.md)
- 계약 초안(서버로 옮긴 부분은 api.md가 정본, 각 문서 머리말 참고): [참가자 홈·갱신 확인·알림](architecture/participant-home-contract.md) · [일정표](architecture/schedule-contract.md) · [공지](architecture/notice-contract.md) · [식사 순서](architecture/meal-order-contract.md)
- [홈서버 운영 (1월 수련회)](devops/home-server.md) · [호스팅 비교 기록](devops/hosting-decision.md)

## 진행 관리

- [GitHub Projects 운영 기준](project-management.md)
- [2026-12-13 인수인계](handover/2026-12-13.md) · [2026-10-20 인수인계](handover/2026-10-20.md)
- [진행 보드](https://github.com/users/BeomhyunPark/projects/5/views/1)
- [프로토타입 감사 수정 현황·검증 자료](test_results/repair-status.md)

[SCENE 소개로 돌아가기](../README.md)
