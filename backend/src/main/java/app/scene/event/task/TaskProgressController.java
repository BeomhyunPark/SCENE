package app.scene.event.task;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * Checklist progress commands, and adding, renaming, and removing checklist items (#999). These
 * routes do not read {@code Idempotency-Key}. Task create, patch, delete, list, and detail are
 * separate routes.
 */
@RestController
public class TaskProgressController {

  private final OperatorTaskProgressService progress;

  public TaskProgressController(OperatorTaskProgressService progress) {
    this.progress = progress;
  }

  @PutMapping("/api/v1/operator/events/{eventId}/tasks/{taskId}/items/{itemId}")
  TaskStateResponse setChecked(
      @PathVariable UUID eventId,
      @PathVariable UUID taskId,
      @PathVariable UUID itemId,
      @RequestBody(required = false) JsonNode body) {
    return progress.setChecked(actor(), eventId, taskId, itemId, body);
  }

  /** #999: 201 with the progress body; the new item is last. */
  @PostMapping("/api/v1/operator/events/{eventId}/tasks/{taskId}/items")
  ResponseEntity<TaskStateResponse> addItem(
      @PathVariable UUID eventId,
      @PathVariable UUID taskId,
      @RequestBody(required = false) JsonNode body) {
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(progress.addItem(actor(), eventId, taskId, body));
  }

  @PatchMapping("/api/v1/operator/events/{eventId}/tasks/{taskId}/items/{itemId}")
  TaskStateResponse renameItem(
      @PathVariable UUID eventId,
      @PathVariable UUID taskId,
      @PathVariable UUID itemId,
      @RequestBody(required = false) JsonNode body) {
    return progress.renameItem(actor(), eventId, taskId, itemId, body);
  }

  /** #999: 200 with the progress body, so the screen gets the new counts and version. */
  @DeleteMapping("/api/v1/operator/events/{eventId}/tasks/{taskId}/items/{itemId}")
  TaskStateResponse deleteItem(
      @PathVariable UUID eventId, @PathVariable UUID taskId, @PathVariable UUID itemId) {
    return progress.deleteItem(actor(), eventId, taskId, itemId);
  }

  @PostMapping("/api/v1/operator/events/{eventId}/tasks/{taskId}/complete")
  TaskStateResponse complete(
      @PathVariable UUID eventId,
      @PathVariable UUID taskId,
      @RequestBody(required = false) JsonNode body) {
    return progress.complete(actor(), eventId, taskId, body);
  }

  @PostMapping("/api/v1/operator/events/{eventId}/tasks/{taskId}/reopen")
  TaskStateResponse reopen(
      @PathVariable UUID eventId,
      @PathVariable UUID taskId,
      @RequestBody(required = false) JsonNode body) {
    return progress.reopen(actor(), eventId, taskId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
