/**
 * Why the participant screen closed: logout, the person's own withdraw (#817), or a session that
 * ended elsewhere. The sign-in screen titles itself by it.
 */
export type LeaveKind = "logout" | "withdrawn" | "lost";
