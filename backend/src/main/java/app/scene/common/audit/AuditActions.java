package app.scene.common.audit;

/** Action names stored on {@code audit_logs.action}. Call sites use these constants. */
public final class AuditActions {

  public static final String EVENT_USER_PERMISSIONS_REPLACED = "EVENT_USER_PERMISSIONS_REPLACED";
  public static final String EVENT_USER_ROLE_CHANGED = "EVENT_USER_ROLE_CHANGED";
  public static final String EVENT_ACCESS_REVOKED = "EVENT_ACCESS_REVOKED";
  public static final String TASK_ASSIGNEE_CLEARED = "TASK_ASSIGNEE_CLEARED";
  public static final String EVENT_ACTIVATE = "EVENT_ACTIVATE";
  public static final String EVENT_END = "EVENT_END";
  public static final String EVENT_REOPEN = "EVENT_REOPEN";
  public static final String EVENT_ARCHIVE = "EVENT_ARCHIVE";
  public static final String EVENT_UNARCHIVE = "EVENT_UNARCHIVE";

  /**
   * An ended event moved to the trash, restored from it, or deleted for good 30 days later (#888).
   * Details are {@code name} only. The purge keeps this log and {@code ai_usage}; every other event
   * row is deleted.
   */
  public static final String EVENT_TRASHED = "EVENT_TRASHED";

  public static final String EVENT_RESTORED = "EVENT_RESTORED";
  public static final String EVENT_PURGED = "EVENT_PURGED";

  /**
   * An ACTIVE event went back to DRAFT without a lifecycle command (DEC-111, #919): its start date
   * moved past today ({@code cause} {@code START_DATE_MOVED}, {@code startDate} {@code from}/{@code
   * to}, {@code cancelledCheckIns}), or the #917 migration put back an event whose first day had
   * not come ({@code cause} {@code MIGRATION_917}, {@code from}, {@code to}). Shown in the event
   * history.
   */
  public static final String EVENT_RETURNED_TO_DRAFT = "EVENT_RETURNED_TO_DRAFT";

  /**
   * The event moved to new dates of the same length (#916, DEC-092 Follow-up 2026-12-10). Details
   * are {@code fromStartDate}, {@code fromEndDate}, {@code startDate}, {@code endDate}, {@code
   * shiftDays} (negative when moved earlier), {@code movedAnswers} and {@code notified}. Shown in
   * the event history.
   */
  public static final String EVENT_DATES_SHIFTED = "EVENT_DATES_SHIFTED";

  /**
   * Participant personal data of an ended event deleted (DEC-113, #970). Details are {@code
   * participants} (people removed) and {@code rows} (rows removed in all tables). Never a name,
   * phone or answer.
   */
  public static final String EVENT_PRIVACY_CLEANED = "EVENT_PRIVACY_CLEANED";

  /**
   * The OWNER changed how long participants are kept after the event (#1395, DEC-153). Details are
   * {@code from} and {@code to} in months.
   */
  public static final String EVENT_PRIVACY_RETENTION_CHANGED = "EVENT_PRIVACY_RETENTION_CHANGED";

  /**
   * A new event was made from a past event's settings (#965, DEC-115). Written on the new event.
   * Details are {@code sourceEventId} and the copied counts {@code fields}, {@code scheduleItems},
   * {@code tasks}, {@code groups} and {@code rooms}.
   */
  public static final String EVENT_COPIED = "EVENT_COPIED";

  /** Details carry the new version only. The retrospective text is never audited. */
  public static final String EVENT_RETROSPECTIVE_UPDATED = "EVENT_RETROSPECTIVE_UPDATED";

  public static final String EVENT_SURVEY_UPDATED = "EVENT_SURVEY_UPDATED";
  public static final String EVENT_SURVEY_OPENED = "EVENT_SURVEY_OPENED";
  public static final String EVENT_SURVEY_CLOSED = "EVENT_SURVEY_CLOSED";
  public static final String EVENT_SURVEY_EXPORTED = "EVENT_SURVEY_EXPORTED";

  /** A feature was turned on for the event (DEC-120, #1003). Details are {@code feature}. */
  public static final String EVENT_FEATURE_ENABLED = "EVENT_FEATURE_ENABLED";

  /**
   * A feature was turned off for the event (DEC-120, #1003). Details are {@code feature}. Its data
   * stays.
   */
  public static final String EVENT_FEATURE_DISABLED = "EVENT_FEATURE_DISABLED";

