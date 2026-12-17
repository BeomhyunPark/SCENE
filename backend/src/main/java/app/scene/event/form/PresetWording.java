package app.scene.event.form;

/**
 * The generated questions' wording that names where the event happens (DEC-128). A retreat says
 * 수련회장, a camp 캠프장, and every other type leaves the place out. An event without a type was made
 * before the type was asked (#1185) and keeps the retreat wording it always had. This is only
 * wording: DEC-003 holds, and no permission, validation, or transition follows the type.
 *
 * <p>{@code frontend/src/components/formBuilder/presetWording.ts} holds the same strings for the
 * setup card's sample and the mock server; a frontend test compares the two files.
 */
public record PresetWording(
    String arrivalSlot,
    String departureSlot,
    String arrivalAt,
    String departureAt,
    String noLodging,
    String partialNote,
    String transportIn,
    String shuttleIn,
    String transportOut,
    String shuttleOut) {

  static final PresetWording RETREAT =
      new PresetWording(
          "수련회장에 언제 도착하나요?",
          "수련회장에서 언제 출발하나요?",
          "수련회장에 언제 도착할 예정인가요?",
          "수련회장에서 언제 출발할 예정인가요?",
          "수련회장에서 숙박하지 않아요",
          "중간에 나갔다가 다시 오거나 수련회장에서 자지 않는다면 적어 주세요.",
          "수련회장에 어떻게 가세요?",
          "교회에서 수련회장으로 가는 차량이에요. 타는 날을 모두 골라 주세요.",
          "수련회장에서 어떻게 돌아가세요?",
          "수련회장에서 교회로 돌아오는 차량이에요. 타는 날을 모두 골라 주세요.");

  static final PresetWording CAMP =
      new PresetWording(
          "캠프장에 언제 도착하나요?",
          "캠프장에서 언제 출발하나요?",
          "캠프장에 언제 도착할 예정인가요?",
          "캠프장에서 언제 출발할 예정인가요?",
          "캠프장에서 숙박하지 않아요",
          "중간에 나갔다가 다시 오거나 캠프장에서 자지 않는다면 적어 주세요.",
          "캠프장에 어떻게 가세요?",
          "교회에서 캠프장으로 가는 차량이에요. 타는 날을 모두 골라 주세요.",
          "캠프장에서 어떻게 돌아가세요?",
          "캠프장에서 교회로 돌아오는 차량이에요. 타는 날을 모두 골라 주세요.");

  static final PresetWording NEUTRAL =
      new PresetWording(
          "언제부터 참석하나요?",
          "언제까지 참석하나요?",
          "언제부터 참석할 예정인가요?",
          "언제까지 참석할 예정인가요?",
          "숙박하지 않아요",
          "중간에 나갔다가 다시 오거나 숙박하지 않는다면 적어 주세요.",
          "갈 때 어떻게 가세요?",
          "교회에서 출발하는 차량이에요. 타는 날을 모두 골라 주세요.",
          "올 때 어떻게 오세요?",
          "교회로 돌아오는 차량이에요. 타는 날을 모두 골라 주세요.");

  /** The wording for a stored {@code events.event_type}, or null for an event without a type. */
  public static PresetWording of(String eventType) {
    if (eventType == null || eventType.equals("RETREAT")) {
      return RETREAT;
    }
    if (eventType.equals("CAMP")) {
      return CAMP;
    }
    return NEUTRAL;
  }
}
