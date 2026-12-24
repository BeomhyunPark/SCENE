package app.scene.identity.passkey;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.yubico.webauthn.AssertionRequest;
import com.yubico.webauthn.AssertionResult;
import com.yubico.webauthn.FinishAssertionOptions;
import com.yubico.webauthn.FinishRegistrationOptions;
import com.yubico.webauthn.RegistrationResult;
import com.yubico.webauthn.RelyingParty;
import com.yubico.webauthn.StartAssertionOptions;
import com.yubico.webauthn.StartRegistrationOptions;
import com.yubico.webauthn.data.AuthenticatorSelectionCriteria;
import com.yubico.webauthn.data.ByteArray;
import com.yubico.webauthn.data.PublicKeyCredential;
import com.yubico.webauthn.data.PublicKeyCredentialCreationOptions;
import com.yubico.webauthn.data.RelyingPartyIdentity;
import com.yubico.webauthn.data.ResidentKeyRequirement;
import com.yubico.webauthn.data.UserIdentity;
import com.yubico.webauthn.data.UserVerificationRequirement;
import com.yubico.webauthn.data.exception.Base64UrlException;
import com.yubico.webauthn.exception.AssertionFailedException;
import com.yubico.webauthn.exception.RegistrationFailedException;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Registers and checks operator passkeys and keeps the session's passkey state (#1406). The
 * fingerprint, face or PIN is checked by the device ({@code userVerification = required}); the
 * server keeps the public key and checks the signature, the challenge, the site and the counter.
 */
@Service
public class PasskeyService {

  static final long CHALLENGE_MAX_AGE_MILLIS = 5 * 60_000;
  static final int LABEL_MAX = 60;

  private final PasskeyProperties properties;
  private final PasskeyMapper rows;
  private final AuditLogRepository audit;
  private final Clock clock;
  private final RelyingParty party;

  PasskeyService(
      PasskeyProperties properties,
      PasskeyMapper rows,
      PasskeyCredentials credentials,
      AuditLogRepository audit,
      Clock clock) {
    this.properties = properties;
    this.rows = rows;
    this.audit = audit;
    this.clock = clock;
    this.party =
        RelyingParty.builder()
            .identity(RelyingPartyIdentity.builder().id(properties.rpId()).name("SCENE").build())
            .credentialRepository(credentials)
            .origins(new HashSet<>(properties.origins()))
            .build();
  }

  public boolean required() {
    return properties.required();
  }

  public long idleMinutes() {
    return properties.idle().toMinutes();
  }

  /**
   * The session's state now. Thirty minutes without input locks a confirmed session, which then
   * needs the passkey again.
   */
  public PasskeyState state(UUID userId, HttpSession session) {
    Instant confirmed = PasskeySession.confirmedAt(session);
    if (confirmed != null) {
      Instant lastInput = PasskeySession.lastInputAt(session);
      Instant since = lastInput == null ? confirmed : lastInput;
      if (!clock.instant().isAfter(since.plus(properties.idle()))) {
        return PasskeyState.OK;
      }
      PasskeySession.lock(session);
    }
    return rows.findByUser(userId).isEmpty() ? PasskeyState.SETUP : PasskeyState.CONFIRM;
  }

  /** The operator touched the screen: the idle time starts again. Only an unlocked session. */
  public void input(HttpSession session) {
    PasskeySession.input(session, clock.instant());
  }

  public List<PasskeyRow> list(UUID userId) {
    return rows.findByUser(userId);
  }