  /**
   * Event participant settings changed (#452, DEC-083 §2). Details are {@code fields}, the changed
   * setting names, and the new {@code version}. Not written when nothing changed.
   */
  public static final String EVENT_PARTICIPANT_SETTINGS_UPDATED =
      "EVENT_PARTICIPANT_SETTINGS_UPDATED";

  /**
   * Operator values of one application were saved (#335, DEC-075). Details are {@code
   * applicationId}, the new {@code version} and the changed {@code fields}. The memo text is never
   * audited.
   */
  public static final String APPLICATION_OPERATION_UPDATED = "APPLICATION_OPERATION_UPDATED";

  public static final String ROSTER_SHEET_UPDATED = "ROSTER_SHEET_UPDATED";

  /**
   * Check-in and cancel (#282). Details are {@code checkInId}, {@code participantId}, {@code
   * method} (null on cancel), and {@code reason} (null on check-in). No name or phone.
   */
  public static final String CHECKIN_CREATED = "CHECKIN_CREATED";

  public static final String CHECKIN_CANCELLED = "CHECKIN_CANCELLED";

  /**
   * Departure record and cancel (#964, DEC-117). Details are {@code departureId}, {@code
   * participantId}, {@code method} (null on cancel), and {@code reason} (null on record).
   */
  public static final String DEPARTURE_RECORDED = "DEPARTURE_RECORDED";

  public static final String DEPARTURE_CANCELLED = "DEPARTURE_CANCELLED";

  /**
   * Applicant CSV download (#233). Detail is {@code count}, the number of applicant rows. The event
   * and actor are the row's own columns. No answer, name or phone (DEC-055).
   */
  public static final String APPLICATIONS_EXPORTED = "APPLICATIONS_EXPORTED";

  /**
   * Name tags opened for printing (#963, #990, DEC-119). Detail is {@code count}, the number of
   * tags the answer carried. No name.
   */
  public static final String NAME_TAGS_READ = "NAME_TAGS_READ";

  /**
   * The event's name-tag template saved (#990, DEC-119 Follow-up). Detail is {@code version}, the
   * new version. Not the template.
   */
  public static final String NAME_TAG_TEMPLATE_UPDATED = "NAME_TAG_TEMPLATE_UPDATED";

  /**
   * The applicant table sent phone answers (#308). Detail is {@code count}, the number of applicant
   * rows. No number or name. Stand-in for the {@code CONTACT_VIEW} privacy log until it is built.
   */
  public static final String APPLICANT_CONTACTS_VIEWED = "APPLICANT_CONTACTS_VIEWED";

  /**
   * Group publication (#300, DEC-072). Details are {@code publicationId}, {@code boardVersion},
   * {@code assignedCount}, {@code unassignedCount}, and {@code changedParticipantCount}. Not
   * written for {@code ALREADY_PUBLISHED}. No name or phone.
   */
  public static final String GROUPS_PUBLISHED = "GROUPS_PUBLISHED";

  /**
   * Room publication (#457, DEC-085). Details are {@code publicationId}, {@code boardVersion},
   * {@code assignedCount}, {@code unassignedCount}, {@code changedParticipantCount}, {@code
   * roomsWithWarnings}, {@code notify}, and {@code notifiedCount}. Not written for {@code
   * ALREADY_PUBLISHED}. Room edits and assignment changes are not audited (they go to {@code
   * room_assignment_logs}). No name or phone.
   */
  public static final String ROOMS_PUBLISHED = "ROOMS_PUBLISHED";

  /**
   * A ride (vehicle) publication {@code PUBLISHED} (DEC-118): counts only. Assignment edits go to
   * {@code ride_assignment_logs}. No name or phone.
   */
  public static final String RIDES_PUBLISHED = "RIDES_PUBLISHED";

  /**
   * 회비 settings saved (DEC-132). Details are {@code fields} (the changed names among {@code
   * amount}, {@code guide}, {@code dueDate}) and the new {@code version}. Not the guide text.
   */
  public static final String FEE_SETTINGS_UPDATED = "FEE_SETTINGS_UPDATED";

  /**
   * 비상 연락 lines saved (DEC-160). Details are the new {@code count} only, never a name, phone or
   * address.
   */
  public static final String EMERGENCY_CONTACTS_UPDATED = "EMERGENCY_CONTACTS_UPDATED";

