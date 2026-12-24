package app.scene.common.retention;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.support.PostgresTestcontainer;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/** 분리 보관 (#1394): a kept record stays for its period, then goes. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class RetainedRecordsIT {

  @Autowired RetainedRecords records;
  @Autowired JdbcTemplate jdbc;
  @Autowired TransactionTemplate transactions;

  @Test
  void keepsForTheLawsPeriodThenDeletes() {
    jdbc.update("DELETE FROM retained_records");
    transactions.executeWithoutResult(
        status -> {
          records.keep(RetainedRecords.Kind.CONTRACT, "test", "{\"version\":\"2026-12-24\"}");
          records.keep(RetainedRecords.Kind.DISPUTE, "test", "{}");
        });
    Instant contract =
        jdbc.queryForObject(
            "SELECT delete_after FROM retained_records WHERE kind = 'CONTRACT'", Instant.class);
    Instant retained =
        jdbc.queryForObject(
            "SELECT retained_at FROM retained_records WHERE kind = 'CONTRACT'", Instant.class);
    assertThat(contract).isEqualTo(retained.atOffset(ZoneOffset.UTC).plusYears(5).toInstant());

    assertThat(records.purgeDue()).isZero();
    jdbc.update(
        "UPDATE retained_records SET retained_at = retained_at - interval '4 years',"
            + " delete_after = now() - interval '1 second' WHERE kind = 'DISPUTE'");
    assertThat(records.purgeDue()).isOne();
    assertThat(jdbc.queryForObject("SELECT count(*) FROM retained_records", Long.class)).isOne();
  }
}
