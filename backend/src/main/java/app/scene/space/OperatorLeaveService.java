package app.scene.space;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.tenant.OperatorAccess;
import app.scene.common.tenant.SpaceMembership;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * Leave HTTP on {@link MembershipLeaveService}. This class checks the space path, then calls that
 * service. It does not decide the block order or write the keep and revoke. A clear preview is not
 * a guarantee on the later leave.
 *
 * <p>The confirmed section names no preview body and no success body. {@code blockReason} is the
 * one code from {@link MembershipLeaveService#leavePreview}. A successful leave is an empty 200.
 *
 * <p>DEC-123: {@code deletesSpace} is true when no one else is an active member, so leaving deletes
 * the space. Then {@code events} is empty (none of its blocks apply) and {@code activeEvents} names
 * the running events behind {@code ACTIVE_EVENT}. The leave body must carry {@code deleteSpace}
 * equal to it.
 */
@Service
public class OperatorLeaveService {

  private final OperatorAccess access;
  private final MembershipLeaveService membership;
  private final EventUserRepository eventUsers;

  public OperatorLeaveService(
      OperatorAccess access, MembershipLeaveService membership, EventUserRepository eventUsers) {
    this.access = access;
    this.membership = membership;
    this.eventUsers = eventUsers;
  }

  public Map<String, Object> preview(UUID userId, UUID spaceId) {
    requireMember(userId, spaceId);
    ErrorCode block = membership.leavePreview(spaceId, userId);
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("leaveBlocked", block != null);
    body.put("blockReason", block == null ? null : block.name());
    if (membership.deletesSpace(spaceId, userId)) {
      body.put("deletesSpace", true);
      body.put("events", List.of());
      List<Map<String, Object>> active = new ArrayList<>();
      for (SpaceEvents.ActiveEvent event : membership.activeEvents(spaceId)) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("eventId", event.eventId());
        item.put("name", event.name());
        active.add(item);
      }
      body.put("activeEvents", active);
      return body;
    }
    body.put("deletesSpace", false);
    List<Map<String, Object>> events = new ArrayList<>();
    for (OperatedEvent event : eventUsers.findOperated(spaceId, userId)) {
      Map<String, Object> item = new LinkedHashMap<>();
      item.put("eventId", event.eventId());
      item.put("isOwner", event.owner());
      item.put("handoverAccepted", event.handoverAccepted());
      // The event that makes LAST_OWNER: no other OWNER to hand it to yet, so the screen can name
      // it.
      item.put("lastOwner", event.owner() && !event.handoverAccepted() && event.otherOwners() == 0);
      item.put("openTasks", event.openTasks());
      events.add(item);
    }
    body.put("events", events);
    body.put("activeEvents", List.of());
    return body;
  }

  public void leave(UUID userId, UUID spaceId, JsonNode body) {
    requireMember(userId, spaceId);
    membership.leave(
        spaceId, userId, keepEventIds(spaceId, userId, body), deleteSpace(spaceId, userId, body));
  }

  /** Missing is false. Anything but a boolean is not a choice the service can judge. */
  private boolean deleteSpace(UUID spaceId, UUID userId, JsonNode body) {
    if (body == null || !body.isObject()) {
      return false;
    }
    JsonNode node = body.get("deleteSpace");
    if (node == null || node.isNull()) {
      return false;
    }
    if (!node.isBoolean()) {
      ErrorCode block = membership.leavePreview(spaceId, userId);
      if (block != null) {
        throw new SceneException(block);
      }
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "deleteSpace"));
    }
    return node.asBoolean();
  }

  /**
   * Missing {@code keepEventIds} is null, so the service can block before it reports the field. A
   * value that is not a list of ids is not a list the service can judge, so the same preview block
   * is applied first.
   */
  private List<UUID> keepEventIds(UUID spaceId, UUID userId, JsonNode body) {
    if (body == null || body.isNull() || !body.isObject()) {
      return null;
    }
    JsonNode node = body.get("keepEventIds");
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isArray()) {
      throw blockedOrInvalid(spaceId, userId);
    }
    List<UUID> ids = new ArrayList<>();
    for (JsonNode item : node) {
      ids.add(eventId(spaceId, userId, item));
    }
    return ids;
  }

  private UUID eventId(UUID spaceId, UUID userId, JsonNode item) {
    if (item == null || !item.isString()) {
      throw blockedOrInvalid(spaceId, userId);
    }
    try {
      return UUID.fromString(item.asString());
    } catch (IllegalArgumentException exception) {
      throw blockedOrInvalid(spaceId, userId);
    }
  }

  private SceneException blockedOrInvalid(UUID spaceId, UUID userId) {
    ErrorCode block = membership.leavePreview(spaceId, userId);
    if (block != null) {
      return new SceneException(block);
    }
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "keepEventIds"));
  }

  private void requireMember(UUID userId, UUID spaceId) {
    SpaceMembership space = access.spaceMembership(userId, spaceId);
    if (space.kind() == SpaceMembership.Kind.ABSENT) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (space.kind() != SpaceMembership.Kind.ACTIVE) {
      throw new SceneException(ErrorCode.NOT_A_MEMBER);
    }
  }
}
