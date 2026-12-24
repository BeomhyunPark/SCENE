package app.scene.event.notification.push.mapper;

import app.scene.event.notification.push.PushSubscriptionRow;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface OperatorPushSubscriptionMapper {

  int upsert(
      @Param("id") UUID id,
      @Param("userId") UUID userId,
      @Param("endpoint") String endpoint,
      @Param("p256dh") String p256dh,
      @Param("auth") String auth,
      @Param("now") Instant now);

  /** Keeps the newest {@code keep} rows of the user. */
  int trim(@Param("userId") UUID userId, @Param("keep") int keep);

  int deleteMine(@Param("userId") UUID userId, @Param("endpoint") String endpoint);

  List<PushSubscriptionRow> findForUsers(@Param("userIds") Collection<UUID> userIds);

  int deleteGone(@Param("id") UUID id, @Param("endpoint") String endpoint);

  /** Every subscription of the user but {@code keep} (may be null). */
  int deleteOthers(@Param("userId") UUID userId, @Param("keep") String keep);
}
