package app.scene.common.retention;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Deletes kept records whose period is over (#1394), once an hour. */
@Component
class RetainedRecordsJob {

  static final long DELAY_MILLIS = 3_600_000;

  private final RetainedRecords records;

  RetainedRecordsJob(RetainedRecords records) {
    this.records = records;
  }

  @Scheduled(fixedDelay = DELAY_MILLIS, initialDelay = 60_000)
  void purgeDue() {
    records.purgeDue();
  }
}
