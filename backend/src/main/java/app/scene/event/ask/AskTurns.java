package app.scene.event.ask;

import app.scene.event.ask.AskViews.Answer;
import app.scene.event.ask.AskViews.Turn;
import app.scene.event.ask.mapper.AskTurnMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * The conversation of one operator on one event. It stays through closing the app and signing out;
 * 새 대화, deleting the event's personal data, leaving the event and deleting the account end it.
 */
@Component
class AskTurns {

  /** More than this many turns and the oldest go. */
  static final int KEEP = 100;

  static final String HIDDEN = "지금은 볼 수 있는 권한이 없어요.";

  private final AskTurnMapper turns;
  private final JsonMapper json;
  private final Clock clock;

  AskTurns(AskTurnMapper turns, JsonMapper json, Clock clock) {
    this.turns = turns;
    this.json = json;
    this.clock = clock;
  }

  /** All turns, oldest first. An answer made of what the asker may no longer read is replaced. */
  @Transactional(readOnly = true)
  public List<Turn> read(AskAccess access) {
    List<Turn> out = new ArrayList<>();
    for (AskTurnRow row : rows(access)) {
      boolean seen = sees(access, row);
      out.add(
          new Turn(
              row.id(),
              row.text(),
              seen ? json.readTree(row.answer()) : json.valueToTree(Answer.told(HIDDEN)),
              seen && row.outcome() != null ? json.readTree(row.outcome()) : null,
              row.createdAt()));
    }
    return out;
  }

  /** The newest {@code count} turns after {@code since} whose answer the asker still sees. */
  @Transactional(readOnly = true)
  public List<AskTurnRow> last(AskAccess access, int count, Instant since) {
    List<AskTurnRow> rows =
        rows(access).stream()
            .filter(row -> row.createdAt().isAfter(since) && sees(access, row))
            .toList();
    return rows.subList(Math.max(0, rows.size() - count), rows.size());
  }

  @Transactional
  public Turn save(
      AskAccess access,
      String text,
      Answer answer,
      String readAs,
      Collection<AskArea> used,
      Collection<UUID> participants) {
    UUID id = UUID.randomUUID();
    Instant at = clock.instant().truncatedTo(ChronoUnit.MICROS);
    turns.insert(
        id,
        access.spaceId(),
        access.eventId(),
        access.actorId(),
        text,
        json.writeValueAsString(answer),
        readAs,
        used.stream().map(Enum::name).collect(Collectors.joining(",")),
        access.team(),
        participants,
        at);
    turns.trim(access.spaceId(), access.eventId(), access.actorId(), KEEP);
    return new Turn(id, text, json.valueToTree(answer), null, at);
  }

  /** The people of the outcome join the turn's, so erasing one of them takes the turn. */
  @Transactional
  public boolean keep(
      AskAccess access, UUID turnId, String outcome, Collection<UUID> participants) {
    return turns.updateOutcome(
            turnId, access.spaceId(), access.eventId(), access.actorId(), outcome, participants)
        == 1;
  }

  @Transactional
  public void clear(AskAccess access) {
    turns.deleteAll(access.spaceId(), access.eventId(), access.actorId());
  }

  private List<AskTurnRow> rows(AskAccess access) {
    return turns.findAll(access.spaceId(), access.eventId(), access.actorId());
  }

  private static boolean sees(AskAccess access, AskTurnRow row) {
    if (row.readAreas().isEmpty()) {
      return true;
    }
    return Objects.equals(access.team(), row.teamId())
        && Arrays.stream(row.readAreas().split(","))
            .allMatch(
                name ->
                    Arrays.stream(AskArea.values())
                        .anyMatch(area -> area.name().equals(name) && access.sees(area)));
  }
}
