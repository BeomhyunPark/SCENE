package app.scene.event.schedule.mapper;

import app.scene.event.schedule.ChoiceCountRow;
import app.scene.event.schedule.ChoicePersonRow;
import app.scene.event.schedule.OwnChoiceRow;
import app.scene.event.schedule.PickCountRow;
import app.scene.event.schedule.ScheduleChoicesRow;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** {@code schedule_choices} and {@code schedule_choice_picks} (DEC-189). */
@Mapper
public interface ScheduleChoiceMapper {

  ScheduleChoicesRow find(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("itemId") UUID itemId);

  /** Locks the row and returns its id; null when nothing was ever saved for the item. */
  UUID lock(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("itemId") UUID itemId);

  List<ChoiceCountRow> counts(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** Every item with choices, and what this participant picked there. */
  List<OwnChoiceRow> findOwn(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  /** Inserts version 1, or replaces the choices and raises the version. An empty list closes. */
  int save(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("itemId") UUID itemId,
      @Param("choices") String choices,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int setOpen(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("itemId") UUID itemId,
      @Param("open") boolean open,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  List<PickCountRow> pickCounts(@Param("itemId") UUID itemId);

  UUID findPick(@Param("itemId") UUID itemId, @Param("participantId") UUID participantId);

  int pick(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("itemId") UUID itemId,
      @Param("participantId") UUID participantId,
      @Param("choiceId") UUID choiceId,
      @Param("at") Instant at);

  int unpick(@Param("itemId") UUID itemId, @Param("participantId") UUID participantId);

  int dropPicks(@Param("itemId") UUID itemId, @Param("choiceIds") Collection<UUID> choiceIds);

  int removeWithdrawn(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  List<ChoicePersonRow> findPeople(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("itemId") UUID itemId);
}
