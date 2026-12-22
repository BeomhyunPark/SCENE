package app.scene.event.lifecycle.mapper;

import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.lifecycle.EventWordColumns;
import app.scene.event.lifecycle.param.EventDetailsUpdate;
import app.scene.event.lifecycle.param.EventInsert;
import app.scene.event.lifecycle.param.EventKey;
import app.scene.event.lifecycle.param.EventStatusUpdate;
import app.scene.event.lifecycle.param.EventWordsUpdate;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface EventMapper {

  EventRow find(EventKey key);

  EventLocation findLocation(UUID eventId);

  EventRow findForUpdate(EventKey key);

  String findTimeZone(EventKey key);

  EventWordColumns findWords(EventKey key);

  int updateWords(EventWordsUpdate update);

  int updateStatus(EventStatusUpdate update);

  int save(EventInsert insert);

  int updateDetails(EventDetailsUpdate update);

  int updateEventType(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("eventType") String eventType);

  int updateCheckInDaily(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("checkInDaily") boolean checkInDaily);
}
