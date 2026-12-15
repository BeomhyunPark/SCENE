package app.scene.event.fee.mapper;

import app.scene.event.fee.FeePersonRow;
import app.scene.event.fee.FeeSettingsRow;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface FeeMapper {

  FeeSettingsRow findSettings(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int upsertSettings(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("amount") Integer amount,
      @Param("guide") String guide,
      @Param("dueDate") LocalDate dueDate,
      @Param("version") int version,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  List<FeePersonRow> findPeople(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  int upsertPayment(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("paid") boolean paid,
      @Param("customAmount") Integer customAmount,
      @Param("paidAt") Instant paidAt,
      @Param("confirmedBy") UUID confirmedBy,
      @Param("memo") String memo,
      @Param("version") int version,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  /**
   * DEC-115: a copied event starts with the source's 입금 안내 only; amount and deadline are set again.
   */
  int copySettings(
      @Param("spaceId") UUID spaceId,
      @Param("sourceEventId") UUID sourceEventId,
      @Param("eventId") UUID eventId,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);
}
