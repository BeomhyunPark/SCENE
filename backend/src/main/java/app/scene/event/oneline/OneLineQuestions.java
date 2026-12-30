package app.scene.event.oneline;

import app.scene.event.lifecycle.EventWords;
import app.scene.event.oneline.AttendanceForm.State;
import app.scene.event.oneline.OneLineViews.Choice;
import app.scene.event.oneline.OneLineViews.Next;
import app.scene.event.oneline.OneLineViews.Question;
import app.scene.event.oneline.OneLineViews.RideWant;
import app.scene.event.oneline.OneLineViews.RoomWant;
import app.scene.event.oneline.OneLineViews.Want;
import app.scene.event.ride.RideLane;
import app.scene.event.ride.RideRow;
import app.scene.event.room.RoomRow;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Settles what a line leaves open (DEC-179): a day without its slot, a way not said, a vehicle or
 * room that matches several or none. What has one answer is filled in; the rest becomes one
 * question at a time with choices, never a guess. A choice carries the wants with that answer in
 * place, so choosing does not call the model again.
 */
final class OneLineQuestions {

  /** More than this many vehicles or rooms is not a question but "not found". */
  static final int CHOICES_MAX = 12;

  static final String RIDE = "RIDE";
  static final String NONE = "NONE";
  static final String OWN_CAR = "OWN_CAR";

  /** {@code question} is null when {@code wants} are settled. */
  record Settled(Question question, List<Want> wants, List<String> messages) {}

  private final OneLineScene scene;
  private final AttendanceForm form;
  private final Function<UUID, State> states;
  private final List<Want> wants;
  private final List<String> messages = new ArrayList<>();
  private Question question;

  private OneLineQuestions(OneLineScene scene, Function<UUID, State> states, List<Want> wants) {
    this.scene = scene;
    this.form = scene.form();
    this.states = states;
    this.wants = new ArrayList<>(wants);
  }

  /** {@code states} gives a participant's current attendance. */
  static Settled settle(OneLineScene scene, Function<UUID, State> states, List<Want> wants) {
    OneLineQuestions run = new OneLineQuestions(scene, states, wants);
    for (int at = 0; at < run.wants.size() && run.question == null; at++) {
      run.settle(at);
    }
    return new Settled(run.question, run.wants, run.messages);
  }

  private void settle(int at) {
    if (wants.get(at).notComing()) {
      return;
    }
    span(at);
    for (int ride = 0; question == null && ride < wants.get(at).rides().size(); ride++) {
      ride(at, ride);
    }
    if (question == null) {
      List<RideWant> kept =
          wants.get(at).rides().stream()
              .filter(ride -> !RIDE.equals(ride.to()) || ride.rideId() != null)
              .toList();
      wants.set(at, withRides(wants.get(at), kept));
      room(at);
    }
  }

  // ---- 참석 ----

  private void span(int at) {
    Want want = wants.get(at);
    if (want.whole() || form.moments().isEmpty()) {
      return;
    }
    if (!form.editable() && (want.askFrom() || want.askTo())) {
      tell(form.whyNot());
      wants.set(at, withoutOpen(want));
      return;
    }
    State now = states.apply(want.participantId());
    List<Integer> starts = open(want.from(), want.askFrom(), now.first(), true);
    if (starts != null && starts.size() != 1) {
      ask(
          at,
          name(at) + " 님은 언제부터 참석하나요?",
          starts,
          i -> form.word(i) + "부터",
          i -> withFrom(want, form.moments().get(i).id()));
      return;
    }
    Want next = starts == null ? want : withFrom(want, form.moments().get(starts.getFirst()).id());
    List<Integer> ends = open(next.to(), next.askTo(), now.last(), false);
    Integer from = form.indexOf(next.from());
    if (ends == null && from != null && now.last() != null && from > now.last()) {
      // They come after they were to leave: how long they stay now is not said.
      ends = range(from, form.moments().size() - 1);
    }
    if (ends != null && from != null) {
      List<Integer> after = ends.stream().filter(i -> i >= from).toList();
      ends = after.isEmpty() ? range(from, form.moments().size() - 1) : after;
    }
    if (ends != null && ends.size() != 1) {
      Want base = next;
      ask(
          at,
          name(at) + " 님은 언제까지 참석하나요?",
          ends,
          i -> form.word(i) + "까지",
          i -> withTo(base, form.moments().get(i).id()));
      return;
    }
    if (ends != null) {
      next = withTo(next, form.moments().get(ends.getFirst()).id());
    }
    wants.set(at, next);
  }

