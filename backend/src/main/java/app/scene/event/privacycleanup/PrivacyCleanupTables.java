package app.scene.event.privacycleanup;

import java.util.List;
import java.util.Set;

/**
 * What 개인정보 삭제 (DEC-113) does to each table with an {@code event_id} column. Every such table is in
 * exactly one of {@link #CLEARED} or {@link #KEPT}; {@code PrivacyCleanupHttpIT} checks that
 * against the live schema so a new table cannot be forgotten.
 */
final class PrivacyCleanupTables {

  /**
   * Every row of the event is deleted, children before parents so no foreign key blocks a delete.
   * These hold a person: name, phone, PIN, answers, memos, check-ins and departures (with who
   * picked a child up, #1229), group, room and ride placement, fee payments, receipt photos, the
   * pairs kept apart in groups, and the published rosters that name them, survey responses,
   * per-person logs and notifications, sessions and push subscriptions, the roster sheet whose
   * cells operators typed per person, the 비상 연락 phone numbers, the 큐시트, and the 선택 특강 with who
   * picked them.
   */
  static final List<String> CLEARED =
      List.of(
          "answers",
          "application_operations",
          "application_status_logs",
          "application_seen_revisions",
          "privacy_logs",
          "notifications",
          "checkin_logs",
          "checkins",
          "departure_logs",
          "departures",
          "group_assignment_logs",
          "group_assignments",
          "group_separations",
          "group_togethers",
          "group_publications",
          "room_assignment_logs",
          "room_assignments",
          "room_publications",
          // 인원 확인 (DEC-176): who leads a vehicle and who is marked as here.
          "headcount_marks",
          "ride_leads",
          "ride_assignment_logs",
          "ride_assignments",
          "ride_publications",
          // 회비 (DEC-132): who paid, their own amount and the operator memo.
          "event_fee_payments",
          // 지출 (DEC-159): a receipt photo may show a cardholder's name or part of a card number.
          "event_expense_photos",
          // 공지 사진 (DEC-185): people may be in them. The notices themselves stay.
          "notice_photos",
          // 비상 연락 (DEC-160): operators' and hosts' phone numbers go with the participants'.
          "event_emergency_contacts",
          // 큐시트 (DEC-177): 담당 and 메모 often name who prays or leads.
          "schedule_cue_sheets",
          // 선택 특강 (DEC-189): who picked what, and the speakers' names.
          "schedule_choice_picks",
          "schedule_choices",
          "event_survey_responses",
          // 질문 (DEC-157): what a participant asked, which may hold health or family details.
          "participant_questions",
          // 참석 확인 (DEC-180): what each person answered.
          "attendance_check_answers",
          "participant_push_subscriptions",
          "participant_sessions",
          "participant_access",
          "applications",
          "participants",
          "event_roster_sheets",
          // AI에게 묻기 (DEC-193): an operator's conversation holds names and what was asked of them.
          "event_ask_turns");

  /**
   * Left as they are: the event, its form questions, groups, rooms and rides without members, the
   * survey questions without answers, schedule, notices, tasks, operators, retrospective, the
   * anonymous numbers of the cleanup itself, and the audit trail (it never holds names or phone
   * numbers).
   */
  static final Set<String> KEPT =
      Set.of(
          "audit_logs",
          // 개인정보 처리 기록 (제8조): ids only, kept two years past the people it names.
          "personal_data_logs",
          "ai_usage",
          // Where the server failed (#1392): a route pattern and a place in the code.
          "app_errors",
          "event_entry_codes",
          "event_invitations",
          "event_lifecycle_transitions",
          "event_participant_settings",
          // 행사 개요(#1208): purpose, audience and budget, never a person.
          "event_overviews",
          // 포스터 (DEC-174): the event's own notice to everyone, never a participant's answer.
          "event_posters",
          "event_features",
          // 회비 설정 (DEC-132): amount, 입금 안내 and deadline, never a participant.
          "event_fee_settings",
          // 자주 묻는 질문 (DEC-157): operator text without a name.
          "event_faqs",
          // 정원 (DEC-158): the seats, the method and who drew, never a participant.
          "event_capacities",
          // 집회장 큰 화면 (DEC-186): the design only, like the name tag's.
          "event_designs",
          // AI 디자인 시안 (DEC-190): scenes, pictures and letters of the event's own words.
          "event_design_drafts",
          // 참석 확인 (DEC-180): its last day and who started it, never a participant.
          "event_attendance_checks",
          // 지출 (DEC-159): the day, shop, amount and who paid first stay for the 정산표.
          "event_expense_settings",
          "event_expenses",
          "event_privacy_cleanups",
          // 팀 (#1273): a team's name, never a participant.
          "event_teams",
          "event_retrospectives",
          "event_surveys",
          // 명찰 템플릿(#990, DEC-119): the design only, never a participant's name.
          "name_tag_templates",
          "event_user_permissions",
          "operator_notification_mutes",
          "event_users",
          "fields",
          "forms",
          "group_auto_options",
          "group_boards",
          "groups",
          "notice_boards",
          "notices",
          "notice_teams",
          "operator_notices",
          "owner_transfers",
          "participant_feed_versions",
          "ride_boards",
          "rides",
          "room_boards",
          "rooms",
          "schedule_boards",
          "schedule_items",
          "schedule_item_teams",
          "schedule_publications",
          "schedule_slot_dismissals",
          "task_assignees",
          "task_checklist_items",
          "tasks");

  private PrivacyCleanupTables() {}
}
