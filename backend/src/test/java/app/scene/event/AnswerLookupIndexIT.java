package app.scene.event;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.common.mybatis.PageParam;
import app.scene.event.application.param.AnswerListQuery;
import app.scene.event.application.param.ApplicationListQuery;
import app.scene.event.checkin.param.CheckInParam;
import app.scene.event.group.param.GroupParam;
import app.scene.event.ride.param.RideParam;
import app.scene.event.room.param.RoomParam;
import app.scene.event.task.param.TaskKey;
import app.scene.support.PostgresTestcontainer;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import org.apache.ibatis.executor.parameter.ParameterHandler;
import org.apache.ibatis.mapping.BoundSql;
import org.apache.ibatis.mapping.MappedStatement;
import org.apache.ibatis.scripting.defaults.DefaultParameterHandler;
import org.apache.ibatis.session.SqlSessionFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/**
 * #1165: the reads that run once per participant (group, room and ride boards, check-in roster,
 * applicant list and detail) and the checklist read find their rows through the lookup indexes, not
 * a scan of the whole table. The real mapper statements are planned with sequential and bitmap
 * scans turned off, so the plan shows which index the planner can use whatever the table size:
 * without a fitting index it still falls back to a scan, or to a full walk of the primary key with
 * no index condition, and the test fails.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class AnswerLookupIndexIT {

  private static final Pattern SCAN_NODE =
      Pattern.compile("(Seq Scan|Index Scan|Index Only Scan)(?: using (\\S+))? on (\\S+)");

  @Autowired SqlSessionFactory sessions;
  @Autowired DataSource dataSource;

  private final UUID spaceId = UUID.randomUUID();
  private final UUID eventId = UUID.randomUUID();

  @Test
  void groupBoardReadsAnswersByIndex() throws Exception {
    assertAnswersByIndex(
        "app.scene.event.group.mapper.GroupMapper.findBoardParticipants",
        GroupParam.of(spaceId, eventId));
  }

  @Test
  void roomBoardReadsAnswersByIndex() throws Exception {
    assertAnswersByIndex(
        "app.scene.event.room.mapper.RoomMapper.findPeople", RoomParam.of(spaceId, eventId));
  }

  @Test
  void rideBoardReadsAnswersByIndex() throws Exception {
    assertAnswersByIndex(
        "app.scene.event.ride.mapper.RideMapper.findPeople", RideParam.of(spaceId, eventId));
  }

  @Test
  void checkInRosterReadsAnswersByIndex() throws Exception {
    assertAnswersByIndex(
        "app.scene.event.checkin.mapper.CheckInMapper.findRoster",
        CheckInParam.of(spaceId, eventId)
            .search(null, false, null)
            .page(PageParam.of(0, 50, "p.name ASC, p.id ASC")));
  }

  @Test
  void applicantListReadsNamesByIndex() throws Exception {
    assertAnswersByIndex(
        "app.scene.event.application.mapper.ApplicationQueryMapper.findPage",
        ApplicationListQuery.of(
            spaceId, eventId, PageParam.of(0, 50, "app.submitted_at ASC, app.id ASC")));
  }

  @Test
  void applicationDetailReadsAnswersByIndex() throws Exception {
    assertAnswersByIndex(
        "app.scene.event.application.mapper.ApplicationQueryMapper.findAnswers",
        AnswerListQuery.of(spaceId, eventId, UUID.randomUUID(), "f.position ASC, f.id ASC"));
  }

  @Test
  void taskChecklistReadsItemsByIndex() throws Exception {
    assertReadByIndex(
        "app.scene.event.task.mapper.TaskChecklistItemQueryMapper.findAll",
        TaskKey.of(spaceId, eventId, UUID.randomUUID()),
        "task_checklist_items",
        "task_checklist_items_task");
  }

  private void assertAnswersByIndex(String statement, Object param) throws Exception {
    assertReadByIndex(statement, param, "answers", "answers_application_field");
  }

  private void assertReadByIndex(String statement, Object param, String table, String index)
      throws Exception {
    assertThat(scans(statement, param))
        .filteredOn(s -> s.table().equals(table))
        .as(statement)
        .isNotEmpty()
        .allSatisfy(
            s -> {
              assertThat(s.index()).as(statement).isEqualTo(index);
              assertThat(s.indexCond()).as(statement + ": looked up, not walked").isTrue();
            });
  }

  private record Scan(String table, String index, boolean indexCond) {}

  /** Every scan in the plan of the statement, and whether an index condition narrows it. */
  private List<Scan> scans(String statement, Object param) throws Exception {
    MappedStatement ms = sessions.getConfiguration().getMappedStatement(statement);
    BoundSql sql = ms.getBoundSql(param);
    ParameterHandler parameters = new DefaultParameterHandler(ms, param, sql);
    List<String> plan = new ArrayList<>();
    try (Connection c = dataSource.getConnection()) {
      c.setAutoCommit(false);
      try (Statement s = c.createStatement()) {
        s.execute("SET LOCAL enable_seqscan = off");
        s.execute("SET LOCAL enable_bitmapscan = off");
      }
      try (PreparedStatement ps = c.prepareStatement("EXPLAIN " + sql.getSql())) {
        parameters.setParameters(ps);
        try (ResultSet rs = ps.executeQuery()) {
          while (rs.next()) {
            plan.add(rs.getString(1));
          }
        }
      } finally {
        c.rollback();
      }
    }
    List<Scan> scans = new ArrayList<>();
    for (int i = 0; i < plan.size(); i++) {
      Matcher m = SCAN_NODE.matcher(plan.get(i));
      if (m.find()) {
        boolean cond = i + 1 < plan.size() && plan.get(i + 1).strip().startsWith("Index Cond:");
        scans.add(new Scan(m.group(3), m.group(2), cond));
      }
    }
    return scans;
  }
}
