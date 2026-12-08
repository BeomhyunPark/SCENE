package app.scene.event.task.mapper;

import app.scene.event.task.TaskAssigneeRow;
import app.scene.event.task.TaskListRow;
import app.scene.event.task.TaskRow;
import app.scene.event.task.param.OpenTaskQuery;
import app.scene.event.task.param.TaskEventKey;
import app.scene.event.task.param.TaskKey;
import app.scene.event.task.param.TaskListQuery;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface TaskQueryMapper {

  TaskRow find(TaskKey key);

  TaskRow findForUpdate(TaskKey key);

  int countOpen(OpenTaskQuery query);

  long countByEvent(TaskEventKey key);

  List<TaskListRow> findPage(TaskListQuery query);

  List<TaskAssigneeRow> findAssignees(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("taskIds") Collection<UUID> taskIds);
}
