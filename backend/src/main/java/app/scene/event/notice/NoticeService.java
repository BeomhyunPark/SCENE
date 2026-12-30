package app.scene.event.notice;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.mybatis.AuthorityStatuses;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.audience.Audience;
import app.scene.event.audience.AudienceTargets;
import app.scene.event.audience.AudienceType;
import app.scene.event.audience.ParticipantAudience;
import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.notice.mapper.NoticeMapper;
import app.scene.event.notice.mapper.NoticeQueryMapper;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.event.notification.ParticipantRead;
import app.scene.event.notification.TargetReads;
import app.scene.event.team.TeamNotices;
import app.scene.event.team.TeamScope;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Operator notices (DEC-082, api.md "공지"). Reads need effective {@code EVENT_READ} or an active
 * space owner or admin; writes need effective {@code NOTICE_WRITE}. Writes run 404 → 403 → 400 →
 * 409 event state → 404 notice → {@code ALREADY_…} → 409 version → 409 state or pin rule → result,
 * and lock the event row, so writes of one event commit one after another (the pin limit is counted
 * under that lock).
 *
 * <p>Every real write raises {@link NoticeBoardVersions} (operators). A change participants can see
 * raises {@code participant_feed_versions.notices} in the same transaction: publish, and on a
 * published notice edit, pin change, archive and unarchive when the audience before or after
 * includes participants. Notifications go in the same transaction too, so a failed publish leaves
 * neither the value nor a notification. Titles and bodies never go to audit, logs or error bodies.
 */
@Service
public class NoticeService {

  public static final int TITLE_MAX = 100;
  public static final int BODY_MAX = 5000;
  public static final int PIN_MAX = 3;
  public static final int LIST_LIMIT_MAX = 50;
  public static final int LIST_LIMIT_DEFAULT = 30;

  static final String TARGET_TYPE = "NOTICE";
  static final String NOTICE_PUBLISHED = "NOTICE_PUBLISHED";
  static final String NOTICE_UPDATED = "NOTICE_UPDATED";
  static final String STAFF_NOTICE_PUBLISHED = "STAFF_NOTICE_PUBLISHED";
  static final String STAFF_NOTICE_UPDATED = "STAFF_NOTICE_UPDATED";

  private static final List<String> DEFAULT_STATUSES =
      List.of(NoticeRow.DRAFT, NoticeRow.PUBLISHED);
  private static final List<String> STATUSES =
      List.of(NoticeRow.DRAFT, NoticeRow.PUBLISHED, NoticeRow.ARCHIVED);

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventUserPermissionRepository permissions;
  private final NoticeMapper notices;
  private final NoticeQueryMapper queries;
  private final NoticeBoardVersions board;
  private final ParticipantFeedVersions feedVersions;
  private final ParticipantAudience participantAudience;
  private final Notifications notifications;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Clock clock;
  private final TeamScope teamScope;
  private final TeamNotices teamNotices;
  private final EventFeatureRepository features;
  private final NoticePhotos photos;

  public NoticeService(
      EventAccessGate gate,
      EventRepository events,
      EventUserPermissionRepository permissions,
      NoticeMapper notices,
      NoticeQueryMapper queries,
      NoticeBoardVersions board,
      ParticipantFeedVersions feedVersions,
      ParticipantAudience participantAudience,
      Notifications notifications,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Clock clock,
      TeamScope teamScope,
      TeamNotices teamNotices,
      EventFeatureRepository features,
      NoticePhotos photos) {
    this.photos = photos;
    this.features = features;
    this.teamScope = teamScope;
    this.teamNotices = teamNotices;
    this.gate = gate;
    this.events = events;
    this.permissions = permissions;
    this.notices = notices;
    this.queries = queries;
    this.board = board;
    this.feedVersions = feedVersions;
    this.participantAudience = participantAudience;
    this.notifications = notifications;
    this.auditLogs = auditLogs;
    this.json = json;
    this.clock = clock;
  }

  // ---------------------------------------------------------------- reads

  /**
   * Operator list. Order: pinned {@code PUBLISHED}, then {@code DRAFT} by last change, then the
   * rest by {@code publishedAt} (an archived draft by last change), newest first, then id.
   */
  @Transactional(readOnly = true)
  public NoticeList list(
      UUID actorId, UUID eventId, String status, String audience, String before, String limit) {
    UUID spaceId = openForRead(actorId, eventId);
    List<String> statuses = statuses(status);
    Set<AudienceType> audiences = audiences(audience);
    NoticeCursor cursor = NoticeCursor.parse(before);
    int size = limit(limit);

    List<NoticeRow> rows = new ArrayList<>(queries.findByStatus(spaceId, eventId, statuses));
    rows.removeIf(row -> !matches(row, audiences));
    // 팀 (#1273): a team STAFF reads the published notices shared with their team, nothing else.
    UUID team = teamScope.memberTeam(spaceId, eventId, actorId);
    Map<UUID, List<UUID>> shared = teamNotices.noticeTeams(spaceId, eventId);
    if (team != null) {
      rows.removeIf(row -> !row.isPublished() || !sharedWith(shared, row, team));
    }
    rows.sort((a, b) -> NoticeCursor.ORDER.compare(operatorKey(a), operatorKey(b)));
    if (cursor != null) {
      rows.removeIf(row -> !operatorKey(row).isAfter(cursor));
    }
    boolean more = rows.size() > size;
    List<NoticeRow> page = rows.subList(0, Math.min(rows.size(), size));
    Shown shown = shown(spaceId, eventId, actorId, page);
    List<Notice> items = new ArrayList<>();
    for (NoticeRow row : page) {
      items.add(view(row, shown, team == null ? shared.getOrDefault(row.id(), List.of()) : null));
    }
    String next = more ? operatorKey(rows.get(size - 1)).encode() : null;
    int pinnedCount = queries.findPinnedIds(spaceId, eventId).size();
    return new NoticeList(items, pinnedCount, next);
  }

