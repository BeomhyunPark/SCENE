package app.scene.identity;

import app.scene.common.security.SecurityProperties;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Shows Google's account chooser on the first Google sign-in after a SCENE logout, and only then
 * (#537). Everyday sign-in goes straight in with the browser's Google account. Logout, including 계정
 * 바꾸기 on the invitation screen, leaves a {@value #COOKIE} cookie that lasts until the browser
 * closes. The next authorization request adds {@code prompt=select_account} and removes the cookie.
 */
final class AccountChoiceAfterLogout {

  static final String COOKIE = "SCENE_PICK_ACCOUNT";
  private static final String AUTHORIZATION_PATH =
      OAuth2AuthorizationRequestRedirectFilter.DEFAULT_AUTHORIZATION_REQUEST_BASE_URI + "/";

  private AccountChoiceAfterLogout() {}

  /** The {@code Set-Cookie} value a logout sends. No {@code Max-Age}: it ends with the browser. */
  static String markCookie(SecurityProperties security) {
    return cookie(security, "1").build().toString();
  }

  private static ResponseCookie.ResponseCookieBuilder cookie(
      SecurityProperties security, String value) {
    return ResponseCookie.from(COOKIE, value)
        .httpOnly(true)
        .secure(true)
        .sameSite(security.session().sameSite())
        .path("/");
  }

  static boolean marked(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) {
      return false;
    }
    for (Cookie cookie : cookies) {
      if (COOKIE.equals(cookie.getName())) {
        return true;
      }
    }
    return false;
  }

  /** Adds {@code prompt=select_account} when the request carries the logout mark. */
  static OAuth2AuthorizationRequestResolver resolver(ClientRegistrationRepository registrations) {
    DefaultOAuth2AuthorizationRequestResolver base =
        new DefaultOAuth2AuthorizationRequestResolver(
            registrations,
            OAuth2AuthorizationRequestRedirectFilter.DEFAULT_AUTHORIZATION_REQUEST_BASE_URI);
    return new OAuth2AuthorizationRequestResolver() {
      @Override
      public OAuth2AuthorizationRequest resolve(HttpServletRequest request) {
        return chooseIfMarked(request, base.resolve(request));
      }

      @Override
      public OAuth2AuthorizationRequest resolve(
          HttpServletRequest request, String clientRegistrationId) {
        return chooseIfMarked(request, base.resolve(request, clientRegistrationId));
      }
    };
  }

  private static OAuth2AuthorizationRequest chooseIfMarked(
      HttpServletRequest request, OAuth2AuthorizationRequest authorization) {
    if (authorization == null || !marked(request)) {
      return authorization;
    }
    return OAuth2AuthorizationRequest.from(authorization)
        .additionalParameters(params -> params.put("prompt", "select_account"))
        .build();
  }

  /** Removes the mark on the authorization request that used it. */
  static final class ClearFilter extends OncePerRequestFilter {

    private final SecurityProperties security;

    ClearFilter(SecurityProperties security) {
      this.security = security;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
      return !request.getRequestURI().startsWith(AUTHORIZATION_PATH) || !marked(request);
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request, HttpServletResponse response, FilterChain chain)
        throws ServletException, IOException {
      response.addHeader(
          HttpHeaders.SET_COOKIE, cookie(security, "").maxAge(Duration.ZERO).build().toString());
      chain.doFilter(request, response);
    }
  }
}
