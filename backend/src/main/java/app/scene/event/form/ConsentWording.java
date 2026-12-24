package app.scene.event.form;

import app.scene.event.feature.EventFeature;
import app.scene.event.lifecycle.EventWords;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * What the generated 개인정보 동의 question says the answers are used for (DEC-146). It names only what
 * this event does: 반 배정 while 조 편성 is on, 숙박·식사·이동 while the feature is on or the form asks them.
 * 수련회 and an event without a type keep the sentence they always had.
 */
public final class ConsentWording {

  static final String RETREAT = "적은 정보는 신청 접수와 행사 운영(조 배정, 숙박·식사·이동 준비, 현장 확인)에만 사용해요.";

  private ConsentWording() {}

  public static String of(
      String eventType, FormSetup setup, Set<EventFeature> features, EventWords.Group group) {
    if (eventType == null || eventType.equals("RETREAT")) {
      return RETREAT;
    }
    List<String> uses = new ArrayList<>();
    if (features.contains(EventFeature.GROUPS)) {
      uses.add(group.word + " 배정");
    }
    List<String> prepared = new ArrayList<>();
    if (features.contains(EventFeature.ROOMS) || setup.noLodging()) {
      prepared.add("숙박");
    }
    if (features.contains(EventFeature.MEALS)) {
      prepared.add("식사");
    }
    if (features.contains(EventFeature.RIDES) || setup.anyTransport()) {
      prepared.add("이동");
    }
    if (!prepared.isEmpty()) {
      uses.add(String.join("·", prepared) + " 준비");
    }
    uses.add("현장 확인");
    // "등": a feature turned on after the form was made is event operation too.
    return "적은 정보는 신청 접수와 행사 운영(" + String.join(", ", uses) + " 등)에만 사용해요.";
  }
}
