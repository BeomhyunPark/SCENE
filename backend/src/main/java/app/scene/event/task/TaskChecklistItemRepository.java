package app.scene.event.task;

import app.scene.event.task.mapper.TaskChecklistItemMapper;
import app.scene.event.task.mapper.TaskChecklistItemQueryMapper;
import app.scene.event.task.param.ChecklistItemKey;
import app.scene.event.task.param.ChecklistItemUpdate;
import app.scene.event.task.param.TaskKey;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class TaskChecklistItemRepository {

  private final TaskChecklistItemMapper items;
  private final TaskChecklistItemQueryMapper queries;

  public TaskChecklistItemRepository(
      TaskChecklistItemMapper items, TaskChecklistItemQueryMapper queries) {
    this.items = items;
    this.queries = queries;
  }

  public Optional<Boolean> findChecked(UUID spaceId, UUID eventId, UUID taskId, UUID itemId) {
    return Optional.ofNullable(
        queries.findChecked(ChecklistItemKey.of(spaceId, eventId, taskId, itemId)));
  }

  public Optional<String> findLabel(UUID spaceId, UUID eventId, UUID taskId, UUID itemId) {
    return Optional.ofNullable(
        queries.findLabel(ChecklistItemKey.of(spaceId, eventId, taskId, itemId)));
  }

  public List<ChecklistItemRow> findAll(UUID spaceId, UUID eventId, UUID taskId) {
    return queries.findAll(TaskKey.of(spaceId, eventId, taskId));
  }

  public ChecklistCounts count(UUID spaceId, UUID eventId, UUID taskId) {
    return queries.count(TaskKey.of(spaceId, eventId, taskId));
  }

  /** Adds the labels, in order, as unchecked items. Part of the caller's transaction. */
  @Transactional
  public void insertAll(UUID spaceId, UUID eventId, UUID taskId, List<String> labels) {
    for (int position = 0; position < labels.size(); position++) {
      items.insert(UUID.randomUUID(), spaceId, eventId, taskId, labels.get(position), position);
    }
  }

  /** Adds one unchecked item after the last one. The caller holds the task lock. */
  @Transactional
  public UUID insertLast(UUID spaceId, UUID eventId, UUID taskId, String label) {
    UUID id = UUID.randomUUID();
    int position = queries.nextPosition(TaskKey.of(spaceId, eventId, taskId));
    items.insert(id, spaceId, eventId, taskId, label, position);
    return id;
  }

  @Transactional
  public int updateLabel(UUID spaceId, UUID eventId, UUID taskId, UUID itemId, String label) {
    return items.updateLabel(spaceId, eventId, taskId, itemId, label);
  }

  @Transactional
  public int deleteOne(UUID spaceId, UUID eventId, UUID taskId, UUID itemId) {
    return items.deleteOne(ChecklistItemKey.of(spaceId, eventId, taskId, itemId));
  }

  @Transactional
  public int deleteByTask(UUID spaceId, UUID eventId, UUID taskId) {
    return items.deleteByTask(TaskKey.of(spaceId, eventId, taskId));
  }

  @Transactional
  public int updateChecked(
      UUID spaceId,
      UUID eventId,
      UUID taskId,
      UUID itemId,
      boolean checked,
      UUID checkedByUserId,
      Instant checkedAt) {
    return items.updateChecked(
        ChecklistItemUpdate.of(
            spaceId, eventId, taskId, itemId, checked, checkedByUserId, checkedAt));
  }
}
