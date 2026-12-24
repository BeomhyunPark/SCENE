package app.scene.event.emergency.mapper;

import app.scene.event.emergency.EmergencyContact;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface EmergencyContactMapper {

  List<EmergencyContact> findContacts(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int deleteContacts(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int insertContact(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("position") int position,
      @Param("name") String name,
      @Param("phone") String phone,
      @Param("address") String address,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);
}
