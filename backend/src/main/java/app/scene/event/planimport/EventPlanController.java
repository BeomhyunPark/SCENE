package app.scene.event.planimport;

import app.scene.ai.AiEventStream;
import app.scene.common.error.AppErrors;
import app.scene.common.error.SceneException;
import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 기획서로 행사 만들기 (DEC-191, api.md "기획서로 행사 만들기"). Operator session and CSRF. No audit: nothing is
 * saved here.
 *
 * <ul>
 *   <li>{@code POST /api/v1/operator/spaces/{spaceId}/event-plan/stream}: {@code {text, images}} →
 *       {@code info}, {@code schedule}, {@code task}, {@code question} and {@code form} as
 *       server-sent events ({@link AiEventStream}). A failure before the first one is a problem
 *       response; after it, a {@code failed} event.
 * </ul>
 */
@RestController
public class EventPlanController {

  private final EventPlanImport plans;
  private final JsonMapper json;
  private final AppErrors errors;

  public EventPlanController(EventPlanImport plans, JsonMapper json, AppErrors errors) {
    this.plans = plans;
    this.json = json;
    this.errors = errors;
  }

  @PostMapping("/api/v1/operator/spaces/{spaceId}/event-plan/stream")
  void read(
      @PathVariable UUID spaceId,
      @RequestBody(required = false) JsonNode body,
      HttpServletRequest request,
      HttpServletResponse response) {
    UUID actorId =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    AiEventStream stream = new AiEventStream(response, json);
    try {
      plans.read(actorId, spaceId, body, stream::item);
      stream.done();
    } catch (SceneException e) {
      if (!stream.started()) {
        throw e;
      }
      errors.record(e, request);
      stream.failed(e.code().name());
    }
  }
}
