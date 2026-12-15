import { accountNumber, feeDueText, won } from "../../../api/fees";
import { CopyButton } from "../../CopyButton";
import { Status } from "../../Status";
import { EmptyNote, HomeCard } from "../HomeCard";
import { useParticipantFeeQuery } from "../feeQuery";
import { useParticipantFeed } from "../participantFeed";

/**
 * 회비 (DEC-132, api.md "회비" `GET /participant/fee`): the participant's own amount, the 입금 안내 with a copy
 * button for the account number, the deadline and 확인 전 / 입금 확인됨. Shown only while `features.fees` is on;
 * `OFF` and `NOT_ELIGIBLE` have no card. No explanatory sentence (user 2026-12-15).
 */
export function FeeCard() {
  const { eventId } = useParticipantFeed();
  const query = useParticipantFeeQuery(eventId);
  const data = query.data;
  if (data && (data.status === "OFF" || data.status === "NOT_ELIGIBLE")) return null;

  let body;
  if (!data) {
    body = <EmptyNote>{query.isError ? "회비를 불러오지 못했어요." : "불러오는 중이에요."}</EmptyNote>;
  } else {
    const account = accountNumber(data.guide);
    body = (
      <>
        <p className="participant-card__event participant-fee__amount">{data.amount === null ? "" : won(data.amount)}</p>
        <dl className="participant-ride participant-fee">
          {data.guide ? (
            <div className="participant-ride__row participant-fee__guide">
              <dt>입금</dt>
              <dd>
                <span>{data.guide}</span>
                {account ? <CopyButton label="계좌 복사" copy={account} aria-label={`계좌번호 ${account} 복사`} /> : null}
              </dd>
            </div>
          ) : null}
          {data.dueDate ? (
            <div className="participant-ride__row">
              <dt>마감</dt>
              <dd>{feeDueText(data.dueDate)}</dd>
            </div>
          ) : null}
        </dl>
      </>
    );
  }
  return (
    <HomeCard
      title="회비"
      failed={query.isError && Boolean(data)}
      action={
        data ? (
          <Status tone={data.status === "PAID" ? "success" : "neutral"} indicator={false} label={data.status === "PAID" ? "입금 확인됨" : "확인 전"} />
        ) : undefined
      }
    >
      {body}
    </HomeCard>
  );
}
