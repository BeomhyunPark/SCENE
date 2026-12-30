package app.scene.event.nextstep;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.application.ApplicationSummary;
import app.scene.event.application.ApplicationSummaryService;
import app.scene.event.attendancecheck.AttendanceCheckService;
import app.scene.event.audience.Audience;
import app.scene.event.audience.AudienceType;
import app.scene.event.checkin.CheckInDay;
import app.scene.event.checkin.CheckInService;
import app.scene.event.checkin.CheckInSummary;
import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.form.FormRepository;
import app.scene.event.form.RegistrationWindow;
import app.scene.event.group.GroupBoard;
import app.scene.event.group.GroupRepository;
import app.scene.event.group.GroupService;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventInvitationRepository;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notice.NoticeRow;
import app.scene.event.notice.mapper.NoticeQueryMapper;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.participant.ParticipantSessionRepository;
import app.scene.event.privacycleanup.PrivacyCleanup;
import app.scene.event.privacycleanup.PrivacyCleanupService;
import app.scene.event.retrospective.Retrospective;
import app.scene.event.retrospective.RetrospectiveService;
import app.scene.event.ride.RideService;
import app.scene.event.ride.RideViews;
import app.scene.event.room.RoomRepository;
import app.scene.event.room.RoomService;
import app.scene.event.room.RoomViews;
import app.scene.event.schedule.ScheduleResponses;
import app.scene.event.schedule.ScheduleService;
import app.scene.event.survey.SurveyService;
import app.scene.event.survey.SurveyView;
import app.scene.event.task.DueTask;
import app.scene.event.task.DueTaskCounts;
import app.scene.event.task.TaskRepository;
import app.scene.event.team.TeamScope;
import app.scene.space.EventUserPermissionRepository;
import app.scene.space.EventUserRepository;
import app.scene.space.PermissionOverride;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/**
 * "다음 할 일" by code rules (DEC-122 §2·§3, #1076): reads the event's state through the existing reads
 * (신청 집계, 체크인 요약, 일정표 board, 조·숙소·차량 board, 설문, 회고, 개인정보 지우기), so every number is the one those
 * screens show, and returns the actions in priority order. Nothing is counted anew and nothing is
 * written. The AI is never called here.
 *
 * <p>Read access is the event read ({@code EVENT_READ} or an active space owner). Each action is
 * given only to an operator who can do it: its permission, and for an action in a feature that is
 * off, {@code EVENT_LIFECYCLE} (the event OWNER, DEC-120 §5) because the step turns the feature on.
 * A read the actor may not do drops its actions. An ARCHIVED event has none.
 *
 * <p>Not {@code @Transactional} on purpose: each read runs in its own read-only transaction, and a
 * read that refuses ({@code FORBIDDEN}) must not mark a shared transaction rollback-only.
 *
 * <p>The home ({@link #read}) shows {@link #SHOWN} steps, so once that many are found the later
 * rules are not evaluated and their reads are not made (#1168). Rules only ever append, so the
 * steps shown are the first ones of the full list, which the AI ask still reads in full.
 */
@Service
public class NextSteps {

  /** How many steps the home shows. */
  static final int SHOWN = 3;

  /** Days before the start from which an event without check-in is offered it (DEC-122 §3). */
  static final int CHECKIN_DAYS = 7;

  /**
   * Days before the start from which the name tags are offered, up to the day before: they need
   * time to design and print (user decision 2026-12-11).
   */
  static final int NAME_TAG_DAYS = 14;

  /**
   * Days from today within which an open task's due date makes it a step, today included (#1187).
   */
  static final int TASK_DUE_DAYS = 3;

  /** How many late or due tasks an ask names to the model (DEC-163). */
  static final int DUE_TASKS_SENT = 5;

  /**
   * Days before the start from which a preparing event with applicants and no participant notice
   * published since then is offered one (#1187).
   */
  static final int NOTICE_DAYS = 7;

