package app.scene.event.group;

import static app.scene.common.web.RequestBodies.field;
import static app.scene.common.web.RequestBodies.flag;
import static app.scene.common.web.RequestBodies.requiredBoardVersion;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.checkin.PlacementReveal;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventWords;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Group publication (#300, DEC-072, api.md "조 편성"): publishing the working copy with its {@code
 * GROUP_PUBLISHED} notifications and {@code GROUPS_PUBLISHED} audit row, and the operators' read of
 * the latest publication. Publishing needs effective {@code GROUP_WRITE} and locks the event row
 * like every write of {@link GroupService}; the published read needs effective {@code EVENT_READ}
 * or an active space owner or admin.
 */
@Service
public class GroupPublisher {

  /** DEC-080 §7.2: a participant whose group or leader mark the publication changed. */
  static final String GROUP_PUBLISHED = "GROUP_PUBLISHED";

  static final String TARGET_GROUP = "GROUP";

  private final EventAccessGate gate;
  private final GroupAccess access;
  private final GroupRepository groups;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Clock clock;
  private final ParticipantFeedVersions feedVersions;
  private final Notifications notifications;
  private final PlacementReveal reveal;
  private final EventRepository events;

  GroupPublisher(
      EventAccessGate gate,
      GroupAccess access,
      GroupRepository groups,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Clock clock,
      ParticipantFeedVersions feedVersions,
      Notifications notifications,
      PlacementReveal reveal,
      EventRepository events) {
    this.events = events;
    this.gate = gate;
    this.access = access;
    this.groups = groups;
    this.auditLogs = auditLogs;
    this.json = json;
    this.clock = clock;
    this.feedVersions = feedVersions;
    this.notifications = notifications;
    this.reveal = reveal;
  }

