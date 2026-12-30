package app.scene.event.ask;

/** Ends the search with a sentence for the operator instead of a result. */
final class AskTold extends RuntimeException {

  private static final long serialVersionUID = 1L;

  AskTold(String say) {
    super(say, null, false, false);
  }

  String say() {
    return getMessage();
  }
}
