/**
 * Event trash (#888): an organization owner or admin moves an ended event to the trash, restores
 * it, and the trash is emptied 30 days later. A trashed event is hidden from every list, detail,
 * participant and entry path by {@code deleted_at IS NULL} in those queries.
 */
package app.scene.event.trash;
