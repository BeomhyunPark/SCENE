import { Link } from "react-router";
import symbol from "../assets/scene-symbol-header.svg";

/**
 * The top-left of the operator sidebar and phone drawer: SCENE on the organization's screens, the
 * organization's name inside one of its events, so the event reads as a place inside it. Both lead to the
 * organization's event list.
 */
export function OperatorBrand({ spaceName, inEvent, onClick }: { spaceName?: string; inEvent: boolean; onClick?: () => void }) {
  if (inEvent) {
    const name = spaceName || "행사 목록";
    return (
      <Link className="operator-shell__logo operator-shell__logo--space" to="/events" title={name} onClick={onClick}>
        <span className="operator-shell__space-name">{name}</span>
      </Link>
    );
  }
  return (
    <Link className="operator-shell__logo" to="/events" aria-label="SCENE 홈" onClick={onClick}>
      <img src={symbol} alt="" width={36} height={36} aria-hidden="true" />
      <span className="scene-wordmark">SCENE</span>
    </Link>
  );
}
