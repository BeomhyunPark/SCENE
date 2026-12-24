package app.scene.identity.access;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Deletes access records older than two years (#1396), once a day after the previous run. */
@Component
class AccessLogPurgeJob {

  static final long DELAY_MILLIS = 86_400_000;

  private static final Logger log = LoggerFactory.getLogger(AccessLogPurgeJob.class);

  private final AccessLog access;

  AccessLogPurgeJob(AccessLog access) {
    this.access = access;
  }

  @Scheduled(fixedDelay = DELAY_MILLIS, initialDelay = 600_000)
  void purge() {
    int deleted = access.deleteExpired();
    if (deleted > 0) {
      log.info("access log: {} rows past {} years deleted", deleted, AccessLog.KEPT_YEARS);
    }
  }
}
