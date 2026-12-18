package app.scene.event.history;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.application.RevisionValues;
import app.scene.event.history.mapper.HistoryQueryMapper;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.space.EventUserPermissionRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads the event history (DEC-094). Access: an event operator with an effective {@code
 * AUDIT_LOG_READ} (OWNER and MANAGER by default, not STAFF). The order is {@link
 * EventAccessGate}'s, then {@code 403 FORBIDDEN}. Not blocked by the event state, not audited. 입금
 * 확인 lines ({@code FEE_CONFIRMED}, {@code FEE_UNCONFIRMED}, DEC-132) are in the {@code APPLICATION}
 * category and only for a reader who also holds {@code FINANCE_READ}. What a 신청 수정 changed ({@code
 * changes}, #1279) is only for a reader who also holds {@code PARTICIPANT_READ}.
 */
@Service
public class HistoryService {

  private final EventAccessGate gate;
  private final EventUserPermissionRepository permissions;
  private final HistoryQueryMapper queries;
  private final RevisionValues revisionValues;
  private final JsonMapper json;

  public HistoryService(
      EventAccessGate gate,
      EventUserPermissionRepository permissions,
      HistoryQueryMapper queries,
      RevisionValues revisionValues,
      JsonMapper json) {
    this.gate = gate;
    this.permissions = permissions;
    this.queries = queries;
    this.revisionValues = revisionValues;
    this.json = json;
  }

  @Transactional(readOnly = true)
  public HistoryPage page(UUID actorId, UUID eventId, HistoryQuery query) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.AUDIT_LOG_READ)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    // DEC-132: who paid is money; a reader without FINANCE_READ sees no 입금 확인 lines.
    boolean fees = allows(opened, actorId, Permission.FINANCE_READ);
    List<HistoryRow> rows = queries.findPage(new HistoryParam(spaceId, eventId, query, fees));
    boolean more = rows.size() > query.limit();
    List<HistoryRow> shown = more ? rows.subList(0, query.limit()) : rows;
    // #1279: what a 신청 수정 changed, for a reader who may open the applications anyway.
    List<UUID> revised = new ArrayList<>();
    if (allows(opened, actorId, Permission.PARTICIPANT_READ)) {
      for (HistoryRow row : shown) {
        if ("APPLICATION_REVISED".equals(row.kind())) {
          revised.add(row.entryId());
        }
      }
    }
    Map<UUID, List<RevisionValues.Change>> values = revisionValues.read(spaceId, eventId, revised);
    List<HistoryEntry> items = new ArrayList<>(shown.size());
    for (HistoryRow row : shown) {
      items.add(entry(row, values.getOrDefault(row.entryId(), List.of())));
    }
    String next = null;
    if (more) {
      HistoryRow last = shown.get(shown.size() - 1);
      next = new HistoryCursor(last.occurredAt(), last.entryId()).encode();
    }
    return new HistoryPage(items, next);
  }

  private HistoryEntry entry(HistoryRow row, List<RevisionValues.Change> values) {
    List<HistoryEntry.Change> changes = new ArrayList<>(values.size());
    for (RevisionValues.Change value : values) {
      changes.add(new HistoryEntry.Change(value.label(), value.from(), value.to()));
    }
    HistoryEntry.Person person =
        row.participantId() == null
            ? null
            : new HistoryEntry.Person(
                row.participantId(), row.applicationId(), row.participantName());
    HistoryEntry.Notice notice =
        row.noticeId() == null ? null : new HistoryEntry.Notice(row.noticeId(), row.noticeTitle());
    return new HistoryEntry(
        row.entryId(),
        row.kind(),
        category(row.kind()),
        row.occurredAt(),
        new HistoryEntry.Actor(row.actorType(), row.actorName()),
        person,
        row.fromName(),
        row.toName(),
        notice,
        labels(row.changes()),
        changes);
  }

  static HistoryCategory category(String kind) {
    if (kind.startsWith("CHECK")) {
      return HistoryCategory.CHECKIN;
    }
    if (kind.startsWith("GROUP_")) {
      return HistoryCategory.GROUP;
    }
    if (kind.startsWith("ROOM_")) {
      return HistoryCategory.ROOM;
    }
    if (kind.endsWith("_PUBLISHED")
        || kind.startsWith("NOTICE_")
        || kind.equals("EVENT_DATES_SHIFTED")
        || kind.equals("EVENT_RETURNED_TO_DRAFT")) {
      return HistoryCategory.PUBLICATION;
    }
    return HistoryCategory.APPLICATION;
  }

  private List<String> labels(String changes) {
    if (changes == null) {
      return List.of();
    }
    List<String> labels = new ArrayList<>();
    for (JsonNode label : json.readTree(changes)) {
      if (label.isString()) {
        labels.add(label.asString());
      }
    }
    return labels;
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
}
