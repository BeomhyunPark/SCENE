import { mapHref, telHref } from "../../../api/emergencyContacts";
import { isLocalTime } from "../../eventTimeZone";
import { MapPinIcon, PhoneIcon } from "../../Icon";
import { HomeCard } from "../HomeCard";
import { useParticipantHomeQuery } from "../homeQuery";
import { useParticipantFeed } from "../participantFeed";
import "./EmergencyCard.css";

/**
 * 비상 연락 (DEC-160): the operator's lines at the bottom of home, each with a call button and, with
 * an address, a map button. It rides on `home`, so the offline copy (#549) keeps it. No card while
 * there is no line, and none once the event has ended (the server sends none).
 */
export function EmergencyCard() {
  const { eventId } = useParticipantFeed();
  const query = useParticipantHomeQuery(eventId);
  const contacts = query.data?.emergencyContacts ?? [];
  if (contacts.length === 0) return null;
  const abroad = isLocalTime(query.data?.event.timeZone);
  return (
    <HomeCard title="비상 연락">
      <ul className="participant-emergency">
        {contacts.map((contact, index) => (
          <li key={index} className="participant-emergency__row">
            <div className="participant-emergency__text">
              <span className="participant-emergency__name">{contact.name}</span>
              {contact.address ? <span className="participant-emergency__sub">{contact.address}</span> : null}
              {contact.phone ? (
                <span className="participant-emergency__sub participant-emergency__phone">{contact.phone}</span>
              ) : null}
            </div>
            <div className="participant-emergency__buttons">
              {contact.address ? (
                <a
                  className="participant-emergency__button"
                  href={mapHref(contact.address, abroad)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${contact.name} 지도`}
                >
                  <MapPinIcon />
                </a>
              ) : null}
              {contact.phone ? (
                <a
                  className="participant-emergency__button participant-emergency__button--call"
                  href={telHref(contact.phone)}
                  aria-label={`${contact.name} 전화`}
                >
                  <PhoneIcon />
                </a>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </HomeCard>
  );
}
