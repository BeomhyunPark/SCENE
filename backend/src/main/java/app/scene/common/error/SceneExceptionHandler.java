package app.scene.common.error;

import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * RFC 9457 body for {@link SceneException} and request-shape failures. Ordered ahead of Boot's
 * problem-details advice so the stable {@code code} is present.
 */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
public class SceneExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(SceneExceptionHandler.class);

  private final AppErrors failures;

  SceneExceptionHandler(AppErrors failures) {
    this.failures = failures;
  }

  @ExceptionHandler(SceneException.class)
  ResponseEntity<ProblemDetail> scene(SceneException exception, HttpServletRequest request) {
    failures.record(exception, request);
    ProblemDetail problem = ProblemBodies.of(exception.code(), request);
    List<Map<String, String>> errors = new ArrayList<>();
    for (Map.Entry<String, Object> entry : exception.details().entrySet()) {
      if ("field".equals(entry.getKey()) && entry.getValue() instanceof String field) {
        errors.add(Map.of("field", field));
        continue;
      }
      if (isSafeExtension(entry.getValue())) {
        problem.setProperty(entry.getKey(), entry.getValue());
      }
    }
    if (!errors.isEmpty()) {
      problem.setProperty("errors", errors);
    }
    return response(problem);
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<ProblemDetail> invalidBody(
      MethodArgumentNotValidException exception, HttpServletRequest request) {
    ProblemDetail problem = ProblemBodies.of(ErrorCode.VALIDATION_FAILED, request);
    List<Map<String, String>> errors = new ArrayList<>();
    exception
        .getBindingResult()
        .getFieldErrors()
        .forEach(
            fieldError -> {
              Map<String, String> error = new LinkedHashMap<>();
              error.put("field", fieldError.getField());
              error.put("code", fieldCode(fieldError.getCode()));
              if (fieldError.getDefaultMessage() != null) {
                error.put("message", fieldError.getDefaultMessage());
              }
              errors.add(error);
            });
    problem.setProperty("errors", errors);
    return response(problem);
  }

  @ExceptionHandler({
    HttpMessageNotReadableException.class,
    MissingServletRequestParameterException.class,
    MethodArgumentTypeMismatchException.class,
    HandlerMethodValidationException.class
  })
  ResponseEntity<ProblemDetail> malformed(HttpServletRequest request) {
    return response(ProblemBodies.of(ErrorCode.VALIDATION_FAILED, request));
  }

  /** A path with no controller. The catch-all must not turn this into a 500. */
  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<ProblemDetail> missing(HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.NOT_FOUND);
    problem.setTitle("Not Found");
    problem.setDetail("없는 주소예요.");
    problem.setProperty("traceId", ProblemBodies.traceId(request));
    return response(problem);
  }

  /**
   * Catch-all. A Spring exception that carries its own 4xx status ({@link ErrorResponse}) is a
   * client mistake, not a server failure: it keeps that status and its headers (405 needs {@code
   * Allow}) and is not logged as an error. The detail is a fixed sentence, never the exception
   * text. Everything else, including a 5xx {@link ErrorResponse}, is an unexpected 500.
   */
  @ExceptionHandler(Exception.class)
  ResponseEntity<ProblemDetail> unexpected(Exception exception, HttpServletRequest request) {
    if (exception instanceof ErrorResponse errorResponse
        && errorResponse.getStatusCode().is4xxClientError()) {
      return clientError(errorResponse, request);
    }
    log.error("Unhandled request failure", exception);
    failures.record(exception, request);
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.INTERNAL_SERVER_ERROR);
    problem.setType(URI.create("urn:scene:problem:unexpected"));
    problem.setTitle("Unexpected error");
    problem.setDetail("처리하지 못했어요.");
    problem.setProperty("traceId", ProblemBodies.traceId(request));
    return response(problem);
  }

  private static ResponseEntity<ProblemDetail> clientError(
      ErrorResponse errorResponse, HttpServletRequest request) {
    HttpStatusCode status = errorResponse.getStatusCode();
    ProblemDetail problem = ProblemDetail.forStatus(status);
    HttpStatus known = HttpStatus.resolve(status.value());
    if (known != null) {
      problem.setTitle(known.getReasonPhrase());
    }
    problem.setDetail(clientErrorDetail(known));
    problem.setProperty("traceId", ProblemBodies.traceId(request));
    return ResponseEntity.status(status)
        .headers(errorResponse.getHeaders())
        .header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_PROBLEM_JSON_VALUE)
        .body(problem);
  }

  private static String clientErrorDetail(HttpStatus status) {
    if (status == HttpStatus.METHOD_NOT_ALLOWED) {
      return "이 경로에서 허용하지 않는 메서드입니다.";
    }
    if (status == HttpStatus.UNSUPPORTED_MEDIA_TYPE) {
      return "지원하지 않는 Content-Type입니다.";
    }
    if (status == HttpStatus.NOT_ACCEPTABLE) {
      return "요청한 Accept 형식으로 응답할 수 없습니다.";
    }
    return "처리할 수 없어요.";
  }

  private static ResponseEntity<ProblemDetail> response(ProblemDetail problem) {
    return ResponseEntity.status(problem.getStatus())
        .header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_PROBLEM_JSON_VALUE)
        .body(problem);
  }

  /** Field-level code. Blank and null constraints share the contract example's REQUIRED. */
  private static String fieldCode(String springCode) {
    if (springCode == null) {
      return "INVALID";
    }
    if ("NotNull".equals(springCode)
        || "NotBlank".equals(springCode)
        || "NotEmpty".equals(springCode)) {
      return "REQUIRED";
    }
    return springCode;
  }

  private static boolean isSafeExtension(Object value) {
    return value instanceof String
        || value instanceof Number
        || value instanceof Boolean
        || value instanceof Map<?, ?>
        || value instanceof List<?>;
  }
}
