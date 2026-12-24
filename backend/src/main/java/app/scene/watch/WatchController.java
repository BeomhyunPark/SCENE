package app.scene.watch;

import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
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

  WatchController(WatchGate gate, WatchService watch) {
    this.gate = gate;
    this.watch = watch;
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
    UUID id;
    try {
      id = UUID.fromString(spaceId);
    } catch (IllegalArgumentException notAnId) {
      throw missing(request);
    }
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(watch.activity(id));
  }

  private void requireOpen(String key, HttpServletRequest request) throws NoResourceFoundException {
    OperatorPrincipal principal =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication());
    if (!gate.opens(principal, key)) {
      throw missing(request);
    }
  }

  private static NoResourceFoundException missing(HttpServletRequest request) {
    return new NoResourceFoundException(
        HttpMethod.GET, request.getRequestURI(), request.getRequestURI());
  }
}
