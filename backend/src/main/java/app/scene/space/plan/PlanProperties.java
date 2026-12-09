package app.scene.space.plan;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Plans (#889). {@code enforceLimits} false (default, {@code SCENE_PLANS_ENFORCELIMITS}): the plan
 * tab shows plans and usage, and creating an event is never refused for the plan. true: an
 * organization at its plan's limit of events in progress gets {@code 409 PLAN_LIMIT_REACHED}.
 */
@ConfigurationProperties("scene.plans")
public record PlanProperties(Boolean enforceLimits) {

  public PlanProperties {
    enforceLimits = enforceLimits != null && enforceLimits;
  }
}
