package app.scene.common.error;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.util.DisconnectedClientHelper;

/**
 * Keeps the failures the server answered with a 5xx in {@code app_errors} (#1392), for the app
 * owner's overview. Only where it broke is kept: the route pattern, the error's class or code name
 * and the place in our code. The exception message is never kept, since it may quote a value.
 *
 * <p>Writing happens on this class's own thread after the failed request's transaction is gone, so
 * a database that is down neither slows the answer nor hides the first failure.
 */
@Component
public class AppErrors implements DisposableBean {

  /** A failure not seen again for this long is forgotten. */
  static final Duration KEPT = Duration.ofDays(90);

  private static final int QUEUE = 100;
  private static final String OURS = "app.scene.";
  private static final Logger log = LoggerFactory.getLogger(AppErrors.class);

  private final AppErrorMapper mapper;
  private final Clock clock;
  private final ThreadPoolExecutor writer;

  AppErrors(AppErrorMapper mapper, Clock clock) {
    this.mapper = mapper;
    this.clock = clock;
    this.writer =
        new ThreadPoolExecutor(
            1,
            1,
            60,
            TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(QUEUE),
            runnable -> {
              Thread thread = new Thread(runnable, "scene-app-errors");
              thread.setDaemon(true);
              return thread;
            },
            (runnable, executor) -> log.warn("error record queue is full; one was dropped"));
    this.writer.allowCoreThreadTimeOut(true);
  }

  /** Never throws. A refusal (4xx) or a browser that went away mid-answer is not a failure. */
  public void record(Exception exception, HttpServletRequest request) {
    boolean refused = exception instanceof SceneException scene && scene.code().httpStatus() < 500;
    if (refused || DisconnectedClientHelper.isClientDisconnectedException(exception)) {
      return;
    }
    String error =
        exception instanceof SceneException failed
            ? failed.code().name()
            : exception.getClass().getName().replaceFirst("^.*\\.", "");
    String method = cut(request.getMethod(), 8);
    String route = route(request);
    String place = place(exception);
    UUID spaceId = pathId(request, "spaceId");
    UUID eventId = pathId(request, "eventId");
    Instant now = clock.instant();
    writer.execute(
        () -> {
          try {
            mapper.record(
                UUID.randomUUID(), spaceId, eventId, method, route, cut(error, 100), place, now);
            mapper.deleteBefore(now.minus(KEPT));
          } catch (RuntimeException e) {
            log.warn("error record failed: {}", e.getClass().getSimpleName());
          }
        });
  }

  /** The matched pattern. The address itself may hold a code or token, so it is never used. */
  private static String route(HttpServletRequest request) {
    Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
    return pattern == null ? "" : cut(pattern.toString(), 200);
  }

  private static UUID pathId(HttpServletRequest request, String name) {
    if (request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE)
        instanceof Map<?, ?> variables) {
      try {
        return UUID.fromString(String.valueOf(variables.get(name)));
      } catch (IllegalArgumentException notAnId) {
        return null;
      }
    }
    return null;
  }

  /** The nearest line of our own code, like {@code GroupService.assign:210}, or empty. */
  static String place(Throwable failure) {
    int depth = 0;
    for (Throwable at = failure; at != null && depth < 10; at = at.getCause(), depth++) {
      for (StackTraceElement frame : at.getStackTrace()) {
        String type = frame.getClassName();
        if (type.startsWith(OURS) && !type.contains("$$")) {
          String simple = type.substring(type.lastIndexOf('.') + 1);
          return cut(simple + "." + frame.getMethodName() + ":" + frame.getLineNumber(), 200);
        }
      }
    }
    return "";
  }

  private static String cut(String text, int max) {
    return text.length() > max ? text.substring(0, max) : text;
  }

  @Override
  public void destroy() {
    writer.shutdown();
  }
}
