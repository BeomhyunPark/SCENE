package app.scene.event.application;

import app.scene.event.application.mapper.ApplicationQueryMapper;
import app.scene.event.application.param.RevisionValuesQuery;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * What each revision changed, as the text an operator reads: the question's label of that time and
 * its answer before and after (DEC-078 §4: values are read from the two revisions, not stored with
 * the change). For the event history line "신청 수정" (DEC-094 Follow-up, #1279). A phone answer keeps
 * its label and no values, so the history never shows a contact. The caller checks {@code
 * PARTICIPANT_READ} first.
 */
@Component
public class RevisionValues {

  private final ApplicationQueryMapper queries;
  private final JsonMapper json;

  public RevisionValues(ApplicationQueryMapper queries, JsonMapper json) {
    this.queries = queries;
    this.json = json;
  }

  /** {@code from}/{@code to} are null when withheld, and "" when that side has no answer. */
  public record Change(String label, String from, String to) {}

  /** By revision (application id), changes in the stored order. Unknown ids are left out. */
  public Map<UUID, List<Change>> read(UUID spaceId, UUID eventId, Collection<UUID> applicationIds) {
    Map<UUID, List<Change>> out = new LinkedHashMap<>();
    if (applicationIds.isEmpty()) {
      return out;
    }
    RevisionValuesQuery query =
        RevisionValuesQuery.of(spaceId, eventId, new ArrayList<>(applicationIds));
    for (RevisionValueRow row : queries.findRevisionValues(query)) {
      JsonNode config = row.config() == null ? null : json.readTree(row.config());
      boolean contact = ApplicationTableService.isPhone(row.systemKey(), row.answerType(), config);
      Change change =
          contact
              ? new Change(row.label(), null, null)
              : new Change(
                  row.label(),
                  text(row.answerType(), config, row.beforeValue()),
                  text(row.answerType(), config, row.afterValue()));
      out.computeIfAbsent(row.applicationId(), id -> new ArrayList<>()).add(change);
    }
    return out;
  }

  private String text(String answerType, JsonNode config, String value) {
    return value == null ? "" : AnswerText.format(answerType, config, json.readTree(value));
  }
}
