package app.scene.event.ask;

import app.scene.common.web.ItemPage;
import app.scene.event.aicontext.HiddenNames;
import app.scene.event.ask.AskFacet.Place;
import app.scene.event.ask.AskFacet.State;
import app.scene.event.ask.AskModel.Plan;
import app.scene.event.ask.AskViews.Answer;
import app.scene.event.ask.AskViews.Fact;
import app.scene.event.ask.AskViews.Row;
import app.scene.event.ask.AskViews.Table;
import app.scene.event.ask.AskViews.To;
import app.scene.event.expense.ExpenseViews;
import app.scene.event.fee.FeeViews;
import app.scene.event.notice.Notice;
import app.scene.event.oneline.WrittenNames;
import app.scene.event.question.QuestionViews;
import app.scene.event.schedule.ScheduleResponses.OperatorItem;
import app.scene.event.task.TaskAssignee;
import app.scene.event.task.TaskListItem;
import app.scene.event.team.TeamViews;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;

/** Finds everything that is not a participant: 할 일, 일정, 차량, 방, 조, 회비, 지출, 공지, 질문, 행사. */
final class AskThings {

  private static final int TASK_PAGE = 100;

  /** Enough for a year of preparation; the screen has the rest. */
  private static final int TASK_PAGES = 5;

  private static final int WEEK_DAYS = 7;
  private static final int LINE_MAX = 60;

  private final AskScene scene;
  private final HiddenNames names;

  AskThings(AskScene scene, HiddenNames names) {
    this.scene = scene;
    this.names = names;
  }

  AskFound answer(Plan plan) {
    return switch (plan.about() == null ? "" : plan.about()) {
      case "TASKS" -> tasks(plan);
      case "SCHEDULE" -> schedule(plan);
      case "RIDES" -> places(plan, AskArea.RIDES);
      case "ROOMS" -> places(plan, AskArea.ROOMS);
      case "GROUPS" -> places(plan, AskArea.GROUPS);
      case "FEES" -> fees();
      case "EXPENSES" -> expenses(plan);
      case "NOTICES" -> notices(plan);
      case "QUESTIONS" -> questions(plan);
      case "EVENT" -> event();
      default -> throw new AskTold(AskService.UNCLEAR);
    };
  }

  private static String value(Plan plan, String by) {
    return plan.filters().stream()
        .filter(filter -> by.equals(filter.by()) && filter.value() != null)
        .map(filter -> filter.value().strip())
        .filter(value -> !value.isEmpty())
        .findFirst()
        .orElse("");
  }

  // ---- 할 일 ----

  private AskFound tasks(Plan plan) {
    scene.require(AskArea.TASKS);
    AskAccess access = scene.access;
    String written = names.unmask(value(plan, "TEAM"));
    TeamViews.Board teams =
        access.team() == null
            ? scene.allowed(
                AskArea.TASKS, () -> scene.reads.teams().list(access.actorId(), access.eventId()))
            : null;
    TeamViews.Team team = null;
    if (teams != null && !written.isEmpty()) {
      List<TeamViews.Team> found = WrittenNames.match(written, teams.items(), TeamViews.Team::name);
      if (found.isEmpty() && !"준비팀".equals(written.replaceAll("\\s+", ""))) {
        throw AskPeople.missing(written);
      }
      team = found.isEmpty() ? null : found.getFirst();
    }
    List<TaskListItem> all = allTasks(team == null ? null : team.teamId());

    String state = value(plan, "STATE");
    String due = value(plan, "DUE");
    LocalDate today = access.today();
    Predicate<TaskListItem> wanted = task -> !"CANCELLED".equals(task.status());
    StringBuilder what = new StringBuilder();
    Set<UUID> picks = picked(plan, scene.taskIds);
    if (picks.isEmpty()) {
      boolean done = "DONE".equals(state);
      if (!"ALL".equals(state)) {
        wanted = wanted.and(task -> "DONE".equals(task.status()) == done);
      }
      wanted = wanted.and(byDue(due, today)).and(byWho(plan, what));
      if (team != null) {
        what.insert(0, team.name() + "에서 ");
      }
      what.append(
          switch (due) {
            case "LATE" -> "날짜가 지난 ";
            case "TODAY" -> "오늘까지인 ";
            case "WEEK" -> "일주일 안에 할 ";
            case "NONE" -> "날짜가 없는 ";
            default -> "ALL".equals(state) ? "" : done ? "끝난 " : "아직 안 끝난 ";
          });
    } else {
      wanted = wanted.and(task -> picks.contains(task.taskId()));
    }
    List<TaskListItem> found = all.stream().filter(wanted).sorted(byDate()).toList();
    int late = (int) found.stream().filter(task -> late(task, today)).count();
    String say;
    if (!picks.isEmpty()) {
      say = null;
    } else if (found.isEmpty()) {
      say = what + "할 일은 없어요.";
    } else {
      say = what + "할 일은 " + found.size() + "개예요.";
      if (late > 0 && late < found.size() && !"LATE".equals(due)) {
        say += "\n" + late + "개는 날짜가 지났어요.";
      }
    }
    if (team == null && picks.isEmpty() && teams != null && plan.filters().isEmpty()) {
      say += teams(teams);
    }
    List<Row> rows = new ArrayList<>();
    for (TaskListItem task : found) {
      rows.add(
          new Row(
              task.title(), taskMeta(task, today), late(task, today), id("TASK", task.taskId())));
    }
    if (rows.isEmpty() && say == null) {
      throw new AskTold(AskService.UNCLEAR);
    }
    return AskFound.of(Answer.rows(say, rows.isEmpty() ? null : rows, null));
  }

