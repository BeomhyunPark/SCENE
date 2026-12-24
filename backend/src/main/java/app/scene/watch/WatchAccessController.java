package app.scene.watch;

import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * 접속 기록 on 조직 현황 (#1396, api.md "조직 현황"): the last {@link #SHOWN} of sign-ins and data views, for
 * the app owner's monthly check. Closed the same way as {@link WatchController}.
 */
@RestController
class WatchAccessController {

  /** A little over a month, so a check on the same day each month misses nothing. */
  static final Duration SHOWN = Duration.ofDays(35);

  static final int ROWS_MAX = 1000;

  private final WatchGate gate;
  private final WatchAccessMapper mapper;
  private final Clock clock;

  WatchAccessController(WatchGate gate, WatchAccessMapper mapper, Clock clock) {
    this.gate = gate;
    this.mapper = mapper;
    this.clock = clock;
  }

  @GetMapping("/api/v1/operator/watch/access")
  @Transactional(readOnly = true)
  ResponseEntity<WatchAccess> read(
      @RequestHeader(name = "X-Watch-Key", defaultValue = "") String key,
      HttpServletRequest request)
      throws NoResourceFoundException {
    OperatorPrincipal principal =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication());
    if (!gate.opens(principal, key)) {
      throw new NoResourceFoundException(
          HttpMethod.GET, request.getRequestURI(), request.getRequestURI());
    }
    List<WatchAccess.Row> found = mapper.findAccess(clock.instant().minus(SHOWN), ROWS_MAX + 1);
    boolean more = found.size() > ROWS_MAX;
    List<WatchAccess.Row> rows =
        found.stream()
            .limit(ROWS_MAX)
            .map(
                row ->
                    new WatchAccess.Row(
                        row.at(),
                        row.kind(),
                        row.name() == null ? null : NameMask.mask(row.name()),
                        row.spaceName(),
                        row.eventName(),
                        row.reason(),
                        row.count(),
                        row.ip()))
            .toList();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new WatchAccess(rows, more));
  }
}
