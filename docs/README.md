# SCENE 문서

교회·기독교 단체 행사의 준비부터 현장 운영, 마무리까지 돕는 행사 운영 서비스. 상시 교적·출석 관리는 범위 밖.

처음이면 [제품 정의](product/PRODUCT_DEFINITION.md)부터.

## 제품

- [제품 정의](product/PRODUCT_DEFINITION.md) — 대상 행사, 쓰는 사람, 뼈대 6메뉴와 기능 더하기, 유형별 추천, AI, 원칙. 2026-12-15 기준.
- [결정 기록](product/PRODUCT_DECISIONS.md) — DEC-001부터 모든 제품 결정 원문. 최근 결정이 아래쪽.
- [2027 수련회 로드맵](product/retreat-2027-roadmap.md) — 첫 실사용 행사 준비 계획.
- [AI 기능 제안](product/ai-feature-proposal.md) — AI 기능 범위를 정할 때의 검토.
- [배경](product/PROJECT_CONTEXT.md) · [연구 목록](product/RESEARCH.md) · [초기 제품 정의 v0.1](product/PRODUCT_DEFINITION-v0.1.md) — 문제의식과 연구 근거. 2026-08~09 작성.

## 정책 검토

결정 기록의 근거가 된 영역별 검토. 2026-09~10 작성.

- [역할별 접근·작업 권한](product/access-policy-review.md)
- [Owner·위임·탈퇴](product/owner-handover-review.md)
- [조직 생성·가입·초대](product/organization-entry-review.md)
- [조 편성 저장·공개](product/group-publication-review.md) · [조 편성 변경·복구](product/group-change-recovery-review.md)
- [행사 종료·보관·재개](product/event-lifecycle-review.md)
- [내보내기·보존·삭제](product/data-retention-export-review.md)
- [신청서 질문 유형·조건부 질문](product/form-question-types-review.md)
- [운영자 사이드바 메뉴](product/operator-sidebar-menus-review.md)

## 디자인

- [Figma](https://www.figma.com/design/RreFdEVMiwgHrV7teaCEOm/?node-id=4-2) — 표지·목차 `00. START HERE`. 화면 시안 `91. REVIEW — PROCESS PROTOTYPE`, 컴포넌트 `10. COMPONENTS`, 색 토큰 Deep Teal v2. 지금 화면 기준은 코드와 [검증 기록](test_results/repair-status.md).
- [프론트엔드 디자인 시스템 인계](design/fe-handoff.md) — 토큰·컴포넌트와 코드 대응.
- [버튼 아이콘](design/button-icons.md) · [위험 동작과 확인 창 버튼](design/danger-and-dialog-buttons.md)
- [Figma 파일 관리 규칙](design/figma-workspace-governance.md)
- [README 비주얼](design/readme-visuals.md)

## 서버·구조

- [운영자 API](../backend/docs/api.md) — 지금 서버가 받는 요청의 정본.
- [백엔드 소스 안내](../backend/docs/source-guide.md)
- [아키텍처](architecture/architecture-v0.1.md) · [데이터 모델](architecture/data-model-v0.1.md) · [보안·개인정보](architecture/security-privacy-v0.1.md) · [API 설계](architecture/api-architecture-v0.1.md) — 구현 전 설계 기준선. 지금과 다른 부분은 api.md 우선.
- 화면 계약 초안: [참가자 홈](architecture/participant-home-contract.md) · [일정표](architecture/schedule-contract.md) · [공지](architecture/notice-contract.md) · [식사 순서](architecture/meal-order-contract.md)

## 운영

- [홈서버 운영](devops/home-server.md) — 배포·백업·감시.
- [클라우드 서버로 옮기기](devops/cloud-server.md) — AWS Lightsail 준비·연습·이전 순서.
- [Private 저장소와 직접 돌리는 CI](devops/ci-runner.md) — Surface에서 검사 돌리기.
- [CI/CD](devops/ci-cd.md) · [카카오 로그인 설정](devops/kakao-login.md) · [부하 확인](devops/load-check.md)
- [호스팅 비교](devops/hosting-decision.md)

## 진행 관리

- [진행 관리 기준](project-management.md) — 브랜치, 이슈, 검증, PR.
- [진행 보드](https://github.com/users/BeomhyunPark/projects/5/views/1)
- [검증 기록](test_results/repair-status.md) — 화면 캡처와 클릭 검증. 이슈 번호별 폴더.
- [2026-10-20 인수인계](handover/2026-10-20.md)

## 연구

행사 운영 문제를 정리한 원자료. 2026-08 작성.

- [13년 교차 행사 경험 분석](research/13-year-cross-event-experience-analysis.md)
- [행사 운영 복잡도 차원](research/event-operational-complexity-dimensions-v0.2.md)
- [문제 묶음 정리](research/problem-cluster-synthesis.md)
- [수련회 v0.9 제품 감사](research/retreat-v0.9-product-audit.md)

[SCENE 소개로 돌아가기](../README.md)