  /**
   * The moments {@code id} may mean: one for a moment, a day's for a day, the later (or earlier)
   * ones when only "late" (or "early") was said, null when nothing was.
   */
  private List<Integer> open(String id, boolean unclear, Integer now, boolean start) {
    int last = form.moments().size() - 1;
    if (id != null) {
      Integer one = form.indexOf(id);
      if (one != null) {
        return List.of(one);
      }
      List<Integer> ofDay = new ArrayList<>();
      for (int i = 0; i <= last; i++) {
        if (id.equals("d" + form.moments().get(i).day())) {
          ofDay.add(i);
        }
      }
      if (!ofDay.isEmpty()) {
        // Leaving on a day can also mean going before its first slot.
        if (!start && ofDay.getFirst() > 0) {
          ofDay.addFirst(ofDay.getFirst() - 1);
        }
        return ofDay;
      }
    } else if (!unclear) {
      return null;
    }
    int current = now == null ? (start ? 0 : last) : now;
    List<Integer> out = start ? range(current + 1, last) : range(0, current - 1);
    return out.isEmpty() ? range(0, last) : out;
  }

  private static List<Integer> range(int from, int to) {
    List<Integer> out = new ArrayList<>();
    for (int i = Math.max(0, from); i <= to; i++) {
      out.add(i);
    }
    return out;
  }

  // ---- 차량 ----

  private void ride(int at, int index) {
    Want want = wants.get(at);
    RideWant ride = want.rides().get(index);
    if (scene.rides() == null) {
      if (!OWN_CAR.equals(ride.to())) {
        tell("차량 배정은 고칠 수 없어요.");
      }
      return;
    }
    if (OWN_CAR.equals(ride.to()) || ride.rideId() != null) {
      return;
    }
    if (NONE.equals(ride.to())) {
      if (ride.leg() == null) {
        out(at, index);
      }
      return;
    }
    List<RideRow> found = match(ride.name(), scene.rides(), RideRow::name);
    if (ride.leg() != null) {
      found = found.stream().filter(row -> ride.leg().equals(row.leg())).toList();
    }
    boolean there = found.stream().anyMatch(row -> RideLane.OUTBOUND.equals(row.leg()));
    boolean back = found.stream().anyMatch(row -> RideLane.RETURN.equals(row.leg()));
    if (there && back) {
      List<RideRow> both = found;
      askWay(at, leg -> replace(want, index, leg.stream().map(l -> only(ride, both, l)).toList()));
      return;
    }
    if (found.isEmpty()) {
      found =
          scene.rides().stream()
              .filter(row -> ride.leg() == null || ride.leg().equals(row.leg()))
              .toList();
      if (found.isEmpty() || found.size() > CHOICES_MAX) {
        tell("‘" + ride.name() + "’ 차량을 찾지 못했어요.");
        return;
      }
      boolean mixed = found.stream().map(RideRow::leg).distinct().count() > 1;
      ask(
          at,
          name(at) + " 님이 탈 차를 골라 주세요.",
          found,
          row -> (mixed ? way(row.leg()) + " " : "") + row.name(),
          row -> replace(want, index, List.of(chosen(ride, row))));
      return;
    }
    if (found.size() > 1) {
      ask(
          at,
          name(at) + " 님이 탈 차를 골라 주세요.",
          found,
          RideRow::name,
          row -> replace(want, index, List.of(chosen(ride, row))));
      return;
    }
    wants.set(at, replace(want, index, List.of(chosen(ride, found.getFirst()))));
  }

  /** "차에서 빼 줘" without a way: the one they ride, or asked when they ride both. */
  private void out(int at, int index) {
    Want want = wants.get(at);
    boolean there = rides(want.participantId(), RideLane.OUTBOUND);
    boolean back = rides(want.participantId(), RideLane.RETURN);
    Function<List<String>, Want> answer =
        legs ->
            replace(
                want,
                index,
                legs.stream().map(leg -> new RideWant(NONE, leg, null, null)).toList());
    if (there && back) {
      askWay(at, answer);
    } else {
      wants.set(at, answer.apply(List.of(back ? RideLane.RETURN : RideLane.OUTBOUND)));
    }
  }

  private boolean rides(UUID participantId, String leg) {
    return scene.riding(participantId, new RideLane(leg, RideLane.VEHICLE)) != null;
  }

  private void askWay(int at, Function<List<String>, Want> answer) {
    ask(
        at,
        name(at) + " 님의 어느 쪽 차량인가요?",
        List.of(
            List.of(RideLane.OUTBOUND),
            List.of(RideLane.RETURN),
            List.of(RideLane.OUTBOUND, RideLane.RETURN)),
        legs -> legs.size() == 2 ? "둘 다" : way(legs.getFirst()),
        answer);
  }

  /** The written ride kept to one way: settled when one matches there, asked again otherwise. */
  private static RideWant only(RideWant ride, List<RideRow> found, String leg) {
    List<RideRow> there = found.stream().filter(row -> leg.equals(row.leg())).toList();
    return new RideWant(
        RIDE, leg, ride.name(), there.size() == 1 ? there.getFirst().rideId() : null);
  }

  private static RideWant chosen(RideWant ride, RideRow row) {
    return new RideWant(RIDE, row.leg(), ride.name(), row.rideId());
  }

