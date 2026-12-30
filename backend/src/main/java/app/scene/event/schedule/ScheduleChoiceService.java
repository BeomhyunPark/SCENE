package app.scene.event.schedule;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.web.RequestBodies;
import app.scene.event.application.ApplicationRevisionRow;
import app.scene.event.application.ApplicationRevisions;
import app.scene.event.application.AttendedDays;
import app.scene.event.audience.ParticipantAudience;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.event.participant.ParticipantSelf;
import app.scene.event.schedule.ScheduleChoiceStore.Choice;
import app.scene.event.schedule.ScheduleChoiceStore.Stored;
import app.scene.event.schedule.ScheduleChoiceViews.Counted;
import app.scene.event.schedule.ScheduleChoiceViews.Offer;
import app.scene.event.schedule.ScheduleChoiceViews.Offered;
import app.scene.event.schedule.ScheduleChoiceViews.People;
import app.scene.event.schedule.ScheduleChoiceViews.Person;
import app.scene.event.schedule.ScheduleChoiceViews.Reminded;
import app.scene.event.schedule.ScheduleChoiceViews.State;
import app.scene.event.schedule.ScheduleService.ChoiceTarget;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 선택 특강 (DEC-189): what participants pick from inside one schedule item, each choice with its own
 * seats. The day and time are the item's; the choices are live, so an edit shows at once and does
 * not wait for the timetable's publication.
 *
 * <p>Operator reads need {@code EVENT_READ} (names: {@code PARTICIPANT_READ}) and writes {@code
 * SCHEDULE_WRITE}, with the same event lock as the timetable. Everyone who takes a seat, operator
 * or participant, first locks the participant and then the item's row, so two people on the last
 * seat are counted one after the other and a withdraw at the same moment leaves no seat behind.
 *
 * <p>Notifications go out only when the operator asks: on opening and with 알림 보내기, to people who
 * have not picked.
 */
@Service
public class ScheduleChoiceService {

  static final int CHOICES_MAX = 30;
  static final int TITLE_MAX = 60;
  static final int SPEAKER_MAX = 40;
  static final int PLACE_MAX = 40;
  static final int CAPACITY_MAX = 9999;

  static final String KIND = "SCHEDULE_CHOICE";
  static final String TARGET_TYPE = "SCHEDULE_CHOICE";

  private static final String SUBMITTED = "SUBMITTED";

  private final ScheduleService schedule;
  private final ScheduleChoiceStore store;
  private final ParticipantAudience audiences;
  private final AttendedDays attendedDays;
  private final ApplicationRevisions revisions;
  private final ParticipantFeedVersions feedVersions;
  private final Notifications notifications;

  public ScheduleChoiceService(
      ScheduleService schedule,
      ScheduleChoiceStore store,
      ParticipantAudience audiences,
      AttendedDays attendedDays,
      ApplicationRevisions revisions,
      ParticipantFeedVersions feedVersions,
      Notifications notifications) {
    this.schedule = schedule;
    this.store = store;
    this.audiences = audiences;
    this.attendedDays = attendedDays;
    this.revisions = revisions;
    this.feedVersions = feedVersions;
    this.notifications = notifications;
  }

  // ---------------------------------------------------------------- operator

  @Transactional(readOnly = true)
  public State read(UUID actorId, UUID eventId, UUID itemId) {
    ChoiceTarget target =
        schedule.openChoicesForRead(actorId, eventId, itemId, Permission.EVENT_READ);
    return view(target, store.load(target.spaceId(), eventId, itemId));
  }

