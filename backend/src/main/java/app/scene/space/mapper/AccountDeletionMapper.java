package app.scene.space.mapper;

import app.scene.space.AccountDeletion;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** Account deletion (#1394). Only {@link AccountDeletion} uses it. */
@Mapper
public interface AccountDeletionMapper {

  record EventAccess(UUID spaceId, UUID eventId) {}

  record Blocked(String kind, String spaceName, String eventName) {}

  /** Locks the user row; null when there is none. */
  Integer lockUser(@Param("userId") UUID userId);

  /** Spaces the account is an active member of; {@code deleted} when no one else is. */
  List<AccountDeletion.Space> findSpaces(@Param("userId") UUID userId);

  /** Why the account cannot go yet. Empty when it can. */
  List<Blocked> findBlocks(
      @Param("userId") UUID userId, @Param("authorityStatuses") List<String> authorityStatuses);

  /** Events the account operates in spaces that stay. */
  List<EventAccess> findEventAccess(@Param("userId") UUID userId);

  String findEmail(@Param("userId") UUID userId);

  int cancelTransfers(@Param("userId") UUID userId);

  int completeHandovers(@Param("userId") UUID userId);

  int leaveSpaces(@Param("userId") UUID userId);

  int deleteInvitations(
      @Param("table") String table, @Param("userId") UUID userId, @Param("email") String email);

  int deleteUserRows(
      @Param("table") String table, @Param("column") String column, @Param("userId") UUID userId);

  int deleteSessions(@Param("principal") String principal);

  int anonymize(@Param("userId") UUID userId, @Param("name") String name);
}