  @Transactional(readOnly = true)
  public Notice detail(UUID actorId, UUID eventId, UUID noticeId) {
    UUID spaceId = openForRead(actorId, eventId);
    UUID team = teamScope.memberTeam(spaceId, eventId, actorId);
    NoticeRow row = readable(spaceId, eventId, noticeId, team);
    return team == null
        ? view(row, actorId)
        : view(row, shown(spaceId, eventId, actorId, List.of(row)), null);
  }

  /** One photo (DEC-185), for whoever can read the notice it is under. */
  @Transactional(readOnly = true)
  public NoticePhoto photo(UUID actorId, UUID eventId, UUID noticeId, UUID photoId) {
    UUID spaceId = openForRead(actorId, eventId);
    readable(spaceId, eventId, noticeId, teamScope.memberTeam(spaceId, eventId, actorId));
    return photos.find(spaceId, eventId, noticeId, photoId);
  }

  /** The notice, or 404: a team (null for the 준비팀) cannot tell one it does not read exists. */
  private NoticeRow readable(UUID spaceId, UUID eventId, UUID noticeId, UUID team) {
    NoticeRow row = target(spaceId, eventId, noticeId);
    if (team != null
        && (!row.isPublished()
            || !sharedWith(teamNotices.noticeTeams(spaceId, eventId), row, team))) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return row;
  }

  private static boolean sharedWith(Map<UUID, List<UUID>> shared, NoticeRow row, UUID team) {
    return shared.getOrDefault(row.id(), List.of()).contains(team);
  }

  // ---------------------------------------------------------------- writes

  /** Creates a {@code DRAFT}, or a {@code PUBLISHED} notice with {@code publish: true}. */
  @Transactional
  public NoticeWritten create(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    requireObject(body);
    String title = title(body.get("title"));
    String text = body(body.get("body"));
    boolean important = optionalFlag(body, "important", false);
    boolean pinned = optionalFlag(body, "pinned", false);
    Audience audience = Audience.parseNotice(body.get(Audience.FIELD));
    boolean publish = optionalFlag(body, "publish", false);
    List<UUID> teamIds = teamNotices.readOptional(spaceId, eventId, body);
    List<NoticePhotos.Entry> photoEntries = NoticePhotos.read(body);
    if (photoEntries != null) {
      NoticePhotos.changes(photoEntries, List.of());
    }
    lockWritable(spaceId, eventId);
    requireTargets(spaceId, eventId, actorId, audience, new Audience(List.of()));

    if (publish && pinned) {
      requirePinRoom(spaceId, eventId, null);
    }
    Instant now = now();
    UUID id = UUID.randomUUID();
    notices.insert(
        id,
        spaceId,
        eventId,
        title,
        text,
        important,
        pinned,
        audience.toJson(json),
        publish ? NoticeRow.PUBLISHED : NoticeRow.DRAFT,
        publish ? now : null,
        actorId,
        now);
    if (teamIds != null && !teamIds.isEmpty()) {
      teamNotices.replace(spaceId, eventId, id, teamIds);
    }
    if (photoEntries != null) {
      photos.replace(spaceId, eventId, id, List.of(), photoEntries, now);
    }
    board.bump(spaceId, eventId);
    NoticeRow row = existing(spaceId, eventId, id);
    int notified = publish ? published(row, actorId, now) : 0;
    return new NoticeWritten(view(row, actorId), notified);
  }

