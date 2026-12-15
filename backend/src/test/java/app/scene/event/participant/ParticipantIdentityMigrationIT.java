package app.scene.event.participant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.support.PostgresTestcontainer;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.text.Normalizer;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.Test;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * V65 (DEC-130): existing participants get the name key the code computes, and the phone and Kakao
 * rules widen to phone + name and Kakao + name. Found by description, like the other migration
 * tests.
 */
class ParticipantIdentityMigrationIT {

  private static final String DESCRIPTION = "participant identity by name";

  @Test
  void existingRowsGetTheCodesNameKeyAndTheRulesWiden() throws Exception {
    try (PostgreSQLContainer db = new PostgreSQLContainer(PostgresTestcontainer.POSTGRES_IMAGE)) {
      db.start();
      flyway(db, versionBefore(flyway(db, null))).migrate();

      UUID spaceId = UUID.randomUUID();
      UUID eventId = UUID.randomUUID();
      // Names as stored before: spacing, Latin case, and a Korean name in decomposed form (NFD).
      List<String> names =
          List.of(
              " 김 하늘 ",
              "ABC Kim",
              Normalizer.normalize("박다솜", Normalizer.Form.NFD),
              "이\t바다",
              "Élise");
      try (Connection c = connect(db)) {
        exec(c, "INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
        exec(
            c,
            "INSERT INTO events (id, space_id, name, lifecycle_status) VALUES (?, ?, '행사', 'ACTIVE')",
            eventId,
            spaceId);
        int i = 0;
        for (String name : names) {
          i++;
          insert(c, spaceId, eventId, name, "phone-" + i, i == 1 ? "kakao-1" : null);
        }
      }

      flyway(db, null).migrate();

      try (Connection c = connect(db)) {
        for (String name : names) {
          assertThat(one(c, "SELECT name_key FROM participants WHERE name = ?", name))
              .as(name)
              .isEqualTo(ParticipantSecrets.nameKey(name));
        }
        // Same phone, another name: a second person. Same phone and name: refused.
        insert(c, spaceId, eventId, "김바다", "phone-1", "kakao-1");
        assertThatThrownBy(() -> insert(c, spaceId, eventId, "김하늘", "phone-1", null))
            .isInstanceOf(SQLException.class)
            .hasMessageContaining("participants_phone_name_key");
        // Same Kakao and name on another phone: refused by the Kakao rule.
        assertThatThrownBy(() -> insert(c, spaceId, eventId, "김하늘", "phone-9", "kakao-1"))
            .isInstanceOf(SQLException.class)
            .hasMessageContaining("participants_kakao_user_name");
        assertThat(one(c, "SELECT count(*)::text FROM participants WHERE phone_key = ?", "phone-1"))
            .isEqualTo("2");
      }
    }
  }

  private static void insert(
      Connection c, UUID spaceId, UUID eventId, String name, String phoneKey, String kakao)
      throws Exception {
    exec(
        c,
        "INSERT INTO participants (id, space_id, event_id, name, name_key, phone, phone_hash,"
            + " phone_last4, phone_key, kakao_user_id, created_at, updated_at)"
            + " VALUES (?, ?, ?, ?, ?, '010', 'h', '0000', ?, ?, now(), now())",
        UUID.randomUUID(),
        spaceId,
        eventId,
        name,
        hasNameKey(c) ? ParticipantSecrets.nameKey(name) : null,
        phoneKey,
        kakao);
  }

  /** Before V65 the column does not exist; the insert leaves it out then. */
  private static boolean hasNameKey(Connection c) throws Exception {
    return one(
            c,
            "SELECT count(*)::text FROM information_schema.columns"
                + " WHERE table_name = 'participants' AND column_name = ?",
            "name_key")
        .equals("1");
  }

  private static void exec(Connection c, String sql, Object... args) throws Exception {
    String statement = sql;
    Object[] values = args;
    if (sql.contains("name_key") && !hasNameKey(c)) {
      statement =
          sql.replace(" name_key,", "").replace("?, ?, ?, ?, ?, '010'", "?, ?, ?, ?, '010'");
      values = new Object[args.length - 1];
      System.arraycopy(args, 0, values, 0, 4);
      System.arraycopy(args, 5, values, 4, args.length - 5);
    }
    try (PreparedStatement s = c.prepareStatement(statement)) {
      for (int i = 0; i < values.length; i++) {
        s.setObject(i + 1, values[i]);
      }
      s.executeUpdate();
    }
  }

  private static String one(Connection c, String sql, String arg) throws Exception {
    try (PreparedStatement s = c.prepareStatement(sql)) {
      s.setString(1, arg);
      try (ResultSet r = s.executeQuery()) {
        return r.next() ? r.getString(1) : null;
      }
    }
  }

  private static MigrationVersion versionBefore(Flyway flyway) {
    MigrationVersion previous = null;
    for (MigrationInfo info : flyway.info().all()) {
      if (DESCRIPTION.equals(info.getDescription())) {
        assertThat(previous).isNotNull();
        return previous;
      }
      if (info.getVersion() != null) {
        previous = info.getVersion();
      }
    }
    throw new AssertionError("migration not found: " + DESCRIPTION);
  }

  private static Flyway flyway(PostgreSQLContainer db, MigrationVersion target) {
    var config =
        Flyway.configure()
            .dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
            .locations("classpath:db/migration");
    if (target != null) {
      config.target(target);
    }
    return config.load();
  }

  private static Connection connect(PostgreSQLContainer db) throws Exception {
    return DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
  }
}