  /**
   * Publishes the working copy (api.md {@code POST …/groups/publish}). After the event state: a
   * different {@code boardVersion} is 409; a working copy equal to the latest publication is {@code
   * ALREADY_PUBLISHED} and writes nothing; unassigned active participants need {@code
   * confirmUnassigned}. The first publication is never {@code ALREADY_PUBLISHED}, even with no
   * group. The snapshot holds participant ids only; one {@code GROUPS_PUBLISHED} audit row goes in
   * the same transaction.
   */
  @Transactional
  public PublishResult publish(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = access.openForWrite(actorId, eventId);
    long expected = requiredBoardVersion(field(body, "expectedBoardVersion"));
    boolean confirmUnassigned = flag(field(body, "confirmUnassigned"), "confirmUnassigned");
    access.lockWritable(spaceId, eventId);

    long boardVersion = groups.boardVersion(spaceId, eventId);
    if (boardVersion != expected) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("boardVersion", boardVersion));
    }
    List<Group> list = groups.groups(spaceId, eventId);
    List<ActiveParticipant> active = groups.active(spaceId, eventId);
    Optional<Publication> latest = groups.latestPublication(spaceId, eventId);
    PublicationDiff diff =
        PublicationDiff.of(list, active, latest.map(Publication::snapshot).orElse(Snapshot.EMPTY));
    long assigned = active.stream().filter(p -> p.groupId() != null).count();
    long unassigned = active.size() - assigned;
    if (latest.isPresent() && !diff.any()) {
      Publication last = latest.get();
      return new PublishResult(
          PublishResult.ALREADY_PUBLISHED,
          last.publicationId(),
          last.publishedAt(),
          boardVersion,
          assigned,
          unassigned,
          0);
    }
    if (unassigned > 0 && !confirmUnassigned) {
      throw new SceneException(
          ErrorCode.CONFIRMATION_REQUIRED, Map.of("unassignedCount", unassigned));
    }

    Map<UUID, List<Snapshot.SnapshotMember>> members = new HashMap<>();
    List<ActiveParticipant> ordered = new ArrayList<>(active);
    ordered.sort(GroupService.MEMBER_ORDER);
    for (ActiveParticipant participant : ordered) {
      if (participant.groupId() != null) {
        members
            .computeIfAbsent(participant.groupId(), id -> new ArrayList<>())
            .add(
                new Snapshot.SnapshotMember(
                    participant.participantId(), participant.leader(), participant.deputy()));
      }
    }
    List<Snapshot.SnapshotGroup> snapshotGroups = new ArrayList<>();
    for (Group group : list) {
      snapshotGroups.add(
          new Snapshot.SnapshotGroup(
              group.groupId(),
              group.name(),
              group.sortOrder(),
              members.getOrDefault(group.groupId(), List.of())));
    }
    Instant now = now();
    UUID publicationId = UUID.randomUUID();
    groups.insertPublication(
        spaceId, eventId, publicationId, boardVersion, new Snapshot(snapshotGroups), actorId, now);
    // DEC-080 §4: participants reload the group card; same transaction as the publication.
    feedVersions.bump(spaceId, eventId, FeedArea.GROUPS);
    notifyParticipants(
        spaceId, eventId, list, active, latest.map(Publication::snapshot).orElse(null));
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("publicationId", publicationId.toString());
    detail.put("boardVersion", boardVersion);
    detail.put("assignedCount", assigned);
    detail.put("unassignedCount", unassigned);
    detail.put("changedParticipantCount", diff.changedParticipants());
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.GROUPS_PUBLISHED,
        json.writeValueAsString(detail),
        now);
    return new PublishResult(
        PublishResult.PUBLISHED,
        publicationId,
        now,
        boardVersion,
        assigned,
        unassigned,
        diff.changedParticipants());
  }

  /**
   * {@code GROUP_PUBLISHED} for each active participant whose group, leader or deputy mark differs
   * from the previous publication (DEC-080 §7.2, B5 #463), in the publication's transaction. The
   * first publication ({@code before} null) reaches everyone assigned. The text holds only the
   * person's own group name, never another participant's name. People with the same text share one
   * insert. Only people who may see their group now get one (DEC-110): checked in, or a leader in
   * this publication. Others are skipped, not sent an empty text; their screen opens at check-in.
   */
  private void notifyParticipants(
      UUID spaceId,
      UUID eventId,
      List<Group> list,
      List<ActiveParticipant> active,
      Snapshot before) {
    Map<UUID, String> names = new HashMap<>();
    for (Group group : list) {
      names.put(group.groupId(), group.name());
    }
    Map<UUID, Snapshot.Placement> was = before == null ? Map.of() : before.placements();
    // #1302: 조·조장·부조장 as the event calls them (반·교사·보조 교사, 팀·팀장·부팀장).
    EventWords.Group w = events.findWords(spaceId, eventId).group();
    Map<NotificationDraft, List<UUID>> drafts = new LinkedHashMap<>();
    Set<UUID> checkedIn = reveal.checkedIn(spaceId, eventId);
    for (ActiveParticipant person : active) {
      if (!PlacementReveal.seesGroup(
          checkedIn.contains(person.participantId()), person.leader() || person.deputy())) {
        continue;
      }
      Snapshot.Placement from = was.get(person.participantId());
      UUID fromGroup = from == null ? null : from.group().groupId();
      boolean fromLeader = from != null && from.leader();
      boolean fromDeputy = from != null && from.deputy();
      UUID to = person.groupId();
      if (Objects.equals(fromGroup, to)
          && fromLeader == person.leader()
          && fromDeputy == person.deputy()) {
        continue;
      }
      String role = person.leader() ? " · " + w.leader : person.deputy() ? " · " + w.deputy : "";
      String title;
      if (to == null) {
        title = w.word + " 배정이 바뀌었어요";
      } else if (fromGroup == null) {
        title = "내 " + EventWords.josa(w.word, "가") + " 정해졌어요" + role;
      } else if (!fromGroup.equals(to)) {
        title = "내 " + EventWords.josa(w.word, "가") + " 바뀌었어요" + role;
      } else if (fromLeader != person.leader()) {
        title =
            person.leader() ? EventWords.josa(w.leader, "로") + " 정해졌어요" : w.leader + " 표시가 바뀌었어요";
      } else {
        title =
            person.deputy() ? EventWords.josa(w.deputy, "로") + " 정해졌어요" : w.deputy + " 표시가 바뀌었어요";
      }
      String body = to == null ? "내 " + w.word + " 화면에서 확인해 주세요" : names.get(to);
      NotificationDraft draft =
          new NotificationDraft(GROUP_PUBLISHED, TARGET_GROUP, to, title, body, false);
      drafts.computeIfAbsent(draft, d -> new ArrayList<>()).add(person.participantId());
    }
    for (Map.Entry<NotificationDraft, List<UUID>> entry : drafts.entrySet()) {
      notifications.toParticipants(spaceId, eventId, entry.getValue(), entry.getKey());
    }
  }

  /**
   * The latest publication for operators (api.md {@code GET …/groups/published}). Needs effective
   * {@code EVENT_READ} or an active space owner or admin. Not blocked by the event state.
   */
  @Transactional(readOnly = true)
  public PublishedGroups published(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!access.mayReadPublished(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    Optional<Publication> latest = groups.latestPublication(spaceId, eventId);
    if (latest.isEmpty()) {
      return new PublishedGroups(null, List.of(), List.of());
    }
    Publication publication = latest.get();
    List<ActiveParticipant> active = groups.active(spaceId, eventId);
    Map<UUID, ActiveParticipant> byId = new HashMap<>();
    for (ActiveParticipant participant : active) {
      byId.put(participant.participantId(), participant);
    }
    Set<UUID> placed = new HashSet<>();
    List<PublishedGroups.PublishedGroup> out = new ArrayList<>();
    for (Snapshot.SnapshotGroup group : publication.snapshot().groups()) {
      List<PublishedMember> members = new ArrayList<>();
      for (Snapshot.SnapshotMember member : group.members()) {
        ActiveParticipant current = byId.get(member.participantId());
        if (current != null) {
          placed.add(member.participantId());
          members.add(new PublishedMember(current, member.leader(), member.deputy()));
        }
      }
      List<PublishedGroups.Leader> leaders = new ArrayList<>();
      List<PublishedGroups.Leader> deputies = new ArrayList<>();
      List<PublishedGroups.Member> items = new ArrayList<>();
      for (PublishedMember member : members) {
        ActiveParticipant p = member.participant();
        if (member.leader()) {
          leaders.add(new PublishedGroups.Leader(p.participantId(), p.name()));
        }
        if (member.deputy()) {
          deputies.add(new PublishedGroups.Leader(p.participantId(), p.name()));
        }
        items.add(
            new PublishedGroups.Member(
                p.participantId(), p.name(), p.cohort(), member.leader(), member.deputy()));
      }
      out.add(
          new PublishedGroups.PublishedGroup(
              group.groupId(), group.name(), leaders, deputies, items));
    }
    List<PublishedGroups.Unassigned> unassigned = new ArrayList<>();
    for (ActiveParticipant participant : active) {
      if (!placed.contains(participant.participantId())) {
        unassigned.add(
            new PublishedGroups.Unassigned(
                participant.participantId(), participant.name(), participant.cohort()));
      }
    }
    return new PublishedGroups(publication.publishedAt(), out, unassigned);
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  /** A published member with the current values, in the publication's member order. */
  record PublishedMember(ActiveParticipant participant, boolean leader, boolean deputy) {}
}
