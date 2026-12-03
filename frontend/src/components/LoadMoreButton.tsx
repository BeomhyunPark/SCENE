import type { ReactNode } from "react";
import "./LoadMoreButton.css";

type LoadMoreButtonProps = {
  /** True while the next page is being fetched; the button stays in place and shows progress. */
  loading: boolean;
  onClick: () => void;
  className?: string;
  children?: ReactNode;
};

function ChevronDown() {
  return (
    <svg className="load-more__icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg
      className="load-more__icon load-more__spinner"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M8 2.4a5.6 5.6 0 1 1-4.16 1.84"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * The end-of-list "더 보기" for paged lists. Spans the list width in a quiet style so it reads as
 * the list's tail rather than an action, and shows progress in the same spot while loading.
 * Render it only while there is a next page; failure handling stays with each screen.
 */
export function LoadMoreButton({ loading, onClick, className, children = "더 보기" }: LoadMoreButtonProps) {
  return (
    <button
      type="button"
      className={["load-more", className].filter(Boolean).join(" ")}
      aria-busy={loading ? true : undefined}
      onClick={() => {
        if (!loading) onClick();
      }}
    >
      <span className="load-more__label">{children}</span>
      {loading ? <Spinner /> : <ChevronDown />}
    </button>
  );
}