  /**
   * Creation options for {@code navigator.credentials.create}. The first passkey needs only the
   * Google session; another one needs a confirmed session, so a stolen Google password alone cannot
   * add a key.
   */
  public String startRegistration(UUID userId, String accountName, HttpSession session) {
    PasskeyState state = state(userId, session);
    if (state == PasskeyState.CONFIRM) {
      throw new SceneException(ErrorCode.PASSKEY_REQUIRED);
    }
    List<PasskeyRow> existing = rows.findByUser(userId);
    PublicKeyCredentialCreationOptions options =
        party.startRegistration(
            StartRegistrationOptions.builder()
                .user(
                    UserIdentity.builder()
                        .name(accountName == null || accountName.isBlank() ? "SCENE" : accountName)
                        .displayName(
                            accountName == null || accountName.isBlank() ? "SCENE" : accountName)
                        .id(PasskeyCredentials.handle(userId))
                        .build())
                .authenticatorSelection(
                    AuthenticatorSelectionCriteria.builder()
                        .residentKey(ResidentKeyRequirement.PREFERRED)
                        .userVerification(UserVerificationRequirement.REQUIRED)
                        .build())
                .timeout(CHALLENGE_MAX_AGE_MILLIS)
                .build());
    try {
      PasskeySession.challenge(session, "create", options.toJson(), clock.instant());
      return options.toCredentialsCreateJson();
    } catch (JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
  }

  @Transactional
  public void finishRegistration(
      UUID userId, String responseJson, String label, HttpSession session) {
    Instant now = clock.instant();
    String requestJson =
        PasskeySession.takeChallenge(session, "create", now, CHALLENGE_MAX_AGE_MILLIS);
    if (requestJson == null) {
      throw new SceneException(ErrorCode.PASSKEY_FAILED);
    }
    RegistrationResult result;
    try {
      PublicKeyCredentialCreationOptions request =
          PublicKeyCredentialCreationOptions.fromJson(requestJson);
      if (!PasskeyCredentials.handle(userId).equals(request.getUser().getId())) {
        throw new SceneException(ErrorCode.PASSKEY_FAILED);
      }
      result =
          party.finishRegistration(
              FinishRegistrationOptions.builder()
                  .request(request)
                  .response(PublicKeyCredential.parseRegistrationResponseJson(responseJson))
                  .build());
    } catch (RegistrationFailedException | IOException e) {
      throw new SceneException(ErrorCode.PASSKEY_FAILED);
    }
    if (!result.isUserVerified()) {
      throw new SceneException(ErrorCode.PASSKEY_FAILED);
    }
    byte[] id = result.getKeyId().getId().getBytes();
    if (rows.find(id) != null) {
      throw new SceneException(ErrorCode.PASSKEY_FAILED);
    }
    rows.insert(
        new PasskeyRow(
            id,
            userId,
            result.getPublicKeyCose().getBytes(),
            result.getSignatureCount(),
            label(label),
            now,
            null));
    audit.save(null, null, userId, AuditActions.PASSKEY_ADDED, "{}", now);
    PasskeySession.confirm(session, now);
  }

  /** Request options for {@code navigator.credentials.get}, limited to this account's keys. */
  public String startConfirm(UUID userId, HttpSession session) {
    if (rows.findByUser(userId).isEmpty()) {
      throw new SceneException(ErrorCode.PASSKEY_REQUIRED);
    }
    AssertionRequest request =
        party.startAssertion(
            StartAssertionOptions.builder()
                .username(userId.toString())
                .userVerification(UserVerificationRequirement.REQUIRED)
                .timeout(CHALLENGE_MAX_AGE_MILLIS)
                .build());
    try {
      PasskeySession.challenge(session, "get", request.toJson(), clock.instant());
      return request.toCredentialsGetJson();
    } catch (JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
  }

  @Transactional
  public void finishConfirm(UUID userId, String responseJson, HttpSession session) {
    Instant now = clock.instant();
    String requestJson =
        PasskeySession.takeChallenge(session, "get", now, CHALLENGE_MAX_AGE_MILLIS);
    if (requestJson == null) {
      throw new SceneException(ErrorCode.PASSKEY_FAILED);
    }
    AssertionResult result;
    try {
      result =
          party.finishAssertion(
              FinishAssertionOptions.builder()
                  .request(AssertionRequest.fromJson(requestJson))
                  .response(PublicKeyCredential.parseAssertionResponseJson(responseJson))
                  .build());
    } catch (AssertionFailedException | IOException e) {
      throw new SceneException(ErrorCode.PASSKEY_FAILED);
    }
    if (!result.isSuccess()
        || !result.isUserVerified()
        || !PasskeyCredentials.handle(userId).equals(result.getCredential().getUserHandle())) {
      throw new SceneException(ErrorCode.PASSKEY_FAILED);
    }
    rows.used(result.getCredential().getCredentialId().getBytes(), result.getSignatureCount(), now);
    PasskeySession.confirm(session, now);
  }

  /** Removes one of the operator's own keys. Only from a confirmed session. */
  @Transactional
  public void delete(UUID userId, String credentialId, HttpSession session) {
    if (state(userId, session) != PasskeyState.OK) {
      throw new SceneException(ErrorCode.PASSKEY_REQUIRED);
    }
    byte[] id;
    try {
      id = ByteArray.fromBase64Url(credentialId).getBytes();
    } catch (Base64UrlException e) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (rows.delete(userId, id) == 0) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    audit.save(null, null, userId, AuditActions.PASSKEY_REMOVED, "{}", clock.instant());
  }

  static String label(String label) {
    if (label == null) {
      return null;
    }
    String cleaned = label.replaceAll("\\p{Cntrl}", "").strip();
    if (cleaned.isEmpty()) {
      return null;
    }
    return cleaned.length() <= LABEL_MAX ? cleaned : cleaned.substring(0, LABEL_MAX);
  }
}
