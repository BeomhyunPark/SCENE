package app.scene.identity.kakao;

import java.net.URI;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.HtmlUtils;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * The fake Kakao consent page ({@code local}, {@code test}, DEC-121 §6). The tester types a member
 * number; the same number is the same Kakao account. "동의하고 계속하기" returns to the callback with a
 * code, "취소" with {@code error=access_denied}, as Kakao does. 404 when real Kakao is set up.
 */
@RestController
@Profile({"local", "test"})
class FakeKakaoController {

  static final String CALLBACK = "/api/v1/public/kakao/callback";

  private final KakaoOidc kakao;

  FakeKakaoController(KakaoOidc kakao) {
    this.kakao = kakao;
  }

  @GetMapping(value = FakeKakaoOidc.AUTHORIZE_PATH, produces = MediaType.TEXT_HTML_VALUE)
  ResponseEntity<String> authorize(@RequestParam String state, @RequestParam String nonce) {
    if (!(kakao instanceof FakeKakaoOidc)) {
      return ResponseEntity.notFound().build();
    }
    String s = HtmlUtils.htmlEscape(state);
    String n = HtmlUtils.htmlEscape(nonce);
    String page =
        """
        <!doctype html><html lang="ko"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <title>가짜 카카오</title>
        <style>body{font-family:sans-serif;margin:24px;max-width:360px}
        input,button{font-size:16px;padding:10px;width:100%%;box-sizing:border-box;margin-top:8px}
        button{background:#FEE500;border:0;border-radius:8px}a{display:block;margin-top:16px}</style>
        </head><body>
        <h1 style="font-size:20px">가짜 카카오 (개발용)</h1>
        <p>카카오 회원번호를 넣어 주세요. 같은 번호는 같은 카카오 계정이에요.</p>
        <form method="get" action="%s">
        <input type="hidden" name="state" value="%s"><input type="hidden" name="nonce" value="%s">
        <input name="member" id="member" value="1001" inputmode="numeric" aria-label="카카오 회원번호">
        <button type="submit">동의하고 계속하기</button></form>
        <a href="%s?error=access_denied&amp;state=%s">취소</a>
        </body></html>
        """
            .formatted(FakeKakaoOidc.AUTHORIZE_PATH + "/approve", s, n, CALLBACK, s);
    return ResponseEntity.ok().contentType(MediaType.TEXT_HTML).body(page);
  }

  @GetMapping(FakeKakaoOidc.AUTHORIZE_PATH + "/approve")
  ResponseEntity<Void> approve(
      @RequestParam String state, @RequestParam String nonce, @RequestParam String member) {
    if (!(kakao instanceof FakeKakaoOidc fake)) {
      return ResponseEntity.notFound().build();
    }
    String memberNumber = member.strip();
    if (memberNumber.isEmpty() || memberNumber.length() > 64) {
      return ResponseEntity.badRequest().build();
    }
    URI back =
        UriComponentsBuilder.fromPath(CALLBACK)
            .queryParam("code", fake.grant(memberNumber, nonce))
            .queryParam("state", state)
            .encode()
            .build()
            .toUri();
    return ResponseEntity.status(HttpStatus.FOUND).location(back).build();
  }
}
