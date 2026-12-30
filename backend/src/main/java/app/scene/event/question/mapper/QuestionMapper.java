package app.scene.event.question.mapper;

import app.scene.event.question.FaqRow;
import app.scene.event.question.QuestionRow;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface QuestionMapper {

  /** Every question of the event, or only one participant's when {@code participantId} is set. */
  List<QuestionRow> findQuestions(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  QuestionRow findQuestion(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("questionId") UUID questionId);

  /** Whether the person's application is SUBMITTED, or WAITING for a seat (DEC-158). */
  boolean canAsk(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  int countUnanswered(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  int insertQuestion(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("body") String body,
      @Param("at") Instant at);

  int answer(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("questionId") UUID questionId,
      @Param("answer") String answer,
      @Param("faqId") UUID faqId,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  /**
   * Every name on the event's roster, each once, to take them out of what an AI reads (DEC-188).
   */
  List<String> findNames(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  List<FaqRow> findFaqs(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  FaqRow findFaq(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("faqId") UUID faqId);

  int insertFaq(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("question") String question,
      @Param("answer") String answer,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int updateFaq(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("faqId") UUID faqId,
      @Param("question") String question,
      @Param("answer") String answer,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int deleteFaq(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("faqId") UUID faqId);
}
