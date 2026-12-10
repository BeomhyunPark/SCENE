package app.scene.event.dateshift.mapper;

import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface EventDateShiftMapper {

  /**
   * Moves the {@code dateTime} of the current (SUBMITTED, WITHDRAWN) answers to the generated
   * arrival and departure time questions by {@code days}. Returns the answers moved.
   */
  int shiftArrivalAnswers(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("formId") UUID formId,
      @Param("days") int days);
}
