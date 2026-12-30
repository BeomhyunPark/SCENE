package app.scene.event.design;

/** One stored design. {@code document} is the JSON text. */
public record EventDesignRow(String document, int version) {}
