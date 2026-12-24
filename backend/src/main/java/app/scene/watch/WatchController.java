package app.scene.watch;

import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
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
    OperatorPrincipal principal =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication());
    if (!gate.opens(principal, key)) {
      throw new NoResourceFoundException(
          HttpMethod.GET, request.getRequestURI(), request.getRequestURI());
    }
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(watch.read());
  }
}
