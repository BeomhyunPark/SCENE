package app.scene.event.retrospective.draft;

import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventWords;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.overview.EventOverview;
import app.scene.event.overview.EventOverviewService;
import app.scene.event.retrospective.draft.mapper.RetroDraftQueryMapper;
import app.scene.event.team.TeamScope;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The material the retrospective draft sends (DEC-101 §2–4): one block of fixed sentences built
 * from counts. Schedule changes are told by day, start time, kind and changed fields, never by
 * title, place or description. Late tasks are named (DEC-163). Notice and task titles go with phone
 * numbers and emails masked. Nothing here reads a person's name, phone, answer, memo, or the
 * current retrospective text.
 */
@Component
public class DraftMaterials {

  static final int REPUBLICATIONS_MAX = 20;
  static final int NOTICES_MAX = 30;
  static final int NOTICE_TITLE_MAX = 60;
  static final int LATE_TASKS_MAX = 10;

  static final Map<String, String> EVENT_TYPES =
      Map.of(
          "RETREAT", "수련회",
          "VISION_TRIP", "비전트립",
          "OUTREACH", "아웃리치",
          "SHORT_TERM_MISSION", "단기선교",
          "BIBLE_SCHOOL", "성경학교",
          "CAMP", "캠프",
          "WORKSHOP", "워크숍",
          "OTHER", "기타");
  static final Map<String, String> CATEGORIES =
      Map.of(
          "MEAL", "식사",
          "PROGRAM", "프로그램",
          "FREE", "자유 시간",
          "MOVE", "이동",
          "OTHER", "기타");
  private static final Map<String, String> FIELDS = new LinkedHashMap<>();

  static {
    FIELDS.put("day", "날짜");
    FIELDS.put("startTime", "시작 시각");
    FIELDS.put("endTime", "끝 시각");
    FIELDS.put("title", "이름");
    FIELDS.put("place", "장소");
    FIELDS.put("description", "설명");
    FIELDS.put("category", "종류");
    FIELDS.put("audience", "대상");
    FIELDS.put("sortOrder", "순서");
  }

  private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");
  private static final DateTimeFormatter DATE_TIME = DateTimeFormatter.ofPattern("M월 d일 HH:mm");

  private final RetroDraftQueryMapper queries;
  private final EventRepository events;
  private final EventOverviewService overviews;
  private final JsonMapper json;
  private final Clock clock;
  private final TeamScope teams;

  public DraftMaterials(
      RetroDraftQueryMapper queries,
      EventRepository events,
      EventOverviewService overviews,
      JsonMapper json,
      Clock clock,
      TeamScope teams) {
    this.queries = queries;
    this.events = events;
    this.overviews = overviews;
    this.json = json;
    this.clock = clock;
    this.teams = teams;
  }

  /** The event's facts, read in one snapshot. {@code zone} is the event's (DEC-131). */
  public record Facts(
      String eventName,
      String eventType,
      LocalDate startDate,
      LocalDate endDate,
      DraftCounts counts,
      boolean peopleCleared,
      List<DraftPublicationRow> publications,
      List<DraftNoticeRow> notices,
      ZoneId zone,
      EventDays days,
      EventWords words,
      EventOverview overview,
      List<String> lateTasks) {

    public Facts(
        String eventName,
        String eventType,
        LocalDate startDate,
        LocalDate endDate,
        DraftCounts counts,
        boolean peopleCleared,
        List<DraftPublicationRow> publications,
        List<DraftNoticeRow> notices,
        ZoneId zone) {
      this(
          eventName,
          eventType,
          startDate,
          endDate,
          counts,
          peopleCleared,
          publications,
          notices,
          zone,
          EventDays.range(startDate, endDate),
          EventWords.DEFAULT,
          EventOverview.EMPTY,
          List.of());
    }
  }

  @Transactional(readOnly = true)
  public String read(UUID spaceId, UUID eventId, UUID actorId) {
    EventProfile profile = events.findProfile(eventId).orElseThrow();
    ZoneId zone = profile.zone();
    LocalDate today = LocalDate.now(clock.withZone(zone));
    // 팀 (#1273): a team STAFF does not see the other tasks, so no title goes for them.
    List<String> lateTasks =
        teams.memberTeam(spaceId, eventId, actorId) == null
            ? queries.lateTasks(spaceId, eventId, today, zone.getId(), LATE_TASKS_MAX)
            : List.of();
    Facts facts =
        new Facts(
            profile.name(),
            profile.eventType(),
            profile.startDate(),
            profile.endDate(),
            queries.counts(spaceId, eventId, today, zone.getId()),
            queries.privacyCleaned(spaceId, eventId),
            queries.publications(spaceId, eventId),
            queries.notices(spaceId, eventId, NOTICES_MAX),
            zone,
            profile.days(),
            events.findWords(spaceId, eventId),
            overviews.stored(spaceId, eventId),
            lateTasks);
    return render(facts, json);
  }

