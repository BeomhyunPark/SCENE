package app.scene.event.task.suggest;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Task suggestions (DEC-100, api.md "준비 업무 추천"). Operator session; POST needs CSRF. No audit:
 * nothing is saved.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/task-suggest}: {@code {available}}; {@code false} without a
 *       key.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/task-suggest}: no body → {@code {suggestions:
 *       [{title, checklist, dueDate}]}}.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/tasks/{taskId}/checklist-suggest} (#1072): no
 *       body → {@code {items: [label]}}.
 * </ul>
 */
@RestController
public class TaskSuggestController {

  private final TaskSuggest suggest;
  private final ChecklistSuggest checklist;

  public TaskSuggestController(TaskSuggest suggest, ChecklistSuggest checklist) {
    this.suggest = suggest;
    this.checklist = checklist;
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

  /** #1072: no body → {@code {items: [label]}}. Nothing is saved. */
  @PostMapping("/api/v1/operator/events/{eventId}/tasks/{taskId}/checklist-suggest")
  ChecklistSuggest.Result checklist(@PathVariable UUID eventId, @PathVariable UUID taskId) {
    return checklist.suggest(actor(), eventId, taskId);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
