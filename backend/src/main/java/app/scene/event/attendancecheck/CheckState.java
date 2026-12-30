package app.scene.event.attendancecheck;

/**
 * Where one asked participant stands in 참석 확인 (DEC-180 §3). The wire value is the enum name.
 *
 * <ul>
 *   <li>{@code SAME}: pressed 변경 없음.
 *   <li>{@code EDITED}: changed their application after the check began, or an operator changed it
 *       for them after they pressed 변경 있음.
 *   <li>{@code CHANGING}: pressed 변경 있음 and nothing is changed yet.
 *   <li>{@code NONE}: no answer.
 * </ul>
 */
public enum CheckState {
  SAME,
  EDITED,
  CHANGING,
  NONE
}