  /** The text that goes out. Pure, so tests can read it without a database. */
  static String render(Facts f, JsonMapper json) {
    ContactMask mask = new ContactMask();
    DraftCounts c = f.counts();
    StringBuilder out = new StringBuilder();
    out.append("행사 이름: ").append(oneLine(mask.mask(nullToEmpty(f.eventName())))).append('\n');
    String type = f.eventType() == null ? null : EVENT_TYPES.get(f.eventType());
    out.append("종류: ").append(type == null ? "정하지 않음" : type).append('\n');
    if (f.overview().purpose() != null) {
      out.append("목적: ").append(oneLine(mask.mask(f.overview().purpose()))).append('\n');
    }
    if (f.overview().audience() != null) {
      out.append("대상: ").append(oneLine(mask.mask(f.overview().audience()))).append('\n');
    }
    if (f.startDate() != null && f.endDate() != null) {
      out.append("기간: ")
          .append(f.startDate())
          .append(" ~ ")
          .append(f.endDate())
          .append(" (")
          .append(f.days().count())
          .append("일");
      if (f.days().apart()) {
        // #1324: days apart, so the model does not read every day between as an event day.
        out.append(": ");
        out.append(String.join(", ", f.days().all().stream().map(LocalDate::toString).toList()));
      }
      out.append(")\n");
    } else {
      out.append("기간: 정하지 않음\n");
    }

    if (f.peopleCleared()) {
      // Applications, check-ins and group members are deleted; zeroes would read as facts.
      out.append("인원: 개인정보 삭제 후라 인원 수 없음\n");
      String group = f.words().group().word;
      out.append(group)
          .append(" 편성: ")
          .append(c.groups() == 0 ? "없음" : group + " " + c.groups() + "개")
          .append('\n');
    } else {
      people(out, c, f.words().group());
    }

    schedule(out, f, json);

    if (c.noticesPublished() == 0) {
      out.append("공지: 발행 없음\n");
    } else {
      out.append("공지: 발행 ").append(c.noticesPublished()).append("개\n");
      for (DraftNoticeRow notice : f.notices()) {
        out.append("- ")
            .append(when(notice.firstPublishedAt(), f))
            .append(" \"")
            .append(cut(oneLine(mask.mask(nullToEmpty(notice.title()))), NOTICE_TITLE_MAX))
            .append("\"\n");
      }
      int more = c.noticesPublished() - f.notices().size();
      if (more > 0) {
        out.append("- 외 ").append(more).append("개\n");
      }
    }

    if (c.tasksTotal() == 0) {
      out.append("할 일: 없음\n");
    } else {
      out.append("할 일: ")
          .append(c.tasksTotal())
          .append("개 중 완료 ")
          .append(c.tasksDone())
          .append("개, 진행 중 ")
          .append(c.tasksDoing())
          .append("개, 할 일 ")
          .append(c.tasksTodo())
          .append("개, 취소 ")
          .append(c.tasksCancelled())
          .append("개");
      if (c.tasksWithDue() > 0) {
        out.append(". 마감일이 있는 ")
            .append(c.tasksWithDue())
            .append("개 중 마감을 넘긴 것 ")
            .append(c.tasksLate())
            .append("개");
      }
      out.append('\n');
      for (String title : f.lateTasks()) {
        out.append("- 마감을 넘긴 일: ")
            .append(cut(oneLine(mask.mask(title)), NOTICE_TITLE_MAX))
            .append('\n');
      }
    }
    return out.toString().strip();
  }

  private static void people(StringBuilder out, DraftCounts c, EventWords.Group group) {
    out.append("신청: ").append(c.submitted()).append("명");
    if (c.withdrawn() > 0) {
      out.append(" (신청 취소 ").append(c.withdrawn()).append("명)");
    }
    out.append('\n');
    if (c.checkedIn() == 0) {
      // No check-in was recorded: "0명 (0%)" would read as nobody came.
      out.append("도착 체크인: 기록 없음\n");
      groups(out, c, group);
      return;
    }
    out.append("도착 체크인: ").append(c.checkedIn()).append("명");
    if (c.submitted() > 0) {
      out.append(" (신청한 사람의 ")
          .append(Math.round(c.checkedIn() * 100.0 / c.submitted()))
          .append("%)");
    }
    out.append('\n');
    groups(out, c, group);
  }

  private static void groups(StringBuilder out, DraftCounts c, EventWords.Group group) {
    if (c.groups() == 0) {
      out.append(group.word).append(" 편성: 없음\n");
    } else {
      out.append(group.word)
          .append(" 편성: ")
          .append(group.word)
          .append(" ")
          .append(c.groups())
          .append("개, 배정 ")
          .append(c.assigned())
          .append("명, ")
          .append(group.leader)
          .append(" ")
          .append(c.leaders())
          .append("명, 참가자에게 공개 ")
          .append(c.groupPublications())
          .append("번\n");
    }
  }

