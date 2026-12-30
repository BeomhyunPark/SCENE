package app.scene.event.application;

import app.scene.event.form.FormFieldRow;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.MealSlots;
import app.scene.event.lifecycle.EventRepository;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Who said they are away on a day of the event, with the meal counts' rule ({@link AttendedSlots}):
 * attended slots are known and none is on that day. A day without slots, or an answer that does not
 * tell, counts nobody away.
 */
@Component
public class AttendedDays {

  private final FormRepository forms;
  private final EventRepository events;
  private final ApplicationRepository applications;
  private final ApplicationRevisions revisions;
  private final JsonMapper json;

  AttendedDays(
      FormRepository forms,
      EventRepository events,
      ApplicationRepository applications,
      ApplicationRevisions revisions,
      JsonMapper json) {
    this.forms = forms;
    this.events = events;
    this.applications = applications;
    this.revisions = revisions;
    this.json = json;
  }

  /** Submitted applications whose person is away on {@code day} (1 is the first day). */
  public Set<UUID> awayOn(UUID spaceId, UUID eventId, int day) {
    AttendedSlots attended = slots(spaceId, eventId);
    Set<String> ids = slotIds(attended, day);
    if (ids.isEmpty()) {
      return Set.of();
    }
    Map<UUID, Map<UUID, JsonNode>> answers = new HashMap<>();
    for (ExportAnswerRow answer : applications.listSubmittedAnswers(spaceId, eventId)) {
      answers
          .computeIfAbsent(answer.applicationId(), id -> new HashMap<>())
          .put(answer.fieldId(), json.readTree(answer.value()));
    }
    Set<UUID> away = new HashSet<>();
    answers.forEach(
        (applicationId, own) -> {
          if (away(attended.of(own), ids)) {
            away.add(applicationId);
          }
        });
    return away;
  }

  /** The same for one participant, over the days asked about. */
  public Set<Integer> awayDays(
      UUID spaceId, UUID eventId, UUID participantId, Set<Integer> askedDays) {
    AttendedSlots attended = slots(spaceId, eventId);
    ApplicationRevisionRow current = revisions.findCurrent(spaceId, eventId, participantId);
    if (current == null || attended.days().isEmpty()) {
      return Set.of();
    }
    Map<UUID, JsonNode> own = new HashMap<>();
    for (ApplicationAnswerRow answer :
        applications.findAnswers(spaceId, eventId, current.applicationId())) {
      if (answer.value() != null) {
        own.put(answer.fieldId(), json.readTree(answer.value()));
      }
    }
    List<String> slots = attended.of(own);
    Set<Integer> away = new HashSet<>();
    for (int day : askedDays) {
      Set<String> ids = slotIds(attended, day);
      if (!ids.isEmpty() && away(slots, ids)) {
        away.add(day);
      }
    }
    return away;
  }

  private static boolean away(List<String> attended, Set<String> ids) {
    return attended != null && attended.stream().noneMatch(ids::contains);
  }

  private static Set<String> slotIds(AttendedSlots attended, int day) {
    Set<String> out = new HashSet<>();
    for (MealSlots.Day one : attended.days()) {
      if (one.day() == day) {
        one.slots().forEach(slot -> out.add(slot.optionId()));
      }
    }
    return out;
  }

  private AttendedSlots slots(UUID spaceId, UUID eventId) {
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    List<FormFieldRow> fields =
        form == null ? List.of() : forms.findFields(spaceId, eventId, form.id());
    return AttendedSlots.of(
        form == null ? null : form.setup(),
        fields,
        events.findWords(spaceId, eventId).meeting().word,
        json);
  }
}