  private List<TaskListItem> allTasks(UUID team) {
    List<TaskListItem> out = new ArrayList<>();
    for (int page = 0; page < TASK_PAGES; page++) {
      int at = page;
      ItemPage<TaskListItem> read =
          scene.allowed(
              AskArea.TASKS,
              () ->
                  scene
                      .reads
                      .tasks()
                      .list(
                          scene.access.actorId(),
                          scene.access.eventId(),
                          at,
                          TASK_PAGE,
                          null,
                          team));
      out.addAll(read.items());
      if (read.items().size() < TASK_PAGE) {
        break;
      }
    }
    return out;
  }

  private static Predicate<TaskListItem> byDue(String due, LocalDate today) {
    return switch (due) {
      case "LATE" -> task -> task.dueDate() != null && task.dueDate().isBefore(today);
      case "TODAY" -> task -> task.dueDate() != null && !task.dueDate().isAfter(today);
      case "WEEK" ->
          task -> task.dueDate() != null && task.dueDate().isBefore(today.plusDays(WEEK_DAYS));
      case "NONE" -> task -> task.dueDate() == null;
      default -> task -> true;
    };
  }

  /** Adds "이수민 님이 맡은 " to the sentence. */
  private Predicate<TaskListItem> byWho(Plan plan, StringBuilder what) {
    String who = value(plan, "WHO");
    if (who.isEmpty()) {
      return task -> true;
    }
    if ("NONE".equals(who)) {
      what.append("맡은 사람이 없고 ");
      return task -> task.assignees() == null || task.assignees().isEmpty();
    }
    Set<UUID> people = new HashSet<>();
    if ("ME".equals(who)) {
      people.add(scene.access.actorId());
      what.append("내가 맡은 ");
    } else {
      HiddenNames.Named named = names.named(who);
      if (named == null || named.operators().isEmpty()) {
        String word = named == null ? names.unmask(who) : named.word();
        throw new AskTold(AskWords.quoted(word, "은") + " 운영진에서 찾지 못했어요.");
      }
      people.addAll(named.operators());
      what.append(named.word()).append(" 님이 맡은 ");
    }
    return task ->
        task.assignees() != null
            && task.assignees().stream().map(TaskAssignee::userId).anyMatch(people::contains);
  }

  private static boolean late(TaskListItem task, LocalDate today) {
    return !"DONE".equals(task.status())
        && task.dueDate() != null
        && task.dueDate().isBefore(today);
  }