  private static void schedule(StringBuilder out, Facts f, JsonMapper json) {
    List<DraftPublicationRow> rows = f.publications();
    if (rows.isEmpty()) {
      out.append("일정: 공개 없음\n");
      return;
    }
    out.append("일정: 처음 공개 ").append(when(rows.getFirst().publishedAt(), f));
    if (rows.size() == 1) {
      out.append(", 그 뒤 다시 공개 없음\n");
      return;
    }
    out.append(", 그 뒤 다시 공개 ").append(rows.size() - 1).append("번\n");
    Map<String, String> items = new HashMap<>();
    List<String> lines = new ArrayList<>();
    for (int i = 0; i < rows.size(); i++) {
      DraftPublicationRow row = rows.get(i);
      JsonNode snapshot = json.readTree(row.snapshot());
      for (JsonNode item : snapshot.path("items")) {
        items.put(item.path("itemId").asString(""), itemLabel(item, f.words()));
      }
      if (i == 0) {
        continue;
      }
      JsonNode changes = json.readTree(row.changes());
      StringBuilder line = new StringBuilder("- ").append(when(row.publishedAt(), f)).append(": ");
      List<String> parts = new ArrayList<>();
      part(parts, "변경", changes.path("changed"), items, true);
      part(parts, "추가", changes.path("added"), items, false);
      part(parts, "취소", changes.path("removed"), items, false);
      line.append(parts.isEmpty() ? "바뀐 항목 없음" : String.join(" / ", parts));
      lines.add(line.toString());
    }
    int skipped = Math.max(0, lines.size() - REPUBLICATIONS_MAX);
    if (skipped > 0) {
      out.append("- (앞의 ").append(skipped).append("번은 줄임)\n");
    }
    for (String line : lines.subList(skipped, lines.size())) {
      out.append(line).append('\n');
    }
  }

  private static void part(
      List<String> parts, String kind, JsonNode refs, Map<String, String> items, boolean fields) {
    if (!refs.isArray() || refs.isEmpty()) {
      return;
    }
    List<String> each = new ArrayList<>();
    for (JsonNode ref : refs) {
      String label = items.getOrDefault(ref.path("itemId").asString(""), "항목");
      if (fields) {
        List<String> names = new ArrayList<>();
        for (JsonNode field : ref.path("fields")) {
          String name = FIELDS.get(field.asString(""));
          if (name != null) {
            names.add(name);
          }
        }
        if (!names.isEmpty()) {
          label = label + "의 " + String.join("·", names);
        }
      }
      each.add(label);
    }
    parts.add(kind + " " + refs.size() + "건(" + String.join(", ", each) + ")");
  }

  /** "2일차 18:00 식사". No title, place or description. */
  private static String itemLabel(JsonNode item, EventWords words) {
    String start = item.path("startTime").asString("");
    if (start.length() > 5) {
      start = start.substring(0, 5);
    }
    String code = item.path("category").asString("");
    String category =
        switch (code) {
          case "WORSHIP" -> words.meeting().word;
          case "GROUP" -> words.group().word + " 모임";
          default -> CATEGORIES.getOrDefault(code, "기타");
        };
    return item.path("day").asInt() + "일차 " + start + " " + category;
  }

  /** When, told against the event period: "2일차 21:10", "행사 3일 전 09:00". */
  static String when(Instant at, Facts f) {
    if (at == null) {
      return "";
    }
    LocalDateTime local = LocalDateTime.ofInstant(at, f.zone());
    LocalDate date = local.toLocalDate();
    String time = local.format(TIME);
    if (f.startDate() == null || f.endDate() == null) {
      return local.format(DATE_TIME);
    }
    if (date.isBefore(f.startDate())) {
      return "행사 " + ChronoUnit.DAYS.between(date, f.startDate()) + "일 전 " + time;
    }
    if (date.isAfter(f.endDate())) {
      return "행사 끝나고 " + ChronoUnit.DAYS.between(f.endDate(), date) + "일 뒤 " + time;
    }
    int day = f.days().dayOf(date);
    return day > 0 ? day + "일차 " + time : local.format(DATE_TIME);
  }

  private static String oneLine(String text) {
    return text.replaceAll("\\s+", " ").strip();
  }

  private static String cut(String text, int max) {
    if (text.codePointCount(0, text.length()) <= max) {
      return text;
    }
    return text.substring(0, text.offsetByCodePoints(0, max)) + "…";
  }

  private static String nullToEmpty(String text) {
    return text == null ? "" : text;
  }
}
