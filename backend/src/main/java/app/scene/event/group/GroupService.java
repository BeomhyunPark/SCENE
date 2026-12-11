package app.scene.event.group;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.checkin.PlacementReveal;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.form.FormFieldRow;
import app.scene.event.form.FormPreset;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.MealSlots;
import app.scene.event.group.GroupResults.Appointed;
import app.scene.event.group.GroupResults.Assigned;
import app.scene.event.group.GroupResults.BoardVersion;
import app.scene.event.group.GroupResults.GroupDeleted;
import app.scene.event.group.GroupResults.GroupWritten;
import app.scene.event.group.GroupResults.LeadersWritten;
import app.scene.event.group.GroupResults.Reset;
import app.scene.event.group.separation.GroupSeparationService;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Group assignment working copy and publication (#299, #300, DEC-072, api.md "조 편성"). The board
 * read needs effective {@code GROUP_WRITE} or an active space owner or admin; the published read
 * needs effective {@code EVENT_READ} or an active space owner or admin; every write and the
 * publication need effective {@code GROUP_WRITE}. Writes run 404 → 403 → 400 → 409 state → 404
 * target → 409 version or conflict → 409 rule → result, and lock the event row, so writes of one
 * event commit one after another.
 *
 * <p>Edits go to {@code group_assignment_logs}, not to audit; a publication writes audit {@code
 * GROUPS_PUBLISHED}. Names, phones, and answers never go to the history or to logs. Participants
 * without a SUBMITTED application drop out of every read.
 */
@Service
public class GroupService {

  public static final int NAME_MAX = 50;
  public static final int GROUPS_MAX = 100;
  public static final int CHANGES_MAX = 200;
  public static final int LEADERS_MAX = 1;
  public static final int DEPUTIES_MAX = 1;

  private static final Pattern DEFAULT_NAME = Pattern.compile("[1-9][0-9]{0,8}조");

  static final String FULL = "FULL";

  /** DEC-080 §7.2: a participant whose group or leader mark the publication changed. */
  static final String GROUP_PUBLISHED = "GROUP_PUBLISHED";

  static final String TARGET_GROUP = "GROUP";

  private static final Map<String, String> ATTENDANCE =
      Map.of("opt_full", FULL, "opt_partial", "PARTIAL", "opt_worship", "WORSHIP_ONLY");

  private final EventAccessGate gate;
  private final EventRepository events;
  private final GroupRepository groups;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final FormRepository forms;
  private final JsonMapper json;
  private final Clock clock;
  private final ParticipantFeedVersions feedVersions;
  private final Notifications notifications;
  private final PlacementReveal reveal;
  private final GroupSeparationService separations;

  public GroupService(
      EventAccessGate gate,
      EventRepository events,
      GroupRepository groups,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      FormRepository forms,
      JsonMapper json,
      Clock clock,
      ParticipantFeedVersions feedVersions,
      Notifications notifications,
      PlacementReveal reveal,
      GroupSeparationService separations) {
    this.gate = gate;
    this.events = events;
    this.groups = groups;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.forms = forms;
    this.json = json;
    this.clock = clock;
    this.feedVersions = feedVersions;
    this.notifications = notifications;
    this.reveal = reveal;
    this.separations = separations;
  }

  @Transactional(readOnly = true)
  public GroupBoard board(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayReadBoard(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    EventRow event =
        events
            .find(spaceId, eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    List<Group> list = groups.groups(spaceId, eventId);
    Optional<Publication> latest = groups.latestPublication(spaceId, eventId);
    Snapshot snapshot = latest.map(Publication::snapshot).orElse(Snapshot.EMPTY);
    Map<UUID, Snapshot.Placement> placements = snapshot.placements();
    List<BoardParticipant> participants = new ArrayList<>();
    List<ActiveParticipant> active = new ArrayList<>();
    long assigned = 0;
    JsonNode setup = setup(spaceId, eventId);
    List<MealSlots.Day> days = slotDays(spaceId, eventId, setup);
    for (BoardRow row : groups.boardParticipants(spaceId, eventId)) {
      if (row.groupId() != null) {
        assigned++;
      }
      participants.add(participant(row, placements.get(row.participantId()), setup, days));
      active.add(
          new ActiveParticipant(
              row.participantId(),
              null,
              null,
              row.groupId(),
              row.leader(),
              row.deputy(),
              row.position()));
    }
    long activeCount = participants.size();
    PublicationDiff diff = PublicationDiff.of(list, active, snapshot);
    PublicationSummary publication =
        new PublicationSummary(
            latest.map(Publication::publishedAt).orElse(null),
            latest.map(Publication::publishedByDisplayName).orElse(null),
            latest.map(Publication::boardVersion).orElse(null),
            activeCount,
            assigned,
            activeCount - assigned,
            diff.changedParticipants(),
            diff.groupChanges(),
            diff.any());
    return new GroupBoard(
        event.lifecycleStatus(),
        groups.boardVersion(spaceId, eventId),
        list,
        participants,
        groups.withdrawn(spaceId, eventId),
        publication,
        slots(days),
        groups.autoOptions(spaceId, eventId));
  }

  /**
   * Slot days of the event's form setup, labelled with the current MEALS option labels even when
   * the question is turned off (as in the summary). Empty when there is no form or no setup.
   */
  public JsonNode setup(UUID spaceId, UUID eventId) {
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    return form == null || form.setup() == null ? null : json.readTree(form.setup());
  }

  public List<MealSlots.Day> slotDays(UUID spaceId, UUID eventId, JsonNode setup) {
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    if (form == null || setup == null) {
      return List.of();
    }
    JsonNode meals = null;
    for (FormFieldRow field : forms.findFields(spaceId, eventId, form.id())) {
      if ("MEALS".equals(field.presetKey())) {
        meals = field.config() == null ? null : json.readTree(field.config());
      }
    }
    return MealSlots.days(setup, MealSlots.labels(meals));
  }

  public static List<BoardSlot> slots(List<MealSlots.Day> days) {
    if (days.isEmpty()) {
      return null;
    }
    List<BoardSlot> out = new ArrayList<>();
    for (MealSlots.Day day : days) {
      for (MealSlots.Slot slot : day.slots()) {
        out.add(
            new BoardSlot(
                slot.optionId(),
                day.day(),
                day.date().toString(),
                day.label(),
                slot.meal(),
                slot.label(),
                out.size()));
      }
    }
    return out;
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
    UUID spaceId = openForWrite(actorId, eventId);
    long expected = requiredBoardVersion(field(body, "expectedBoardVersion"));
    boolean confirmUnassigned = optionalFlag(field(body, "confirmUnassigned"));
    lockWritable(spaceId, eventId);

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
    ordered.sort(MEMBER_ORDER);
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
    Map<NotificationDraft, List<UUID>> drafts = new LinkedHashMap<>();
    Set<UUID> checkedIn = reveal.checkedIn(spaceId, eventId);
    for (ActiveParticipant person : active) {
      if (!PlacementReveal.seesGroup(checkedIn.contains(person.participantId()), person.leader())) {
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
      String role = person.leader() ? " · 조장" : person.deputy() ? " · 부조장" : "";
      String title;
      if (to == null) {
        title = "조 배정이 바뀌었어요";
      } else if (fromGroup == null) {
        title = "내 조가 정해졌어요" + role;
      } else if (!fromGroup.equals(to)) {
        title = "내 조가 바뀌었어요" + role;
      } else if (fromLeader != person.leader()) {
        title = person.leader() ? "조장으로 정해졌어요" : "조장 표시가 바뀌었어요";
      } else {
        title = person.deputy() ? "부조장으로 정해졌어요" : "부조장 표시가 바뀌었어요";
      }
      String body = to == null ? "내 조 화면에서 확인해 주세요" : names.get(to);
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
    if (!mayReadPublished(opened, actorId)) {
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

  @Transactional
  public GroupWritten create(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    String name = requiredName(body);
    lockWritable(spaceId, eventId);

    List<Group> existing = groups.groups(spaceId, eventId);
    if (existing.size() >= GROUPS_MAX) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    Instant now = now();
    renumber(spaceId, eventId, now);
    // A default name means "the next number": the new group goes last, so it takes that position.
    if (isDefaultName(name)) {
      name = positionName(existing.size());
    } else if (groups.nameTaken(spaceId, eventId, name, null)) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    UUID groupId = UUID.randomUUID();
    groups.insert(spaceId, eventId, groupId, name, actorId, now);
    long boardVersion = groups.bumpBoardVersion(spaceId, eventId, now);
    return new GroupWritten(group(spaceId, eventId, groupId), boardVersion);
  }

  @Transactional
  public GroupWritten rename(UUID actorId, UUID eventId, UUID groupId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    String name = requiredName(body);
    int expectedVersion = requiredVersion(field(body, "expectedVersion"));
    lockWritable(spaceId, eventId);

    Group group = target(spaceId, eventId, groupId);
    requireVersion(group, expectedVersion);
    Instant now = now();
    boolean renumbered = renumber(spaceId, eventId, now);
    List<Group> list = groups.groups(spaceId, eventId);
    int index = 0;
    while (!list.get(index).groupId().equals(groupId)) {
      index++;
    }
    group = list.get(index);
    // Typing any "N조" gives the group back its position number (e.g. "찬양팀" back to "2조").
    String wanted = isDefaultName(name) ? positionName(index) : name;
    if (group.name().equals(wanted)) {
      long boardVersion =
          renumbered
              ? groups.bumpBoardVersion(spaceId, eventId, now)
              : groups.boardVersion(spaceId, eventId);
      return new GroupWritten(group, boardVersion);
    }
    if (groups.nameTaken(spaceId, eventId, wanted, groupId)) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    groups.rename(spaceId, eventId, groupId, wanted, now);
    long boardVersion = groups.bumpBoardVersion(spaceId, eventId, now);
    return new GroupWritten(group(spaceId, eventId, groupId), boardVersion);
  }

  @Transactional
  public GroupDeleted delete(UUID actorId, UUID eventId, UUID groupId, String expectedVersion) {
    UUID spaceId = openForWrite(actorId, eventId);
    int expected = requiredVersion(expectedVersion);
    lockWritable(spaceId, eventId);

    Group group = target(spaceId, eventId, groupId);
    requireVersion(group, expected);
    Instant now = now();
    List<Assignment> members = groups.members(spaceId, eventId, groupId);
    for (Assignment member : members) {
      groups.log(
          spaceId,
          eventId,
          member.participantId(),
          groupId,
          null,
          GroupRepository.Marks.of(member),
          GroupRepository.Marks.NONE,
          GroupRepository.GROUP_DELETED,
          actorId,
          now);
    }
    groups.delete(spaceId, eventId, groupId);
    renumber(spaceId, eventId, now);
    long boardVersion = groups.bumpBoardVersion(spaceId, eventId, now);
    return new GroupDeleted(members.size(), boardVersion);
  }

  @Transactional
  public BoardVersion reorder(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    List<UUID> order = uuidList(field(body, "groupIds"), "groupIds", Integer.MAX_VALUE);
    lockWritable(spaceId, eventId);

    List<Group> current = groups.groups(spaceId, eventId);
    Set<UUID> known = new HashSet<>();
    for (Group group : current) {
      known.add(group.groupId());
    }
    if (order.size() != current.size()
        || new HashSet<>(order).size() != order.size()
        || !known.containsAll(order)) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    boolean same = true;
    for (int i = 0; i < order.size(); i++) {
      if (!order.get(i).equals(current.get(i).groupId())) {
        same = false;
        break;
      }
    }
    if (same) {
      return new BoardVersion(groups.boardVersion(spaceId, eventId));
    }
    Instant now = now();
    for (int i = 0; i < order.size(); i++) {
      groups.sortOrder(spaceId, eventId, order.get(i), i, now);
    }
    renumber(spaceId, eventId, now);
    return new BoardVersion(groups.bumpBoardVersion(spaceId, eventId, now));
  }

  @Transactional
  public Assigned assign(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    List<Change> changes = changes(body);
    lockWritable(spaceId, eventId);
    return apply(actorId, spaceId, eventId, changes);
  }

  /**
   * "편성 초기화": empties the working copy in one write, so the operator can run 자동 편성 again or start
   * over. {@code scope} {@code PEOPLE} takes everyone out of their group and keeps the groups; with
   * {@code keepLeaders} each group keeps its leader and deputy (자동 편성 needs a leader per group;
   * DEC-112), otherwise both marks go with the people. {@code ALL} also deletes every group. Under
   * the event lock the board must still be at {@code expectedBoardVersion}, otherwise nothing is
   * written ({@code 409 CONCURRENT_MODIFICATION} with {@code boardVersion}). Each person gets a
   * history row like a manual move or a group deletion. The latest publication is unchanged until
   * the next one.
   */
  @Transactional
  public Reset reset(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    long expected = requiredBoardVersion(field(body, "expectedBoardVersion"));
    boolean deleteGroups = resetScope(field(body, "scope"));
    boolean keepLeaders = !deleteGroups && flag(field(body, "keepLeaders"), "keepLeaders");
    lockWritable(spaceId, eventId);
    long current = groups.boardVersion(spaceId, eventId);
    if (current != expected) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION, Map.of("boardVersion", current));
    }

    Instant now = now();
    int unassigned = 0;
    int deleted = 0;
    for (Group group : groups.groups(spaceId, eventId)) {
      UUID groupId = group.groupId();
      List<Assignment> members = groups.members(spaceId, eventId, groupId);
      if (deleteGroups) {
        for (Assignment member : members) {
          groups.log(
              spaceId,
              eventId,
              member.participantId(),
              groupId,
              null,
              GroupRepository.Marks.of(member),
              GroupRepository.Marks.NONE,
              GroupRepository.GROUP_DELETED,
              actorId,
              now);
        }
        groups.delete(spaceId, eventId, groupId);
        unassigned += members.size();
        deleted++;
        continue;
      }
      boolean leaderLeft = false;
      // Kept leaders first, then kept deputies (DEC-112): both stay with their marks.
      int keptPosition = 0;
      List<Assignment> kept = new ArrayList<>();
      for (Assignment member : members) {
        if (keepLeaders && member.leader()) {
          kept.add(0, member);
        } else if (keepLeaders && member.deputy()) {
          kept.add(member);
        }
      }
      for (Assignment member : kept) {
        if (!Objects.equals(member.position(), keptPosition)) {
          groups.position(spaceId, eventId, groupId, member.participantId(), keptPosition);
        }
        keptPosition++;
      }
      for (Assignment member : members) {
        if (kept.contains(member)) {
          continue;
        }
        groups.log(
            spaceId,
            eventId,
            member.participantId(),
            groupId,
            null,
            GroupRepository.Marks.of(member),
            GroupRepository.Marks.NONE,
            GroupRepository.MOVE,
            actorId,
            now);
        groups.assign(spaceId, eventId, member.participantId(), null, 0, actorId, now);
        leaderLeft |= member.leader() || member.deputy();
        unassigned++;
      }
      if (leaderLeft) {
        groups.bumpGroupVersion(spaceId, eventId, groupId, now);
      }
    }
    if (unassigned == 0 && deleted == 0) {
      return new Reset(0, 0, current);
    }
    return new Reset(unassigned, deleted, groups.bumpBoardVersion(spaceId, eventId, now));
  }

  /**
   * Checks before group auto assignment (DEC-103) without taking the event lock: {@code
   * GROUP_WRITE} (403) and a writable event (409). Returns the space id.
   */
  @Transactional(readOnly = true)
  public UUID openForAutoAssign(UUID actorId, UUID eventId) {
    UUID spaceId = openForWrite(actorId, eventId);
    EventRow event =
        events
            .find(spaceId, eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    requireWritable(event.lifecycleStatus());
    return spaceId;
  }

  /**
   * Saves the auto assignment options (DEC-126) for every operator of the event. Called by auto
   * assignment after {@link #openForAutoAssign}, before it reads the board.
   */
  @Transactional
  public void saveAutoOptions(UUID actorId, UUID eventId, AutoOptions options) {
    UUID spaceId = openForWrite(actorId, eventId);
    lockWritable(spaceId, eventId);
    groups.saveAutoOptions(spaceId, eventId, options, clock.instant());
  }

  /**
   * Puts unassigned people into groups in one write (DEC-103 §8): under the event lock the board
   * must still be at {@code expectedBoardVersion}, otherwise nothing is written ({@code 409
   * CONCURRENT_MODIFICATION} with {@code boardVersion}). Each move is logged like a manual one.
   * People already in a group (leaders and deputies included) are left out of the plan, so their
   * group and role never change here.
   */
  @Transactional
  public Assigned placeUnassigned(
      UUID actorId, UUID eventId, long expectedBoardVersion, Map<UUID, UUID> placements) {
    UUID spaceId = openForWrite(actorId, eventId);
    lockWritable(spaceId, eventId);
    long current = groups.boardVersion(spaceId, eventId);
    if (current != expectedBoardVersion) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION, Map.of("boardVersion", current));
    }
    // Only people unassigned right now are placed (DEC-112 §6): anyone already in a group, leaders
    // and deputies above all, keeps their group and role whatever the plan says.
    Map<UUID, UUID> open = new LinkedHashMap<>();
    if (!placements.isEmpty()) {
      for (Assignment assignment :
          groups.assignments(spaceId, eventId, new ArrayList<>(placements.keySet()))) {
        if (assignment.groupId() == null) {
          open.put(assignment.participantId(), placements.get(assignment.participantId()));
        }
      }
    }
    if (open.isEmpty()) {
      return new Assigned(0, 0, current);
    }
    List<Change> changes = new ArrayList<>();
    for (Map.Entry<UUID, UUID> entry : placements.entrySet()) {
      if (open.containsKey(entry.getKey())) {
        changes.add(new Change(entry.getKey(), null, entry.getValue(), null));
      }
    }
    return apply(actorId, spaceId, eventId, changes);
  }

  private Assigned apply(UUID actorId, UUID spaceId, UUID eventId, List<Change> changes) {
    List<UUID> ids = new ArrayList<>();
    for (Change change : changes) {
      ids.add(change.participantId());
    }
    Map<UUID, Assignment> current = new HashMap<>();
    for (Assignment assignment : groups.assignments(spaceId, eventId, ids)) {
      current.put(assignment.participantId(), assignment);
    }
    if (current.size() != ids.size()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    Set<UUID> known = new HashSet<>();
    for (Group group : groups.groups(spaceId, eventId)) {
      known.add(group.groupId());
    }
    for (Change change : changes) {
      if (change.toGroupId() != null && !known.contains(change.toGroupId())) {
        throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
      }
    }

    List<Map<String, Object>> conflicts = new ArrayList<>();
    List<Change> moves = new ArrayList<>();
    int alreadyApplied = 0;
    for (Change change : changes) {
      UUID currentGroupId = current.get(change.participantId()).groupId();
      if (Objects.equals(currentGroupId, change.toGroupId())) {
        alreadyApplied++;
      } else if (Objects.equals(currentGroupId, change.fromGroupId())) {
        moves.add(change);
      } else {
        Map<String, Object> conflict = new LinkedHashMap<>();
        conflict.put("participantId", change.participantId().toString());
        conflict.put("currentGroupId", currentGroupId == null ? null : currentGroupId.toString());
        conflicts.add(conflict);
      }
    }
    if (!conflicts.isEmpty()) {
      Map<String, Object> details = new LinkedHashMap<>();
      details.put("conflicts", conflicts);
      details.put("boardVersion", groups.boardVersion(spaceId, eventId));
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION, details);
    }
    List<String> notActive = new ArrayList<>();
    for (Change change : moves) {
      if (change.toGroupId() != null && !current.get(change.participantId()).submitted()) {
        notActive.add(change.participantId().toString());
      }
    }
    if (!notActive.isEmpty()) {
      Map<String, Object> details = new LinkedHashMap<>();
      details.put("reason", "APPLICATION_NOT_SUBMITTED");
      details.put("participantIds", notActive);
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, details);
    }
    if (moves.isEmpty()) {
      return new Assigned(0, alreadyApplied, groups.boardVersion(spaceId, eventId));
    }
    Instant at = now();
    Map<UUID, List<Change>> arrivals = new LinkedHashMap<>();
    for (Change change : moves) {
      if (change.toGroupId() != null) {
        arrivals.computeIfAbsent(change.toGroupId(), id -> new ArrayList<>()).add(change);
      }
    }
    Map<UUID, Integer> positions = new HashMap<>();
    List<Runnable> shifts = new ArrayList<>();
    for (Map.Entry<UUID, List<Change>> entry : arrivals.entrySet()) {
      UUID groupId = entry.getKey();
      List<Assignment> stay = groups.members(spaceId, eventId, groupId);
      List<UUID> order = new ArrayList<>();
      for (Assignment member : stay) {
        order.add(member.participantId());
      }
      for (Change change : entry.getValue()) {
        int anchor =
            change.beforeParticipantId() == null ? -1 : order.indexOf(change.beforeParticipantId());
        if (anchor < 0) {
          order.add(change.participantId());
        } else {
          order.add(anchor, change.participantId());
        }
      }
      Map<UUID, Integer> was = new HashMap<>();
      for (Assignment member : stay) {
        was.put(member.participantId(), member.position());
      }
      for (int i = 0; i < order.size(); i++) {
        UUID id = order.get(i);
        int position = i;
        if (was.containsKey(id)) {
          if (!Objects.equals(was.get(id), position)) {
            shifts.add(() -> groups.position(spaceId, eventId, groupId, id, position));
          }
        } else {
          positions.put(id, position);
        }
      }
    }
    for (Change change : moves) {
      Assignment before = current.get(change.participantId());
      groups.assign(
          spaceId,
          eventId,
          change.participantId(),
          change.toGroupId(),
          positions.getOrDefault(change.participantId(), 0),
          actorId,
          at);
      groups.log(
          spaceId,
          eventId,
          change.participantId(),
          before.groupId(),
          change.toGroupId(),
          GroupRepository.Marks.of(before),
          GroupRepository.Marks.NONE,
          GroupRepository.MOVE,
          actorId,
          at);
    }
    shifts.forEach(Runnable::run);
    long boardVersion = groups.bumpBoardVersion(spaceId, eventId, at);
    return new Assigned(moves.size(), alreadyApplied, boardVersion);
  }

  /**
   * Member order within one group (api.md {@code PUT …/groups/{groupId}/members/order}). The list
   * must hold the group's active members exactly once each; otherwise someone moved meanwhile and
   * nothing is saved ({@code 409 CONCURRENT_MODIFICATION} with {@code conflicts}). Withdrawn rows
   * keep their relative order after the active ones. The group {@code version} does not change.
   */
  @Transactional
  public BoardVersion memberOrder(UUID actorId, UUID eventId, UUID groupId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    List<UUID> order = uuidList(field(body, "participantIds"), "participantIds", Integer.MAX_VALUE);
    if (new HashSet<>(order).size() != order.size()) {
      throw invalid("participantIds");
    }
    lockWritable(spaceId, eventId);

    target(spaceId, eventId, groupId);
    List<Assignment> members = groups.members(spaceId, eventId, groupId);
    List<UUID> active = new ArrayList<>();
    List<Assignment> withdrawn = new ArrayList<>();
    for (Assignment member : members) {
      if (member.submitted()) {
        active.add(member.participantId());
      } else {
        withdrawn.add(member);
      }
    }
    Set<UUID> wanted = new HashSet<>(order);
    List<Map<String, Object>> conflicts = new ArrayList<>();
    List<UUID> strangers = new ArrayList<>();
    for (UUID id : order) {
      if (!active.contains(id)) {
        strangers.add(id);
      }
    }
    Map<UUID, UUID> elsewhere = new HashMap<>();
    if (!strangers.isEmpty()) {
      for (Assignment found : groups.assignments(spaceId, eventId, strangers)) {
        elsewhere.put(found.participantId(), found.groupId());
      }
    }
    for (UUID id : strangers) {
      Map<String, Object> conflict = new LinkedHashMap<>();
      conflict.put("participantId", id.toString());
      UUID currentGroupId = elsewhere.get(id);
      conflict.put("currentGroupId", currentGroupId == null ? null : currentGroupId.toString());
      conflicts.add(conflict);
    }
    for (UUID id : active) {
      if (!wanted.contains(id)) {
        Map<String, Object> conflict = new LinkedHashMap<>();
        conflict.put("participantId", id.toString());
        conflict.put("currentGroupId", groupId.toString());
        conflicts.add(conflict);
      }
    }
    if (!conflicts.isEmpty()) {
      Map<String, Object> details = new LinkedHashMap<>();
      details.put("conflicts", conflicts);
      details.put("boardVersion", groups.boardVersion(spaceId, eventId));
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION, details);
    }
    List<UUID> next = new ArrayList<>(order);
    for (Assignment member : withdrawn) {
      next.add(member.participantId());
    }
    Map<UUID, Integer> was = new HashMap<>();
    List<UUID> before = new ArrayList<>();
    for (Assignment member : members) {
      was.put(member.participantId(), member.position());
      before.add(member.participantId());
    }
    if (before.equals(next)) {
      return new BoardVersion(groups.boardVersion(spaceId, eventId));
    }
    for (int i = 0; i < next.size(); i++) {
      if (!Objects.equals(was.get(next.get(i)), i)) {
        groups.position(spaceId, eventId, groupId, next.get(i), i);
      }
    }
    return new BoardVersion(groups.bumpBoardVersion(spaceId, eventId, now()));
  }

  /**
   * Appoints several leaders at once (DEC-112, api.md {@code POST …/groups/leaders}). Each person
   * gets a new group at the end named by its position, "N조" (see {@link #positionName}) and becomes
   * its first member and leader, leaving any group they were in. The board must still be at {@code
   * expectedBoardVersion}; a withdrawn person or one who already leads a group stops the whole
   * request.
   */
  @Transactional
  public Appointed appoint(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    List<UUID> ids = uuidList(field(body, "participantIds"), "participantIds", GROUPS_MAX);
    if (ids.isEmpty() || new HashSet<>(ids).size() != ids.size()) {
      throw invalid("participantIds");
    }
    long expected = requiredBoardVersion(field(body, "expectedBoardVersion"));
    lockWritable(spaceId, eventId);

    long boardVersion = groups.boardVersion(spaceId, eventId);
    if (boardVersion != expected) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("boardVersion", boardVersion));
    }
    Map<UUID, Assignment> current = new HashMap<>();
    for (Assignment assignment : groups.assignments(spaceId, eventId, ids)) {
      current.put(assignment.participantId(), assignment);
    }
    if (current.size() != ids.size()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    requireSubmitted(ids, current);
    List<String> leading = new ArrayList<>();
    for (UUID id : ids) {
      if (current.get(id).leader()) {
        leading.add(id.toString());
      }
    }
    if (!leading.isEmpty()) {
      throw new SceneException(
          ErrorCode.CONFLICT, Map.of("reason", "ALREADY_LEADER", "participantIds", leading));
    }
    List<Group> existing = groups.groups(spaceId, eventId);
    if (existing.size() + ids.size() > GROUPS_MAX) {
      throw new SceneException(ErrorCode.CONFLICT, Map.of("reason", "GROUPS_MAX"));
    }
    Instant now = now();
    renumber(spaceId, eventId, now);
    List<UUID> created = new ArrayList<>();
    for (UUID id : ids) {
      String name = positionName(existing.size() + created.size());
      UUID groupId = UUID.randomUUID();
      groups.insert(spaceId, eventId, groupId, name, actorId, now);
      created.add(groupId);
      Assignment before = current.get(id);
      groups.assign(spaceId, eventId, id, groupId, 0, actorId, now);
      groups.log(
          spaceId,
          eventId,
          id,
          before.groupId(),
          groupId,
          GroupRepository.Marks.of(before),
          GroupRepository.Marks.NONE,
          GroupRepository.MOVE,
          actorId,
          now);
      if (before.deputy()) {
        groups.bumpGroupVersion(spaceId, eventId, before.groupId(), now);
      }
      groups.leader(spaceId, eventId, groupId, id, true, actorId, now);
      groups.log(
          spaceId,
          eventId,
          id,
          groupId,
          groupId,
          false,
          true,
          GroupRepository.LEADER,
          actorId,
          now);
      groups.bumpGroupVersion(spaceId, eventId, groupId, now);
    }
    long next = groups.bumpBoardVersion(spaceId, eventId, now);
    List<Group> out = new ArrayList<>();
    for (UUID groupId : created) {
      out.add(group(spaceId, eventId, groupId));
    }
    return new Appointed(out, next);
  }

  /**
   * A default group name: exactly "N조" with N from 1 and no leading zero. Only these follow the
   * board position (DEC-112 §2, 2026-12-11, #1098); any other name ("찬양팀", "청년1팀", "01조") is the
   * operator's own and stays as typed, though it still takes up a position.
   */
  static boolean isDefaultName(String name) {
    return DEFAULT_NAME.matcher(name).matches();
  }

  /** The default name for the group at board position {@code index} (0-based): "1조", "2조", …. */
  static String positionName(int index) {
    return (index + 1) + "조";
  }

  /**
   * Which groups get a new name so every default-named group reads its board position, in board
   * order (sort order, then id). Groups with their own name keep it and are counted: 1조, 찬양팀, 3조.
   */
  static Map<UUID, String> renumbering(List<Group> ordered) {
    Map<UUID, String> plan = new LinkedHashMap<>();
    for (int i = 0; i < ordered.size(); i++) {
      Group group = ordered.get(i);
      String wanted = positionName(i);
      if (isDefaultName(group.name()) && !group.name().equals(wanted)) {
        plan.put(group.groupId(), wanted);
      }
    }
    return plan;
  }

  /**
   * Gives every default-named group its position number (see {@link #renumbering}) in the caller's
   * transaction: a deleted group pulls the ones after it forward, and a reorder leaves "2조" at the
   * second place with whoever is there now. The names move through a parked name first because the
   * per-event name key is checked row by row. A renamed group's version moves, like a rename.
   * Returns whether any name changed; the caller bumps the board version.
   */
  private boolean renumber(UUID spaceId, UUID eventId, Instant now) {
    Map<UUID, String> plan = renumbering(groups.groups(spaceId, eventId));
    for (UUID groupId : plan.keySet()) {
      groups.parkName(spaceId, eventId, groupId);
    }
    for (Map.Entry<UUID, String> entry : plan.entrySet()) {
      groups.rename(spaceId, eventId, entry.getKey(), entry.getValue(), now);
    }
    return !plan.isEmpty();
  }

  /**
   * The leader and, when {@code deputyIds} is present, the deputy of one group (DEC-112, api.md
   * {@code PUT …/groups/{groupId}/leaders}). Each list holds 0–1 people. A leader who is not a
   * member moves into the group at the front; a leader of another group is refused. The deputy must
   * be a member and not the leader. Without {@code deputyIds} the deputy stays, unless they become
   * the leader. Releasing the leader keeps the group and its members.
   */
  @Transactional
  public LeadersWritten leaders(UUID actorId, UUID eventId, UUID groupId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    List<UUID> leaderIds = uuidList(field(body, "participantIds"), "participantIds", LEADERS_MAX);
    JsonNode deputyNode = field(body, "deputyIds");
    List<UUID> deputyIds =
        deputyNode == null ? null : uuidList(deputyNode, "deputyIds", DEPUTIES_MAX);
    if (deputyIds != null && !deputyIds.isEmpty() && leaderIds.contains(deputyIds.get(0))) {
      throw invalid("deputyIds");
    }
    int expectedVersion = requiredVersion(field(body, "expectedVersion"));
    lockWritable(spaceId, eventId);

    Group group = target(spaceId, eventId, groupId);
    requireVersion(group, expectedVersion);
    List<Assignment> members = groups.members(spaceId, eventId, groupId);
    Assignment currentLeader = null;
    Assignment currentDeputy = null;
    Map<UUID, Assignment> byId = new HashMap<>();
    for (Assignment member : members) {
      byId.put(member.participantId(), member);
      if (member.leader()) {
        currentLeader = member;
      }
      if (member.deputy()) {
        currentDeputy = member;
      }
    }
    UUID wantedLeader = leaderIds.isEmpty() ? null : leaderIds.get(0);
    UUID keptDeputy = currentDeputy == null ? null : currentDeputy.participantId();
    UUID wantedDeputy;
    if (deputyIds == null) {
      wantedDeputy = Objects.equals(keptDeputy, wantedLeader) ? null : keptDeputy;
    } else {
      wantedDeputy = deputyIds.isEmpty() ? null : deputyIds.get(0);
    }

    Assignment incoming = null;
    if (wantedLeader != null && !byId.containsKey(wantedLeader)) {
      incoming =
          groups.assignments(spaceId, eventId, List.of(wantedLeader)).stream()
              .findFirst()
              .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
      requireSubmitted(List.of(wantedLeader), Map.of(wantedLeader, incoming));
      if (incoming.leader()) {
        throw new SceneException(
            ErrorCode.CONFLICT,
            Map.of("reason", "ALREADY_LEADER", "participantIds", List.of(wantedLeader.toString())));
      }
    } else if (wantedLeader != null && !byId.get(wantedLeader).submitted()) {
      throw notMember("LEADER_NOT_MEMBER", wantedLeader);
    }
    if (wantedDeputy != null) {
      Assignment deputy = byId.get(wantedDeputy);
      if (deputy == null || !deputy.submitted()) {
        throw notMember("DEPUTY_NOT_MEMBER", wantedDeputy);
      }
    }
    UUID leaderNow = currentLeader == null ? null : currentLeader.participantId();
    if (Objects.equals(leaderNow, wantedLeader) && Objects.equals(keptDeputy, wantedDeputy)) {
      return new LeadersWritten(
          group, leaderIds, ids(wantedDeputy), groups.boardVersion(spaceId, eventId));
    }
    // DEC-125 §2-1: a holder of GROUP_SEPARATION_MANAGE cannot make a stored pair lead one group
    // together. Anyone else saves as if there were no pairs: no refusal, no other answer.
    if (wantedLeader != null
        && wantedDeputy != null
        && separations.mayManage(actorId, eventId)
        && separations.apart(spaceId, eventId, wantedLeader, wantedDeputy)) {
      throw new SceneException(
          ErrorCode.VALIDATION_FAILED,
          Map.of(
              "field",
              deputyIds == null ? "participantIds" : "deputyIds",
              "reason",
              "NOT_ALLOWED_TOGETHER"));
    }

    Instant now = now();
    if (incoming != null) {
      // In at the front: the leader comes first in a group made for them, and here too.
      groups.assign(spaceId, eventId, wantedLeader, groupId, 0, actorId, now);
      groups.log(
          spaceId,
          eventId,
          wantedLeader,
          incoming.groupId(),
          groupId,
          GroupRepository.Marks.of(incoming),
          GroupRepository.Marks.NONE,
          GroupRepository.MOVE,
          actorId,
          now);
      if (incoming.deputy()) {
        groups.bumpGroupVersion(spaceId, eventId, incoming.groupId(), now);
      }
      for (int i = 0; i < members.size(); i++) {
        Assignment member = members.get(i);
        if (!Objects.equals(member.position(), i + 1)) {
          groups.position(spaceId, eventId, groupId, member.participantId(), i + 1);
        }
      }
    }
    // Clear before marking: at most one leader and one deputy row per group, never both on a row.
    if (leaderNow != null && !leaderNow.equals(wantedLeader)) {
      mark(spaceId, eventId, groupId, leaderNow, GroupRepository.LEADER, false, actorId, now);
    }
    if (keptDeputy != null && !keptDeputy.equals(wantedDeputy)) {
      mark(spaceId, eventId, groupId, keptDeputy, GroupRepository.DEPUTY, false, actorId, now);
    }
    if (wantedLeader != null && !wantedLeader.equals(leaderNow)) {
      mark(spaceId, eventId, groupId, wantedLeader, GroupRepository.LEADER, true, actorId, now);
    }
    if (wantedDeputy != null && !wantedDeputy.equals(keptDeputy)) {
      mark(spaceId, eventId, groupId, wantedDeputy, GroupRepository.DEPUTY, true, actorId, now);
    }
    groups.bumpGroupVersion(spaceId, eventId, groupId, now);
    long boardVersion = groups.bumpBoardVersion(spaceId, eventId, now);
    return new LeadersWritten(
        group(spaceId, eventId, groupId), leaderIds, ids(wantedDeputy), boardVersion);
  }

  /** Sets or clears one mark of a member and logs it. */
  private void mark(
      UUID spaceId,
      UUID eventId,
      UUID groupId,
      UUID participantId,
      String cause,
      boolean on,
      UUID actorId,
      Instant at) {
    boolean leader = GroupRepository.LEADER.equals(cause);
    if (leader) {
      groups.leader(spaceId, eventId, groupId, participantId, on, actorId, at);
    } else {
      groups.deputy(spaceId, eventId, groupId, participantId, on, actorId, at);
    }
    GroupRepository.Marks before = new GroupRepository.Marks(leader && !on, !leader && !on);
    GroupRepository.Marks after = new GroupRepository.Marks(leader && on, !leader && on);
    groups.log(
        spaceId, eventId, participantId, groupId, groupId, before, after, cause, actorId, at);
  }

  private static List<UUID> ids(UUID id) {
    return id == null ? List.of() : List.of(id);
  }

  private static SceneException notMember(String reason, UUID participantId) {
    Map<String, Object> details = new LinkedHashMap<>();
    details.put("reason", reason);
    details.put("participantIds", List.of(participantId.toString()));
    return new SceneException(ErrorCode.CONFLICT, details);
  }

  /** 409 {@code APPLICATION_NOT_SUBMITTED} when any of {@code ids} has no SUBMITTED application. */
  private static void requireSubmitted(List<UUID> ids, Map<UUID, Assignment> current) {
    List<String> notActive = new ArrayList<>();
    for (UUID id : ids) {
      if (!current.get(id).submitted()) {
        notActive.add(id.toString());
      }
    }
    if (!notActive.isEmpty()) {
      Map<String, Object> details = new LinkedHashMap<>();
      details.put("reason", "APPLICATION_NOT_SUBMITTED");
      details.put("participantIds", notActive);
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, details);
    }
  }

  /** The assignment a withdraw removed (DEC-084 §4). */
  public record RemovedAssignment(UUID groupId, String groupName, boolean leader) {}

  /**
   * Removes the working-copy assignment of a participant whose application is being withdrawn
   * (DEC-072 §5, DEC-084 §4) and logs it with cause {@code WITHDRAWN}. The board version moves, and
   * the group version too when the participant was its leader, and the participants' {@code GROUPS}
   * refresh value when the person is in the latest publication. The caller holds the event row lock
   * and has checked the event state and its own permission; {@code GROUP_WRITE} is not checked.
   * Empty when the participant was unassigned.
   */
  @Transactional
  public Optional<RemovedAssignment> removeWithdrawn(
      UUID spaceId, UUID eventId, UUID participantId, UUID actorId, Instant at) {
    // The latest publication leaves the person out from now on (DEC-084 §3), so participants who
    // saw them there read their group again (DEC-080 §4).
    boolean published =
        groups
            .latestPublication(spaceId, eventId)
            .map(publication -> publication.snapshot().placements().containsKey(participantId))
            .orElse(false);
    if (published) {
      feedVersions.bump(spaceId, eventId, FeedArea.GROUPS);
    }
    Assignment current =
        groups.assignments(spaceId, eventId, List.of(participantId)).stream()
            .findFirst()
            .orElse(null);
    if (current == null || current.groupId() == null) {
      return Optional.empty();
    }
    Group group = group(spaceId, eventId, current.groupId());
    groups.log(
        spaceId,
        eventId,
        participantId,
        current.groupId(),
        null,
        GroupRepository.Marks.of(current),
        GroupRepository.Marks.NONE,
        GroupRepository.WITHDRAWN,
        actorId,
        at);
    groups.assign(spaceId, eventId, participantId, null, 0, actorId, at);
    if (current.leader() || current.deputy()) {
      groups.bumpGroupVersion(spaceId, eventId, current.groupId(), at);
    }
    groups.bumpBoardVersion(spaceId, eventId, at);
    return Optional.of(new RemovedAssignment(group.groupId(), group.name(), current.leader()));
  }

  /**
   * The group the participant was in when last withdrawn, when that group still exists (DEC-044:
   * shown as a reference on restore, never restored by itself).
   */
  public Optional<Group> previousGroup(UUID spaceId, UUID eventId, UUID participantId) {
    UUID groupId = groups.withdrawnFromGroup(spaceId, eventId, participantId);
    return groupId == null ? Optional.empty() : groups.find(spaceId, eventId, groupId);
  }

  private BoardParticipant participant(
      BoardRow row, Snapshot.Placement published, JsonNode setup, List<MealSlots.Day> days) {
    BoardParticipant.Gender gender =
        row.genderOptionId() == null
            ? null
            : new BoardParticipant.Gender(row.genderOptionId(), row.genderLabel());
    String attendance = attendance(row.attendanceAsked(), row.attendanceOptionId());
    return new BoardParticipant(
        row.participantId(),
        row.applicationId(),
        row.name(),
        row.cohort(),
        gender,
        attendance,
        row.middleGroup(),
        row.cell(),
        FormPreset.newcomer(
            tree(row.middleGroupConfig()),
            tree(row.middleGroupAnswer()),
            tree(row.cellConfig()),
            tree(row.cellAnswer())),
        row.groupId(),
        row.leader(),
        row.deputy(),
        row.position(),
        published == null ? null : published.group().groupId(),
        published != null && published.leader(),
        published != null && published.deputy(),
        days.isEmpty()
            ? null
            : MealSlots.attended(
                setup,
                days,
                attendance,
                new MealSlots.Answers(
                    tree(row.mealsAnswer()),
                    tree(row.arrivalAnswer()),
                    tree(row.departureAnswer()))));
  }

  /**
   * FULL, PARTIAL or WORSHIP_ONLY from the ATTENDANCE answer; FULL when the question is not asked
   * or not answered (DEC-070 §3).
   */
  public static String attendance(boolean asked, String optionId) {
    if (asked && optionId != null) {
      return ATTENDANCE.getOrDefault(optionId, FULL);
    }
    return FULL;
  }

  private JsonNode tree(String text) {
    return text == null ? null : json.readTree(text);
  }

  private UUID openForWrite(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.GROUP_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  private void lockWritable(UUID spaceId, UUID eventId) {
    requireWritable(events.getForUpdate(spaceId, eventId).lifecycleStatus());
  }

  private static void requireWritable(String lifecycleStatus) {
    switch (lifecycleStatus) {
      case "DRAFT", "ACTIVE" -> {}
      case "ENDED" -> throw new SceneException(ErrorCode.EVENT_ENDED);
      case "ARCHIVED" -> throw new SceneException(ErrorCode.EVENT_ARCHIVED);
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", lifecycleStatus));
    }
  }

  private Group target(UUID spaceId, UUID eventId, UUID groupId) {
    return groups
        .find(spaceId, eventId, groupId)
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  private Group group(UUID spaceId, UUID eventId, UUID groupId) {
    return groups
        .find(spaceId, eventId, groupId)
        .orElseThrow(() -> new IllegalStateException("group row is missing"));
  }

  private static void requireVersion(Group group, int expectedVersion) {
    if (group.version() != expectedVersion) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("version", group.version()));
    }
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  /**
   * One active participant's application phone for the board's 인적사항 (#956). The board sends no
   * phone, so the screen asks for one person only when the popup opens. Board access (as {@link
   * #board}) plus effective {@code PARTICIPANT_CONTACT_READ}, the applicant table's rule (#308,
   * #332); without it {@code 403 FORBIDDEN}. Someone who is not an active participant of the event
   * is {@code 404 RESOURCE_NOT_FOUND}. A phone sent writes one {@code APPLICANT_CONTACTS_VIEWED}
   * audit row ({@code count: 1}, {@code participantId}), as the applicant detail does. It does not
   * mark the application as seen: that stays with opening 신청 상세 (#844).
   */
  @Transactional
  public GroupResults.Contact contact(UUID actorId, UUID eventId, UUID participantId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayReadBoard(opened, actorId)
        || !allows(opened, actorId, Permission.PARTICIPANT_CONTACT_READ)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    MemberRow row =
        groups.memberRows(spaceId, eventId, List.of(participantId)).stream()
            .findFirst()
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    String phone = row.phone() == null || row.phone().isBlank() ? null : row.phone();
    if (phone != null) {
      auditLogs.save(
          spaceId,
          eventId,
          actorId,
          AuditActions.APPLICANT_CONTACTS_VIEWED,
          "{\"count\":1,\"participantId\":\"" + participantId + "\"}",
          clock.instant());
    }
    return new GroupResults.Contact(phone);
  }

  private boolean mayReadBoard(EventAccessGate.Opened opened, UUID actorId) {
    if (allows(opened, actorId, Permission.GROUP_WRITE)) {
      return true;
    }
    return opened.membership().seesEveryEvent();
  }

  private boolean mayReadPublished(EventAccessGate.Opened opened, UUID actorId) {
    if (allows(opened, actorId, Permission.EVENT_READ)) {
      return true;
    }
    return opened.membership().seesEveryEvent();
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId, Permission permission) {
    if (opened.eventRole() == null) {
      return false;
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, permission.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect);
  }

  private static String requiredName(JsonNode body) {
    JsonNode node = field(body, "name");
    if (node == null || !node.isString()) {
      throw invalid("name");
    }
    String name = node.asString().strip();
    int length = name.codePointCount(0, name.length());
    if (length < 1 || length > NAME_MAX) {
      throw invalid("name");
    }
    return name;
  }

  private static int requiredVersion(JsonNode node) {
    if (node == null || !node.isIntegralNumber() || !node.canConvertToInt() || node.asInt() < 0) {
      throw invalid("expectedVersion");
    }
    return node.asInt();
  }

  private static long requiredBoardVersion(JsonNode node) {
    if (node == null || !node.isIntegralNumber() || !node.canConvertToLong() || node.asLong() < 0) {
      throw invalid("expectedBoardVersion");
    }
    return node.asLong();
  }

  private static boolean optionalFlag(JsonNode node) {
    if (node == null || node.isNull()) {
      return false;
    }
    if (!node.isBoolean()) {
      throw invalid("confirmUnassigned");
    }
    return node.asBoolean();
  }

  /** {@code PEOPLE} → false, {@code ALL} → true. */
  private static boolean resetScope(JsonNode node) {
    if (node != null && node.isString()) {
      switch (node.asString()) {
        case "PEOPLE" -> {
          return false;
        }
        case "ALL" -> {
          return true;
        }
        default -> {}
      }
    }
    throw invalid("scope");
  }

  private static boolean flag(JsonNode node, String fieldName) {
    if (node == null || node.isNull()) {
      return false;
    }
    if (!node.isBoolean()) {
      throw invalid(fieldName);
    }
    return node.asBoolean();
  }

  private static int requiredVersion(String value) {
    if (value == null || !value.matches("[0-9]{1,9}")) {
      throw invalid("expectedVersion");
    }
    return Integer.parseInt(value);
  }

  private static List<UUID> uuidList(JsonNode node, String fieldName, int max) {
    if (node == null || !node.isArray() || node.size() > max) {
      throw invalid(fieldName);
    }
    List<UUID> out = new ArrayList<>();
    for (JsonNode item : node) {
      UUID id = uuid(item);
      if (id == null) {
        throw invalid(fieldName);
      }
      out.add(id);
    }
    return out;
  }

  private static List<Change> changes(JsonNode body) {
    JsonNode node = field(body, "changes");
    if (node == null || !node.isArray() || node.isEmpty() || node.size() > CHANGES_MAX) {
      throw invalid("changes");
    }
    List<Change> out = new ArrayList<>();
    Set<UUID> seen = new HashSet<>();
    for (JsonNode item : node) {
      if (!item.isObject() || !item.has("fromGroupId") || !item.has("toGroupId")) {
        throw invalid("changes");
      }
      UUID participantId = uuid(item.get("participantId"));
      if (participantId == null || !seen.add(participantId)) {
        throw invalid("changes");
      }
      JsonNode before = item.get("beforeParticipantId");
      out.add(
          new Change(
              participantId,
              nullableUuid(item.get("fromGroupId")),
              nullableUuid(item.get("toGroupId")),
              before == null ? null : nullableUuid(before)));
    }
    return out;
  }

  private static UUID nullableUuid(JsonNode node) {
    if (node.isNull()) {
      return null;
    }
    UUID id = uuid(node);
    if (id == null) {
      throw invalid("changes");
    }
    return id;
  }

  private static UUID uuid(JsonNode node) {
    if (node == null || !node.isString()) {
      return null;
    }
    try {
      UUID id = UUID.fromString(node.asString());
      return id.toString().equalsIgnoreCase(node.asString()) ? id : null;
    } catch (IllegalArgumentException malformed) {
      return null;
    }
  }

  private static JsonNode field(JsonNode body, String name) {
    return body == null || !body.isObject() ? null : body.get(name);
  }

  private static SceneException invalid(String fieldName) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", fieldName));
  }

  private record Change(
      UUID participantId, UUID fromGroupId, UUID toGroupId, UUID beforeParticipantId) {}

  /** Working-copy member order: group, then position, then participant id. */
  static final Comparator<ActiveParticipant> MEMBER_ORDER =
      Comparator.comparing(
              ActiveParticipant::groupId, Comparator.nullsLast(Comparator.naturalOrder()))
          .thenComparing(
              ActiveParticipant::position, Comparator.nullsLast(Comparator.naturalOrder()))
          .thenComparing(ActiveParticipant::participantId);

  /** A published member with the current values, in the publication's member order. */
  record PublishedMember(ActiveParticipant participant, boolean leader, boolean deputy) {}
}
