package app.scene.event.notification.mapper;

import app.scene.event.notification.NotificationRow;
import app.scene.event.notification.NotificationSummaryRow;
import app.scene.event.notification.ParticipantRead;
import app.scene.event.notification.TargetReads;
import app.scene.event.notification.param.NotificationParam;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface NotificationQueryMapper {

  NotificationSummaryRow findSummary(NotificationParam param);

  List<NotificationRow> findPage(NotificationParam param);

  List<UUID> findUnreadTargets(NotificationParam param);

  /** One row per target that has at least one active participant recipient. One statement. */
  List<TargetReads> findParticipantReads(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("targetType") String targetType,
      @Param("ids") List<UUID> ids);

  /** The rows {@link #findParticipantReads} counts, one per target and participant. */
  List<ParticipantRead> findParticipantReadStates(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("targetType") String targetType,
      @Param("ids") List<UUID> ids);
}
