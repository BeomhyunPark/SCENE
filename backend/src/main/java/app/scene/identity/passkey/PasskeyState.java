package app.scene.identity.passkey;

/** Where a signed-in operator's session stands with the passkey step. */
public enum PasskeyState {
  /** No passkey yet: register one on this device. */
  SETUP,
  /** Confirm with a passkey: a new session, or 30 minutes without input. */
  CONFIRM,
  OK
}
