package app.scene.event.oneline;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.application.OperatorAnswerEdits;
import app.scene.event.application.OperatorAnswerEdits.Current;
import app.scene.event.form.FieldDefinition;
import app.scene.event.oneline.AttendanceForm.Moment;
import app.scene.event.oneline.AttendanceForm.State;
import app.scene.event.oneline.OneLineScene.Member;
import app.scene.event.oneline.OneLineViews.Answer;
import app.scene.event.oneline.OneLineViews.Change;
import app.scene.event.oneline.OneLineViews.PersonChange;
import app.scene.event.oneline.OneLineViews.Preview;
import app.scene.event.oneline.OneLineViews.RideWant;
import app.scene.event.oneline.OneLineViews.Row;
import app.scene.event.oneline.OneLineViews.Want;
import app.scene.event.ride.RideLane;
import app.scene.event.ride.RidePerson;
import app.scene.event.ride.RideRow;
import app.scene.event.room.RoomRow;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;

/**
 * Turns what a line asks for into the rows the operator confirms (DEC-179). The rules here, not the
 * model, say what else has to change: a vehicle that leaves before the person comes or after they
 * are gone, and a room without a night, are offered as 미배정, but only when this very change made
 * them not fit. Seats, places and nights are checked as the boards do. Nothing is stored.
 */
@Component
class OneLinePlanner {

  static final String ATTENDANCE = "ATTENDANCE";
  static final String RIDE = "RIDE";
  static final String ROOM = "ROOM";
  static final String UNASSIGNED = "미배정";
  static final String IN_APPLICATION = "신청서에서 고쳐 주세요.";

  private final OperatorAnswerEdits edits;

  OneLinePlanner(OperatorAnswerEdits edits) {
    this.edits = edits;
  }

  /** One person while the rows are made. {@code next} equals {@code now} without a new span. */
  private record Plan(
      Want want,
      Member member,
      Current current,
      State now,
      State next,
      boolean ownCar,
      Map<RideLane, RideRow> rideTo,
      RoomRow roomTo) {}

  Map<UUID, State> states(OneLineScene scene, List<UUID> participantIds) {
    Map<UUID, State> states = new HashMap<>();
    for (UUID id : participantIds) {
      states.put(id, scene.form().state(current(scene, id).answers()));
    }
    return states;
  }

  /** {@code messages} are what the reading could not place; what is found here is added. */
  Preview preview(OneLineScene scene, List<Want> wants, List<String> messages) {
    Map<UUID, Current> currents = new HashMap<>();
    for (Want want : wants) {
      currents.put(want.participantId(), current(scene, want.participantId()));
    }
    OneLineQuestions.Settled settled =
        OneLineQuestions.settle(scene, id -> scene.form().state(currents.get(id).answers()), wants);
    List<String> told = new ArrayList<>(messages);
    told.addAll(settled.messages());
    String message = told.isEmpty() ? null : String.join(" ", told);
    if (settled.question() != null) {
      return new Preview(message, settled.question(), List.of());
    }
    List<Plan> plans = new ArrayList<>();
    for (Want want : settled.wants()) {
      plans.add(plan(scene, want, currents.get(want.participantId())));
    }
    Map<UUID, Integer> taken = scene.taken();
    for (Plan plan : plans) {
      leave(scene, plan, taken);
    }
    List<PersonChange> people = new ArrayList<>();
    for (Plan plan : plans) {
      PersonChange change = person(scene, plan, taken);
      if (!change.rows().isEmpty()) {
        people.add(change);
      }
    }
    if (people.isEmpty() && message == null) {
      message = OneLineReader.NOTHING;
    }
    return new Preview(message, null, people);
  }

