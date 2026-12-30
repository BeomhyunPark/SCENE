package app.scene.event.trash;

import java.util.List;
import java.util.Set;

/**
 * Tables cleared when a trashed event is deleted for good, children before parents so no foreign
 * key blocks a delete. Every table with an {@code event_id} column is either here or in {@link
 * #KEPT}; {@code EventTrashHttpIT} checks that against the live schema so a new table cannot be
 * forgotten.
 */
final class EventPurge {

  static final List<String> TABLES =
      List.of(
          // Applications and the form they answer.
          "answers",
          "application_operations",
          "application_status_logs",
          "application_seen_revisions",
          "applications",
          "fields",
          "forms",
          // Check-in, departure, groups, rooms, rides.
          "departure_logs",
          "departures",
          "checkin_logs",
          "checkins",
          "group_assignment_logs",
          "group_assignments",
          "group_separations",
          "group_auto_options",
          "group_togethers",
          "groups",
          "group_boards",
          "group_publications",
          "room_assignment_logs",
          "room_assignments",
          "rooms",
          "room_boards",
          "room_publications",
          "headcount_marks",
          "ride_leads",
          "ride_assignment_logs",
          "ride_assignments",
          "rides",
          "ride_boards",
          "ride_publications",
          // 회비 (DEC-132): the per-person rows point at participants.
          "event_fee_payments",
          "event_fee_settings",
          // 정원 (DEC-158).
          "event_capacities",
          // 지출 (DEC-159): the photos before the rows they belong to.
          "event_expense_photos",
          "event_expenses",
          "event_expense_settings",
          "event_emergency_contacts",
          "event_posters",
          // Tasks before the operators they are assigned to.
          "task_assignees",
          "task_checklist_items",
          "tasks",
          "event_user_permissions",
          "operator_notification_mutes",
          "event_users",
          "event_invitations",
          // 팀 (#1273): after the tasks, operators and invitations that point at a team.
          "schedule_item_teams",
          "notice_teams",
          "event_teams",
          "owner_transfers",
          // Participants and what points at them.
          "event_survey_responses",
          "participant_questions",
          "event_faqs",
          "event_surveys",
          "notifications",
          "privacy_logs",
          "attendance_check_answers",
          "event_attendance_checks",
          "participant_push_subscriptions",
          "participant_sessions",
          "participant_access",
          "schedule_choice_picks",
          "participants",
          // Everything else that hangs off the event.
          "app_errors",
          "event_designs",
          "event_design_drafts",
          "event_entry_codes",
          "event_lifecycle_transitions",
          "event_participant_settings",
          "event_overviews",
          "event_features",
          "event_privacy_cleanups",
          "event_retrospectives",
          "event_roster_sheets",
          "event_ask_turns",
          "name_tag_templates",
          "notice_boards",
          // 공지 사진 (DEC-185): before the notices they are under.
          "notice_photos",
          "notices",
          "operator_notices",
          "participant_feed_versions",
          "schedule_boards",
          "schedule_choices",
          "schedule_cue_sheets",
          "schedule_items",
          "schedule_publications",
          "schedule_slot_dismissals");

  /**
   * Kept after the purge, with no foreign key to the event: the audit trail (it never holds names
   * or phone numbers), the 개인정보 처리 기록 kept two years, and AI credit usage, which is billed to the
   * organization.
   */
  static final Set<String> KEPT = Set.of("audit_logs", "personal_data_logs", "ai_usage");

  private EventPurge() {}
}
