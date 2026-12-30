package app.scene.event.schedule;

import app.scene.event.schedule.ScheduleChoiceViews.People;
import app.scene.event.schedule.ScheduleChoiceViews.Reminded;
import app.scene.event.schedule.ScheduleChoiceViews.State;
import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** 선택 특강 of one schedule item, for operators (DEC-189, api.md "선택 특강"). */
@RestController
public class ScheduleChoiceController {

  private static final String BASE =
      "/api/v1/operator/events/{eventId}/schedule/items/{itemId}/choices";

  private final ScheduleChoiceService choices;

  public ScheduleChoiceController(ScheduleChoiceService choices) {
    this.choices = choices;
  }

  @GetMapping(BASE)
  State read(@PathVariable UUID eventId, @PathVariable UUID itemId) {
    return choices.read(actor(), eventId, itemId);
  }

  @PutMapping(BASE)
  State save(
      @PathVariable UUID eventId,
      @PathVariable UUID itemId,
      @RequestBody(required = false) JsonNode body) {
    return choices.save(actor(), eventId, itemId, body);
  }

  @PostMapping(BASE + "/open")
  State open(
      @PathVariable UUID eventId,
      @PathVariable UUID itemId,
      @RequestBody(required = false) JsonNode body) {
    return choices.open(actor(), eventId, itemId, body);
  }

  @PostMapping(BASE + "/remind")
  Reminded remind(@PathVariable UUID eventId, @PathVariable UUID itemId) {
    return choices.remind(actor(), eventId, itemId);
  }

  @GetMapping(BASE + "/people")
  People people(@PathVariable UUID eventId, @PathVariable UUID itemId) {
    return choices.people(actor(), eventId, itemId);
  }

  @PutMapping(BASE + "/people/{participantId}")
  State place(
      @PathVariable UUID eventId,
      @PathVariable UUID itemId,
      @PathVariable UUID participantId,
      @RequestBody(required = false) JsonNode body) {
    return choices.place(actor(), eventId, itemId, participantId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
