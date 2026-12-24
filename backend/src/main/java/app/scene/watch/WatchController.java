package app.scene.watch;

import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * The app owner's overview (#1390, api.md "조직 현황"). Another account, a wrong key and a server
 * without the settings all get the answer of a path that does not exist. The key comes in a header
 * because the access log writes paths.
 */
@RestController
public class WatchController {

  private final WatchGate gate;
  private final WatchService watch;
  private final WatchDeletions deletions;

  WatchController(WatchGate gate, WatchService watch, WatchDeletions deletions) {
    this.gate = gate;
    this.watch = watch;
    this.deletions = deletions;
  }

  /** What to send when a deletion request comes in (#1394). */
  record FindRequest(String query) {}

  record SpaceDeleteRequest(String name) {}

  /**
   * Finds who a deletion request is about, by email or phone. A POST, so the address or number
   * stays out of the access log.
   */
  @PostMapping("/api/v1/operator/watch/deletions/find")
  ResponseEntity<WatchDeletions.Found> find(
      @RequestBody(required = false) FindRequest body,
      @RequestHeader(name = "X-Watch-Key", defaultValue = "") String key,
      HttpServletRequest request)
      throws NoResourceFoundException {
    OperatorPrincipal watcher = requireOpen(key, request);
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(deletions.find(body == null ? null : body.query(), watcher.userId()));
  }

  @PostMapping("/api/v1/operator/watch/accounts/{userId}/delete")
  ResponseEntity<Map<String, Object>> deleteAccount(
      @PathVariable String userId,
      @RequestHeader(name = "X-Watch-Key", defaultValue = "") String key,
      HttpServletRequest request)
      throws NoResourceFoundException {
    OperatorPrincipal watcher = requireOpen(key, request);
    int spaces = deletions.deleteAccount(id(userId, request), watcher.userId());
    return ResponseEntity.ok(Map.of("deletedSpaces", spaces));
  }

  @PostMapping("/api/v1/operator/watch/participants/{participantId}/delete")
  ResponseEntity<Void> deleteParticipant(
      @PathVariable String participantId,
      @RequestHeader(name = "X-Watch-Key", defaultValue = "") String key,
      HttpServletRequest request)
      throws NoResourceFoundException {
    OperatorPrincipal watcher = requireOpen(key, request);
    deletions.deleteParticipant(id(participantId, request), watcher.userId());
    return ResponseEntity.noContent().build();
  }

  /** The organization's name typed back in {@code name}. */
  @PostMapping("/api/v1/operator/watch/spaces/{spaceId}/delete")
  ResponseEntity<Map<String, Object>> deleteSpace(
      @PathVariable String spaceId,
      @RequestBody(required = false) SpaceDeleteRequest body,
      @RequestHeader(name = "X-Watch-Key", defaultValue = "") String key,
      HttpServletRequest request)
      throws NoResourceFoundException {
    OperatorPrincipal watcher = requireOpen(key, request);
    int events =
        deletions.deleteSpace(
            id(spaceId, request), body == null ? null : body.name(), watcher.userId());
    return ResponseEntity.ok(Map.of("deletedEvents", events));
  }

  @GetMapping("/api/v1/operator/watch")
  ResponseEntity<WatchView> read(
      @RequestHeader(name = "X-Watch-Key", defaultValue = "") String key,
      HttpServletRequest request)
      throws NoResourceFoundException {
    requireOpen(key, request);
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(watch.read());
  }

  /** What one organization did, in order (#1392). An unknown id has no steps. */
  @GetMapping("/api/v1/operator/watch/spaces/{spaceId}/activity")
  ResponseEntity<WatchActivity> activity(
      @PathVariable String spaceId,
      @RequestHeader(name = "X-Watch-Key", defaultValue = "") String key,
      HttpServletRequest request)
      throws NoResourceFoundException {
    requireOpen(key, request);
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(watch.activity(id(spaceId, request)));
  }

  private OperatorPrincipal requireOpen(String key, HttpServletRequest request)
      throws NoResourceFoundException {
    OperatorPrincipal principal =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication());
    if (!gate.opens(principal, key)) {
      throw missing(request);
    }
    return principal;
  }

  /** A path id that is not an id is a path that does not exist. */
  private static UUID id(String raw, HttpServletRequest request) throws NoResourceFoundException {
    try {
      return UUID.fromString(raw);
    } catch (IllegalArgumentException notAnId) {
      throw missing(request);
    }
  }

  private static NoResourceFoundException missing(HttpServletRequest request) {
    return new NoResourceFoundException(
        HttpMethod.valueOf(request.getMethod()), request.getRequestURI(), request.getRequestURI());
  }
}
