package app.scene.event.checkin.mapper;

import app.scene.event.checkin.Departure;
import app.scene.event.checkin.KeyedLog;
import app.scene.event.checkin.param.CheckInParam;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;

/**
 * {@code departures} and {@code departure_logs} (#964). {@code checkInId} holds the departure id.
 */
@Mapper
public interface DepartureMapper {

  Departure findDeparture(CheckInParam param);

  List<Departure> findDepartures(CheckInParam param);

  KeyedLog findKeyedLog(CheckInParam param);

  int insertDeparture(CheckInParam param);

  int updateDeparted(CheckInParam param);

  int updateCancelled(CheckInParam param);

  int insertLog(CheckInParam param);
}
