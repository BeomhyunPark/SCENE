import "./TermsAgreeCheck.css";

/** The one 이용약관 checkbox an organization's representative ticks (V82). "보기" opens /terms beside. */
export function TermsAgreeCheck({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="terms-agree">
      <label className="terms-agree__label">
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        이용약관·개인정보 처리 위탁 동의 (필수)
      </label>
      <a className="terms-agree__view" href="/terms" target="_blank" rel="noreferrer">
        보기
      </a>
    </div>
  );
}