  /** 포스터 put or changed (DEC-174). No details. */
  public static final String EVENT_POSTER_SAVED = "EVENT_POSTER_SAVED";

  /** 포스터 taken away (DEC-174). No details. */
  public static final String EVENT_POSTER_REMOVED = "EVENT_POSTER_REMOVED";

  /**
   * 입금 확인 turned on or off for one participant (DEC-132). Details are {@code participantId} and the
   * new {@code version}. Shown in the event history only to readers with {@code FINANCE_READ}. No
   * amount, name or memo.
   */
  public static final String FEE_CONFIRMED = "FEE_CONFIRMED";

  public static final String FEE_UNCONFIRMED = "FEE_UNCONFIRMED";

  /**
   * One participant's own amount set or cleared (DEC-132). Details are {@code participantId} and
   * the new {@code version}. Neither amount nor memo.
   */
  public static final String FEE_AMOUNT_CHANGED = "FEE_AMOUNT_CHANGED";

  /**
   * An operator answered a participant's question or changed the answer (DEC-157). Details are
   * {@code questionId} only, never the text.
   */
  public static final String QUESTION_ANSWERED = "QUESTION_ANSWERED";

  /** A 자주 묻는 질문 entry made or changed (DEC-157). Details are {@code faqId} only. */
  public static final String FAQ_SAVED = "FAQ_SAVED";

  /** A 자주 묻는 질문 entry taken off (DEC-157). Details are {@code faqId} only. */
  public static final String FAQ_DELETED = "FAQ_DELETED";

  /**
   * 지출 (DEC-159): a receipt or an expense added, changed or deleted, and the budget or other
   * incomes saved. Details are {@code expenseId} (and {@code photo} on add) or the new {@code
   * version}. Never the shop, the amount, the payer or the photo.
   */
  public static final String EXPENSE_ADDED = "EXPENSE_ADDED";

  public static final String EXPENSE_UPDATED = "EXPENSE_UPDATED";

  public static final String EXPENSE_DELETED = "EXPENSE_DELETED";

  public static final String EXPENSE_SETTINGS_UPDATED = "EXPENSE_SETTINGS_UPDATED";

  /**
   * Schedule publication (#435, DEC-081). Details are {@code publicationId}, {@code boardVersion},
   * {@code added}, {@code changed}, {@code removed} (counts), {@code notify}, and {@code
   * notifiedCount}. Not written for {@code ALREADY_PUBLISHED}. Item edits are not audited.
   */
  public static final String SCHEDULE_PUBLISHED = "SCHEDULE_PUBLISHED";

  /**
   * Space invitation commands (#361, DEC-076). Rows carry the space and no event. Details are
   * {@code invitationId} and {@code role}; resend adds {@code previousInvitationId}; accept adds
   * {@code outcome} ({@code ACCEPTED} or {@code ALREADY_MEMBER}) and {@code membership} ({@code
   * CREATED}, {@code REACTIVATED} or {@code UNCHANGED}). No email, token, hash or link.
   */
  public static final String SPACE_INVITATION_CREATED = "SPACE_INVITATION_CREATED";

  public static final String SPACE_INVITATION_RESENT = "SPACE_INVITATION_RESENT";

  public static final String SPACE_INVITATION_REVOKED = "SPACE_INVITATION_REVOKED";

  public static final String SPACE_INVITATION_ACCEPTED = "SPACE_INVITATION_ACCEPTED";

  /**
   * A space made by someone without one (DEC-097, #584). Detail is {@code authorityConfirmed}
   * ({@code true}): the creator said they may create it. No profile value.
   */
  public static final String SPACE_CREATED = "SPACE_CREATED";

  /**
   * The space profile changed on organization settings (DEC-097). Detail is {@code fields}, the
   * changed names. No value. Not written when nothing changed.
   */
  public static final String SPACE_PROFILE_UPDATED = "SPACE_PROFILE_UPDATED";

  /**
   * An organization made before the current 이용약관 agreed to them (V82). Detail is {@code
   * termsVersion}. A new organization's agreement is in its {@link #SPACE_CREATED} row instead.
   */
  public static final String TERMS_AGREED = "TERMS_AGREED";

  /**
   * The only active member left and the space went with them (DEC-123). Written after the space's
   * rows are gone, so it is the last row with that {@code spaceId}. Detail is {@code
   * deletedEvents}, the number of events deleted with it. No name.
   */
  public static final String SPACE_DELETED = "SPACE_DELETED";

