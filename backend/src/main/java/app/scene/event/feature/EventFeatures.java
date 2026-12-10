package app.scene.event.feature;

import java.util.List;

/**
 * Operator read and write body ({@code GET·PUT·DELETE …/features}): the keys of the features that
 * are on, in {@link EventFeature} order.
 */
public record EventFeatures(List<String> features) {}
