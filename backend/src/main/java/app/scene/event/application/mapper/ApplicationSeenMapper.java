package app.scene.event.application.mapper;

import app.scene.event.application.ApplicationSeenRow;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** The highest revision each operator opened, per participant (#844). */
@Mapper
public interface ApplicationSeenMapper {

  /** Raises the stored revision to {@code revision}; a lower one leaves it as it is. */
  int markSeen(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("userId") UUID userId,
      @Param("revision") int revision,
      @Param("seenAt") Instant seenAt);

  List<ApplicationSeenRow> listByUser(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("userId") UUID userId);
}
