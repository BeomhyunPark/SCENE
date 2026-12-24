package app.scene.event.schedule.paste;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventZone;
import app.scene.event.schedule.ScheduleViews;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;
import tools.jackson.databind.JsonNode;

/**
 * What the operator tapped before a draft (DEC-149 Follow-up): {@code answers: {startTime, endTime,
 * include, pace}}, each optional. For an event abroad the two times are flights as a ticket prints
 * them: leaving Korea on the first day in Korean time, and leaving the place on the last day in
 * local time. For any other event they are when people meet and when it ends.
 */
record DraftAnswers(LocalTime startTime, LocalTime endTime, List<String> include, Pace pace) {

  static final int INCLUDE_MAX = 20;
  static final int INCLUDE_LENGTH_MAX = 30;

  private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");

  enum Pace {
    RELAXED("여유 있게"),
    NORMAL("보통"),
    FULL("알차게");

    final String word;

    Pace(String word) {
      this.word = word;
    }
  }

  /** Anything of the wrong shape is {@code 400} on {@code answers}. */
  static DraftAnswers of(JsonNode body) {
    JsonNode answers = body == null ? null : body.get("answers");
    if (answers == null || answers.isNull()) {
      return new DraftAnswers(null, null, List.of(), null);
    }
    if (!answers.isObject()) {
      throw invalid();
    }
    return new DraftAnswers(
        time(answers.get("startTime")),
        time(answers.get("endTime")),
        include(answers.get("include")),
        pace(answers.get("pace")));
  }

  /** One line per answer for the model, empty when nothing was answered. */
  List<String> lines(EventProfile event, List<ScheduleViews.Day> days, UnaryOperator<String> mask) {
    List<String> lines = new ArrayList<>();
    boolean abroad = !event.zone().equals(EventZone.DEFAULT);
    ScheduleViews.Day first = days.getFirst();
    ScheduleViews.Day last = days.getLast();
    if (startTime != null) {
      lines.add(
          abroad
              ? "가는 비행기: %d일차에 한국에서 출발. 한국 시간 %s, 현지 시각 %s"
                  .formatted(
                      first.day(),
                      TIME.format(startTime),
                      elsewhere(first, startTime, EventZone.DEFAULT, event.zone()))
              : (event.checkInDaily() ? "날마다" : first.day() + "일차")
                  + " 모이는 시각: "
                  + TIME.format(startTime));
    }
    if (endTime != null) {
      lines.add(
          abroad
              ? "오는 비행기: %d일차에 현지에서 출발. 현지 시각 %s, 한국 시간 %s"
                  .formatted(
                      last.day(),
                      TIME.format(endTime),
                      elsewhere(last, endTime, event.zone(), EventZone.DEFAULT))
              : (event.checkInDaily() ? "날마다" : last.day() + "일차")
                  + " 마치는 시각: "
                  + TIME.format(endTime));
    }
    if (!include.isEmpty()) {
      lines.add("꼭 넣을 것: " + String.join(", ", include.stream().map(mask).toList()));
    }
    if (pace != null) {
      lines.add("하루 일정: " + pace.word);
    }
    return lines;
  }

  /** The same moment on the other clock: {@code 03:00}, or {@code 전날 22:30}. */
  private static String elsewhere(ScheduleViews.Day day, LocalTime time, ZoneId from, ZoneId to) {
    LocalDate date = LocalDate.parse(day.date());
    ZonedDateTime there = ZonedDateTime.of(date, time, from).withZoneSameInstant(to);
    int moved = there.toLocalDate().compareTo(date);
    return (moved < 0 ? "전날 " : moved > 0 ? "다음 날 " : "") + TIME.format(there);
  }

  private static LocalTime time(JsonNode value) {
    if (value == null || value.isNull()) {
      return null;
    }
    if (!value.isString()) {
      throw invalid();
    }
    try {
      return LocalTime.parse(value.asString(), TIME);
    } catch (DateTimeParseException e) {
      throw invalid();
    }
  }

  private static List<String> include(JsonNode value) {
    if (value == null || value.isNull()) {
      return List.of();
    }
    if (!value.isArray() || value.size() > INCLUDE_MAX) {
      throw invalid();
    }
    List<String> include = new ArrayList<>();
    for (JsonNode item : value) {
      if (!item.isString()) {
        throw invalid();
      }
      String text = item.asString().strip().replaceAll("\\s+", " ");
      if (text.length() > INCLUDE_LENGTH_MAX) {
        throw invalid();
      }
      if (!text.isEmpty()) {
        include.add(text);
      }
    }
    return List.copyOf(include);
  }

  private static Pace pace(JsonNode value) {
    if (value == null || value.isNull()) {
      return null;
    }
    if (value.isString()) {
      for (Pace pace : Pace.values()) {
        if (pace.name().equals(value.asString())) {
          return pace;
        }
      }
    }
    throw invalid();
  }

  private static SceneException invalid() {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "answers"));
  }
}
