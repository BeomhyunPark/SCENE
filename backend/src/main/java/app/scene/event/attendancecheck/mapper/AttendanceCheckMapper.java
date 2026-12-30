package app.scene.event.attendancecheck.mapper;

import app.scene.event.attendancecheck.CheckRow;
import app.scene.event.attendancecheck.StateRow;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** 참석 확인 (DEC-180). */
@Mapper
public interface AttendanceCheckMapper {

  CheckRow find(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  void insert(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("closesOn") LocalDate closesOn,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  void updateClosesOn(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("closesOn") LocalDate closesOn,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  /**
   * The people asked, with their state: a {@code SUBMITTED} application first made before the check
   * began. {@code participantId} narrows it to one person; null is everyone.
   */
  List<StateRow> findStates(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  void answer(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("changed") boolean changed,
      @Param("at") Instant at);
}
