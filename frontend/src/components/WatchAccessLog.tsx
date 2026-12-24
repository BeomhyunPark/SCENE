import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { queryKeys } from "../api/queryKeys";
import { getWatchAccess, type WatchAccessRow } from "../api/watch";
import { ChoiceChips } from "./ChoiceChips";
import { accessLabel } from "./watchLabels";
import "./WatchAccessLog.css";

const ALL = "all";
const FAILED = "failed";
const DATA = "data";
const SIGN_INS = new Set(["SIGN_IN", "SIGN_IN_FAILED", "SIGN_OUT"]);

const dayFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short" });
const timeFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * 접속 기록 (#1396): who signed in and who opened or took out participant data, for the owner's
 * monthly check (개인정보의 안전성 확보조치 기준 제8조). Loads only when opened.
 */
export function WatchAccessLog({ watchKey }: { watchKey: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="watch__section" aria-labelledby="watch-access">
      <h2 id="watch-access" className="watch__section-title">
        <button type="button" className="watch__open watch-access__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          접속 기록
        </button>
      </h2>
      {open ? <AccessRows watchKey={watchKey} /> : null}
    </section>
  );
}

function AccessRows({ watchKey }: { watchKey: string }) {
  const [shown, setShown] = useState(ALL);
  const access = useQuery({
    queryKey: queryKeys.watchAccess(watchKey),
    queryFn: ({ signal }) => getWatchAccess(watchKey, signal),
  });
  if (access.isPending) return <p className="watch__facts">불러오는 중</p>;
  if (access.isError) return <p className="watch__facts">불러오지 못했어요.</p>;
  const { rows, more } = access.data;
  const failed = rows.filter((row) => row.kind === "SIGN_IN_FAILED");
  const data = rows.filter((row) => !SIGN_INS.has(row.kind));
  const list = shown === FAILED ? failed : shown === DATA ? data : rows;
  return (
    <>
      <ChoiceChips
        aria-label="접속 기록"
        value={shown}
        onChange={setShown}
        options={[
          { value: ALL, label: `최근 35일 ${rows.length}${more ? "+" : ""}` },
          { value: FAILED, label: `로그인 실패 ${failed.length}` },
          { value: DATA, label: `연락처·내려받기 ${data.length}` },
        ]}
      />
      {list.length === 0 ? (
        <p className="watch__facts">없어요.</p>
      ) : (
        <ol className="watch__activity watch-access">
          {list.map((row, index) => (
            <Row key={`${row.at} ${row.kind} ${index}`} row={row} before={list[index - 1]} />
          ))}
        </ol>
      )}
    </>
  );
}

function Row({ row, before }: { row: WatchAccessRow; before: WatchAccessRow | undefined }) {
  const at = new Date(row.at);
  const day = dayFormat.format(at);
  const sameDay = before !== undefined && dayFormat.format(new Date(before.at)) === day;
  const where = [row.spaceName, row.eventName, row.count === null ? "" : `${row.count}명`].filter(Boolean).join(" · ");
  return (
    <li className={row.kind === "SIGN_IN_FAILED" ? "watch__did watch__did--error watch-access__row" : "watch__did watch-access__row"}>
      {sameDay ? null : <span className="watch__did-day">{day}</span>}
      <time className="watch__did-time" dateTime={row.at}>
        {timeFormat.format(at)}
      </time>
      <span className="watch__did-what">
        {accessLabel(row)}
        {row.name ? <span className="watch__did-event"> {row.name}</span> : null}
        {where ? <span className="watch__did-event"> {where}</span> : null}
      </span>
      <span className="watch-access__ip">{row.ip ?? ""}</span>
    </li>
  );
}
