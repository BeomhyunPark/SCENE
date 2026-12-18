package app.scene.event.team.mapper;

import app.scene.event.team.NoticeTeamRow;
import app.scene.event.team.PlacementRow;
import app.scene.event.team.ScheduleItemTeamRow;
import app.scene.event.team.TeamRow;
import app.scene.event.team.TeamSummaryRow;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface TeamMapper {

  /** The team of a STAFF on the event, or null: the 준비팀, and every OWNER and MANAGER. */
  UUID findMemberTeam(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("userId") UUID userId);

  /** {@link #findMemberTeam} by event alone, for the request guard that has no space yet. */
  UUID findMemberTeamByEvent(@Param("eventId") UUID eventId, @Param("userId") UUID userId);

  /** Where a STAFF stands on the event, or null for an OWNER, a MANAGER or no operator. */
  PlacementRow findPlacement(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("userId") UUID userId);

  /** {@link #findPlacement} by event alone, for the request guard that has no space yet. */
  PlacementRow findPlacementByEvent(@Param("eventId") UUID eventId, @Param("userId") UUID userId);

  boolean findInvitationUnassigned(@Param("invitationId") UUID invitationId);

  /** Puts a STAFF in a team, in 미배정, or (both off) in the 준비팀. */
  int setPlacement(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("userId") UUID userId,
      @Param("teamId") UUID teamId,
      @Param("unassigned") boolean unassigned);

  int setInvitationUnassigned(@Param("invitationId") UUID invitationId);

  UUID findTaskTeam(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("taskId") UUID taskId);

  UUID findInvitationTeam(@Param("invitationId") UUID invitationId);

  List<TeamRow> findAll(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  TeamRow find(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("teamId") UUID teamId);

  List<TeamSummaryRow> summaries(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("teamId") UUID teamId,
      @Param("today") LocalDate today);

  boolean existsName(
      @Param("eventId") UUID eventId, @Param("name") String name, @Param("except") UUID except);

  int insert(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("name") String name,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int rename(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("teamId") UUID teamId,
      @Param("name") String name);

  int countMembers(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("teamId") UUID teamId);

  /** Tasks of a team that is going away become 준비팀 tasks. */
  int releaseTasks(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("teamId") UUID teamId);

  int revokePendingInvitations(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("teamId") UUID teamId,
      @Param("at") Instant at);

  int clearInvitations(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("teamId") UUID teamId);

  int delete(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("teamId") UUID teamId);

  int setMemberTeam(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("userId") UUID userId,
      @Param("teamId") UUID teamId);

  int setTaskTeam(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("taskId") UUID taskId,
      @Param("teamId") UUID teamId);

  int setInvitationTeam(@Param("invitationId") UUID invitationId, @Param("teamId") UUID teamId);

  /** 팀 (#1273): every (item, team) pair of the event's schedule. */
  List<ScheduleItemTeamRow> scheduleItemTeams(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int clearScheduleItemTeams(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("itemId") UUID itemId);

  int insertScheduleItemTeam(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("itemId") UUID itemId,
      @Param("teamId") UUID teamId);

  /** 공지 보이는 팀 (#1273): every (notice, team) pair of the event. */
  List<NoticeTeamRow> noticeTeams(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int clearNoticeTeams(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("noticeId") UUID noticeId);

  int insertNoticeTeam(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("noticeId") UUID noticeId,
      @Param("teamId") UUID teamId);

  /** The STAFF in these teams, for a notice's notification. */
  List<UUID> teamMemberIds(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("teamIds") List<UUID> teamIds);
}
