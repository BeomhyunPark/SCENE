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
   * These hold a person: name, phone, PIN, answers, memos, check-ins, group and room placement,
   * per-person logs and notifications, sessions and push subscriptions, and the roster sheet whose
   * cells operators typed per person.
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
          "group_assignment_logs",
          "group_assignments",
          "group_publications",
          "room_assignment_logs",
          "room_assignments",
          "room_publications",
          "participant_push_subscriptions",
          "participant_sessions",
          "participant_access",
          "applications",
          "participants",
          "event_roster_sheets");

  /**
   * Left as they are: the event, its form questions, groups and rooms without members, schedule,
   * notices, tasks, operators, retrospective, the anonymous numbers of the cleanup itself, and the
   * audit trail (it never holds names or phone numbers).
   */
  static final Set<String> KEPT =
      Set.of(
          "audit_logs",
          "ai_usage",
          "event_entry_codes",
          "event_invitations",
          "event_lifecycle_transitions",
          "event_participant_settings",
          "event_privacy_cleanups",
          "event_retrospectives",
          "event_user_permissions",
          "event_users",
          "fields",
          "forms",
          "group_boards",
          "groups",
          "notice_boards",
          "notices",
          "operator_notices",
          "owner_transfers",
          "participant_feed_versions",
          "room_boards",
          "rooms",
          "schedule_boards",
          "schedule_items",
          "schedule_publications",
          "schedule_slot_dismissals",
          "task_assignees",
          "task_checklist_items",
          "tasks");

  private PrivacyCleanupTables() {}
}
