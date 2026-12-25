package app.scene.ai.credit;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface AiCreditMapper {

  /** The space's own limit, or null for the default. */
  Integer findLimit(@Param("spaceId") UUID spaceId);

  /** The day of the month the space's credit period starts (V71), or null for the 1st. */
  Integer findBillingDay(@Param("spaceId") UUID spaceId);

  /** Credits the space used in the period starting on {@code month}; 0 when nothing yet. */
  long findUsed(@Param("spaceId") UUID spaceId, @Param("month") LocalDate month);

  /** Adds {@code credits} to the month in one statement, so concurrent charges all count. */
  void addUsed(
      @Param("spaceId") UUID spaceId,
      @Param("month") LocalDate month,
      @Param("credits") long credits);

  /** Whether {@code feature} already has an answered call on the event, free or charged. */
  boolean hasUsage(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("feature") String feature);

  void insertUsage(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("userId") UUID userId,
      @Param("feature") String feature,
      @Param("model") String model,
      @Param("inputTokens") long inputTokens,
      @Param("outputTokens") long outputTokens,
      @Param("credits") long credits,
      @Param("month") LocalDate month,
      @Param("createdAt") Instant createdAt);

  /** The space's answered calls by everyone, newest first, {@code seq < before}. */
  List<AiUsageRow> findSpaceUsage(
      @Param("spaceId") UUID spaceId, @Param("before") Long before, @Param("limit") int limit);

  /** The person's own answered calls in any space, newest first, {@code seq < before}. */
  List<AiUsageRow> findUserUsage(
      @Param("userId") UUID userId, @Param("before") Long before, @Param("limit") int limit);
}
