package app.scene.event.team;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.util.Map;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * Where a body puts an operator (#1273): a team ({@code teamId}, as a STAFF), 미배정 ({@code
 * unassigned: true}, as a STAFF, seeing almost nothing until the OWNER moves them), or the 준비팀 with
 * {@code role}, null when the body names none. A MANAGER is always the 준비팀.
 */
public record Placement(UUID teamId, boolean unassigned, String role) {

  public static final String UNASSIGNED_FIELD = "unassigned";
  private static final String STAFF = "STAFF";

  /**
   * Reads {@code teamId}, {@code unassigned} and {@code role}. With {@code unassignedByDefault} (an
   * event with 팀 on), a body that names no team, says nothing of {@code unassigned} and is not a
   * MANAGER puts the operator in 미배정.
   */
  public static Placement read(JsonNode body, boolean unassignedByDefault) {
    UUID teamId = TeamService.optionalTeam(body);
    Boolean unassigned = optionalBoolean(body);
    String role = optionalRole(body);
    if (teamId != null) {
      if (Boolean.TRUE.equals(unassigned)) {
        throw invalid(UNASSIGNED_FIELD);
      }
      if (role != null && !STAFF.equals(role)) {
        throw invalid(TeamScope.TEAM_FIELD);
      }
      return new Placement(teamId, false, STAFF);
    }
    if (Boolean.TRUE.equals(unassigned)
        || (unassigned == null && unassignedByDefault && !"MANAGER".equals(role))) {
      if (role != null && !STAFF.equals(role)) {
        throw invalid(UNASSIGNED_FIELD);
      }
      return new Placement(null, true, STAFF);
    }
    return new Placement(null, false, role);
  }

  private static Boolean optionalBoolean(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get(UNASSIGNED_FIELD);
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isBoolean()) {
      throw invalid(UNASSIGNED_FIELD);
    }
    return node.asBoolean();
  }

  private static String optionalRole(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("role");
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString() || node.asString().isBlank()) {
      throw invalid("role");
    }
    return node.asString();
  }

  static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