  /**
   * An account was deleted (#1394), by itself or by the app's owner. No space or event. Detail is
   * {@code userId}, {@code deletedSpaces} and {@code self}. No name or email.
   */
  public static final String ACCOUNT_DELETED = "ACCOUNT_DELETED";

  /**
   * One participant was deleted on a deletion request (#1394). Detail is {@code participantId} and
   * {@code rows}, the number of rows deleted. No name or phone.
   */
  public static final String PARTICIPANT_DELETED = "PARTICIPANT_DELETED";

  /**
   * Notices (DEC-082, #434). {@code NOTICE_PUBLISHED} details are {@code noticeId}, {@code
   * version}, {@code audienceTypes}, {@code important}, {@code notifiedCount}; {@code
   * NOTICE_UPDATED} (a published notice's content changed) {@code noticeId}, {@code version},
   * {@code fields}, {@code notify}, {@code notifiedCount}; archive and unarchive {@code noticeId}
   * and {@code version}; {@code NOTICE_REMINDED} (안 읽은 사람에게 다시 알리기, DEC-178) {@code noticeId} and
   * {@code notifiedCount}. Never the title or body.
   */
  public static final String NOTICE_PUBLISHED = "NOTICE_PUBLISHED";

  public static final String NOTICE_UPDATED = "NOTICE_UPDATED";

  public static final String NOTICE_REMINDED = "NOTICE_REMINDED";

  public static final String NOTICE_ARCHIVED = "NOTICE_ARCHIVED";

  public static final String NOTICE_UNARCHIVED = "NOTICE_UNARCHIVED";

  /** Old records only: the six-digit reset before DEC-121. No longer written. */
  public static final String PARTICIPANT_PIN_RESET = "PARTICIPANT_PIN_RESET";

  /** An operator set a participant's birth date and cleared the Kakao link (DEC-121 §8). */
  public static final String PARTICIPANT_SIGN_IN_RESET = "PARTICIPANT_SIGN_IN_RESET";

  /** An operator withdrew an application (DEC-084). Details carry ids and flags, not the reason. */
  public static final String APPLICATION_WITHDRAWN = "APPLICATION_WITHDRAWN";

  /** An operator restored a withdrawn application (DEC-084). */
  public static final String APPLICATION_RESTORED = "APPLICATION_RESTORED";

  /**
   * An operator edited a participant's application into a new revision (DEC-088). Details carry
   * ids, the revision and the changed field ids, never answer values.
   */
  public static final String APPLICATION_REVISED_BY_OPERATOR = "APPLICATION_REVISED_BY_OPERATOR";

  /** An operator added a participant (DEC-088). Details carry ids, never the temporary number. */
  public static final String PARTICIPANT_ADDED = "PARTICIPANT_ADDED";

  /** 정원 saved (DEC-158). Details are {@code seats}, {@code method} and the new {@code version}. */
  public static final String CAPACITY_UPDATED = "CAPACITY_UPDATED";

  /** 정원 taken away; everyone waiting was seated (DEC-158). Details are the {@code seated} count. */
  public static final String CAPACITY_REMOVED = "CAPACITY_REMOVED";

  /**
   * The one lottery draw (DEC-158). Details are the {@code seats}, how many were {@code seated} and
   * how many line up {@code waiting}. Who and when are the row's actor and time. No names.
   */
  public static final String CAPACITY_DRAWN = "CAPACITY_DRAWN";

  /** An operator seated one waiting person (DEC-158). Details are the {@code participantId}. */
  public static final String SEAT_CONFIRMED = "SEAT_CONFIRMED";

  /** 참석 확인 started (DEC-180). Details are {@code closesOn}, its last day. */
  public static final String ATTENDANCE_CHECK_STARTED = "ATTENDANCE_CHECK_STARTED";

  /** The last day of 참석 확인 moved (DEC-180). Details are the new {@code closesOn}. */
  public static final String ATTENDANCE_CHECK_CLOSES_ON_CHANGED =
      "ATTENDANCE_CHECK_CLOSES_ON_CHANGED";

  /** People with no answer were told again (DEC-180). Details are how many ({@code count}). */
  public static final String ATTENDANCE_CHECK_REMINDED = "ATTENDANCE_CHECK_REMINDED";

  private AuditActions() {}
}
