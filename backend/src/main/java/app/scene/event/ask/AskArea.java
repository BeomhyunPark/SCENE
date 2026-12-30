package app.scene.event.ask;

import app.scene.common.permission.Permission;
import app.scene.event.feature.EventFeature;

/**
 * What an answer reads. Each area names the feature that must be on and the permission its own
 * screen needs; the services behind it check the permission again. {@code word} is how a refusal
 * calls it.
 */
enum AskArea {
  PEOPLE("참가자", null, Permission.PARTICIPANT_READ, true, false),
  DESK("도착 현황", EventFeature.CHECKIN, Permission.EVENT_READ, true, false),
  GROUPS("조 편성", EventFeature.GROUPS, Permission.GROUP_WRITE, true, false),
  ROOMS("숙소", EventFeature.ROOMS, Permission.ROOM_WRITE, true, false),
  RIDES("차량", EventFeature.RIDES, Permission.RIDE_WRITE, true, false),
  /** The published groups, which every operator of the event reads. */
  GROUPS_SHOWN("조 편성", EventFeature.GROUPS, Permission.EVENT_READ, true, false),
  /** The published rooms, which the desk reads without {@code ROOM_WRITE}. */
  ROOMS_SHOWN("숙소", EventFeature.ROOMS, Permission.EVENT_READ, true, false),
  /** The published vehicles, which 참가 현황 shows without {@code RIDE_WRITE}. */
  RIDES_SHOWN("차량", EventFeature.RIDES, Permission.PARTICIPANT_READ, true, false),
  FEES("회비", EventFeature.FEES, Permission.FINANCE_READ, false, false),
  EXPENSES("지출", EventFeature.EXPENSES, Permission.FINANCE_READ, false, false),
  QUESTIONS("질문", EventFeature.QUESTIONS, Permission.PARTICIPANT_READ, false, false),
  TASKS("할 일", EventFeature.TASKS, Permission.EVENT_READ, true, true),
  SCHEDULE("일정", null, Permission.EVENT_READ, true, true),
  NOTICES("공지", null, Permission.EVENT_READ, true, true),
  EVENT("행사", null, Permission.EVENT_READ, true, true),
  /** 참가자 빠른 수정: what a change card shows. */
  CHANGE("참가자", null, Permission.PARTICIPANT_WRITE, false, false);

  final String word;
  final EventFeature feature;
  final Permission permission;

  /** Whether an active space OWNER or ADMIN without the permission reads it, as on its screen. */
  final boolean spaceAdmin;

  /** Whether a team STAFF reads it: what {@code TeamMemberGuard} opens to a team, nothing else. */
  final boolean team;

  AskArea(
      String word, EventFeature feature, Permission permission, boolean spaceAdmin, boolean team) {
    this.word = word;
    this.feature = feature;
    this.permission = permission;
    this.spaceAdmin = spaceAdmin;
    this.team = team;
  }
}
