package app.scene.identity;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The screen says someone is using it (#1406). {@link OperatorIdleLock} counts the request. */
@RestController
class OperatorActivityController {

  @PostMapping("/api/v1/operator/activity")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  void activity() {}
}
