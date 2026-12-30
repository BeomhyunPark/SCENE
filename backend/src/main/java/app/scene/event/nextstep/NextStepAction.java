package app.scene.event.nextstep;

import app.scene.common.permission.Permission;
import app.scene.event.feature.EventFeature;

/**
 * The fixed action keys of "다음 할 일" (DEC-122 §3). The wire key is the enum name; the screen makes
 * the words and the button from it. {@code feature} is the feature the action works in, so a step
 * offers to turn it on while it is off; {@code permission} is what the operator needs to do it when
 * the feature is on (turning a feature on needs {@code EVENT_LIFECYCLE}, DEC-120 §5). {@code words}
 * describe the action to the model only; they are fixed code text, never user text.
 */
public enum NextStepAction {
  START_EVENT(null, Permission.EVENT_LIFECYCLE, "행사 운영 시작(행사 첫날부터 누를 수 있음)"),
  EVENT_INFO(null, Permission.EVENT_UPDATE, "행사 날짜·장소 정하기"),
  TASKS_OVERDUE(EventFeature.TASKS, null, "마감이 지난 할 일 처리(나의 할 일과 담당자 없는 할 일)"),
  TASKS_DUE(EventFeature.TASKS, null, "3일 안에 마감인 할 일 처리(나의 할 일과 담당자 없는 할 일)"),
  SET_UP_FORM(null, Permission.FORM_WRITE, "신청서 만들기"),
  OPEN_REGISTRATION(null, Permission.FORM_WRITE, "신청 받기 켜기"),
  SHARE_ADDRESS(null, Permission.FORM_WRITE, "참가 주소 보내기(신청을 열었는데 아직 신청자가 없음)"),
  ADD_SCHEDULE(null, Permission.SCHEDULE_WRITE, "일정표에 일정 넣기"),
  PUBLISH_SCHEDULE(null, Permission.SCHEDULE_WRITE, "일정표 변경을 참가자에게 공개"),
  INVITE_OPERATORS(null, Permission.EVENT_USER_MANAGE, "함께 준비할 운영진 초대(지금 운영진이 Owner 혼자)"),
  CHECK_ATTENDANCE(null, Permission.PARTICIPANT_WRITE, "참석 확인 시작(신청자에게 신청 내용에 변경이 있는지 다시 묻기)"),
  SEND_NOTICE(null, Permission.NOTICE_WRITE, "참가자 안내 공지 발행(행사 7일 전 안에 낸 공지가 없음)"),
  ASSIGN_GROUPS(EventFeature.GROUPS, Permission.GROUP_WRITE, "조 편성(미배정 참가자를 조에 넣기)"),
  PUBLISH_GROUPS(EventFeature.GROUPS, Permission.GROUP_WRITE, "조 편성 결과 공개"),
  ASSIGN_ROOMS(EventFeature.ROOMS, Permission.ROOM_WRITE, "숙소 배정(숙박하는 미배정 참가자를 방에 넣기)"),
  PUBLISH_ROOMS(EventFeature.ROOMS, Permission.ROOM_WRITE, "숙소 배정 결과 공개"),
  ASSIGN_RIDES(EventFeature.RIDES, Permission.RIDE_WRITE, "차량 배정(차량이 필요한 미배정 참가자)"),
  PUBLISH_RIDES(EventFeature.RIDES, Permission.RIDE_WRITE, "차량 탑승 명단 공개"),
  MEAL_COUNTS(EventFeature.MEALS, null, "식수 현황 켜기(식사 응답으로 끼니별 인원 보기)"),
  PRINT_SHEETS(null, Permission.PARTICIPANT_READ, "조별·방별 명단과 일정표 인쇄"),
  PRINT_NAME_TAGS(null, Permission.PARTICIPANT_READ, "명찰 인쇄"),
  CHECK_IN(EventFeature.CHECKIN, Permission.CHECKIN_WRITE, "현장 체크인(도착 QR로 참가자 도착 확인)"),
  END_EVENT(null, Permission.EVENT_LIFECYCLE, "행사 종료(행사 기간이 지남)"),
  OPEN_SURVEY(EventFeature.WRAPUP, Permission.EVENT_UPDATE, "참가자 만족도 설문 열기"),
  WRITE_RETROSPECTIVE(EventFeature.WRAPUP, Permission.EVENT_UPDATE, "운영진 회고 쓰기"),
  CLEAN_UP_PRIVACY(null, null, "참가자 개인정보 지우기(행사 Owner)");

  private final EventFeature feature;
  private final Permission permission;
  private final String words;

  NextStepAction(EventFeature feature, Permission permission, String words) {
    this.feature = feature;
    this.permission = permission;
    this.words = words;
  }

  public EventFeature feature() {
    return feature;
  }

  /**
   * Null for {@code MEAL_COUNTS}, offered only while off, the owner-only cleanup, and the task
   * steps, whose tasks are the reader's own or open to anyone who can write tasks.
   */
  public Permission permission() {
    return permission;
  }

  String words() {
    return words;
  }
}