  static String way(String leg) {
    return RideLane.OUTBOUND.equals(leg) ? "갈 때" : "올 때";
  }

  // ---- 방 ----

  private void room(int at) {
    Want want = wants.get(at);
    RoomWant room = want.room();
    if (room == null || room.off() || room.roomId() != null) {
      if (room != null && scene.rooms() == null) {
        tell("방 배정은 고칠 수 없어요.");
        wants.set(at, withRoom(want, null));
      }
      return;
    }
    if (scene.rooms() == null) {
      tell("방 배정은 고칠 수 없어요.");
      wants.set(at, withRoom(want, null));
      return;
    }
    List<RoomRow> found = match(room.name(), scene.rooms(), RoomRow::name);
    if (found.isEmpty()) {
      found = scene.rooms();
      if (found.isEmpty() || found.size() > CHOICES_MAX) {
        tell("‘" + room.name() + "’ 방을 찾지 못했어요.");
        wants.set(at, withRoom(want, null));
        return;
      }
    }
    Function<RoomRow, Want> answer =
        row -> withRoom(want, new RoomWant(false, room.name(), row.roomId()));
    if (found.size() == 1 && matches(room.name(), found.getFirst().name())) {
      wants.set(at, answer.apply(found.getFirst()));
    } else if (found.size() > CHOICES_MAX) {
      tell("‘" + room.name() + "’에 맞는 방이 많아요. 방 이름을 더 적어 주세요.");
      wants.set(at, withRoom(want, null));
    } else {
      ask(at, name(at) + " 님의 방을 골라 주세요.", found, RoomRow::name, answer);
    }
  }

  // ---- shared ----

  /** The rows with exactly the written name, or else the ones it is part of. */
  static <T> List<T> match(String written, List<T> rows, Function<T, String> name) {
    List<T> exact =
        rows.stream().filter(row -> compact(name.apply(row)).equals(compact(written))).toList();
    return exact.isEmpty()
        ? rows.stream().filter(row -> matches(written, name.apply(row))).toList()
        : exact;
  }

  /** "205호" is part of "은혜관 205호", but "3호차" is not part of "13호차". */
  static boolean matches(String written, String name) {
    String word = compact(written);
    if (word.isEmpty()) {
      return false;
    }
    String before = Character.isDigit(word.charAt(0)) ? "(?<![0-9])" : "";
    String after = Character.isDigit(word.charAt(word.length() - 1)) ? "(?![0-9])" : "";
    return Pattern.compile(before + Pattern.quote(word) + after).matcher(compact(name)).find();
  }

  private static String compact(String text) {
    return text == null ? "" : text.replaceAll("\\s+", "").toLowerCase(Locale.ROOT);
  }

  private <T> void ask(
      int at, String text, List<T> options, Function<T, String> label, Function<T, Want> answer) {
    List<Choice> choices = new ArrayList<>();
    for (T option : options) {
      List<Want> next = new ArrayList<>(wants);
      next.set(at, answer.apply(option));
      choices.add(new Choice(label.apply(option), new Next(null, null, next)));
    }
    question = new Question(text, choices);
  }

  private String name(int at) {
    return scene.member(wants.get(at).participantId()).name();
  }

  private void tell(String message) {
    if (!messages.contains(message)) {
      messages.add(message);
    }
  }

  /** ‘하늘’은 누구인가요? */
  static String who(String word) {
    String josa = EventWords.josa(word, "은");
    return "‘" + word + "’" + josa.substring(word.length()) + " 누구인가요?";
  }

  private static Want withFrom(Want want, String id) {
    return new Want(
        want.participantId(),
        false,
        false,
        id,
        false,
        want.to(),
        want.askTo(),
        want.rides(),
        want.room());
  }

  private static Want withTo(Want want, String id) {
    return new Want(
        want.participantId(),
        false,
        false,
        want.from(),
        false,
        id,
        false,
        want.rides(),
        want.room());
  }

  private static Want withoutOpen(Want want) {
    return new Want(
        want.participantId(),
        false,
        false,
        want.from(),
        false,
        want.to(),
        false,
        want.rides(),
        want.room());
  }

  private static Want withRides(Want want, List<RideWant> rides) {
    return new Want(
        want.participantId(),
        want.notComing(),
        want.whole(),
        want.from(),
        want.askFrom(),
        want.to(),
        want.askTo(),
        rides,
        want.room());
  }

  private static Want withRoom(Want want, RoomWant room) {
    return new Want(
        want.participantId(),
        want.notComing(),
        want.whole(),
        want.from(),
        want.askFrom(),
        want.to(),
        want.askTo(),
        want.rides(),
        room);
  }

  private static Want replace(Want want, int index, List<RideWant> with) {
    List<RideWant> rides = new ArrayList<>(want.rides());
    rides.remove(index);
    rides.addAll(index, with);
    return withRides(want, rides);
  }
}
