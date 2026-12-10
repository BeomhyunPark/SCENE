package app.scene.event.survey;

import app.scene.event.form.AnswerType;
import app.scene.event.form.FieldDefinition;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Results and CSV rows from stored responses (DEC-116 §5). Reads the stored answer shapes of the
 * registration form: {@code text}, {@code optionId}/{@code optionIds} with {@code other}, {@code
 * date}/{@code dateTime}, {@code start}/{@code end}, {@code number}, {@code value}.
 */
final class SurveyTally {

  private SurveyTally() {}

  static SurveyResults results(
      JsonMapper json,
      List<FieldDefinition> questions,
      List<SurveyResponseRow> responses,
      long participants) {
    List<Map<UUID, JsonNode>> answers = answers(json, responses);
    List<SurveyResults.QuestionResult> out = new ArrayList<>();
    for (FieldDefinition question : questions) {
      AnswerType type = question.answerType();
      Map<String, Integer> counts = new LinkedHashMap<>();
      for (FieldDefinition.Option option : question.options()) {
        counts.put(option.optionId(), 0);
      }
      int answered = 0;
      int yes = 0;
      int no = 0;
      List<String> texts = new ArrayList<>();
      for (Map<UUID, JsonNode> response : answers) {
        JsonNode value = response.get(question.fieldId());
        if (value == null) {
          continue;
        }
        answered++;
        if (type == AnswerType.YES_NO) {
          if (value.path("value").booleanValue()) {
            yes++;
          } else {
            no++;
          }
        } else if (type.hasOptions()) {
          for (String optionId : chosen(value)) {
            counts.computeIfPresent(optionId, (key, count) -> count + 1);
          }
          if (value.path("other").isString()) {
            texts.add(value.get("other").asString());
          }
        } else {
          texts.add(plain(value));
        }
      }
      List<SurveyResults.OptionCount> options = null;
      if (type.hasOptions()) {
        options = new ArrayList<>();
        for (FieldDefinition.Option option : question.options()) {
          options.add(
              new SurveyResults.OptionCount(
                  option.optionId(), option.label(), counts.get(option.optionId())));
        }
      }
      boolean yesNo = type == AnswerType.YES_NO;
      out.add(
          new SurveyResults.QuestionResult(
              question.fieldId(),
              question.label(),
              type.name(),
              answered,
              options,
              yesNo ? yes : null,
              yesNo ? no : null,
              texts));
    }
    return new SurveyResults(responses.size(), participants, out);
  }

  static List<List<String>> csvRows(
      JsonMapper json, List<FieldDefinition> questions, List<SurveyResponseRow> responses) {
    List<List<String>> rows = new ArrayList<>();
    List<String> header = new ArrayList<>();
    for (FieldDefinition question : questions) {
      header.add(question.label());
    }
    rows.add(header);
    for (Map<UUID, JsonNode> response : answers(json, responses)) {
      List<String> row = new ArrayList<>();
      for (FieldDefinition question : questions) {
        JsonNode value = response.get(question.fieldId());
        row.add(value == null ? "" : cell(question, value));
      }
      rows.add(row);
    }
    return rows;
  }

  private static String cell(FieldDefinition question, JsonNode value) {
    AnswerType type = question.answerType();
    if (type == AnswerType.YES_NO) {
      boolean chosen = value.path("value").booleanValue();
      JsonNode label = question.config().get(chosen ? "yesLabel" : "noLabel");
      if (label != null && label.isString()) {
        return label.asString();
      }
      return chosen ? "예" : "아니요";
    }
    if (type.hasOptions()) {
      List<String> labels = new ArrayList<>();
      for (String optionId : chosen(value)) {
        FieldDefinition.Option option = question.option(optionId);
        labels.add(option == null ? optionId : option.label());
      }
      if (value.path("other").isString()) {
        labels.add(value.get("other").asString());
      }
      return String.join(", ", labels);
    }
    return plain(value);
  }

  private static List<String> chosen(JsonNode value) {
    List<String> out = new ArrayList<>();
    if (value.path("optionId").isString()) {
      out.add(value.get("optionId").asString());
    }
    JsonNode ids = value.get("optionIds");
    if (ids != null && ids.isArray()) {
      ids.forEach(id -> out.add(id.asString()));
    }
    return out;
  }

  private static String plain(JsonNode value) {
    if (value.has("text")) {
      return value.get("text").asString();
    }
    if (value.has("number")) {
      return Long.toString(value.get("number").longValue());
    }
    if (value.has("date")) {
      return value.get("date").asString();
    }
    if (value.has("dateTime")) {
      return value.get("dateTime").asString();
    }
    if (value.has("start")) {
      return value.get("start").asString() + " ~ " + value.path("end").asString();
    }
    return "";
  }

  private static List<Map<UUID, JsonNode>> answers(
      JsonMapper json, List<SurveyResponseRow> responses) {
    List<Map<UUID, JsonNode>> out = new ArrayList<>();
    for (SurveyResponseRow response : responses) {
      Map<UUID, JsonNode> byField = new HashMap<>();
      for (JsonNode answer : json.readTree(response.answers())) {
        byField.put(UUID.fromString(answer.get("fieldId").asString()), answer.get("value"));
      }
      out.add(byField);
    }
    return out;
  }
}