  /**
   * {@code PUT}: the whole list, in order. Seats may go below what is taken: nobody loses theirs,
   * and it stays full. Leaving out a choice people picked needs {@code dropPicks}, or {@code 409
   * CONFIRMATION_REQUIRED} with {@code pickedCount}; they are then without a pick.
   */
  @Transactional
  public State save(UUID actorId, UUID eventId, UUID itemId, JsonNode body) {
    int expected = RequestBodies.requiredVersion(RequestBodies.field(body, "expectedVersion"));
    List<Choice> choices = choices(RequestBodies.field(body, "choices"));
    boolean dropPicks = RequestBodies.flag(RequestBodies.field(body, "dropPicks"), "dropPicks");
    ChoiceTarget target = schedule.openChoicesForWrite(actorId, eventId, itemId);
    Stored now = store.lock(target.spaceId(), eventId, itemId);
    if (now.version() != expected) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION);
    }
    if (now.choices().equals(choices)) {
      return view(target, now);
    }
    Map<UUID, Integer> picked = store.picked(itemId);
    Set<UUID> kept = new HashSet<>();
    choices.forEach(choice -> kept.add(choice.choiceId()));
    List<UUID> dropped = picked.keySet().stream().filter(id -> !kept.contains(id)).toList();
    if (!dropped.isEmpty()) {
      if (!dropPicks) {
        int count = dropped.stream().mapToInt(picked::get).sum();
        throw new SceneException(ErrorCode.CONFIRMATION_REQUIRED, Map.of("pickedCount", count));
      }
      store.dropPicks(itemId, dropped);
    }
    store.save(target.spaceId(), eventId, itemId, choices, actorId, target.now());
    if (now.open() || !picked.isEmpty()) {
      tell(target);
    }
    return view(target, store.load(target.spaceId(), eventId, itemId));
  }

  /** {@code POST …/open}: 신청 받기 on or off. {@code notify} tells everyone without a pick. */
  @Transactional
  public State open(UUID actorId, UUID eventId, UUID itemId, JsonNode body) {
    JsonNode flag = RequestBodies.field(body, "open");
    if (flag == null || flag.isNull()) {
      throw RequestBodies.invalid("open");
    }
    boolean open = RequestBodies.flag(flag, "open");
    boolean notify = RequestBodies.flag(RequestBodies.field(body, "notify"), "notify");
    ChoiceTarget target = schedule.openChoicesForWrite(actorId, eventId, itemId);
    Stored now = store.lock(target.spaceId(), eventId, itemId);
    if (open && (now.choices().isEmpty() || target.started())) {
      throw new SceneException(
          ErrorCode.INVALID_STATE_TRANSITION,
          Map.of("reason", target.started() ? "ITEM_STARTED" : "NO_CHOICES"));
    }
    if (now.open() == open) {
      return view(target, now);
    }
    store.setOpen(target.spaceId(), eventId, itemId, open, actorId, target.now());
    tell(target);
    if (open && notify) {
      remind(target);
    }
    return view(target, store.load(target.spaceId(), eventId, itemId));
  }

  /** {@code POST …/remind}: one notification to each person without a pick. */
  @Transactional
  public Reminded remind(UUID actorId, UUID eventId, UUID itemId) {
    ChoiceTarget target = schedule.openChoicesForWrite(actorId, eventId, itemId);
    Stored now = store.load(target.spaceId(), eventId, itemId);
    if (!now.openNow(target.startsAt(), target.now())) {
      throw new SceneException(ErrorCode.CHOICE_CLOSED);
    }
    return new Reminded(remind(target));
  }

  @Transactional(readOnly = true)
  public People people(UUID actorId, UUID eventId, UUID itemId) {
    ChoiceTarget target =
        schedule.openChoicesForRead(actorId, eventId, itemId, Permission.PARTICIPANT_READ);
    return new People(
        people(target).stream()
            .map(row -> new Person(row.participantId(), row.name(), row.cohort(), row.choiceId()))
            .toList());
  }

  /**
   * {@code PUT …/people/{participantId}}: the operator picks for someone, or with null takes their
   * pick away. Also while closed and after the item began; never past the seats.
   */
  @Transactional
  public State place(UUID actorId, UUID eventId, UUID itemId, UUID participantId, JsonNode body) {
    JsonNode node = RequestBodies.field(body, "choiceId");
    if (node == null) {
      throw RequestBodies.invalid("choiceId");
    }
    UUID choiceId = RequestBodies.nullableUuid(node, "choiceId");
    ChoiceTarget target = schedule.openChoicesForWrite(actorId, eventId, itemId);
    if (!seated(target.spaceId(), eventId, participantId)
        || !audiences.viewer(target.spaceId(), eventId, participantId).sees(target.audience())) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    Stored now = store.lock(target.spaceId(), eventId, itemId);
    if (choiceId == null) {
      store.unpick(itemId, participantId);
      tell(target);
    } else if (take(target, now, participantId, choiceId)) {
      tell(target);
    }
    return view(target, now);
  }

  // ---------------------------------------------------------------- participant

  @Transactional(readOnly = true)
  public Offer offer(ParticipantSelf self, UUID itemId) {
    ChoiceTarget target = schedule.choicesOf(self, itemId);
    return offer(target, store.load(self.spaceId(), self.eventId(), itemId), self);
  }

  /**
   * {@code PUT …/choices/mine}: takes a seat, or moves to another choice. Moving keeps the old seat
   * until the new one is certain. {@code 409 CHOICE_CLOSED} once it is closed or the item began,
   * {@code 409 CHOICE_FULL} without a seat.
   */
  @Transactional
  public Offer pick(ParticipantSelf self, UUID itemId, JsonNode body) {
    UUID choiceId = RequestBodies.uuid(RequestBodies.field(body, "choiceId"));
    if (choiceId == null) {
      throw RequestBodies.invalid("choiceId");
    }
    if (!seated(self.spaceId(), self.eventId(), self.participantId())) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    ChoiceTarget target = schedule.choicesOf(self, itemId);
    Stored now = store.lock(self.spaceId(), self.eventId(), itemId);
    if (!now.openNow(target.startsAt(), target.now())) {
      throw new SceneException(ErrorCode.CHOICE_CLOSED);
    }
    take(target, now, self.participantId(), choiceId);
    return offer(target, now, self);
  }

  // ---------------------------------------------------------------- seats

  /** Locks the participant; true with a submitted application, so not while waiting (DEC-158). */
  private boolean seated(UUID spaceId, UUID eventId, UUID participantId) {
    ApplicationRevisionRow latest = revisions.lockLatest(spaceId, eventId, participantId);
    return latest != null && SUBMITTED.equals(latest.status());
  }

  /** Under the item's row lock. False when the person already had this choice. */
  private boolean take(ChoiceTarget target, Stored now, UUID participantId, UUID choiceId) {
    Choice choice = now.find(choiceId);
    if (choice == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (choiceId.equals(store.pickOf(target.itemId(), participantId))) {
      return false;
    }
    if (store.picked(target.itemId()).getOrDefault(choiceId, 0) >= choice.capacity()) {
      throw new SceneException(ErrorCode.CHOICE_FULL);
    }
    store.pick(
        target.spaceId(), target.eventId(), target.itemId(), participantId, choiceId, target.now());
    return true;
  }

  /** Participants' timetables read again. A participant's own pick does not need it. */
  private void tell(ChoiceTarget target) {
    if (target.published()) {
      feedVersions.bump(target.spaceId(), target.eventId(), FeedArea.SCHEDULE);
    }
  }

  private int remind(ChoiceTarget target) {
    if (!target.published()) {
      return 0;
    }
    List<UUID> to =
        people(target).stream()
            .filter(row -> row.choiceId() == null)
            .map(ChoicePersonRow::participantId)
            .toList();
    if (to.isEmpty()) {
      return 0;
    }
    return notifications.toParticipants(
        target.spaceId(),
        target.eventId(),
        to,
        new NotificationDraft(
            KIND,
            TARGET_TYPE,
            target.itemId(),
            "선택 특강을 골라 주세요",
            target.title() + " · " + target.when(),
            false));
  }

  /** The people the item is for: those with a pick, and the rest who are there that day. */
  private List<ChoicePersonRow> people(ChoiceTarget target) {
    Set<UUID> audience =
        new HashSet<>(
            audiences.participantIds(target.spaceId(), target.eventId(), target.audience()));
    Set<UUID> away = attendedDays.awayOn(target.spaceId(), target.eventId(), target.day());
    return store.people(target.spaceId(), target.eventId(), target.itemId()).stream()
        .filter(
            row ->
                row.choiceId() != null
                    || (audience.contains(row.participantId())
                        && !away.contains(row.applicationId())))
        .toList();
  }

  // ---------------------------------------------------------------- views

  private State view(ChoiceTarget target, Stored stored) {
    Map<UUID, Integer> picked = store.picked(target.itemId());
    List<Counted> counted = new ArrayList<>();
    for (Choice choice : stored.choices()) {
      counted.add(
          new Counted(
              choice.choiceId(),
              choice.title(),
              choice.speaker(),
              choice.place(),
              choice.capacity(),
              picked.getOrDefault(choice.choiceId(), 0)));
    }
    int unpicked =
        counted.isEmpty()
            ? 0
            : (int) people(target).stream().filter(row -> row.choiceId() == null).count();
    return new State(
        target.itemId(),
        stored.version(),
        stored.openNow(target.startsAt(), target.now()),
        target.started(),
        target.published(),
        counted,
        unpicked);
  }

  private Offer offer(ChoiceTarget target, Stored stored, ParticipantSelf self) {
    UUID mine = store.pickOf(target.itemId(), self.participantId());
    boolean open =
        stored.openNow(target.startsAt(), target.now()) && audiences.viewer(self).active();
    Map<UUID, Integer> picked = store.picked(target.itemId());
    List<Offered> offered = new ArrayList<>();
    for (Choice choice : stored.choices()) {
      if (open || choice.choiceId().equals(mine)) {
        offered.add(
            new Offered(
                choice.choiceId(),
                choice.title(),
                choice.speaker(),
                choice.place(),
                Math.max(0, choice.capacity() - picked.getOrDefault(choice.choiceId(), 0))));
      }
    }
    return new Offer(target.itemId(), open, mine, offered);
  }

  // ---------------------------------------------------------------- input

  private static List<Choice> choices(JsonNode node) {
    if (node == null || !node.isArray() || node.size() > CHOICES_MAX) {
      throw RequestBodies.invalid("choices");
    }
    List<Choice> out = new ArrayList<>();
    Set<UUID> seen = new HashSet<>();
    for (int i = 0; i < node.size(); i++) {
      JsonNode choice = node.get(i);
      UUID choiceId = RequestBodies.uuid(RequestBodies.field(choice, "choiceId"));
      if (choiceId == null || !seen.add(choiceId)) {
        throw invalid("choiceId", i);
      }
      String title = text(choice, "title", TITLE_MAX, i);
      if (title == null) {
        throw invalid("title", i);
      }
      JsonNode capacity = choice.get("capacity");
      if (capacity == null
          || !capacity.isIntegralNumber()
          || !capacity.canConvertToInt()
          || capacity.asInt() < 1
          || capacity.asInt() > CAPACITY_MAX) {
        throw invalid("capacity", i);
      }
      out.add(
          new Choice(
              choiceId,
              title,
              text(choice, "speaker", SPEAKER_MAX, i),
              text(choice, "place", PLACE_MAX, i),
              capacity.asInt()));
    }
    return out;
  }

  /** Trimmed text, or null when missing, null or blank. */
  private static String text(JsonNode choice, String name, int max, int index) {
    JsonNode node = choice.get(name);
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw invalid(name, index);
    }
    String value = node.asString().strip();
    if (value.codePointCount(0, value.length()) > max) {
      throw invalid(name, index);
    }
    return value.isEmpty() ? null : value;
  }

  private static SceneException invalid(String field, int index) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field, "index", index));
  }
}
