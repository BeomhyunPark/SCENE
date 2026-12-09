package app.scene.space.plan;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.tenant.OperatorAccess;
import app.scene.common.tenant.SpaceMembership;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * An organization's plan (#889). There is no payment yet, so every organization is on {@link
 * Plan#FREE}; when paid plans start the current plan is stored per space and read here.
 */
@Component
@EnableConfigurationProperties(PlanProperties.class)
public class SpacePlans {

  private final OperatorAccess access;
  private final SpacePlanMapper mapper;
  private final PlanProperties properties;

  public SpacePlans(OperatorAccess access, SpacePlanMapper mapper, PlanProperties properties) {
    this.access = access;
    this.mapper = mapper;
    this.properties = properties;
  }

  /** The plan tab. Only an active OWNER of the organization reads it. */
  @Transactional(readOnly = true)
  public SpacePlanView view(UUID actorId, UUID spaceId) {
    requireOwner(actorId, spaceId);
    return new SpacePlanView(
        current(spaceId).name(),
        mapper.countActiveEvents(spaceId),
        properties.enforceLimits(),
        Plan.YEARLY_DISCOUNT_PERCENT,
        Arrays.stream(Plan.values()).map(SpacePlanView.Item::of).toList());
  }

  /**
   * {@code 409 PLAN_LIMIT_REACHED} ({@code plan}, {@code limit}) when limits are enforced and the
   * organization already has as many events in progress as its plan allows. Called before a new
   * event is stored.
   */
  public void ensureCanCreateEvent(UUID spaceId) {
    if (!properties.enforceLimits()) {
      return;
    }
    Plan plan = current(spaceId);
    Integer limit = plan.activeEventLimit();
    if (limit == null || mapper.countActiveEvents(spaceId) < limit) {
      return;
    }
    Map<String, Object> details = new LinkedHashMap<>();
    details.put("plan", plan.name());
    details.put("limit", limit);
    throw new SceneException(ErrorCode.PLAN_LIMIT_REACHED, details);
  }

  Plan current(UUID spaceId) {
    return Plan.FREE;
  }

  private void requireOwner(UUID actorId, UUID spaceId) {
    SpaceMembership membership = access.spaceMembership(actorId, spaceId);
    switch (membership.kind()) {
      case ABSENT -> throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
      case ENDED -> throw new SceneException(ErrorCode.NOT_A_MEMBER);
      case ACTIVE -> {
        if (!SpaceMembership.OWNER.equals(membership.role())) {
          throw new SceneException(ErrorCode.FORBIDDEN);
        }
      }
    }
  }
}
