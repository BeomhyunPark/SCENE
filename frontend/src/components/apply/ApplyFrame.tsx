import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { PublicFormEvent } from "../../api/applications";
import { posterUrl } from "../../api/shareCard";
import { ConfirmDialog } from "../ConfirmDialog";
import symbol from "../../assets/scene-symbol-header.svg";
import { eventPeriod } from "./eventPeriod";
import "../ParticipantGate.css";
import "./ApplyFrame.css";

/** The apply page: the event's name, days, and place on top, the operator's start notice (#1374), then the cards. */
export function ApplyFrame({
  event,
  notice,
  full = false,
  poster = false,
  children,
}: {
  event: PublicFormEvent | null;
  notice: string | null;
  /** 정원이 찼어요 (DEC-158): a new applicant would wait for a seat. */
  full?: boolean;
  /** The first screen shows the poster (DEC-174); while answering, the questions start higher. */
  poster?: boolean;
  children: ReactNode;
}) {
  const posterId = poster ? (event?.posterId ?? null) : null;
  const period = event ? eventPeriod(event.startDate, event.endDate, event.dates) : null;
  return (
    <div className="participant-gate apply">
      <header className="participant-gate__header">
        <Link className="participant-gate__brand" to="/">
          <img src={symbol} alt="" width={32} height={32} aria-hidden="true" />
          <span className="scene-wordmark">SCENE</span>
        </Link>
      </header>
      <section className={`apply-hero${posterId ? " apply-hero--poster" : ""}`}>
        {posterId ? <span className="apply-hero__backdrop" style={{ backgroundImage: `url(${posterUrl(posterId)})` }} /> : null}
        <div className="apply-hero__inner">
          {posterId ? <Poster posterId={posterId} name={event?.name ?? ""} /> : null}
          <div className="apply-hero__text">
          <p className="apply-hero__kicker">참가 신청</p>
          <h1 className="apply-hero__title">{event?.name ?? "참가 신청"}</h1>
          {period || event?.place ? (
            <ul className="apply-hero__meta">
              {period ? (
                <li>
                  <CalendarIcon />
                  {period}
                </li>
              ) : null}
              {event?.place ? (
                <li>
                  <PlaceIcon />
                  {event.place}
                </li>
              ) : null}
            </ul>
          ) : null}
          </div>
        </div>
      </section>
      <main className="apply__main">
        {full ? (
          <p className="apply-full" role="status">
            정원이 찼어요. 지금 신청하면 대기로 받아요.
          </p>
        ) : null}
        {notice ? (
          <ApplyCard title="안내">
            <p className="apply-notice">{notice}</p>
          </ApplyCard>
        ) : null}
        {children}
      </main>
      <footer className="apply-footer">
        <Link className="apply-footer__link" to="/privacy">
          개인정보처리방침
        </Link>
      </footer>
    </div>
  );
}

/** The poster in the band; a tap shows it as large as the screen allows, for the small print. */
function Poster({ posterId, name }: { posterId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const alt = `${name} 포스터`;
  return (
    <>
      <button type="button" className="apply-hero__poster" aria-label={`${alt} 크게 보기`} onClick={() => setOpen(true)}>
        <img src={posterUrl(posterId)} alt="" />
      </button>
      {open ? (
        <ConfirmDialog title="포스터" dismiss="닫기" touch scroll onClose={() => setOpen(false)}>
          <img className="apply-poster-full" src={posterUrl(posterId)} alt={alt} />
        </ConfirmDialog>
      ) : null}
    </>
  );
}

/** One numbered card of the form. */
export function ApplyCard({ number, title, children }: { number?: number; title?: string; children: ReactNode }) {
  return (
    <section className="apply-card">
      {title ? (
        <h2 className="apply-card__title">
          {number ? <span className="apply-card__number">{number}</span> : null}
          {title}
        </h2>
      ) : null}
      {children}
    </section>
  );
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}

function PlaceIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
      <path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" />
      <circle cx="12" cy="9" r="2.5" />
    </svg>
  );
}
