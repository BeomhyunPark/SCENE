package app.scene.event.task;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.support.PostgresTestcontainer;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.Test;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The migration that moves {@code tasks.assignee_user_id} into {@code task_assignees} (#834). A
 * fresh database is migrated up to the version before it, old rows go in, then the rest runs. The
 * migration is found by its description, so renumbering it before merge needs no change.
 */
class TaskAssigneesMigrationIT {

  private static final String DESCRIPTION = "task assignees";

  @Test
  void theOldAssigneeBecomesThePrimaryAndTheColumnIsGone() throws Exception {
    try (PostgreSQLContainer db = new PostgreSQLContainer(PostgresTestcontainer.POSTGRES_IMAGE)) {
      db.start();
      flyway(db, versionBefore(flyway(db, null))).migrate();

      UUID spaceId = UUID.randomUUID();
      UUID eventId = UUID.randomUUID();
      UUID ownerId = UUID.randomUUID();
      UUID assigned = UUID.randomUUID();
      UUID unassigned = UUID.randomUUID();
      try (Connection c = connect(db)) {
        exec(c, "INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
        exec(c, "INSERT INTO users (id, display_name) VALUES (?, 'Owner')", ownerId);
        exec(
            c,
            "INSERT INTO events (id, space_id, name, lifecycle_status) VALUES (?, ?, '행사', 'ACTIVE')",
            eventId,
            spaceId);
        exec(
            c,
            "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'OWNER')",
            spaceId,
            eventId,
            ownerId);
        exec(
            c,
            "INSERT INTO tasks (id, space_id, event_id, title, status, version, assignee_user_id)"
                + " VALUES (?, ?, ?, '담당 있음', 'DOING', 3, ?)",
            assigned,
            spaceId,
            eventId,
            ownerId);
        exec(
            c,
            "INSERT INTO tasks (id, space_id, event_id, title, status) VALUES (?, ?, ?, '없음', 'TODO')",
            unassigned,
            spaceId,
            eventId);
      }

      flyway(db, null).migrate();

      try (Connection c = connect(db)) {
        assertThat(rows(c, "SELECT task_id, user_id, is_primary FROM task_assignees"))
            .containsExactly(assigned + " " + ownerId + " t");
        assertThat(rows(c, "SELECT id || ' ' || version FROM tasks WHERE id = '" + assigned + "'"))
            .as("version is not bumped by the move")
            .containsExactly(assigned + " 3");
        assertThat(
                rows(
                    c,
                    "SELECT column_name FROM information_schema.columns"
                        + " WHERE table_name = 'tasks' AND column_name = 'assignee_user_id'"))
            .isEmpty();
      }
    }
  }

  private static List<String> rows(Connection c, String sql) throws Exception {
    List<String> out = new ArrayList<>();
    try (PreparedStatement s = c.prepareStatement(sql);
        ResultSet r = s.executeQuery()) {
      int columns = r.getMetaData().getColumnCount();
      while (r.next()) {
        StringBuilder row = new StringBuilder();
        for (int i = 1; i <= columns; i++) {
          row.append(i == 1 ? "" : " ").append(r.getString(i));
        }
        out.add(row.toString());
      }
    }
    return out;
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

  private static void exec(Connection c, String sql, Object... args) throws Exception {
    try (PreparedStatement s = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) {
        s.setObject(i + 1, args[i]);
      }
      s.executeUpdate();
    }
  }
}