  private static java.util.Comparator<TaskListItem> byDate() {
    return java.util.Comparator.comparing(
        TaskListItem::dueDate, java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder()));
  }

  private static String taskMeta(TaskListItem task, LocalDate today) {
    List<String> out = new ArrayList<>();
    if ("DONE".equals(task.status())) {
      out.add("끝남");
    } else {
      out.add(task.dueDate() == null ? "날짜 없음" : AskWords.near(task.dueDate(), today));
    }
    if (task.assignees() != null && !task.assignees().isEmpty()) {
      TaskAssignee first = task.assignees().getFirst();
      int more = task.assignees().size() - 1;
      out.add(first.displayName() + (more > 0 ? " 외 " + more + "명" : ""));
    }
    return String.join(" · ", out);
  }

  /** The 준비팀 sees of a team what its own screen shows: how many are done. */
  private static String teams(TeamViews.Board teams) {
    List<String> open =
        teams.items().stream()
            .filter(team -> team.done() < team.total())
            .map(team -> team.name() + " " + team.done() + "/" + team.total())
            .toList();
    return open.isEmpty() ? "" : "\n팀은 " + String.join(", ", open) + " 끝났어요.";
  }

  // ---- 일정 ----

  private AskFound schedule(Plan plan) {
    scene.require(AskArea.SCHEDULE);
    Set<UUID> picks = picked(plan, scene.scheduleIds);
    List<Integer> days =
        plan.filters().stream()
            .filter(filter -> "DAY".equals(filter.by()))
            .map(filter -> scene.day(filter.value() == null ? "" : filter.value().strip()))
            .filter(day -> day > 0)
            .distinct()
            .toList();
    List<OperatorItem> found =
        scene
            .allowed(
                AskArea.SCHEDULE,
                () -> scene.reads.schedule().board(scene.access.actorId(), scene.access.eventId()))
            .items()
            .stream()
            .filter(item -> !item.outOfPeriod())
            .filter(item -> picks.isEmpty() || picks.contains(item.itemId()))
            .filter(item -> !picks.isEmpty() || days.isEmpty() || days.contains(item.day()))
            .toList();
    boolean oneDay = picks.isEmpty() && days.size() == 1;
    String when = oneDay ? AskWords.date(scene.date(days.getFirst())) : "";
    if (found.isEmpty()) {
      return AskFound.of(Answer.told(oneDay ? when + "에는 일정이 없어요." : "아직 일정이 없어요."));
    }
    List<Row> rows = new ArrayList<>();
    for (OperatorItem item : found) {
      List<String> meta = new ArrayList<>();
      String time = item.startTime() == null ? "" : item.startTime();
      meta.add(oneDay ? time : (AskWords.day(LocalDate.parse(item.date())) + " " + time).strip());
      if (item.place() != null && !item.place().isBlank()) {
        meta.add(item.place());
      }
      meta.removeIf(String::isEmpty);
      rows.add(new Row(item.title(), String.join(" · ", meta), false, To.of("SCHEDULE")));
    }
    String say = null;
    if (oneDay) {
      say = when + " 일정이에요.";
    } else if (picks.isEmpty()) {
      say = "일정은 " + found.size() + "개예요.";
    }
    return AskFound.of(Answer.rows(say, rows, null));
  }

  // ---- 차량 · 방 · 조 ----

  private AskFound places(Plan plan, AskArea area) {
    AskFacets facets = new AskFacets(scene);
    List<AskFacet> all =
        switch (area) {
          case RIDES -> rides(facets);
          case ROOMS -> List.of(facets.get(AskFacets.ROOM));
          default -> List.of(facets.get(AskFacets.GROUP));
        };
    String word =
        switch (area) {
          case RIDES -> "차량";
          case ROOMS -> "방";
          default -> all.getFirst().word();
        };
    String unit = area == AskArea.RIDES ? "대" : area == AskArea.ROOMS ? "개" : "개";
    String screen = area.name();
    To to = scene.access.sees(area) ? To.of(screen) : null;
    boolean twoWays = all.size() > 1;

    String written = names.unmask(value(plan, "NAME"));
    String state = value(plan, "STATE");
    Map<Place, String> found = new LinkedHashMap<>();
    for (AskFacet facet : all) {
      List<Place> places =
          written.isEmpty()
              ? facet.places()
              : WrittenNames.match(written, facet.places(), Place::name);
      for (Place place : places) {
        if (matches(place, state)) {
          String way = twoWays ? (AskFacets.RIDE_OUT.equals(facet.key()) ? "갈 때 " : "올 때 ") : "";
          found.put(place, meta(facet, place, way));
        }
      }
    }
    if (found.isEmpty() && !written.isEmpty() && state.isEmpty()) {
      throw AskPeople.missing(written);
    }
    String what =
        switch (state) {
          case "FREE" -> "자리가 남은 ";
          case "OVER" -> "정원을 넘은 ";
          case "EMPTY" -> "아무도 없는 ";
          default -> "";
        };
    if (found.isEmpty()) {
      return AskFound.of(
          Answer.told(
              what.isEmpty()
                  ? "아직 만든 " + AskWords.subject(word) + " 없어요."
                  : what + AskWords.topic(word) + " 없어요."));
    }
    String say =
        written.isEmpty() ? what + AskWords.topic(word) + " " + found.size() + unit + "예요." : null;
    List<Row> rows = new ArrayList<>();
    found.forEach(
        (place, meta) -> rows.add(new Row(place.name(), meta, place.state() == State.OVER, to)));
    return AskFound.of(Answer.rows(say, rows, null));
  }

  private List<AskFacet> rides(AskFacets facets) {
    AskFacet out = facets.get(AskFacets.RIDE_OUT);
    if (!scene.access.sees(AskArea.RIDES)) {
      return List.of(out);
    }
    AskFacet back = facets.get(AskFacets.RIDE_BACK);
    return back.places().isEmpty() ? List.of(out) : List.of(out, back);
  }

  private static boolean matches(Place place, String state) {
    return switch (state) {
      case "FREE" ->
          place.state() == State.FREE || (place.state() == State.EMPTY && place.meta() != null);
      case "OVER" -> place.state() == State.OVER;
      case "EMPTY" -> place.state() == State.EMPTY;
      default -> true;
    };
  }

  private static String meta(AskFacet facet, Place place, String way) {
    String count = way + facet.count(place.id()) + "명";
    return place.meta() == null ? count : count + " · " + place.meta();
  }

  // ---- 돈 ----

  private AskFound fees() {
    scene.require(AskArea.FEES);
    FeeViews.Board board =
        scene.allowed(
            AskArea.FEES,
            () -> scene.reads.fees().board(scene.access.actorId(), scene.access.eventId()));
    long received = 0;
    long left = 0;
    int paid = 0;
    boolean priced = false;
    for (FeeViews.Person person : board.people()) {
      long amount = person.amount() == null ? 0 : person.amount();
      priced |= person.amount() != null;
      if (person.paid()) {
        paid++;
        received += amount;
      } else {
        left += amount;
      }
    }
    String count = paid + " / " + board.people().size() + "명 확인";
    Fact fact =
        priced
            ? new Fact(AskWords.won(received), "받은 회비", count + " · " + AskWords.won(left) + " 남음")
            : new Fact(paid + "명", "회비 확인", "모두 " + board.people().size() + "명");
    return AskFound.of(Answer.fact(null, fact, To.of("FEES")));
  }

  private AskFound expenses(Plan plan) {
    scene.require(AskArea.EXPENSES);
    ExpenseViews.Board board =
        scene.allowed(
            AskArea.EXPENSES,
            () -> scene.reads.expenses().board(scene.access.actorId(), scene.access.eventId()));
    long spent = 0;
    Map<String, Long> byCategory = new LinkedHashMap<>();
    for (ExpenseViews.Item item : board.items()) {
      long amount = item.amount() == null ? 0 : item.amount();
      spent += amount;
      if (amount > 0) {
        byCategory.merge(item.category() == null ? "기타" : item.category(), amount, Long::sum);
      }
    }
    To to = To.of("EXPENSES");
    if ("BY".equals(plan.want()) && !byCategory.isEmpty()) {
      List<List<String>> rows = new ArrayList<>();
      byCategory.entrySet().stream()
          .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
          .forEach(entry -> rows.add(List.of(entry.getKey(), AskWords.won(entry.getValue()))));
      return AskFound.of(
          Answer.table(
              "모두 " + AskWords.won(spent) + " 썼어요.", new Table(List.of("분류", "쓴 돈"), rows), to));
    }
    Integer budget = board.settings() == null ? null : board.settings().budget();
    String meta = "영수증 " + board.items().size() + "장";
    if (budget != null) {
      long left = budget - spent;
      meta =
          "예산 "
              + AskWords.won(budget)
              + " · "
              + (left < 0 ? AskWords.won(-left) + " 넘음" : AskWords.won(left) + " 남음");
    }
    return AskFound.of(Answer.fact(null, new Fact(AskWords.won(spent), "나간 돈", meta), to));
  }

  // ---- 공지 · 질문 · 행사 ----

  private AskFound notices(Plan plan) {
    scene.require(AskArea.NOTICES);
    String state = value(plan, "STATE");
    boolean draft = "DRAFT".equals(state) && scene.access.team() == null;
    boolean sent = "SENT".equals(state) || scene.access.team() != null;
    String status = draft ? "DRAFT" : sent ? "PUBLISHED" : null;
    List<Notice> found =
        scene
            .allowed(
                AskArea.NOTICES,
                () ->
                    scene
                        .reads
                        .notices()
                        .list(
                            scene.access.actorId(),
                            scene.access.eventId(),
                            status,
                            null,
                            null,
                            NOTICES_MAX))
            .items()
            .stream()
            .filter(notice -> notice.archivedAt() == null)
            .toList();
    String what = draft ? "아직 안 보낸 공지" : sent ? "보낸 공지" : "공지";
    if (found.isEmpty()) {
      return AskFound.of(Answer.told(AskWords.topic(what) + " 없어요."));
    }
    List<Row> rows = new ArrayList<>();
    for (Notice notice : found) {
      boolean out = notice.publishedAt() != null;
      String meta =
          out
              ? AskWords.near(
                      LocalDate.ofInstant(notice.publishedAt(), scene.access.event().zone()),
                      scene.access.today())
                  + (notice.reads() == null || notice.reads().total() == 0
                      ? ""
                      : " · " + notice.reads().read() + "/" + notice.reads().total() + "명 읽음")
              : "안 보냄";
      rows.add(new Row(notice.title(), meta, false, id("NOTICE", notice.noticeId())));
    }
    return AskFound.of(Answer.rows(AskWords.topic(what) + " " + rows.size() + "개예요.", rows, null));
  }

  /** The longest page the notice list gives. */
  private static final String NOTICES_MAX = "50";

  private AskFound questions(Plan plan) {
    scene.require(AskArea.QUESTIONS);
    String state = value(plan, "STATE");
    List<QuestionViews.Question> found =
        scene
            .allowed(
                AskArea.QUESTIONS,
                () -> scene.reads.questions().board(scene.access.actorId(), scene.access.eventId()))
            .questions()
            .stream()
            .filter(
                question ->
                    switch (state) {
                      case "OPEN" -> question.answer() == null;
                      case "DONE" -> question.answer() != null;
                      default -> true;
                    })
            .toList();
    String what = "OPEN".equals(state) ? "답을 기다리는 질문" : "DONE".equals(state) ? "답한 질문" : "질문";
    if (found.isEmpty()) {
      return AskFound.of(Answer.told(AskWords.topic(what) + " 없어요."));
    }
    List<Row> rows = new ArrayList<>();
    Set<UUID> people = new LinkedHashSet<>();
    for (QuestionViews.Question question : found) {
      people.add(question.participantId());
      rows.add(
          new Row(
              AskWords.clip(question.body(), LINE_MAX),
              AskPeople.title(question.cohort(), question.name()),
              false,
              To.of("QUESTIONS")));
    }
    return AskFound.of(
        Answer.rows(AskWords.topic(what) + " " + rows.size() + "개예요.", rows, null), people);
  }

  private AskFound event() {
    AskAccess access = scene.access;
    LocalDate start = access.event().startDate();
    LocalDate end = access.event().endDate();
    String days =
        start.equals(end)
            ? AskWords.date(start)
            : AskWords.date(start) + " ~ " + AskWords.date(end);
    long until = ChronoUnit.DAYS.between(access.today(), start);
    String value =
        until > 0 ? "D-" + until : access.today().isAfter(end) ? "끝난 행사" : (1 - until) + "일째";
    String place = access.event().place();
    return AskFound.of(
        Answer.fact(
            null, new Fact(value, days, place == null || place.isBlank() ? null : place), null));
  }

  // ---- 함께 쓰는 것 ----

  private static Set<UUID> picked(Plan plan, Map<String, UUID> ids) {
    Set<UUID> out = new LinkedHashSet<>();
    for (String pick : plan.picks()) {
      UUID id = ids.get(pick.strip());
      if (id != null) {
        out.add(id);
      }
    }
    return out;
  }

  private static To id(String screen, UUID id) {
    return new To(screen, id);
  }
}
