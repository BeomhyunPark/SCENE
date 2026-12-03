import "./Pagination.css";

/**
 * 쪽 번호 목록. page는 0부터 센다. 현재 쪽은 aria-current="page"로 알린다.
 */
export function Pagination({
  page,
  totalPages,
  onPage,
  className,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
  className?: string;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className={["scene-pagination", className].filter(Boolean).join(" ")}>
      {Array.from({ length: totalPages }, (_, index) => (
        <button
          key={index}
          type="button"
          className="scene-pagination__page scene-press scene-press--quiet"
          aria-current={index === page ? "page" : undefined}
          onClick={() => onPage(index)}
        >
          {index + 1}
        </button>
      ))}
    </div>
  );
}
