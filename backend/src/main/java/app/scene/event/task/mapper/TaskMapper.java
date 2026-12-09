package app.scene.event.task.mapper;

import app.scene.event.task.param.TaskCompleteUpdate;
import app.scene.event.task.param.TaskFieldUpdate;
import app.scene.event.task.param.TaskInsert;
import app.scene.event.task.param.TaskKey;
import app.scene.event.task.param.TaskReopenUpdate;
import app.scene.event.task.param.TaskStatusUpdate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface TaskMapper {

  int insert(TaskInsert insert);

  int updateFields(TaskFieldUpdate update);

  int insertAssignees(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("taskId") UUID taskId,
      @Param("userIds") List<UUID> userIds,
      @Param("primary") boolean primary);

  int deleteAssignees(TaskKey key);

  int delete(TaskKey key);

  int updateStatus(TaskStatusUpdate update);

  int updateCompleted(TaskCompleteUpdate update);

  int updateReopened(TaskReopenUpdate update);
}
