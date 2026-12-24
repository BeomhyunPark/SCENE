package app.scene.common.retention;

import java.time.Clock;
import java.time.Instant;
import java.time.Period;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Keeps a record apart after its account or organization is deleted, until the period the law sets
 * is over (전자상거래법 시행령 제6조 제1항). Nothing in the app reads a kept record back; it is there for a
 * dispute or an authority's request, and {@link #purgeDue} deletes it at the end.
 */
@Component
public class RetainedRecords {

  /** What a record is, and how long the law says to keep it. */
  public enum Kind {
    /** 계약 또는 청약철회 등에 관한 기록 (제2호): terms agreed to, plans taken and cancelled. */
    CONTRACT(Period.ofYears(5)),
    /** 대금결제 및 재화등의 공급에 관한 기록 (제3호). */
    PAYMENT(Period.ofYears(5)),
    /** 소비자의 불만 또는 분쟁처리에 관한 기록 (제4호). */
    DISPUTE(Period.ofYears(3));

    private final Period period;

    Kind(Period period) {
      this.period = period;
    }

    public Period period() {
      return period;
    }
  }

  private final RetainedRecordMapper mapper;
  private final Clock clock;

  RetainedRecords(RetainedRecordMapper mapper, Clock clock) {
    this.mapper = mapper;
    this.clock = clock;
  }

  /**
   * Keeps one record, from now until its period is over. {@code record} is a JSON object; it holds
   * what the source row held and no more. Runs in the caller's transaction, so the record is kept
   * only if the deletion that hands it over commits.
   */
  public void keep(Kind kind, String source, String record) {
    Instant now = clock.instant();
    Instant until = now.atOffset(ZoneOffset.UTC).plus(kind.period()).toInstant();
    mapper.insert(UUID.randomUUID(), kind.name(), source, record, now, until);
  }

  /** Deletes every record whose period is over. Returns how many. */
  @Transactional
  public int purgeDue() {
    return mapper.deleteDue(clock.instant());
  }
}
