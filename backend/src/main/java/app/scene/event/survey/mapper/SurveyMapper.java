package app.scene.event.survey.mapper;

import app.scene.event.survey.SurveyResponseRow;
import app.scene.event.survey.SurveyRow;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface SurveyMapper {

  SurveyRow find(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int insertFirst(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("questions") String questions,
      @Param("actorId") UUID actorId,
      @Param("at") Instant at);

  int updateQuestions(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("questions") String questions,
      @Param("expectedVersion") int expectedVersion,
      @Param("actorId") UUID actorId,
      @Param("at") Instant at);

  int updateStatus(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("status") String status,
      @Param("actorId") UUID actorId,
      @Param("at") Instant at);

  List<SurveyResponseRow> findResponses(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  SurveyResponseRow findResponse(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  int upsertResponse(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("answers") String answers,
      @Param("at") Instant at);
}
