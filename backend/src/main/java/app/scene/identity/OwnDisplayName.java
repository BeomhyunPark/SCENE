package app.scene.identity;

/**
 * {@code displayName} is what others see (event name, else organization name, else Google name).
 * {@code customName} is the name set at this level, or null when it follows the level above.
 */
public record OwnDisplayName(String displayName, String customName) {}
