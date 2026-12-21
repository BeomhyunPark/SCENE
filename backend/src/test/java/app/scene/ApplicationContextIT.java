package app.scene;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.common.mybatis.UuidProbeMapper;
import app.scene.common.mybatis.UuidTypeHandler;
import app.scene.support.PostgresTestcontainer;
import java.time.Clock;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Objects;
import java.util.UUID;
import org.apache.ibatis.session.SqlSessionFactory;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;

/** Boots the full application against a Testcontainers PostgreSQL (postgres:17). */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class ApplicationContextIT {

  @Autowired Flyway flyway;
  @Autowired JdbcTemplate jdbcTemplate;
  @Autowired SqlSessionFactory sqlSessionFactory;
  @Autowired UuidProbeMapper uuidProbeMapper;
  @Autowired Clock clock;
  @Autowired Environment environment;

  @Test
  void connectsToPostgres17() {
    String version = jdbcTemplate.queryForObject("SHOW server_version", String.class);
    assertThat(version).startsWith("17.");
  }

  @Test
  void flywayAppliedBaselineMigration() {
    MigrationInfo current = flyway.info().current();
    assertThat(current).isNotNull();
    // Every migration file is applied and the newest one is current. Compared with the files, not a
    // fixed number, so PRs that each add a migration do not fail on each other.
    MigrationInfo[] all = flyway.info().all();
    assertThat(all)
        .isNotEmpty()
        .allSatisfy(info -> assertThat(info.getState().isApplied()).isTrue());
    assertThat(all).noneMatch(info -> info.getState().isFailed());
    assertThat(flyway.info().pending()).isEmpty();
    MigrationVersion newest =
        Arrays.stream(all)
            .map(MigrationInfo::getVersion)
            .filter(Objects::nonNull)
            .max(Comparator.naturalOrder())
            .orElseThrow();
    assertThat(current.getVersion()).isEqualTo(newest);

    Integer baseline =
        jdbcTemplate.queryForObject(
            "SELECT count(*) FROM flyway_schema_history WHERE version = '1' AND success",
            Integer.class);
    Integer sessions =
        jdbcTemplate.queryForObject(
            "SELECT count(*) FROM flyway_schema_history WHERE version = '2' AND success",
            Integer.class);
    Integer forms =
        jdbcTemplate.queryForObject(
            "SELECT count(*) FROM flyway_schema_history WHERE version = '3' AND success",
            Integer.class);
    Integer applications =
        jdbcTemplate.queryForObject(
            "SELECT count(*) FROM flyway_schema_history WHERE version = '4' AND success",
            Integer.class);
    Integer participants =
        jdbcTemplate.queryForObject(
            "SELECT count(*) FROM flyway_schema_history WHERE version = '5' AND success",
            Integer.class);
    Integer participantSessions =
        jdbcTemplate.queryForObject(
            "SELECT count(*) FROM flyway_schema_history WHERE version = '6' AND success",
            Integer.class);
    Integer eventPeriod =
        jdbcTemplate.queryForObject(
            "SELECT count(*) FROM flyway_schema_history WHERE version = '7' AND success",
            Integer.class);
    assertThat(baseline).isEqualTo(1);
    assertThat(sessions).isEqualTo(1);
    assertThat(forms).isEqualTo(1);
    assertThat(applications).isEqualTo(1);
    assertThat(participants).isEqualTo(1);
    assertThat(participantSessions).isEqualTo(1);
    assertThat(eventPeriod).isEqualTo(1);
  }

  @Test
  void myBatisIsConfigured() {
    var configuration = sqlSessionFactory.getConfiguration();
    assertThat(configuration.isMapUnderscoreToCamelCase()).isTrue();
    assertThat(configuration.getTypeHandlerRegistry().getTypeHandler(UUID.class))
        .isInstanceOf(UuidTypeHandler.class);
  }

  @Test
  void uuidRoundTripsThroughMyBatis() {
    UUID id = UUID.randomUUID();
    assertThat(uuidProbeMapper.echo(id)).isEqualTo(id);
    assertThat(uuidProbeMapper.boundType(id)).isEqualTo("uuid");
  }

  @Test
  void clockIsUtc() {
    assertThat(clock.getZone()).isEqualTo(ZoneOffset.UTC);
  }

  @Test
  void testsDoNotActivateDeployProfiles() {
    assertThat(environment.getActiveProfiles()).doesNotContain("local", "dev", "stg", "prod");
  }
}
