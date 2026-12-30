package app.scene.event.form;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.capacity.CapacityService;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.sharecard.mapper.PosterMapper;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/**
 * Public form field list. §7 names this GET next to submit and does not name the body. The body is
 * the field list and the event's name, period, and place (the page's heading). Hidden questions and
 * hidden options are left out (DEC-068); option and question {@code showWhen} stay so the page can
 * show and hide questions. A closed form uses {@code FORM_CLOSED} (DEC-095 period included); an
 * ended event uses {@code EVENT_ENDED}. {@code APPLICATION_CLOSED} is not returned. No audit row is
 * written.
 */
@Service
public class PublicFormService {

  private final EventRepository events;
  private final FormRepository forms;
  private final JsonMapper json;
  private final Clock clock;
  private final CapacityService capacity;
  private final PosterMapper posters;

  public PublicFormService(
      EventRepository events,
      FormRepository forms,
      JsonMapper json,
      Clock clock,
      CapacityService capacity,
      PosterMapper posters) {
    this.events = events;
    this.forms = forms;
    this.json = json;
    this.clock = clock;
    this.capacity = capacity;
    this.posters = posters;
  }

  /**
   * {@code EVENT_ENDED} once the event is ended or archived, whatever the form switch and period
   * say. {@code FORM_CLOSED} once the event's end date has passed (DEC-109). Otherwise {@code
   * FORM_CLOSED} unless the form is open now (DEC-095). Before its opening time the body carries
   * {@code opensAt} so the page can say when it opens. Submit uses the same check.
   */
  public static void requireOpen(EventLocation event, FormRow form, Instant now) {
    if (RegistrationWindow.ended(event.lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ENDED);
    }
    if (RegistrationWindow.pastEndDate(event.endDate(), event.zone(), now)) {
      throw new SceneException(ErrorCode.FORM_CLOSED);
    }
    RegistrationWindow.State state = RegistrationWindow.state(form, now);
    if (state == RegistrationWindow.State.SCHEDULED) {
      throw new SceneException(
          ErrorCode.FORM_CLOSED,
          Map.of("opensAt", RegistrationWindow.wire(form.opensAt(), event.zone())));
    }
    if (state != RegistrationWindow.State.OPEN) {
      throw new SceneException(ErrorCode.FORM_CLOSED);
    }
  }

  public PublicForm read(UUID eventId, UUID formId) {
    EventLocation location =
        events
            .findLocation(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    UUID spaceId = location.spaceId();
    FormRow form =
        forms
            .find(spaceId, eventId, formId)
            .orElseThrow(() -> new SceneException(ErrorCode.FORM_NOT_FOUND));
    requireOpen(location, form, clock.instant());
    List<FormFieldView> fields = new ArrayList<>();
    for (FormFieldRow row : forms.findFields(spaceId, eventId, formId)) {
      FieldDefinition field = FieldDefinition.from(row, json);
      if (!field.hidden()) {
        fields.add(field.publicView());
      }
    }
    Optional<EventProfile> stored = events.findProfile(eventId);
    PublicForm.Event event =
        stored
            .map(
                profile ->
                    new PublicForm.Event(
                        profile.name(),
                        profile.startDate(),
                        profile.endDate(),
                        profile.place(),
                        profile.days().apartDates(),
                        posters.findId(spaceId, eventId)))
            .orElse(new PublicForm.Event(location.name(), null, location.endDate(), null));
    int retentionMonths = stored.map(EventProfile::privacyRetentionMonths).orElse(12);
    return new PublicForm(
        form.id(),
        event,
        form.startNotice(),
        fields,
        retentionMonths,
        capacity.admission(spaceId, eventId));
  }
}
