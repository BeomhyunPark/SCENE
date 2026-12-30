package app.scene.event.schedule;

import app.scene.event.design.EventDesignService;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 집회장 큰 화면 (DEC-186): the time left until one schedule item, for the projector. The time is the
 * timetable's own, so nothing is entered twice. Whoever opens the item's 큐시트 opens this. Its look
 * is {@link HallScreenDesign}, one per event.
 */
@Service
public class HallScreenService {

  /**
   * What the hall sees of the item: its name and time, never who runs it. {@code startsAt} is null
   * without an event period. {@code designVersion} is 0 before the first save, and tells an open
   * screen when to read the design again.
   */
  public record Screen(
      UUID itemId,
      String title,
      String startTime,
      String endTime,
      String startsAt,
      String eventName,
      String spaceName,
      int designVersion,
      Instant serverTime) {}

  private final ScheduleService schedule;
  private final EventDesignService designs;

  public HallScreenService(ScheduleService schedule, EventDesignService designs) {
    this.schedule = schedule;
    this.designs = designs;
  }

  @Transactional(readOnly = true)
  public Screen read(UUID actorId, UUID eventId, UUID itemId) {
    ScheduleService.HallTarget target = schedule.openHallScreen(actorId, eventId, itemId);
    ScheduleItemRow item = target.item();
    return new Screen(
        itemId,
        item.title(),
        item.startTime(),
        item.endTime(),
        target.startsAt(),
        target.eventName(),
        target.spaceName(),
        designs.version(target.spaceId(), eventId, HallScreenDesign.NAME),
        target.now());
  }
}
