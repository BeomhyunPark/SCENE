package app.scene.event.aicontext;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;

/**
 * Labels that name personal or sensitive information: names, contacts, addresses, birth dates, and
 * the keywords of frontend/src/ai/fieldPrivacy (keep the two lists together). A question with such
 * a label is not described to the model and its answers are not looked up.
 */
public final class PrivateLabels {

  private static final List<String> WORDS =
      List.of(
          "이름", "성명", "연락처", "전화", "휴대폰", "핸드폰", "이메일", "메일", "주소", "메모", "생년월일", "생일", "보호자", "주민",
          "외국인등록", "여권", "운전면허", "계좌", "카드번호", "신용카드", "신분증", "건강", "질병", "병력", "지병", "복용약", "약복용",
          "약물", "알레르기", "장애", "정신", "임신", "종교", "신앙", "정치", "정당", "노조", "성생활", "성적지향", "범죄", "전과");

  private PrivateLabels() {}

  public static boolean contains(String label) {
    String normalized = normalize(label);
    return WORDS.stream().anyMatch(word -> normalized.contains(normalize(word)));
  }

  private static String normalize(String value) {
    return Normalizer.normalize(value, Normalizer.Form.NFC)
        .toLowerCase(Locale.ROOT)
        .replaceAll("[\\s\\p{P}\\p{S}]", "");
  }
}
