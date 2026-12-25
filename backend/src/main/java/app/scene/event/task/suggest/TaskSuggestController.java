package app.scene.event.task.suggest;

import app.scene.ai.AiEventStream;
import app.scene.common.error.AppErrors;
import app.scene.common.error.SceneException;
import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Task suggestions (DEC-100, api.md "준비 업무 추천"). Operator session; POST needs CSRF. No audit:
 * nothing is saved.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/task-suggest}: {@code {available}}; {@code false} without a
 *       key.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/task-suggest}: no body → {@code {suggestions:
 *       [{title, checklist, dueDate}]}}.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/task-suggest/stream} (#1363): the same, one
 *       by one as server-sent events ({@link AiEventStream}). The screens use this one.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/tasks/{taskId}/checklist-suggest} (#1072): no
 *       body → {@code {items: [label]}}.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/tasks/checklist-suggest} (#1459): the same
 *       for a task not stored yet, from the create body.
 * </ul>
 */
@RestController
public class TaskSuggestController {

  private final TaskSuggest suggest;
  private final ChecklistSuggest checklist;
  private final JsonMapper json;
  private final AppErrors errors;

  public TaskSuggestController(
      TaskSuggest suggest, ChecklistSuggest checklist, JsonMapper json, AppErrors errors) {
    this.suggest = suggest;
    this.checklist = checklist;
    this.json = json;
    this.errors = errors;
  }

  record Availability(boolean available) {}

  @GetMapping("/api/v1/operator/task-suggest")
  ResponseEntity<Availability> availability() {
    actor();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new Availability(suggest.available()));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/task-suggest")
  TaskSuggest.Result suggest(@PathVariable UUID eventId) {
    return suggest.suggest(actor(), eventId);
  }

  /**
   * #1363. A failure before the first task is a problem response; after it, a {@code failed} event.
   */
  @PostMapping("/api/v1/operator/events/{eventId}/task-suggest/stream")
  void suggestOneByOne(
      @PathVariable UUID eventId, HttpServletRequest request, HttpServletResponse response) {
    AiEventStream stream = new AiEventStream(response, json);
    try {
      suggest.suggest(actor(), eventId, task -> stream.item("task", task));
      stream.done();
    } catch (SceneException e) {
      if (!stream.started()) {
        throw e;
      }
      errors.record(e, request);
      stream.failed(e.code().name());
    }
  }

  /** #1072: no body → {@code {items: [label]}}. Nothing is saved. */
  @PostMapping("/api/v1/operator/events/{eventId}/tasks/{taskId}/checklist-suggest")
  ChecklistSuggest.Result checklist(@PathVariable UUID eventId, @PathVariable UUID taskId) {
    return checklist.suggest(actor(), eventId, taskId);
  }

  /** #1459: the create body → {@code {items: [label]}}. Nothing is saved. */
  @PostMapping("/api/v1/operator/events/{eventId}/tasks/checklist-suggest")
  ChecklistSuggest.Result draftChecklist(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return checklist.suggestDraft(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
