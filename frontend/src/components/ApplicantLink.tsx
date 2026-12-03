import type { ReactNode } from "react";
import { Link, useLocation, useParams } from "react-router";
import type { ApplicantFrom } from "./applicantBack";
import "./ApplicantLink.css";

/**
 * A participant's name that opens the one 신청 상세 (`/events/:eventId/participants/:applicationId`) from
 * any screen: 현장 운영, 조 편성, 숙소 (I6 #348). The detail's back arrow returns to the screen it came
 * from. Without an application id (an older server) the name stays plain text.
 */
export function ApplicantLink({
  applicationId,
  className,
  id,
  children,
}: {
  applicationId: string | null;
  className?: string;
  id?: string;
  children: ReactNode;
}) {
  const { eventId = "" } = useParams();
  const location = useLocation();
  if (!applicationId || !eventId) return (
      <span className={className} id={id}>
        {children}
      </span>
    );
  const from: ApplicantFrom = { from: `${location.pathname}${location.search}` };
  return (
    <Link
      id={id}
      className={`applicant-link scene-press scene-press--text${className ? ` ${className}` : ""}`}
      to={`/events/${eventId}/participants/${applicationId}`}
      state={from}
    >
      {children}
    </Link>
  );
}

/**
 * On a pickable 미배정 card the name picks the person, so a small link beside it opens the same 신청 상세
 * (I6 #348, user decision 2026-12-03). Nothing without an application id.
 */
export function ApplicantDetailLink({ applicationId, label }: { applicationId: string | null; label: string }) {
  const { eventId = "" } = useParams();
  const location = useLocation();
  if (!applicationId || !eventId) return null;
  const from: ApplicantFrom = { from: `${location.pathname}${location.search}` };
  return (
    <Link
      className="applicant-detail-link scene-press scene-press--quiet"
      to={`/events/${eventId}/participants/${applicationId}`}
      state={from}
      aria-label={`${label} 신청 보기`}
      title="신청 보기"
    >
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="4" y="2.5" width="12" height="15" rx="2" stroke="currentColor" strokeWidth="1.6" />
        <path d="M7 7h6M7 10h6M7 13h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </Link>
  );
}
