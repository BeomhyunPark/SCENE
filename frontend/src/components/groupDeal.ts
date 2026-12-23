/** 카드 한 장이 날아가는 시간과, 마지막 카드까지 모두 출발하는 시간(ms). 몇 명이든 둘을 더한 2초 안에 끝난다. */
const FLIGHT_MS = 500;
const DEAL_MS = 1400;
/** 사람이 적을 때 카드 사이 간격(ms). 많으면 DEAL_MS 안에 들도록 더 촘촘해진다. */
const GAP_MS = 60;
const EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";

function motionReduced(): boolean {
  return typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 조마다 한 명씩 돌아가며: 모든 조의 첫 사람, 그다음 모든 조의 둘째 사람. */
export function dealOrder<T>(byGroup: T[][]): T[] {
  const longest = Math.max(0, ...byGroup.map((rows) => rows.length));
  return Array.from({ length: longest }, (_, turn) => byGroup.flatMap((rows) => (turn < rows.length ? [rows[turn]!] : []))).flat();
}

/**
 * 자동 편성 결과가 보이는 순간: 새로 배정된 사람(`placed`)의 줄이 화면 아래 가운데에서 한 장씩 자기 자리로 날아간다.
 * 판은 이미 다 그려져 있고 줄의 transform·opacity만 움직여서, 배치를 다시 계산하지 않는다. 화면 밖의 줄은 처음부터
 * 제자리에 있다. 누르거나 굴리거나 키를 치면 바로 끝나고, 그 누름은 건너뛰기로만 쓴다(날아가던 줄이 눌리지 않게).
 * 움직임 줄이기를 켠 기기에서는 아무것도 하지 않는다.
 */
export function dealIn(board: HTMLElement, placed: ReadonlySet<string>): void {
  if (motionReduced() || typeof board.animate !== "function") return;
  const height = window.innerHeight;
  const middle = window.innerWidth / 2;
  const seen = [...board.querySelectorAll<HTMLElement>("[data-group-card]")].map((card) =>
    [...card.querySelectorAll<HTMLElement>("[data-participant-id]")]
      .filter((row) => placed.has(row.dataset.participantId!))
      .map((row) => ({ row, rect: row.getBoundingClientRect() }))
      .filter(({ rect }) => rect.bottom > 0 && rect.top < height),
  );
  const order = dealOrder(seen);
  if (order.length === 0) return;

  const gap = Math.min(GAP_MS, DEAL_MS / order.length);
  const flights = order.map(({ row, rect }, index) => {
    row.dataset.dealing = "";
    const from = `translate(${Math.round(middle - rect.left - rect.width / 2)}px, ${Math.round(height - rect.top)}px)`;
    const flight = row.animate(
      [
        { transform: from, opacity: 0 },
        { opacity: 1, offset: 0.15 },
        { transform: "none", opacity: 1 },
      ],
      { duration: FLIGHT_MS, delay: index * gap, easing: EASING, fill: "backwards" },
    );
    flight.onfinish = () => delete row.dataset.dealing;
    return flight;
  });

  const listening = new AbortController();
  const listen = { capture: true, signal: listening.signal };
  const skip = () => {
    listening.abort();
    for (const flight of flights) flight.finish();
  };
  window.addEventListener(
    "pointerdown",
    (press) => {
      press.stopPropagation();
      skip();
      swallowClick();
    },
    listen,
  );
  window.addEventListener("wheel", skip, { ...listen, passive: true });
  window.addEventListener("keydown", skip, listen);
  void Promise.allSettled(flights.map((flight) => flight.finished)).then(() => listening.abort());
}

/** 지금 누른 것에서 나올 click 하나만 막는다. 굴리기로 바뀌어 click이 없으면 다음 누름에서 풀린다. */
function swallowClick() {
  const done = new AbortController();
  window.addEventListener(
    "click",
    (click) => {
      click.stopPropagation();
      click.preventDefault();
      done.abort();
    },
    { capture: true, signal: done.signal },
  );
  window.addEventListener("pointerdown", () => done.abort(), { capture: true, signal: done.signal });
  window.addEventListener("pointercancel", () => done.abort(), { capture: true, signal: done.signal });
}