  /** Days before the start from which 참석 확인 is offered (DEC-180). */
  static final int CHECK_DAYS = 7;

  /**
   * One step. {@code count} is the number the step is about (its meaning per action is in api.md),
   * null when there is none. {@code feature} is the feature key the step turns on, null when it is
   * on already or the action has none.
   */
  public record Step(String action, Long count, String feature) {}

  /**
   * {@code GET …/next-steps}. {@code askAvailable} is false without an AI key (the same for
   * everyone: the screen hides the button). {@code askAllowed} is whether this reader may ask: the
   * event OWNER, by effective {@code EVENT_LIFECYCLE} as for turning features on (user decision
   * 2026-12-11); otherwise the screen shows the button disabled.
   */
  public record Steps(
      String eventStatus, boolean askAvailable, boolean askAllowed, List<Step> steps) {}

  /**
   * What the rules saw, also what the model is told: every candidate (not only the first three),
   * the features that are on, the applicant total and, for an ask, the tasks behind the task step.
   */
  record State(
      UUID spaceId,
      EventProfile event,
      LocalDate today,
      List<String> features,
      long applicants,
      List<Step> candidates,
      boolean askAllowed,
      List<DueTask> dueTasks) {}

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventFeatureRepository features;
  private final EventUserPermissionRepository permissions;
  private final FormRepository forms;
  private final GroupRepository groupRows;
  private final RoomRepository roomRows;
  private final ApplicationSummaryService applications;
  private final CheckInService checkIns;
  private final ScheduleService schedule;
  private final GroupService groups;
  private final RoomService rooms;
  private final RideService rides;
  private final SurveyService surveys;
  private final RetrospectiveService retrospectives;
  private final PrivacyCleanupService privacy;
  private final ParticipantSessionRepository sessions;
  private final TaskRepository tasks;
  private final EventUserRepository operators;
  private final EventInvitationRepository invitations;
  private final NoticeQueryMapper notices;
  private final JsonMapper json;
  private final AiProperties ai;
  private final Clock clock;
  private final TeamScope teams;
  private final AttendanceCheckService attendanceChecks;

  public NextSteps(
      EventAccessGate gate,
      EventRepository events,
      EventFeatureRepository features,
      EventUserPermissionRepository permissions,
      FormRepository forms,
      GroupRepository groupRows,
      RoomRepository roomRows,
      ApplicationSummaryService applications,
      CheckInService checkIns,
      ScheduleService schedule,
      GroupService groups,
      RoomService rooms,
      RideService rides,
      SurveyService surveys,
      RetrospectiveService retrospectives,
      PrivacyCleanupService privacy,
      ParticipantSessionRepository sessions,
      TaskRepository tasks,
      EventUserRepository operators,
      EventInvitationRepository invitations,
      NoticeQueryMapper notices,
      JsonMapper json,
      AiProperties ai,
      Clock clock,
      TeamScope teams,
      AttendanceCheckService attendanceChecks) {
    this.teams = teams;
    this.attendanceChecks = attendanceChecks;
    this.gate = gate;
    this.events = events;
    this.features = features;
    this.permissions = permissions;
    this.forms = forms;
    this.groupRows = groupRows;
    this.roomRows = roomRows;
    this.applications = applications;
    this.checkIns = checkIns;
    this.schedule = schedule;
    this.groups = groups;
    this.rooms = rooms;
    this.rides = rides;
    this.surveys = surveys;
    this.retrospectives = retrospectives;
    this.privacy = privacy;
    this.sessions = sessions;
    this.tasks = tasks;
    this.operators = operators;
    this.invitations = invitations;
    this.notices = notices;
    this.json = json;
    this.ai = ai;
    this.clock = clock;
  }

