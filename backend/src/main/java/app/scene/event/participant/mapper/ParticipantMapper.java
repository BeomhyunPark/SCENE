package app.scene.event.participant.mapper;

import app.scene.event.participant.ParticipantIdentity;
import app.scene.event.participant.param.ParticipantInsert;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ParticipantMapper {

  int save(ParticipantInsert insert);

  List<ParticipantIdentity> findByPhoneKey(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("phoneKey") String phoneKey);

  List<ParticipantIdentity> findByKakaoUserId(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("kakaoUserId") String kakaoUserId);

  ParticipantIdentity findById(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  int updateSignIn(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("birthDateHash") String birthDateHash,
      @Param("now") java.time.Instant now);

  int updateName(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("name") String name,
      @Param("nameKey") String nameKey,
      @Param("now") java.time.Instant now);

  int updatePhone(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("phone") String phone,
      @Param("phoneHash") String phoneHash,
      @Param("phoneLast4") String phoneLast4,
      @Param("phoneKey") String phoneKey,
      @Param("now") java.time.Instant now);
}
