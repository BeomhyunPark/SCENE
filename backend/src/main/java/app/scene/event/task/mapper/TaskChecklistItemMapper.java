package app.scene.event.task.mapper;

import app.scene.event.task.param.ChecklistItemKey;
import app.scene.event.task.param.ChecklistItemUpdate;
import app.scene.event.task.param.TaskKey;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface TaskChecklistItemMapper {

  int updateChecked(ChecklistItemUpdate update);

  int deleteByTask(TaskKey key);

  int deleteOne(ChecklistItemKey key);

  int updateLabel(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("taskId") UUID taskId,
      @Param("itemId") UUID itemId,
      @Param("label") String label);

  /** Adds one unchecked item at {@code position} (DEC-100 with its task, or added later). */
  int insert(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("taskId") UUID taskId,
      @Param("label") String label,
      @Param("position") int position);
}
