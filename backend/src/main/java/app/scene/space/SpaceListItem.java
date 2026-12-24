package app.scene.space;

import java.util.UUID;

/**
 * One space the caller still belongs to. {@code role} is that caller's membership role. {@code
 * termsAgreed} is whether the space agreed to the current 이용약관 (V82); the screen asks an {@code
 * OWNER} when it is false.
 */
public record SpaceListItem(UUID spaceId, String name, String role, boolean termsAgreed) {}
