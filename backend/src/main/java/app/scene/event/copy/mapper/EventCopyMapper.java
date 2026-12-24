package app.scene.event.copy.mapper;

import app.scene.event.copy.SourceField;
import app.scene.event.copy.SourceForm;
import app.scene.event.copy.SourceTask;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * Reads the settings of a source event and writes them to a new event (#965, DEC-115). Only
 * settings tables are read here: no participant, application, answer, check-in, assignment, notice,
 * notification, retrospective or audit row.
 */
@Mapper
public interface EventCopyMapper {

  SourceForm findForm(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  List<SourceField> findFields(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("formId") UUID formId);

  int insertForm(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("setup") String setup,
      @Param("startNotice") String startNotice,
      @Param("completionNotice") String completionNotice);

  int insertField(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("formId") UUID formId,
      @Param("field") SourceField field,
      @Param("config") String config,
      @Param("showWhen") String showWhen);

  /** Working-copy items up to {@code dayCount}. Returns the items copied. */
  int copyScheduleItems(
      @Param("spaceId") UUID spaceId,
      @Param("sourceEventId") UUID sourceEventId,
      @Param("eventId") UUID eventId,
      @Param("dayCount") int dayCount,
      @Param("actorId") UUID actorId,
      @Param("at") Instant at);

  int copySlotDismissals(
      @Param("spaceId") UUID spaceId,
      @Param("sourceEventId") UUID sourceEventId,
      @Param("eventId") UUID eventId,
      @Param("actorId") UUID actorId,
      @Param("at") Instant at);

  /** A board row at version 1, as one save would leave it. */
  int insertScheduleBoard(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("at") Instant at);

  int insertGroupBoard(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("at") Instant at);

  int insertRoomBoard(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("at") Instant at);

  List<SourceTask> findTasks(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int insertTask(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("title") String title,
      @Param("description") String description,
      @Param("startDate") LocalDate startDate,
      @Param("dueDate") LocalDate dueDate,
      @Param("startTime") LocalTime startTime,
      @Param("dueTime") LocalTime dueTime,
      @Param("starred") boolean starred);

  /** The checklist of one task, unchecked. */
  int copyChecklist(
      @Param("spaceId") UUID spaceId,
      @Param("sourceEventId") UUID sourceEventId,
      @Param("sourceTaskId") UUID sourceTaskId,
      @Param("eventId") UUID eventId,
      @Param("taskId") UUID taskId);

  /** Group names and order, no member. */
  int copyGroups(
      @Param("spaceId") UUID spaceId,
      @Param("sourceEventId") UUID sourceEventId,
      @Param("eventId") UUID eventId,
      @Param("actorId") UUID actorId,
      @Param("at") Instant at);

  /** Rooms with their place, capacity and gender, no occupant. */
  int copyRooms(
      @Param("spaceId") UUID spaceId,
      @Param("sourceEventId") UUID sourceEventId,
      @Param("eventId") UUID eventId,
      @Param("actorId") UUID actorId,
      @Param("at") Instant at);
}
