package app.scene.event.checkin;

import java.util.List;

/** Batch check-in or departure body (DEC-135): one item per person, in the order judged. */
public record BatchResult<T>(List<T> items) {}