  /**
   * Changes {@code title}, {@code body}, {@code important}, {@code pinned}, {@code audience},
   * {@code photos}. On a {@code PUBLISHED} notice a content change (everything but {@code pinned})
   * sets {@code editedAt} and writes {@code NOTICE_UPDATED} audit; {@code notify: true} with a
   * content change sends {@code NOTICE_UPDATED}. Same values change nothing.
   */
  @Transactional
  public NoticeWritten patch(UUID actorId, UUID eventId, UUID noticeId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    requireObject(body);
    int expected = requiredVersion(body.get("expectedVersion"));
    String title = has(body, "title") ? title(body.get("title")) : null;
    String text = has(body, "body") ? body(body.get("body")) : null;
    Boolean important = has(body, "important") ? flag(body, "important") : null;
    Boolean pinned = has(body, "pinned") ? flag(body, "pinned") : null;
    Audience audience =
        has(body, Audience.FIELD) ? Audience.parseNotice(body.get(Audience.FIELD)) : null;
    boolean notify = optionalFlag(body, "notify", false);
    List<UUID> teamIds = teamNotices.readOptional(spaceId, eventId, body);
    List<NoticePhotos.Entry> photoEntries = NoticePhotos.read(body);
    lockWritable(spaceId, eventId);

    NoticeRow row = target(spaceId, eventId, noticeId);
    requireVersion(row, expected);
    if (row.isArchived()) {
      throw stateError(row);
    }
    Audience before = Audience.read(json, row.audience());
    if (audience != null) {
      requireTargets(spaceId, eventId, actorId, audience, before);
    }
    String nextTitle = title == null ? row.title() : title;
    String nextBody = text == null ? row.body() : text;
    boolean nextImportant = important == null ? row.important() : important;
    boolean nextPinned = pinned == null ? row.pinned() : pinned;
    Audience nextAudience = audience == null ? before : audience;

    List<String> fields = new ArrayList<>();
    if (!nextTitle.equals(row.title())) {
      fields.add("title");
    }
    if (!nextBody.equals(row.body())) {
      fields.add("body");
    }
    if (nextImportant != row.important()) {
      fields.add("important");
    }
    if (!nextAudience.equals(before)) {
      fields.add(Audience.FIELD);
    }
    List<UUID> photoIds = photoEntries == null ? List.of() : photos.ids(spaceId, eventId, noticeId);
    boolean photosChanged = photoEntries != null && NoticePhotos.changes(photoEntries, photoIds);
    if (photosChanged) {
      fields.add(NoticePhotos.FIELD);
    }
    boolean contentChanged = !fields.isEmpty();
    boolean pinChanged = nextPinned != row.pinned();
    // 보이는 팀 (#1273) is no content: it changes neither the version nor the history.
    if (teamIds != null) {
      List<UUID> current =
          teamNotices.noticeTeams(spaceId, eventId).getOrDefault(noticeId, List.of());
      if (!new HashSet<>(current).equals(new HashSet<>(teamIds))) {
        teamNotices.replace(spaceId, eventId, noticeId, teamIds);
        board.bump(spaceId, eventId);
      }
    }
    if (!contentChanged && !pinChanged) {
      return new NoticeWritten(view(row, actorId), 0);
    }
    if (row.isPublished() && pinChanged && nextPinned) {
      requirePinRoom(spaceId, eventId, row.id());
    }
    Instant now = now();
    boolean published = row.isPublished();
    Instant editedAt = published && contentChanged ? now : row.editedAt();
    if (photosChanged) {
      photos.replace(spaceId, eventId, noticeId, photoIds, photoEntries, now);
    }
    update(
        row,
        nextTitle,
        nextBody,
        nextImportant,
        nextPinned,
        nextAudience,
        row.status(),
        row.firstPublishedAt(),
        row.publishedAt(),
        editedAt,
        row.archivedAt(),
        actorId,
        now);
    board.bump(spaceId, eventId);
    NoticeRow after = existing(spaceId, eventId, noticeId);
    int notified = 0;
    if (published) {
      if (before.includesParticipants() || nextAudience.includesParticipants()) {
        feedVersions.bump(spaceId, eventId, FeedArea.NOTICES);
      }
      if (contentChanged) {
        if (notify) {
          notified = notify(after, nextAudience, actorId, NOTICE_UPDATED, STAFF_NOTICE_UPDATED);
        }
        if (pinChanged) {
          fields.add("pinned");
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("noticeId", noticeId.toString());
        detail.put("version", after.version());
        detail.put("fields", fields);
        detail.put("notify", notify);
        detail.put("notifiedCount", notified);
        audit(spaceId, eventId, actorId, AuditActions.NOTICE_UPDATED, detail, now);
      }
    }
    return new NoticeWritten(view(after, actorId), notified);
  }

  /** Deletes a {@code DRAFT}. Other states are {@code 409 INVALID_STATE_TRANSITION}. */
  @Transactional
  public void delete(UUID actorId, UUID eventId, UUID noticeId, String expectedVersion) {
    UUID spaceId = openForWrite(actorId, eventId);
    int expected = requiredVersion(expectedVersion);
    lockWritable(spaceId, eventId);

    NoticeRow row = target(spaceId, eventId, noticeId);
    requireVersion(row, expected);
    if (!row.isDraft()) {
      throw stateError(row);
    }
    if (notices.delete(spaceId, eventId, noticeId) != 1) {
      throw new IllegalStateException("notice disappeared under the event lock");
    }
    board.bump(spaceId, eventId);
  }

  /** {@code DRAFT} → {@code PUBLISHED}. {@code ALREADY_PUBLISHED} writes nothing. */
  @Transactional
  public NoticeCommandResult publish(UUID actorId, UUID eventId, UUID noticeId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    int expected = commandVersion(body);
    lockWritable(spaceId, eventId);

    NoticeRow row = target(spaceId, eventId, noticeId);
    if (row.isPublished()) {
      return new NoticeCommandResult(NoticeCommandResult.ALREADY_PUBLISHED, view(row, actorId), 0);
    }
    requireVersion(row, expected);
    if (row.isArchived()) {
      throw stateError(row);
    }
    if (row.pinned()) {
      requirePinRoom(spaceId, eventId, row.id());
    }
    Instant now = now();
    Audience audience = Audience.read(json, row.audience());
    update(
        row,
        row.title(),
        row.body(),
        row.important(),
        row.pinned(),
        audience,
        NoticeRow.PUBLISHED,
        now,
        now,
        null,
        null,
        actorId,
        now);
    board.bump(spaceId, eventId);
    NoticeRow after = existing(spaceId, eventId, noticeId);
    int notified = published(after, actorId, now);
    return new NoticeCommandResult(NoticeCommandResult.PUBLISHED, view(after, actorId), notified);
  }

  /**
   * {@code DRAFT} or {@code PUBLISHED} → {@code ARCHIVED}; the pin is cleared and unread
   * notifications pointing at it are marked read. {@code ALREADY_ARCHIVED} writes nothing.
   */
  @Transactional
  public NoticeCommandResult archive(UUID actorId, UUID eventId, UUID noticeId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    int expected = commandVersion(body);
    lockWritable(spaceId, eventId);

    NoticeRow row = target(spaceId, eventId, noticeId);
    if (row.isArchived()) {
      return new NoticeCommandResult(NoticeCommandResult.ALREADY_ARCHIVED, view(row, actorId), 0);
    }
    requireVersion(row, expected);
    Instant now = now();
    Audience audience = Audience.read(json, row.audience());
    update(
        row,
        row.title(),
        row.body(),
        row.important(),
        false,
        audience,
        NoticeRow.ARCHIVED,
        row.firstPublishedAt(),
        row.publishedAt(),
        row.editedAt(),
        now,
        actorId,
        now);
    board.bump(spaceId, eventId);
    if (row.isPublished() && audience.includesParticipants()) {
      feedVersions.bump(spaceId, eventId, FeedArea.NOTICES);
    }
    notifications.markTargetReadForAll(spaceId, eventId, TARGET_TYPE, noticeId);
    NoticeRow after = existing(spaceId, eventId, noticeId);
    audit(spaceId, eventId, actorId, AuditActions.NOTICE_ARCHIVED, versionDetail(after), now);
    return new NoticeCommandResult(NoticeCommandResult.ARCHIVED, view(after, actorId), 0);
  }

  /**
   * {@code ARCHIVED} → {@code PUBLISHED} when it was ever published ({@code publishedAt} kept, no
   * notification), otherwise {@code DRAFT}. Comes back unpinned.
   */
  @Transactional
  public NoticeCommandResult unarchive(UUID actorId, UUID eventId, UUID noticeId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    int expected = commandVersion(body);
    lockWritable(spaceId, eventId);

    NoticeRow row = target(spaceId, eventId, noticeId);
    requireVersion(row, expected);
    if (!row.isArchived()) {
      throw stateError(row);
    }
    Instant now = now();
    Audience audience = Audience.read(json, row.audience());
    boolean wasPublished = row.firstPublishedAt() != null;
    update(
        row,
        row.title(),
        row.body(),
        row.important(),
        false,
        audience,
        wasPublished ? NoticeRow.PUBLISHED : NoticeRow.DRAFT,
        row.firstPublishedAt(),
        row.publishedAt(),
        row.editedAt(),
        null,
        actorId,
        now);
    board.bump(spaceId, eventId);
    if (wasPublished && audience.includesParticipants()) {
      feedVersions.bump(spaceId, eventId, FeedArea.NOTICES);
    }
    NoticeRow after = existing(spaceId, eventId, noticeId);
    audit(spaceId, eventId, actorId, AuditActions.NOTICE_UNARCHIVED, versionDetail(after), now);
    return new NoticeCommandResult(NoticeCommandResult.UNARCHIVED, view(after, actorId), 0);
  }

  /**
   * 안 읽은 사람에게 다시 알리기 (DEC-178): the notification again to participants who are in the audience now,
   * got one before and have not read it. The notice itself does not change. A notice that is not
   * {@code PUBLISHED} is {@code 409 INVALID_STATE_TRANSITION}. With nobody left it sends nothing
   * and writes no audit.
   */
  @Transactional
  public NoticeWritten remind(UUID actorId, UUID eventId, UUID noticeId) {
    UUID spaceId = openForWrite(actorId, eventId);
    lockWritable(spaceId, eventId);
    NoticeRow row = target(spaceId, eventId, noticeId);
    if (!row.isPublished()) {
      throw stateError(row);
    }
    Audience audience = Audience.read(json, row.audience());
    if (hidesReads(audience, actorId, eventId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    Set<UUID> inside =
        new HashSet<>(participantAudience.participantIds(spaceId, eventId, audience));
    List<UUID> unread =
        notifications
            .participantReadStates(spaceId, eventId, TARGET_TYPE, List.of(noticeId))
            .stream()
            .filter(state -> state.unread() && inside.contains(state.participantId()))
            .map(ParticipantRead::participantId)
            .toList();
    int notified = 0;
    if (!unread.isEmpty()) {
      notified =
          notifications.toParticipants(
              spaceId, eventId, unread, draft(NOTICE_PUBLISHED, row, false));
      Map<String, Object> detail = new LinkedHashMap<>();
      detail.put("noticeId", noticeId.toString());
      detail.put("notifiedCount", notified);
      audit(spaceId, eventId, actorId, AuditActions.NOTICE_REMINDED, detail, now());
    }
    return new NoticeWritten(view(row, actorId), notified);
  }

  /** What the 공개 대상 of a notice can be, for someone who may write one (DEC-178). */
  @Transactional(readOnly = true)
  public NoticeAudienceOptions audienceOptions(UUID actorId, UUID eventId) {
    UUID spaceId = openForWrite(actorId, eventId);
    Set<EventFeature> on = features.find(spaceId, eventId);
    AudienceTargets.Lookup lookup = participantAudience.lookup(spaceId, eventId);
    boolean unpaid =
        on.contains(EventFeature.FEES) && holds(eventId, actorId, Permission.FINANCE_READ);
    return new NoticeAudienceOptions(
        lookup.active().stream().filter(lookup.leaders()::contains).toList(),
        options(lookup, AudienceType.GROUP, on.contains(EventFeature.GROUPS)),
        options(lookup, AudienceType.RIDE, on.contains(EventFeature.RIDES)),
        options(lookup, AudienceType.ROOM, on.contains(EventFeature.ROOMS)),
        unpaid ? lookup.active().stream().filter(lookup.unpaid()::contains).toList() : null);
  }

  private static List<NoticeAudienceOptions.Option> options(
      AudienceTargets.Lookup lookup, AudienceType type, boolean on) {
    if (!on) {
      return null;
    }
    return lookup.targets(type).stream()
        .map(
            target ->
                new NoticeAudienceOptions.Option(
                    target.id(),
                    target.name(),
                    target.leg(),
                    target.memberIds().stream().filter(lookup.active()::contains).toList()))
        .toList();
  }

  /**
   * Every id the request adds must be in the latest publication, and {@code UNPAID} is added only
   * with {@code FINANCE_READ}: who has not paid is money. What the notice already had stays, so a
   * later publication does not block an edit of the text.
   */
  private void requireTargets(
      UUID spaceId, UUID eventId, UUID actorId, Audience audience, Audience before) {
    AudienceTargets.Lookup lookup = participantAudience.lookup(spaceId, eventId);
    for (Audience.Entry entry : audience.entries()) {
      AudienceType type = entry.known();
      Set<UUID> added = new HashSet<>(entry.ids());
      added.removeAll(new HashSet<>(before.ids(type)));
      if (!added.isEmpty()) {
        lookup.targets(type).forEach(target -> added.remove(target.id()));
        if (!added.isEmpty()) {
          throw invalid(Audience.FIELD);
        }
      }
      if (type == AudienceType.UNPAID
          && !before.has(AudienceType.UNPAID)
          && !holds(eventId, actorId, Permission.FINANCE_READ)) {
        throw new SceneException(ErrorCode.FORBIDDEN);
      }
    }
  }

  /** The count of a notice for 회비 미납자 is how many have not paid. */
  private boolean hidesReads(Audience audience, UUID actorId, UUID eventId) {
    return audience.has(AudienceType.UNPAID) && !holds(eventId, actorId, Permission.FINANCE_READ);
  }

  // ---------------------------------------------------------------- effects

  /** After a row became {@code PUBLISHED}: participant value, notifications, audit. */
  private int published(NoticeRow row, UUID actorId, Instant now) {
    Audience audience = Audience.read(json, row.audience());
    if (audience.includesParticipants()) {
      feedVersions.bump(row.spaceId(), row.eventId(), FeedArea.NOTICES);
    }
    int notified = notify(row, audience, actorId, NOTICE_PUBLISHED, STAFF_NOTICE_PUBLISHED);
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("noticeId", row.id().toString());
    detail.put("version", row.version());
    detail.put("audienceTypes", audienceTypes(audience));
    detail.put("important", row.important());
    detail.put("notifiedCount", notified);
    audit(row.spaceId(), row.eventId(), actorId, AuditActions.NOTICE_PUBLISHED, detail, now);
    return notified;
  }

  /**
   * Participants inside the audience now, and for {@code STAFF} every active operator but the
   * actor. Recipients are fixed here; someone who becomes a leader later sees the notice in the
   * list without a notification.
   */
  private int notify(
      NoticeRow row, Audience audience, UUID actorId, String participantKind, String staffKind) {
    UUID spaceId = row.spaceId();
    UUID eventId = row.eventId();
    int made = 0;
    List<UUID> participants = participantAudience.participantIds(spaceId, eventId, audience);
    if (!participants.isEmpty()) {
      made +=
          notifications.toParticipants(
              spaceId, eventId, participants, draft(participantKind, row, false));
    }
    // 팀 (#1273): STAFF is the 준비팀; a team hears of a notice shared with it, whatever the audience.
    List<UUID> operators = new ArrayList<>();
    if (audience.has(AudienceType.STAFF)) {
      operators.addAll(queries.findActiveOperatorIds(spaceId, eventId, AuthorityStatuses.ENDED));
    }
    List<UUID> shared = teamNotices.noticeTeams(spaceId, eventId).getOrDefault(row.id(), List.of());
    operators.addAll(teamNotices.members(spaceId, eventId, shared));
    operators.remove(actorId);
    if (!operators.isEmpty()) {
      made += notifications.toOperators(spaceId, eventId, operators, draft(staffKind, row, true));
    }
    return made;
  }

  private static NotificationDraft draft(String kind, NoticeRow row, boolean staff) {
    String title;
    if (kind.endsWith("_UPDATED")) {
      title = row.important() ? "중요 공지 수정" : "공지 수정";
    } else if (staff) {
      title = row.important() ? "중요 운영진 공지" : "운영진 공지";
    } else {
      title = row.important() ? "중요 공지" : "새 공지";
    }
    return new NotificationDraft(kind, TARGET_TYPE, row.id(), title, row.title(), row.important());
  }

  // ---------------------------------------------------------------- helpers

  private void update(
      NoticeRow row,
      String title,
      String body,
      boolean important,
      boolean pinned,
      Audience audience,
      String status,
      Instant firstPublishedAt,
      Instant publishedAt,
      Instant editedAt,
      Instant archivedAt,
      UUID actorId,
      Instant now) {
    int written =
        notices.update(
            row.spaceId(),
            row.eventId(),
            row.id(),
            title,
            body,
            important,
            pinned,
            audience.toJson(json),
            status,
            firstPublishedAt,
            publishedAt,
            editedAt,
            archivedAt,
            actorId,
            now);
    if (written != 1) {
      throw new IllegalStateException("notice disappeared under the event lock");
    }
  }

  private void requirePinRoom(UUID spaceId, UUID eventId, UUID self) {
    List<UUID> pinned = new ArrayList<>(queries.findPinnedIds(spaceId, eventId));
    pinned.remove(self);
    if (pinned.size() >= PIN_MAX) {
      Map<String, Object> details = new LinkedHashMap<>();
      details.put("reason", "PIN_LIMIT");
      details.put("pinnedNoticeIds", pinned.stream().map(UUID::toString).toList());
      throw new SceneException(ErrorCode.CONFLICT, details);
    }
  }

  private void audit(
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      String action,
      Map<String, Object> detail,
      Instant now) {
    auditLogs.save(spaceId, eventId, actorId, action, json.writeValueAsString(detail), now);
  }

  private static Map<String, Object> versionDetail(NoticeRow row) {
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("noticeId", row.id().toString());
    detail.put("version", row.version());
    return detail;
  }

  private static List<String> audienceTypes(Audience audience) {
    List<String> out = new ArrayList<>();
    for (Audience.Entry entry : audience.entries()) {
      out.add(entry.type());
    }
    return out;
  }

  /** One notice with its read count (one more statement when it has one). */
  private Notice view(NoticeRow row, UUID actorId) {
    return view(
        row,
        shown(row.spaceId(), row.eventId(), actorId, List.of(row)),
        teamNotices.noticeTeams(row.spaceId(), row.eventId()).getOrDefault(row.id(), List.of()));
  }

  /** What the rows of one answer share: read counts, names of picked targets, photo ids. */
  private record Shown(
      Map<UUID, Notice.Reads> reads,
      AudienceTargets.Lookup lookup,
      Map<UUID, List<UUID>> photoIds) {}

  /**
   * D6 read counts of the rows that have one: {@code PUBLISHED} and seen by participants. One
   * statement for the whole page, none when no row qualifies, and one more for the notices of
   * picked people (DEC-178), which count only those they are for now. Reads only (no write per
   * request).
   */
  private Shown shown(UUID spaceId, UUID eventId, UUID actorId, List<NoticeRow> rows) {
    AudienceTargets.Lookup lookup = participantAudience.lookup(spaceId, eventId);
    Map<UUID, Notice.Reads> out = new HashMap<>();
    List<UUID> ids = new ArrayList<>();
    Map<UUID, Audience> picked = new LinkedHashMap<>();
    Boolean hidden = null;
    for (NoticeRow row : rows) {
      if (!countsReads(row)) {
        continue;
      }
      Audience audience = Audience.read(json, row.audience());
      if (!audience.picked()) {
        ids.add(row.id());
        continue;
      }
      if (audience.has(AudienceType.UNPAID)) {
        if (hidden == null) {
          hidden = hidesReads(audience, actorId, eventId);
        }
        if (hidden) {
          continue;
        }
      }
      picked.put(row.id(), audience);
    }
    Map<UUID, TargetReads> counts =
        notifications.participantReads(spaceId, eventId, TARGET_TYPE, ids);
    for (UUID id : ids) {
      TargetReads found = counts.get(id);
      out.put(
          id, found == null ? Notice.Reads.NONE : new Notice.Reads(found.read(), found.total()));
    }
    Map<UUID, List<ParticipantRead>> states = new HashMap<>();
    for (ParticipantRead state :
        notifications.participantReadStates(spaceId, eventId, TARGET_TYPE, picked.keySet())) {
      states.computeIfAbsent(state.targetId(), id -> new ArrayList<>()).add(state);
    }
    picked.forEach(
        (id, audience) -> {
          Set<UUID> inside = new HashSet<>(lookup.participantIds(audience));
          List<ParticipantRead> now =
              states.getOrDefault(id, List.of()).stream()
                  .filter(state -> inside.contains(state.participantId()))
                  .toList();
          int unread = (int) now.stream().filter(ParticipantRead::unread).count();
          out.put(id, new Notice.Reads(now.size() - unread, now.size()));
        });
    return new Shown(
        out, lookup, photos.ids(spaceId, eventId, rows.stream().map(NoticeRow::id).toList()));
  }

  private boolean countsReads(NoticeRow row) {
    return row.isPublished() && Audience.read(json, row.audience()).includesParticipants();
  }

  /** {@code teamIds} null for a team reader, who is not told which teams read it. */
  private Notice view(NoticeRow row, Shown shown, List<UUID> teamIds) {
    List<Notice.AudienceEntry> audience = new ArrayList<>();
    for (Audience.Entry entry : Audience.read(json, row.audience()).entries()) {
      audience.add(new Notice.AudienceEntry(entry.type(), targets(entry, shown.lookup())));
    }
    return new Notice(
        row.id(),
        row.title(),
        row.body(),
        row.important(),
        row.pinned(),
        audience,
        row.status(),
        row.version(),
        row.firstPublishedAt(),
        row.publishedAt(),
        row.editedAt(),
        row.archivedAt(),
        row.createdByDisplayName(),
        row.updatedByDisplayName(),
        row.updatedAt(),
        shown.reads().get(row.id()),
        teamIds == null ? List.of() : List.copyOf(teamIds),
        shown.photoIds().getOrDefault(row.id(), List.of()));
  }

  /** The picked targets in board order, then those the latest publication lost, without a name. */
  private static List<Notice.Target> targets(Audience.Entry entry, AudienceTargets.Lookup lookup) {
    if (entry.known() == null || !entry.known().hasIds()) {
      return null;
    }
    List<Notice.Target> out = new ArrayList<>();
    Set<UUID> left = new LinkedHashSet<>(entry.ids());
    for (AudienceTargets.Target target : lookup.targets(entry.known())) {
      if (left.remove(target.id())) {
        out.add(new Notice.Target(target.id(), target.name(), target.leg()));
      }
    }
    left.forEach(id -> out.add(new Notice.Target(id, null, null)));
    return out;
  }

  private static NoticeCursor operatorKey(NoticeRow row) {
    if (row.isPublished() && row.pinned()) {
      return NoticeCursor.of(0, row.publishedAt(), row.id());
    }
    if (row.isDraft()) {
      return NoticeCursor.of(1, row.updatedAt(), row.id());
    }
    Instant at = row.publishedAt() == null ? row.updatedAt() : row.publishedAt();
    return NoticeCursor.of(2, at, row.id());
  }

  private boolean matches(NoticeRow row, Set<AudienceType> audiences) {
    if (audiences == null) {
      return true;
    }
    for (AudienceType type : audiences) {
      if (Audience.read(json, row.audience()).has(type)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Notice polish (DEC-099): the checks of a write, 404 → 403 ({@code NOTICE_WRITE}) → 409 event
   * state, without locking the event (nothing is written). Returns the space id.
   */
  @Transactional(readOnly = true)
  public UUID openForPolish(UUID actorId, UUID eventId) {
    UUID spaceId = openForWrite(actorId, eventId);
    EventRow event =
        events
            .find(spaceId, eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    switch (event.lifecycleStatus()) {
      case "DRAFT", "ACTIVE", "ENDED" -> {}
      case "ARCHIVED" ->
          throw new SceneException(
              ErrorCode.EVENT_ARCHIVED, Map.of("eventStatus", event.lifecycleStatus()));
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", event.lifecycleStatus()));
    }
    return spaceId;
  }

  private UUID openForRead(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.EVENT_READ) && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  private UUID openForWrite(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.NOTICE_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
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

  /** Whether the actor, an operator of the event already let in, has {@code permission}. */
  private boolean holds(UUID eventId, UUID actorId, Permission permission) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    return allows(opened, actorId, permission);
  }

  /** Notices are written in DRAFT, ACTIVE and ENDED (follow-up notices, DEC-051). */
  private void lockWritable(UUID spaceId, UUID eventId) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    switch (event.lifecycleStatus()) {
      case "DRAFT", "ACTIVE", "ENDED" -> {}
      case "ARCHIVED" ->
          throw new SceneException(
              ErrorCode.EVENT_ARCHIVED, Map.of("eventStatus", event.lifecycleStatus()));
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", event.lifecycleStatus()));
    }
  }

  private NoticeRow target(UUID spaceId, UUID eventId, UUID noticeId) {
    NoticeRow row = queries.find(spaceId, eventId, noticeId);
    if (row == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return row;
  }

  private NoticeRow existing(UUID spaceId, UUID eventId, UUID noticeId) {
    NoticeRow row = queries.find(spaceId, eventId, noticeId);
    if (row == null) {
      throw new IllegalStateException("notice row is missing after a write");
    }
    return row;
  }

  private static void requireVersion(NoticeRow row, int expected) {
    if (row.version() != expected) {
      // Title and body stay out of error bodies (notice-contract §9); the screen reads the detail.
      Map<String, Object> current = new LinkedHashMap<>();
      current.put("noticeId", row.id().toString());
      current.put("status", row.status());
      current.put("version", row.version());
      current.put("updatedAt", row.updatedAt().toString());
      current.put("updatedByDisplayName", row.updatedByDisplayName());
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION, Map.of("notice", current));
    }
  }

  private static SceneException stateError(NoticeRow row) {
    return new SceneException(
        ErrorCode.INVALID_STATE_TRANSITION, Map.of("noticeStatus", row.status()));
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  // ---------------------------------------------------------------- parsing

  private static List<String> statuses(String value) {
    if (value == null) {
      return DEFAULT_STATUSES;
    }
    Set<String> out = new LinkedHashSet<>();
    for (String part : value.split(",", -1)) {
      String status = part.strip();
      if (!STATUSES.contains(status)) {
        throw invalid("status");
      }
      out.add(status);
    }
    return List.copyOf(out);
  }

  private static Set<AudienceType> audiences(String value) {
    if (value == null) {
      return null;
    }
    Set<AudienceType> out = new LinkedHashSet<>();
    for (String part : value.split(",", -1)) {
      String type = part.strip();
      AudienceType found = null;
      for (AudienceType candidate : AudienceType.values()) {
        if (candidate.name().equals(type) && !candidate.picked()) {
          found = candidate;
        }
      }
      if (found == null) {
        throw invalid(Audience.FIELD);
      }
      out.add(found);
    }
    return out;
  }

  static int limit(String value, int max, int fallback) {
    if (value == null) {
      return fallback;
    }
    if (!value.matches("[0-9]{1,3}")) {
      throw invalid("limit");
    }
    int parsed = Integer.parseInt(value);
    if (parsed < 1 || parsed > max) {
      throw invalid("limit");
    }
    return parsed;
  }

  private static int limit(String value) {
    return limit(value, LIST_LIMIT_MAX, LIST_LIMIT_DEFAULT);
  }

  private static String title(JsonNode node) {
    if (node == null || !node.isString()) {
      throw invalid("title");
    }
    String title = node.asString().strip();
    int length = title.codePointCount(0, title.length());
    if (length < 1 || length > TITLE_MAX) {
      throw invalid("title");
    }
    return title;
  }

  private static String body(JsonNode node) {
    if (node == null || !node.isString()) {
      throw invalid("body");
    }
    String body = node.asString().strip();
    int length = body.codePointCount(0, body.length());
    if (length < 1 || length > BODY_MAX) {
      throw invalid("body");
    }
    return body;
  }

  private static boolean has(JsonNode body, String name) {
    return body.has(name);
  }

  private static boolean flag(JsonNode body, String name) {
    JsonNode node = body.get(name);
    if (node == null || !node.isBoolean()) {
      throw invalid(name);
    }
    return node.asBoolean();
  }

  private static boolean optionalFlag(JsonNode body, String name, boolean fallback) {
    JsonNode node = body.get(name);
    if (node == null || node.isNull()) {
      return fallback;
    }
    return flag(body, name);
  }

  private static int requiredVersion(JsonNode node) {
    if (node == null || !node.isIntegralNumber() || !node.canConvertToInt() || node.asInt() < 1) {
      throw invalid("expectedVersion");
    }
    return node.asInt();
  }

  private static int requiredVersion(String value) {
    if (value == null || !value.matches("[0-9]{1,9}") || Integer.parseInt(value) < 1) {
      throw invalid("expectedVersion");
    }
    return Integer.parseInt(value);
  }

  private static int commandVersion(JsonNode body) {
    requireObject(body);
    return requiredVersion(body.get("expectedVersion"));
  }

  private static void requireObject(JsonNode body) {
    if (body == null || !body.isObject()) {
      throw invalid("body");
    }
  }

  static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
