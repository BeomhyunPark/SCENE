package app.scene.event.room;

import static app.scene.common.web.RequestBodies.field;
import static app.scene.common.web.RequestBodies.flag;
import static app.scene.common.web.RequestBodies.requiredBoardVersion;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.event.checkin.PlacementReveal;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.event.room.RoomFacts.Context;
import app.scene.event.room.RoomFacts.Facts;
import app.scene.event.room.RoomSnapshot.SnapshotRoom;
import app.scene.event.room.RoomViews.PublishResult;
import app.scene.event.room.RoomViews.Published;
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
 * Room publication (#457, DEC-085, api.md "숙소"): publishing the working copy, which writes audit
 * {@code ROOMS_PUBLISHED}, raises {@code participant_feed_versions.rooms} and makes {@code
 * ROOM_PUBLISHED} notifications in the same transaction, and the operators' read of the latest
 * publication. Publishing needs effective {@code ROOM_WRITE} and locks the event row like every
 * write of {@link RoomService}; the published read needs effective {@code EVENT_READ} or an active
 * space owner or admin. Also the board's publication {@link Counts} and {@link Diff}.
 */
@Service
public class RoomPublisher {

  static final String ROOM_PUBLISHED = "ROOM_PUBLISHED";
  static final String TARGET_ROOM = "ROOM";

  private final EventAccessGate gate;
  private final RoomAccess access;
  private final RoomRepository rooms;
  private final RoomFacts roomFacts;
  private final AuditLogRepository auditLogs;
  private final ParticipantFeedVersions feedVersions;
  private final Notifications notifications;
  private final PlacementReveal reveal;
  private final JsonMapper json;
  private final Clock clock;

  RoomPublisher(
      EventAccessGate gate,
      RoomAccess access,
      RoomRepository rooms,
      RoomFacts roomFacts,
      AuditLogRepository auditLogs,
      ParticipantFeedVersions feedVersions,
      Notifications notifications,
      PlacementReveal reveal,
      JsonMapper json,
      Clock clock) {
    this.gate = gate;
    this.access = access;
    this.rooms = rooms;
    this.roomFacts = roomFacts;
    this.auditLogs = auditLogs;
    this.feedVersions = feedVersions;
    this.notifications = notifications;
    this.reveal = reveal;
    this.json = json;
    this.clock = clock;
  }

  /**
   * The latest publication for operators (front desk and print). Not blocked by the event state.
   * Withdrawn people drop out; active people not in the publication who sleep over or are unknown
   * are {@code unassigned}.
   */
  @Transactional(readOnly = true)
  public Published published(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!access.allows(opened, actorId, Permission.EVENT_READ)
        && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    Optional<RoomPublication> latest = rooms.latestPublication(spaceId, eventId);
    if (latest.isEmpty()) {
      return new Published(null, List.of(), List.of());
    }
    Context context = roomFacts.context(spaceId, eventId);
    Map<UUID, Facts> active = new LinkedHashMap<>();
    for (Facts person : roomFacts.facts(rooms.people(spaceId, eventId), context)) {
      if (person.row().submitted()) {
        active.put(person.row().participantId(), person);
      }
    }
    Set<UUID> placed = new HashSet<>();
    List<RoomViews.PublishedRoom> out = new ArrayList<>();
    for (SnapshotRoom room : latest.get().snapshot().rooms()) {
      List<RoomViews.PublishedMember> members = new ArrayList<>();
      for (UUID id : room.memberIds()) {
        Facts person = active.get(id);
        if (person != null) {
          placed.add(id);
          members.add(
              new RoomViews.PublishedMember(id, person.row().name(), person.row().cohort()));
        }
      }
      out.add(
          new RoomViews.PublishedRoom(
              room.roomId(),
              room.name(),
              room.locationNote(),
              room.capacity(),
              context.gender(room.genderOptionId()),
              members));
    }
    List<RoomViews.PublishedUnassigned> unassigned = new ArrayList<>();
    for (Facts person : active.values()) {
      if (!placed.contains(person.row().participantId())
          && person.lodging() != Lodging.NOT_LODGING) {
        unassigned.add(
            new RoomViews.PublishedUnassigned(
                person.row().participantId(),
                person.row().name(),
                person.row().cohort(),
                person.lodging()));
      }
    }
    return new Published(latest.get().publishedAt(), out, unassigned);
  }

  /**
   * Publishes the working copy (api.md "숙소"). After the event state: a different {@code
   * boardVersion} is 409; a working copy equal to the latest publication is {@code
   * ALREADY_PUBLISHED} and writes nothing; unassigned people who sleep over (or are unknown) need
   * {@code confirmUnassigned} and people left in a room who no longer sleep over need {@code
   * confirmNotLodging}. The first publication is never {@code ALREADY_PUBLISHED}.
   */
  @Transactional
  public PublishResult publish(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = access.openForWrite(actorId, eventId);
    long expected = requiredBoardVersion(field(body, "expectedBoardVersion"));
    boolean confirmUnassigned = flag(field(body, "confirmUnassigned"), "confirmUnassigned");
    boolean confirmNotLodging = flag(field(body, "confirmNotLodging"), "confirmNotLodging");
    JsonNode notifyNode = field(body, "notify");
    boolean notify = notifyNode == null || notifyNode.isNull() || flag(notifyNode, "notify");
    access.lockWritable(spaceId, eventId);

    long boardVersion = rooms.boardVersion(spaceId, eventId);
    if (boardVersion != expected) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("boardVersion", boardVersion));
    }
    Context context = roomFacts.context(spaceId, eventId);
    List<RoomRow> list = rooms.rooms(spaceId, eventId);
    List<Facts> active =
        roomFacts.facts(rooms.people(spaceId, eventId), context).stream()
            .filter(f -> f.row().submitted())
            .toList();
    Optional<RoomPublication> latest = rooms.latestPublication(spaceId, eventId);
    RoomSnapshot before = latest.map(RoomPublication::snapshot).orElse(RoomSnapshot.EMPTY);
    Diff diff = Diff.of(list, active, before);
    Counts counts = Counts.of(active);
    if (latest.isPresent() && !diff.any()) {
      RoomPublication last = latest.get();
      return new PublishResult(
          PublishResult.ALREADY_PUBLISHED,
          last.publicationId(),
          last.publishedAt(),
          boardVersion,
          counts.assigned(),
          counts.unassigned(),
          counts.notLodgingAssigned(),
          0,
          roomFacts.roomsWithWarnings(list, active, context),
          0);
    }
    if ((counts.unassigned() > 0 && !confirmUnassigned)
        || (counts.notLodgingAssigned() > 0 && !confirmNotLodging)) {
      Map<String, Object> details = new LinkedHashMap<>();
      details.put("unassignedCount", counts.unassigned());
      details.put("notLodgingAssignedCount", counts.notLodgingAssigned());
      throw new SceneException(ErrorCode.CONFIRMATION_REQUIRED, details);
    }

    Map<UUID, List<UUID>> members = new HashMap<>();
    for (Facts person : active) {
      if (person.row().roomId() != null) {
        members
            .computeIfAbsent(person.row().roomId(), id -> new ArrayList<>())
            .add(person.row().participantId());
      }
    }
    List<SnapshotRoom> snapshotRooms = new ArrayList<>();
    for (RoomRow room : list) {
      snapshotRooms.add(
          new SnapshotRoom(
              room.roomId(),
              room.name(),
              room.locationNote(),
              room.capacity(),
              room.genderOptionId(),
              room.sortOrder(),
              members.getOrDefault(room.roomId(), List.of())));
    }
    RoomSnapshot next = new RoomSnapshot(snapshotRooms);
    Instant now = now();
    UUID publicationId = UUID.randomUUID();
    rooms.insertPublication(spaceId, eventId, publicationId, boardVersion, next, actorId, now);
    // DEC-080 §4: participants and leaders reload rooms; same transaction as the publication.
    feedVersions.bump(spaceId, eventId, FeedArea.ROOMS);
    long notified =
        notify ? notifyParticipants(spaceId, eventId, active, latest.isPresent(), before, next) : 0;
    long warned = roomFacts.roomsWithWarnings(list, active, context);
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("publicationId", publicationId.toString());
    detail.put("boardVersion", boardVersion);
    detail.put("assignedCount", counts.assigned());
    detail.put("unassignedCount", counts.unassigned());
    detail.put("changedParticipantCount", diff.changedParticipants());
    detail.put("roomsWithWarnings", warned);
    detail.put("notify", notify);
    detail.put("notifiedCount", notified);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.ROOMS_PUBLISHED,
        json.writeValueAsString(detail),
        now);
    return new PublishResult(
        PublishResult.PUBLISHED,
        publicationId,
        now,
        boardVersion,
        counts.assigned(),
        counts.unassigned(),
        counts.notLodgingAssigned(),
        diff.changedParticipants(),
        warned,
        notified);
  }

  /**
   * {@code ROOM_PUBLISHED} (api.md "숙소"). The first publication tells everyone with a room; later
   * ones tell people whose room changed (new, other, or taken out) and people whose room was
   * renamed or got another location note. Someone with no room in the previous publication (late
   * applicant, or restored after a withdraw, #805) gets "숙소가 정해졌어요" like the group notice does.
   * Texts carry the reader's own room only, never another participant's name. Only checked-in
   * people get one (DEC-110); the rest are skipped and see their room when they check in.
   */
  private long notifyParticipants(
      UUID spaceId,
      UUID eventId,
      List<Facts> active,
      boolean republish,
      RoomSnapshot before,
      RoomSnapshot next) {
    Map<UUID, SnapshotRoom> was = before.placements();
    Map<UUID, SnapshotRoom> now = next.placements();
    Map<NotificationDraft, List<UUID>> drafts = new LinkedHashMap<>();
    Set<UUID> checkedIn = reveal.checkedIn(spaceId, eventId);
    for (Facts person : active) {
      UUID id = person.row().participantId();
      if (!PlacementReveal.seesRoom(checkedIn.contains(id))) {
        continue;
      }
      SnapshotRoom from = was.get(id);
      SnapshotRoom to = now.get(id);
      NotificationDraft draft = null;
      if (!republish) {
        if (to != null) {
          draft = draft(to, "숙소가 정해졌어요");
        }
      } else if (!Objects.equals(roomId(from), roomId(to))) {
        draft =
            to == null
                ? new NotificationDraft(
                    ROOM_PUBLISHED, TARGET_ROOM, null, "숙소 배정이 바뀌었어요", "숙소 화면에서 확인해 주세요", false)
                : draft(to, from == null ? "숙소가 정해졌어요" : "숙소가 바뀌었어요");
      } else if (to != null
          && (!to.name().equals(from.name())
              || !Objects.equals(to.locationNote(), from.locationNote()))) {
        draft = draft(to, "숙소 정보가 바뀌었어요");
      }
      if (draft != null) {
        drafts.computeIfAbsent(draft, d -> new ArrayList<>()).add(id);
      }
    }
    long made = 0;
    for (Map.Entry<NotificationDraft, List<UUID>> entry : drafts.entrySet()) {
      made += notifications.toParticipants(spaceId, eventId, entry.getValue(), entry.getKey());
    }
    return made;
  }

  private static NotificationDraft draft(SnapshotRoom room, String title) {
    String body =
        room.locationNote() == null ? room.name() : room.name() + " · " + room.locationNote();
    return new NotificationDraft(ROOM_PUBLISHED, TARGET_ROOM, room.roomId(), title, body, false);
  }

  private static UUID roomId(SnapshotRoom room) {
    return room == null ? null : room.roomId();
  }

  /** Counts of the board's {@code publication} over active participants. */
  record Counts(long eligible, long assigned, long unassigned, long notLodgingAssigned) {

    static Counts of(List<Facts> active) {
      long eligible = 0;
      long assigned = 0;
      long unassigned = 0;
      long notLodgingAssigned = 0;
      for (Facts person : active) {
        boolean placed = person.row().roomId() != null;
        boolean lodges = person.lodging() != Lodging.NOT_LODGING;
        if (placed) {
          assigned++;
        }
        if (lodges) {
          eligible++;
          if (!placed) {
            unassigned++;
          }
        } else if (placed) {
          notLodgingAssigned++;
        }
      }
      return new Counts(eligible, assigned, unassigned, notLodgingAssigned);
    }
  }

  /**
   * Working copy against the latest publication by content. {@code changedParticipants} counts
   * active participants whose room differs; {@code roomChanges} counts rooms added, deleted, or
   * with another name, location note, capacity, gender split or order. With no publication every
   * assigned participant and every room is a change.
   */
  record Diff(long changedParticipants, long roomChanges) {

    boolean any() {
      return changedParticipants != 0 || roomChanges != 0;
    }

    static Diff of(List<RoomRow> list, List<Facts> active, RoomSnapshot snapshot) {
      Map<UUID, SnapshotRoom> placements = snapshot.placements();
      long changed = 0;
      for (Facts person : active) {
        SnapshotRoom published = placements.get(person.row().participantId());
        if (!Objects.equals(person.row().roomId(), roomId(published))) {
          changed++;
        }
      }
      Map<UUID, SnapshotRoom> published = new HashMap<>();
      for (SnapshotRoom room : snapshot.rooms()) {
        published.put(room.roomId(), room);
      }
      long roomChanges = 0;
      Set<UUID> seen = new HashSet<>();
      for (RoomRow room : list) {
        seen.add(room.roomId());
        SnapshotRoom before = published.get(room.roomId());
        if (before == null
            || !before.name().equals(room.name())
            || !Objects.equals(before.locationNote(), room.locationNote())
            || !Objects.equals(before.capacity(), room.capacity())
            || !Objects.equals(before.genderOptionId(), room.genderOptionId())
            || before.sortOrder() != room.sortOrder()) {
          roomChanges++;
        }
      }
      for (UUID id : published.keySet()) {
        if (!seen.contains(id)) {
          roomChanges++;
        }
      }
      return new Diff(changed, roomChanges);
    }
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }
}
