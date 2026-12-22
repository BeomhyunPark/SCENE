package app.scene.event.application;

import app.scene.event.application.mapper.ApplicationTableMapper;
import app.scene.event.application.param.EventApplicationKey;
import app.scene.event.checkin.CheckInToday;
import app.scene.event.checkin.Departure;
import app.scene.event.checkin.DepartureRepository;
import app.scene.event.form.FormFieldRow;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.MealSlots;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.schedule.ScheduleSlotTimes;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The one read behind the meal counts (DEC-089) and the arrival roster (E4 #456): slot days, the
 * schedule's slot times, and every submitted participant's attended slots ({@link AttendedSlots})
 * with whether they are checked in now. Both screens read it, so their numbers cannot drift.
 */
@Component
class ArrivalSource {

  private final FormRepository forms;
  private final EventRepository events;
  private final ApplicationRepository applications;
  private final ApplicationTableMapper tables;
  private final ScheduleSlotTimes slotTimes;
  private final DepartureRepository departures;
  private final CheckInToday today;
  private final JsonMapper json;

  ArrivalSource(
      FormRepository forms,
      EventRepository events,
      ApplicationRepository applications,
      ApplicationTableMapper tables,
      ScheduleSlotTimes slotTimes,
      DepartureRepository departures,
      CheckInToday today,
      JsonMapper json) {
    this.forms = forms;
    this.events = events;
    this.applications = applications;
    this.tables = tables;
    this.slotTimes = slotTimes;
    this.departures = departures;
    this.today = today;
    this.json = json;
  }

  /**
   * One submitted participant. {@code attended} is null when unknown or without slots. {@code
   * allergy} is the 알레르기 answer ({@link AllergyAnswers}), null when there is none; {@code guardian}
   * the 보호자 이름 answer ({@link GuardianAnswers}), likewise.
   */
  record Person(
      UUID participantId,
      List<String> attended,
      boolean arrived,
      Instant departedAt,
      String allergy,
      String guardian) {}

  /** {@code scheduled} is the {@code HH:mm} start time by slot id from the working schedule. */
  record Loaded(
      List<MealSlots.Day> days, Map<String, String> scheduled, List<Person> people, ZoneId zone) {}

  /** {@code zone} is the event's (DEC-131); the caller already holds the event row. */
  Loaded load(UUID spaceId, UUID eventId, ZoneId zone) {
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    List<FormFieldRow> fields =
        form == null ? List.of() : forms.findFields(spaceId, eventId, form.id());
    AttendedSlots attended =
        AttendedSlots.of(
            form == null ? null : form.setup(),
            fields,
            events.findWords(spaceId, eventId).meeting().word,
            json);

    // 날마다 (#1305): a daily event counts today's arrivals and departures only.
    Instant since = today.since(spaceId, eventId);
    List<ApplicationTableState> states =
        tables.findStates(EventApplicationKey.of(spaceId, eventId, since));
    List<MealSlots.Day> days = attended.days();
    List<UUID> allergyFields = AllergyAnswers.fieldIds(fields);
    UUID guardianField = GuardianAnswers.fieldId(fields);
    Map<UUID, Map<UUID, JsonNode>> answers = new HashMap<>();
    if (!days.isEmpty() || !allergyFields.isEmpty() || guardianField != null) {
      for (ExportAnswerRow answer : applications.listSubmittedAnswers(spaceId, eventId)) {
        answers
            .computeIfAbsent(answer.applicationId(), id -> new HashMap<>())
            .put(answer.fieldId(), json.readTree(answer.value()));
      }
    }
    // Recorded departures (#964, DEC-117 §7): the meal counts drop the person from later slots.
    Map<UUID, Departure> departed = departures.byParticipant(spaceId, eventId, since);
    List<Person> people = new ArrayList<>();
    for (ApplicationTableState state : states) {
      Map<UUID, JsonNode> own = answers.getOrDefault(state.applicationId(), Map.of());
      people.add(
          new Person(
              state.participantId(),
              attended.of(own),
              state.checkedInAt() != null,
              state.checkedInAt() == null ? null : departedAt(departed.get(state.participantId())),
              AllergyAnswers.of(own, allergyFields),
              GuardianAnswers.of(own, guardianField)));
    }
    Map<String, String> scheduled =
        days.isEmpty() ? Map.of() : slotTimes.startTimes(spaceId, eventId);
    return new Loaded(days, scheduled, people, zone);
  }

  private static Instant departedAt(Departure departure) {
    return departure != null && "DEPARTED".equals(departure.status())
        ? departure.departedAt()
        : null;
  }
}
