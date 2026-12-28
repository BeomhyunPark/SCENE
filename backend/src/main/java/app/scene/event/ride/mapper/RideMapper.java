package app.scene.event.ride.mapper;

import app.scene.event.ride.RidePerson;
import app.scene.event.ride.RidePublicationRow;
import app.scene.event.ride.RideRepository;
import app.scene.event.ride.RideRow;
import app.scene.event.ride.param.RideParam;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface RideMapper {

  Long findBoardVersion(RideParam param);

  long bumpBoardVersion(RideParam param);

  List<RideRow> findRides(RideParam param);

  boolean existsName(RideParam param);

  int insertRide(RideParam param);

  int ensureCarpool(RideParam param);

  int updateRide(RideParam param);

  int updateSortOrder(RideParam param);

  int deleteRideAssignments(RideParam param);

  int deleteRide(RideParam param);

  List<UUID> findRideMemberIds(RideParam param);

  List<RidePerson> findPeople(RideParam param);

  int upsertAssignment(RideParam param);

  int deleteAssignment(RideParam param);

  List<RideRepository.Assignment> findAssignments(RideParam param);

  int insertLog(RideParam param);

  RidePublicationRow findLatestPublication(RideParam param);

  boolean existsPublication(RideParam param);

  int insertPublication(RideParam param);
}