  private Current current(OneLineScene scene, UUID participantId) {
    if (scene.member(participantId) == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return edits
        .current(scene.spaceId(), scene.event().id(), participantId)
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  // ---- what each person ends up with ----

  private Plan plan(OneLineScene scene, Want want, Current current) {
    AttendanceForm form = scene.form();
    Member member = scene.member(want.participantId());
    State now = form.state(current.answers());
    State next = now;
    if (spanAsked(want) && !form.moments().isEmpty()) {
      int last = form.moments().size() - 1;
      Integer from = form.indexOf(want.from());
      Integer to = form.indexOf(want.to());
      int first = want.whole() ? 0 : from != null ? from : now.first() == null ? 0 : now.first();
      int end = want.whole() ? last : to != null ? to : now.last() == null ? last : now.last();
      if (first <= end) {
        next = next(scene, current, now, first, end);
      }
    }
    boolean moved = next != null && !Objects.equals(next.at(), now.at());
    boolean ownCar =
        want.rides().stream().anyMatch(ride -> OneLineQuestions.OWN_CAR.equals(ride.to()));
    Map<RideLane, RideRow> rideTo = new LinkedHashMap<>();
    for (RideLane lane : RideLane.ORDER) {
      RideRow current0 = scene.rides() == null ? null : scene.riding(member.participantId(), lane);
      RideRow target = current0;
      if (ownCar && !lane.flight()) {
        target = null;
      } else if (current0 != null && moved && misfit(form, current0, now, next)) {
        target = null;
      }
      rideTo.put(lane, target);
    }
    for (RideWant ride : want.rides()) {
      if (OneLineQuestions.NONE.equals(ride.to())) {
        rideTo.put(new RideLane(ride.leg(), RideLane.VEHICLE), null);
      } else if (OneLineQuestions.RIDE.equals(ride.to())) {
        RideRow row = scene.ride(ride.rideId());
        if (row == null) {
          throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
        }
        rideTo.put(row.lane(), row);
      }
    }
    RoomRow roomTo = scene.room(member.roomId());
    if (want.room() != null && scene.rooms() != null) {
      roomTo = want.room().off() ? null : scene.room(want.room().roomId());
      if (!want.room().off() && roomTo == null) {
        throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
      }
    } else if (moved && form.editable() && sleeps(now) && !sleeps(next)) {
      roomTo = null;
    }
    return new Plan(want, member, current, now, next, ownCar, rideTo, roomTo);
  }

  private static boolean spanAsked(Want want) {
    return want.whole() || want.from() != null || want.to() != null;
  }

  /**
   * The attendance after the span is stored, read back from the answers the edit would leave. For a
   * form that cannot store it, the span alone, so the vehicles are still checked. Null when the
   * edit would be refused.
   */
  private State next(OneLineScene scene, Current current, State now, int first, int end) {
    AttendanceForm form = scene.form();
    if (!form.editable()) {
      List<Integer> at = new ArrayList<>();
      for (int i = first; i <= end; i++) {
        at.add(i);
      }
      return at.equals(now.at())
          ? now
          : new State(now.kind(), at, now.nights(), form.span(at, now.label()));
    }
    return edits.after(current, form.edit(now, first, end)).map(form::state).orElse(null);
  }

  /** A night, or an unknown one: only a known "none" takes someone out of a room. */
  private static boolean sleeps(State state) {
    return state.nights() == null || !state.nights().isEmpty();
  }

  /**
   * Whether {@code ride} stops fitting because of the new span. A ride there takes people to the
   * first moment after it leaves; coming later (or earlier) than that is another ride. A ride back
   * takes people whose last moment is the last one before it leaves. One without a day is on the
   * first or the last event day. Someone who did not fit before this change is left alone.
   */
  static boolean misfit(AttendanceForm form, RideRow ride, State now, State next) {
    List<Moment> moments = form.moments();
    if (next.first() == null || moments.isEmpty()) {
      return false;
    }
    int last = moments.size() - 1;
    boolean there = RideLane.OUTBOUND.equals(ride.leg());
    int day =
        ride.departureDay() != null
            ? ride.departureDay()
            : there ? moments.getFirst().day() : moments.getLast().day();
    int at = there ? last : 0;
    for (int i = 0; i <= last; i++) {
      boolean before = startsBefore(moments.get(i), day, ride.departureTime(), there);
      if (there && !before) {
        at = i;
        break;
      }
      if (!there && before) {
        at = i;
      }
    }
    int was =
        there ? (now.first() == null ? 0 : now.first()) : now.last() == null ? last : now.last();
    int will = there ? next.first() : next.last();
    return (will > at && was <= at) || (will < at && was >= at);
  }

  /** A day without a time: the ride there is in the morning, the ride back at the day's end. */
  private static boolean startsBefore(Moment moment, int day, LocalTime time, boolean there) {
    if (moment.day() != day) {
      return moment.day() < day;
    }
    if (time == null || moment.start() == null) {
      return !there;
    }
    return moment.start().isBefore(time);
  }

  // ---- seats and places ----

  /** Everyone who leaves a ride or a room first, so two people can swap. */
  private static void leave(OneLineScene scene, Plan plan, Map<UUID, Integer> taken) {
    if (plan.want().notComing()) {
      return;
    }
    if (scene.rides() != null) {
      plan.rideTo()
          .forEach(
              (lane, to) -> {
                RideRow from = scene.riding(plan.member().participantId(), lane);
                if (from != null && !from.equals(to)) {
                  taken.merge(from.rideId(), -1, Integer::sum);
                }
              });
    }
    RoomRow room = scene.room(plan.member().roomId());
    if (room != null && !room.equals(plan.roomTo())) {
      taken.merge(room.roomId(), -1, Integer::sum);
    }
  }

  private static String full(UUID id, Integer capacity, Map<UUID, Integer> taken) {
    int already = taken.getOrDefault(id, 0);
    if (capacity != null && already >= capacity) {
      return "정원 " + capacity + "명이 다 찼어요.";
    }
    taken.put(id, already + 1);
    return null;
  }

  // ---- rows ----

  private PersonChange person(OneLineScene scene, Plan plan, Map<UUID, Integer> taken) {
    Member member = plan.member();
    if (plan.want().notComing()) {
      return change(
          plan,
          true,
          leaves(scene, member),
          List.of(new Row(ATTENDANCE, "신청", plan.now().label(), "취소", null, null, List.of())));
    }
    List<Row> rows = new ArrayList<>();
    if (spanAsked(plan.want())) {
      rows.add(attendance(scene, plan));
    }
    if (plan.ownCar()) {
      rows.add(ownCar(scene, plan));
    }
    if (scene.rides() != null) {
      rides(scene, plan, taken, rows);
    }
    if (scene.rooms() != null) {
      room(scene, plan, taken, rows);
    }
    boolean any = rows.stream().anyMatch(row -> row.after() != null || row.blocked() != null);
    // Only "그대로" rows: worth showing when the line asked for exactly what is there already.
    return change(plan, false, null, any || asked(plan.want()) ? rows : List.of());
  }

  private static boolean asked(Want want) {
    return spanAsked(want) || !want.rides().isEmpty() || want.room() != null;
  }

  private static PersonChange change(Plan plan, boolean withdraw, String note, List<Row> rows) {
    Member member = plan.member();
    return new PersonChange(
        member.participantId(),
        plan.current().applicationId(),
        member.name(),
        member.cohort(),
        member.group(),
        withdraw,
        note,
        rows);
  }

  /** {@code 1조, 1호차, 은혜관 203호에서도 빠져요.}, or null when they are in none. */
  private static String leaves(OneLineScene scene, Member member) {
    List<String> from = new ArrayList<>();
    if (member.group() != null) {
      from.add(member.group());
    }
    if (scene.rides() != null) {
      for (RideLane lane : RideLane.ORDER) {
        RideRow ride = scene.riding(member.participantId(), lane);
        if (ride != null && !from.contains(ride.name())) {
          from.add(ride.name());
        }
      }
    }
    RoomRow room = scene.room(member.roomId());
    if (room != null) {
      from.add(room.name());
    }
    return from.isEmpty() ? null : String.join(", ", from) + "에서도 빠져요.";
  }

  private Row attendance(OneLineScene scene, Plan plan) {
    AttendanceForm form = scene.form();
    State now = plan.now();
    State next = plan.next();
    if (form.moments().isEmpty()) {
      return row(ATTENDANCE, "참석", now.label(), null, form.whyNot(), List.of());
    }
    if (next == null) {
      return row(ATTENDANCE, "참석", now.label(), null, IN_APPLICATION, List.of());
    }
    if (Objects.equals(next.at(), now.at()) && next.kind().equals(now.kind())) {
      return row(ATTENDANCE, "참석", now.label(), null, null, List.of());
    }
    if (!form.editable()) {
      return row(ATTENDANCE, "참석", now.label(), next.label(), form.whyNot(), List.of());
    }
    Map<UUID, JsonNode> set = form.edit(now, next.first(), next.last());
    return row(ATTENDANCE, "참석", now.label(), next.label(), null, List.of(answers(plan, set)));
  }

  /** 자차: the answer and both ways' vehicles at once, as an edit to 자차 does (DEC-169). */
  private static Row ownCar(OneLineScene scene, Plan plan) {
    UUID id = plan.member().participantId();
    List<Change> changes = new ArrayList<>();
    List<String> from = new ArrayList<>();
    if (scene.rides() != null) {
      for (RideLane lane : RideLane.ORDER) {
        RideRow ride = lane.flight() ? null : scene.riding(id, lane);
        if (ride != null) {
          changes.add(Change.ride(id, lane.leg(), lane.kind(), ride.rideId(), null));
          from.add(OneLineQuestions.way(lane.leg()) + " " + ride.name());
        }
      }
    }
    FieldDefinition question = scene.form().preset("TRANSPORT_IN");
    FieldDefinition.Option car = question == null ? null : question.option(RidePerson.OWN_CAR);
    JsonNode answer = question == null ? null : plan.current().answers().get(question.fieldId());
    String chosen = answer == null ? "" : answer.path("optionId").asString("");
    FieldDefinition.Option was = question == null ? null : question.option(chosen);
    boolean asked = car != null && !car.hidden();
    boolean already = RidePerson.OWN_CAR.equals(chosen);
    if (asked && !already) {
      changes.add(
          answers(
              plan,
              Map.of(
                  question.fieldId(),
                  JsonNodeFactory.instance.objectNode().put("optionId", RidePerson.OWN_CAR))));
    }
    String before =
        !from.isEmpty()
            ? String.join(", ", from)
            : already ? "자차" : was == null ? UNASSIGNED : was.label();
    if (changes.isEmpty()) {
      return row(RIDE, "차량", before, null, null, List.of());
    }
    return row(RIDE, "차량", before, asked || already ? "자차" : UNASSIGNED, null, changes);
  }

  private static void rides(
      OneLineScene scene, Plan plan, Map<UUID, Integer> taken, List<Row> rows) {
    UUID id = plan.member().participantId();
    for (RideLane lane : RideLane.ORDER) {
      if (plan.ownCar() && !lane.flight()) {
        continue;
      }
      RideRow from = scene.riding(id, lane);
      RideRow to = plan.rideTo().get(lane);
      String label = OneLineQuestions.way(lane.leg()) + (lane.flight() ? " 항공편" : " 차량");
      String before = from == null ? UNASSIGNED : from.name();
      if (Objects.equals(from, to)) {
        if (from != null || named(plan.want(), lane)) {
          rows.add(row(RIDE, label, before, null, null, List.of()));
        }
        continue;
      }
      String blocked = null;
      if (to != null) {
        // A carpool's id is its driver's (DEC-170).
        blocked = id.equals(to.rideId()) ? "본인 차예요." : full(to.rideId(), to.capacity(), taken);
      }
      rows.add(
          row(
              RIDE,
              label,
              before,
              to == null ? UNASSIGNED : to.name(),
              blocked,
              List.of(
                  Change.ride(
                      id,
                      lane.leg(),
                      lane.kind(),
                      from == null ? null : from.rideId(),
                      to == null ? null : to.rideId()))));
    }
  }

  private static boolean named(Want want, RideLane lane) {
    return !lane.flight()
        && want.rides().stream()
            .anyMatch(
                ride -> OneLineQuestions.NONE.equals(ride.to()) && lane.leg().equals(ride.leg()));
  }

  private static void room(
      OneLineScene scene, Plan plan, Map<UUID, Integer> taken, List<Row> rows) {
    Member member = plan.member();
    RoomRow from = scene.room(member.roomId());
    RoomRow to = plan.roomTo();
    String before = from == null ? UNASSIGNED : from.name();
    if (Objects.equals(from, to)) {
      if (from != null || plan.want().room() != null) {
        rows.add(row(ROOM, "방", before, null, null, List.of()));
      }
      return;
    }
    String blocked = null;
    String warning = null;
    if (to != null) {
      State stays = plan.next() == null ? plan.now() : plan.next();
      blocked = sleeps(stays) ? full(to.roomId(), to.capacity(), taken) : "숙박하는 밤이 없어요.";
      if (to.genderOptionId() != null && !to.genderOptionId().equals(member.genderOptionId())) {
        String gender = scene.genderLabels().get(to.genderOptionId());
        warning = gender == null ? null : gender + " 방이에요.";
      }
    }
    Change change =
        Change.room(
            member.participantId(),
            from == null ? null : from.roomId(),
            to == null ? null : to.roomId());
    rows.add(
        new Row(
            ROOM,
            "방",
            before,
            to == null ? UNASSIGNED : to.name(),
            blocked,
            blocked == null ? warning : null,
            blocked == null ? List.of(change) : List.of()));
  }

  private static Row row(
      String kind, String label, String before, String after, String blocked, List<Change> set) {
    return new Row(kind, label, before, after, blocked, null, blocked == null ? set : List.of());
  }

  private static Change answers(Plan plan, Map<UUID, JsonNode> set) {
    List<Answer> answers = new ArrayList<>();
    set.forEach((fieldId, value) -> answers.add(new Answer(fieldId, value)));
    return Change.answers(
        plan.member().participantId(),
        plan.current().applicationId(),
        plan.current().revision(),
        answers);
  }
}
