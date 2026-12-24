package app.scene.event.feature;

import java.util.Optional;

/**
 * Features an operator turns on per event (DEC-120, #1003). The base menus (home, participation,
 * notices, schedule, operators, settings) are not features: every event has them. Turning a feature
 * off hides it and keeps its data, so turning it on again brings the work back.
 */
public enum EventFeature {
  /** 조 편성. */
  GROUPS("groups"),
  /** 숙소. */
  ROOMS("rooms"),
  /** 식수 현황. */
  MEALS("meals"),
  /** 차량. */
  RIDES("rides"),
  /** 현장 체크인·귀가 확인. */
  CHECKIN("checkin"),
  /** 준비 업무. */
  TASKS("tasks"),
  /** 설문·회고. */
  WRAPUP("wrapup"),
  /** 회비 (DEC-132): the fee, 입금 안내 and per-person 입금 확인. */
  FEES("fees"),
  /** 팀 (#1273): teams such as 방송팀 next to the 준비팀, each with its own tasks. */
  TEAMS("teams"),
  /** 질문 (DEC-157): participants ask in the app, operators answer, and 자주 묻는 질문 for everyone. */
  QUESTIONS("questions"),
  /** 지출 (DEC-159): receipts photographed as they come, and the 정산표 after the event. */
  EXPENSES("expenses");

  private final String key;

  EventFeature(String key) {
    this.key = key;
  }

  /** The key in API bodies and in {@code event_features.feature}. */
  public String key() {
    return key;
  }

  public static Optional<EventFeature> find(String key) {
    for (EventFeature feature : values()) {
      if (feature.key.equals(key)) {
        return Optional.of(feature);
      }
    }
    return Optional.empty();
  }
}
