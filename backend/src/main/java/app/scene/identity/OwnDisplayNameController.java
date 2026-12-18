package app.scene.identity;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.identity.mapper.DisplayNameMapper;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Each operator sets their own display name, free format, per organization and per event. An event
 * name wins over the organization name, which wins over the Google name. A blank name clears the
 * one set at that level. Only the operator's own row can change, so no other permission applies.
 */
@RestController
public class OwnDisplayNameController {

  static final int NAME_MAX = 50;

  private final DisplayNameMapper names;

  OwnDisplayNameController(DisplayNameMapper names) {
    this.names = names;
  }

  public record NameBody(String displayName) {}

  @GetMapping("/api/v1/operator/spaces/{spaceId}/me/name")
  OwnDisplayName inSpace(@PathVariable UUID spaceId) {
    return found(names.findInSpace(spaceId, actor()));
  }

  @Transactional
  @PutMapping("/api/v1/operator/spaces/{spaceId}/me/name")
  OwnDisplayName setInSpace(@PathVariable UUID spaceId, @RequestBody NameBody body) {
    UUID userId = actor();
    if (names.updateInSpace(spaceId, userId, clean(body)) == 0) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return found(names.findInSpace(spaceId, userId));
  }

  @GetMapping("/api/v1/operator/events/{eventId}/me/name")
  OwnDisplayName inEvent(@PathVariable UUID eventId) {
    return found(names.findInEvent(eventId, actor()));
  }

  @Transactional
  @PutMapping("/api/v1/operator/events/{eventId}/me/name")
  OwnDisplayName setInEvent(@PathVariable UUID eventId, @RequestBody NameBody body) {
    UUID userId = actor();
    if (names.updateInEvent(eventId, userId, clean(body)) == 0) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return found(names.findInEvent(eventId, userId));
  }

  private static OwnDisplayName found(OwnDisplayName name) {
    if (name == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return name;
  }

  /** Trimmed name, or null (clear) when blank. Only the length is checked. */
  static String clean(NameBody body) {
    String name = body == null || body.displayName() == null ? "" : body.displayName().strip();
    if (name.isEmpty()) {
      return null;
    }
    if (name.codePointCount(0, name.length()) > NAME_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED);
    }
    return name;
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