  /** 404 → 403 → the first {@link #SHOWN} steps. */
  public Steps read(UUID actorId, UUID eventId) {
    State state = state(actorId, eventId, false, SHOWN);
    List<Step> candidates = state.candidates();
    return new Steps(
        state.event().lifecycleStatus(),
        ai.enabled(),
        state.askAllowed(),
        candidates.subList(0, Math.min(SHOWN, candidates.size())));
  }

  /**
   * {@code forAsk}: the applicant total is only told to the model, so the read does not load the
   * application summary for it when no rule needed it ({@code applicants} is then 0). The ask is
   * told every candidate.
   */
  State state(UUID actorId, UUID eventId, boolean forAsk) {
    return state(actorId, eventId, forAsk, Integer.MAX_VALUE);
  }

  /**
   * {@code limit}: how many steps are wanted. Once that many are found no further rule is evaluated
   * and no further read is made; the steps found are the same first ones as without a limit.
   */
  private State state(UUID actorId, UUID eventId, boolean forAsk, int limit) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!gate.mayRead(opened) && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    EventProfile event =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    Set<EventFeature> on = features.find(spaceId, eventId);
    List<String> featureKeys = EventFeatureRepository.keys(on);
    Instant now = clock.instant();
    // DEC-131: "today" and the event days are the event's own zone.
    LocalDate today = LocalDate.ofInstant(now, event.zone());
    Rules rules = new Rules(actorId, eventId, spaceId, opened, event, on, today, now, limit);
    List<Step> candidates =
        switch (rules.team != null ? "TEAM" : event.lifecycleStatus()) {
          // 팀 (#1273): a team STAFF hears about their team's tasks and nothing else.
          case "TEAM" -> rules.teamOnly();
          case "DRAFT" -> rules.preparing();
          case "ACTIVE" -> rules.running();
          case "ENDED" -> rules.ended();
          default -> List.of();
        };
    return new State(
        spaceId,
        event,
        today,
        featureKeys,
        forAsk ? rules.applicants() : 0,
        List.copyOf(candidates),
        rules.effective.contains(Permission.EVENT_LIFECYCLE),
        forAsk ? rules.dueTasks() : List.of());
  }

  /** One pass of the rule table for one actor and event. Reads happen once, when first needed. */
  private final class Rules {

    private final UUID actorId;
    private final UUID eventId;
    private final UUID spaceId;
    private final EventAccessGate.Opened opened;
    private final EventProfile event;
    private final Set<EventFeature> on;
    private final LocalDate today;
    private final Instant now;
    private final int limit;
    private final Set<Permission> effective;
    private final UUID team;
    private final Map<String, Object> read = new HashMap<>();
    private final List<Step> steps = new ArrayList<>();

    Rules(
        UUID actorId,
        UUID eventId,
        UUID spaceId,
        EventAccessGate.Opened opened,
        EventProfile event,
        Set<EventFeature> on,
        LocalDate today,
        Instant now,
        int limit) {
      this.actorId = actorId;
      this.eventId = eventId;
      this.spaceId = spaceId;
      this.opened = opened;
      this.event = event;
      this.on = on;
      this.today = today;
      this.now = now;
      this.limit = limit;
      this.effective = effective();
      this.team = teams.memberTeam(spaceId, eventId, actorId);
    }

    /** A team STAFF's steps: their team's tasks due or past due. */
    List<Step> teamOnly() {
      if (!"ARCHIVED".equals(event.lifecycleStatus())) {
        taskSteps();
      }
      return steps;
    }

    private Set<Permission> effective() {
      if (opened.eventRole() == null) {
        return Set.of();
      }
      Map<Permission, String> stored = new HashMap<>();
      for (PermissionOverride row : permissions.findAll(spaceId, eventId, actorId)) {
        Permission.find(row.permission()).ifPresent(p -> stored.put(p, row.effect()));
      }
      return PermissionEvaluator.effective(opened.eventRole(), opened.authorityEnded(), stored);
    }

    // ------------------------------------------------------------------ states

    /** 준비 중 (DRAFT). */
    List<Step> preparing() {
      LocalDate start = event.startDate();
      LocalDate last = last();
      if (start != null && !today.isBefore(start) && !today.isAfter(last)) {
        add(NextStepAction.START_EVENT, null);
      }
      if (start != null && today.isAfter(last)) {
        add(NextStepAction.END_EVENT, null);
      }
      if (start == null || event.place() == null || event.place().isBlank()) {
        add(NextStepAction.EVENT_INFO, null);
      }
      taskSteps();
      ApplicationSummary summary = summary();
      long total = applicants();
      if (summary != null && total == 0) {
        if (summary.formId() == null || !summary.fromSetup()) {
          add(NextStepAction.SET_UP_FORM, null);
        } else {
          RegistrationWindow.State state = registrationState();
          if (state == RegistrationWindow.State.CLOSED) {
            add(NextStepAction.OPEN_REGISTRATION, null);
          } else if (state == RegistrationWindow.State.OPEN) {
            // Open with nobody yet: the address is what to send next (#1440).
            add(NextStepAction.SHARE_ADDRESS, null);
          }
        }
      }
      // What participants will see comes first (user decision 2026-12-11): the schedule, then
      // groups, rooms and rides, then the notice before the event. Then what only operators use,
      // and the on-site preparation last. The invitation comes right after the schedule: an owner
      // preparing alone is told early (#1187).
      scheduleSteps();
      inviteStep();
      if (total > 0) {
        // DEC-180: who is still coming is asked before they are placed.
        checkStep(start, total);
        groupSteps(total);
        roomSteps(summary);
        rideSteps();
        noticeStep(start, total);
        if (!on.contains(EventFeature.MEALS) && summary != null && summary.meals() != null) {
          add(NextStepAction.MEAL_COUNTS, total);
        }
      }
      if (!on.contains(EventFeature.CHECKIN)
          && start != null
          && total > 0
          && !today.isAfter(start)
          && ChronoUnit.DAYS.between(today, start) <= CHECKIN_DAYS) {
        add(NextStepAction.CHECK_IN, total);
      }
      boolean eve = start != null && today.equals(start.minusDays(1));
      if (!full()
          && eve
          && total > 0
          && (groupRows.latestPublication(spaceId, eventId).isPresent()
              || roomRows.latestPublication(spaceId, eventId).isPresent())) {
        add(NextStepAction.PRINT_SHEETS, null);
      }
      if (start != null
          && total > 0
          && today.isBefore(start)
          && ChronoUnit.DAYS.between(today, start) <= NAME_TAG_DAYS) {
        add(NextStepAction.PRINT_NAME_TAGS, total);
      }
      return steps;
    }

    /** 진행 중 (ACTIVE). */
    List<Step> running() {
      String block =
          CheckInDay.block(
              event.lifecycleStatus(),
              event.startDate(),
              event.endDate(),
              event.days(),
              event.zone(),
              now);
      if (CheckInDay.AFTER_END_DATE.equals(block)) {
        add(NextStepAction.END_EVENT, null);
        return steps;
      }
      if (block != null) {
        return steps;
      }
      if (on.contains(EventFeature.CHECKIN)) {
        if (may(NextStepAction.CHECK_IN)) {
          CheckInSummary summary = checkInSummary();
          if (summary != null) {
            long coming = summary.arrival() == null ? 0 : summary.arrival().coming();
            // The 현장 운영 chips' 미도착 (fieldCounts): not checked in minus 도착 예정.
            long absent = summary.notCheckedIn() - coming;
            if (absent > 0) {
              add(NextStepAction.CHECK_IN, absent);
            }
          }
        }
      } else if (applicants() > 0) {
        add(NextStepAction.CHECK_IN, applicants());
      }
      return steps;
    }

    /** 종료 (ENDED). Survey, then the retrospective, then the personal data (DEC-113). */
    List<Step> ended() {
      SurveyView survey = once("survey", () -> surveys.read(actorId, eventId));
      Retrospective retrospective =
          once("retrospective", () -> retrospectives.read(actorId, eventId));
      // Only while it can still be opened: SurveyService refuses once participant sessions are
      // gone (EVENT_ENDED, SESSION_WINDOW_PASSED), so after that it neither shows nor waits.
      boolean surveyPending =
          survey != null
              && "DRAFT".equals(survey.status())
              && survey.participantCount() > 0
              && sessions.isWithinSessionWindow(spaceId, eventId, now);
      boolean retrospectivePending = retrospective != null && retrospective.text().isBlank();
      if (surveyPending) {
        add(NextStepAction.OPEN_SURVEY, survey.participantCount());
      }
      if (retrospectivePending) {
        add(NextStepAction.WRITE_RETROSPECTIVE, null);
      }
      // Personal data goes last (user decision 2026-12-11): not while the survey is open, and, in
      // an event that uses 설문·회고, not while opening the survey or writing the retrospective is
      // still to do. Judged on the event's state, not on who reads. An event with 설문·회고 off
      // offers them only as suggestions, so they do not hold the cleanup back.
      boolean surveyOpen = survey != null && "OPEN".equals(survey.status());
      boolean wrapupWaits =
          on.contains(EventFeature.WRAPUP) && (surveyPending || retrospectivePending);
      if (!surveyOpen && !wrapupWaits) {
        PrivacyCleanup cleanup = once("privacy", () -> privacy.read(actorId, eventId));
        if (cleanup != null && cleanup.participants() > 0) {
          add(NextStepAction.CLEAN_UP_PRIVACY, cleanup.participants());
        }
      }
      return steps;
    }

    // ------------------------------------------------------------------ areas

    private void scheduleSteps() {
      if (!may(NextStepAction.ADD_SCHEDULE)) {
        return;
      }
      ScheduleResponses.Board board =
          once("schedule", () -> schedule.preparationBoard(actorId, eventId));
      if (board == null) {
        return;
      }
      if (board.items().isEmpty()) {
        add(NextStepAction.ADD_SCHEDULE, null);
        return;
      }
      ScheduleResponses.PendingChanges pending = board.publication().pendingChanges();
      long unpublished = (long) pending.added() + pending.changed() + pending.removed();
      if (board.publication().hasUnpublishedChanges() && unpublished > 0) {
        add(NextStepAction.PUBLISH_SCHEDULE, unpublished);
      }
    }

    /**
     * Open tasks due within {@link #TASK_DUE_DAYS} days or past due (#1187): the reader's own, and
     * for one who can write tasks also those nobody is assigned to (a suggested plan starts so).
     * Past due first, as one line; only when there is none, the ones due soon.
     */
    private void taskSteps() {
      if (!on.contains(EventFeature.TASKS) || full()) {
        return;
      }
      boolean writes = effective.contains(Permission.TASK_WRITE);
      DueTaskCounts due =
          once(
              "tasksDue",
              () ->
                  tasks.countDue(
                      spaceId,
                      eventId,
                      actorId,
                      team,
                      writes,
                      today,
                      today.plusDays(TASK_DUE_DAYS)));
      if (due == null) {
        return;
      }
      if (due.overdue() > 0) {
        add(NextStepAction.TASKS_OVERDUE, (long) due.overdue());
      } else if (due.soon() > 0) {
        add(NextStepAction.TASKS_DUE, (long) due.soon());
      }
    }

    /** The tasks {@link #taskSteps} counted, earliest due first; empty when it gave no step. */
    List<DueTask> dueTasks() {
      boolean given =
          steps.stream()
              .anyMatch(
                  step ->
                      step.action().equals(NextStepAction.TASKS_OVERDUE.name())
                          || step.action().equals(NextStepAction.TASKS_DUE.name()));
      if (!given) {
        return List.of();
      }
      return tasks.listDue(
          spaceId,
          eventId,
          actorId,
          team,
          effective.contains(Permission.TASK_WRITE),
          today.plusDays(TASK_DUE_DAYS),
          DUE_TASKS_SENT);
    }

    /**
     * The owner is still the only operator and has no invitation waiting (#1187). An invitation
     * still pending counts as one sent, expired or not: the operators screen lists it.
     */
    private void inviteStep() {
      if (full() || !may(NextStepAction.INVITE_OPERATORS)) {
        return;
      }
      Boolean alone =
          once(
              "alone",
              () ->
                  operators.countOperators(spaceId, eventId) <= 1
                      && invitations.countPending(spaceId, eventId) == 0);
      if (Boolean.TRUE.equals(alone)) {
        add(NextStepAction.INVITE_OPERATORS, null);
      }
    }

    /** 참석 확인 (DEC-180): the last week before the start, until it is started. */
    private void checkStep(LocalDate start, long total) {
      if (start == null
          || !today.isBefore(start)
          || ChronoUnit.DAYS.between(today, start) > CHECK_DAYS
          || full()
          || !may(NextStepAction.CHECK_ATTENDANCE)) {
        return;
      }
      if (!attendanceChecks.started(spaceId, eventId)) {
        add(NextStepAction.CHECK_ATTENDANCE, total);
      }
    }

    /**
     * From {@link #NOTICE_DAYS} days before the start, up to the day before: no notice to all
     * participants ({@code ALL}) has been published since that day (#1187). The count is the
     * applicant total.
     */
    private void noticeStep(LocalDate start, long total) {
      if (start == null
          || !today.isBefore(start)
          || ChronoUnit.DAYS.between(today, start) > NOTICE_DAYS
          || full()
          || !may(NextStepAction.SEND_NOTICE)) {
        return;
      }
      Instant since = start.minusDays(NOTICE_DAYS).atStartOfDay(event.zone()).toInstant();
      Boolean sent =
          once(
              "noticeSent",
              () -> {
                for (NoticeRow row : notices.findPublishedHeads(spaceId, eventId, 1)) {
                  if (row.publishedAt() != null
                      && !row.publishedAt().isBefore(since)
                      && Audience.read(json, row.audience()).has(AudienceType.ALL)) {
                    return true;
                  }
                }
                return false;
              });
      if (Boolean.FALSE.equals(sent)) {
        add(NextStepAction.SEND_NOTICE, total);
      }
    }

    private void groupSteps(long total) {
      if (!on.contains(EventFeature.GROUPS)) {
        add(NextStepAction.ASSIGN_GROUPS, total);
        return;
      }
      if (!may(NextStepAction.ASSIGN_GROUPS)) {
        return;
      }
      GroupBoard board = once("groups", () -> groups.board(actorId, eventId));
      if (board == null) {
        return;
      }
      var publication = board.publication();
      if (publication.unassignedCount() > 0) {
        add(NextStepAction.ASSIGN_GROUPS, publication.unassignedCount());
      } else if (publication.hasUnpublishedChanges() && publication.assignedCount() > 0) {
        add(NextStepAction.PUBLISH_GROUPS, publication.changedParticipantCount());
      }
    }

    private void roomSteps(ApplicationSummary summary) {
      boolean featureOn = on.contains(EventFeature.ROOMS);
      if (!featureOn && (summary == null || summary.lodging() == null)) {
        return;
      }
      if (!may(NextStepAction.ASSIGN_ROOMS)) {
        return;
      }
      RoomViews.Board board = once("rooms", () -> rooms.board(actorId, eventId));
      if (board == null) {
        return;
      }
      RoomViews.PublicationSummary publication = board.publication();
      if (!featureOn) {
        if (publication.eligibleCount() > 0) {
          add(NextStepAction.ASSIGN_ROOMS, publication.eligibleCount());
        }
      } else if (publication.unassignedCount() > 0) {
        add(NextStepAction.ASSIGN_ROOMS, publication.unassignedCount());
      } else if (publication.hasUnpublishedChanges() && publication.assignedCount() > 0) {
        add(NextStepAction.PUBLISH_ROOMS, publication.changedParticipantCount());
      }
    }

    private void rideSteps() {
      if (!may(NextStepAction.ASSIGN_RIDES)) {
        return;
      }
      RideViews.Board board = once("rides", () -> rides.board(actorId, eventId, null, null));
      if (board == null) {
        return;
      }
      RideViews.PublicationSummary publication = board.publication();
      if (!on.contains(EventFeature.RIDES)) {
        if (board.transportAsked() && publication.eligibleCount() > 0) {
          add(NextStepAction.ASSIGN_RIDES, publication.eligibleCount());
        }
      } else if (publication.unassignedCount() > 0) {
        add(NextStepAction.ASSIGN_RIDES, publication.unassignedCount());
      } else if (publication.hasUnpublishedChanges() && publication.assignedCount() > 0) {
        add(NextStepAction.PUBLISH_RIDES, publication.changedParticipantCount());
      }
    }

    // ------------------------------------------------------------------ reads

    ApplicationSummary summary() {
      return once("summary", () -> applications.summary(actorId, eventId));
    }

    /** 신청 집계 {@code total}: the home's 참가자 number. 0 when the summary cannot be read. */
    long applicants() {
      ApplicationSummary summary = summary();
      return summary == null ? 0 : summary.total();
    }

    private CheckInSummary checkInSummary() {
      return once("checkins", () -> checkIns.summary(actorId, eventId));
    }

    /** The form's registration state now, as the form list computes it (DEC-095, DEC-109). */
    private RegistrationWindow.State registrationState() {
      return forms
          .findByEvent(spaceId, eventId)
          .map(form -> RegistrationWindow.state(form, opened.location(), now))
          .orElse(null);
    }

    /**
     * Runs a read once; a read the actor may not do is null (its steps are left out). Once the
     * wanted steps are found it is not made: null, as any step it could give would not be shown.
     */
    @SuppressWarnings("unchecked")
    private <T> T once(String key, Supplier<T> reader) {
      if (read.containsKey(key)) {
        return (T) read.get(key);
      }
      if (full()) {
        return null;
      }
      T value;
      try {
        value = reader.get();
      } catch (SceneException e) {
        if (e.code() != ErrorCode.FORBIDDEN) {
          throw e;
        }
        value = null;
      }
      read.put(key, value);
      return value;
    }

    // ------------------------------------------------------------------ gates

    /**
     * Whether this actor can do the action now: an off feature needs {@code EVENT_LIFECYCLE} to be
     * turned on; otherwise the action's permission. The cleanup is judged by its own read.
     */
    private boolean may(NextStepAction action) {
      EventFeature feature = action.feature();
      if (feature != null && !on.contains(feature)) {
        return effective.contains(Permission.EVENT_LIFECYCLE);
      }
      return action.permission() == null || effective.contains(action.permission());
    }

    /** Whether the wanted number of steps is found: later rules cannot change them. */
    private boolean full() {
      return steps.size() >= limit;
    }

    private void add(NextStepAction action, Long count) {
      if (full() || !may(action)) {
        return;
      }
      EventFeature feature = action.feature();
      String turnOn = feature != null && !on.contains(feature) ? feature.key() : null;
      for (Step step : steps) {
        // One action once; and one feature that is off is offered once, by its first step
        // (e.g. 설문·회고: OPEN_SURVEY, and WRITE_RETROSPECTIVE only once it is on).
        if (step.action().equals(action.name())
            || (turnOn != null && turnOn.equals(step.feature()))) {
          return;
        }
      }
      steps.add(new Step(action.name(), count, turnOn));
    }

    private LocalDate last() {
      return event.endDate() == null ? event.startDate() : event.endDate();
    }
  }
}
