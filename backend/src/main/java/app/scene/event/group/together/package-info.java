/**
 * 꼭 같은 조 (DEC-126 §11): pairs that group auto assignment always puts in one group. Not secret: any
 * operator with {@code GROUP_WRITE} reads and edits them. Separate from the pairs kept apart
 * (DEC-125), which stay with their own key.
 */
package app.scene.event.group.together;
