package app.scene.identity.access;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Deletes 개인정보 처리 기록 older than two years, once a day after the previous run. */
@Component
class PersonalDataLogPurgeJob {

  private static final Logger log = LoggerFactory.getLogger(PersonalDataLogPurgeJob.class);

  private final PersonalDataLog records;

  PersonalDataLogPurgeJob(PersonalDataLog records) {
    this.records = records;
  }

  @Scheduled(fixedDelay = AccessLogPurgeJob.DELAY_MILLIS, initialDelay = 900_000)
  void purge() {
    int deleted = records.deleteExpired();
    if (deleted > 0) {
      log.info(
          "personal data log: {} rows past {} years deleted", deleted, PersonalDataLog.KEPT_YEARS);
    }
  }
}
