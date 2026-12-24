import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { isApiError } from "../api/errors";
import {
  getPrivacyCleanup,
  isRetentionMonths,
  putPrivacyRetention,
  RETENTION_CHOICES,
  type RetentionMonths,
} from "../api/privacyCleanup";
import { queryKeys } from "../api/queryKeys";
import { formatKoreanDate } from "./eventFormat";
import { Select } from "./Select";
import "./EventCreate.css";
import "./PrivacyCleanup.css";

function retentionLabel(months: RetentionMonths): string {
  return months === 12 ? "행사 끝나고 1년" : `행사 끝나고 ${months}개월`;
}

/**
 * 보관 기간 (#1395, DEC-153), event Owner only, in any state: how long after the last day the
 * participants are kept, and the day they go. Once someone applied, a longer period than the one
 * they agreed to is not offered. Hidden once the people are deleted.
 */
export function PrivacyRetention({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: queryKeys.privacyCleanup(eventId),
    queryFn: ({ signal }) => getPrivacyCleanup(eventId, signal),
  });
  const [failed, setFailed] = useState(false);
  const save = useMutation({
    mutationFn: (months: RetentionMonths) => putPrivacyRetention(eventId, months),
    onSuccess: (result) => {
      setFailed(false);
      queryClient.setQueryData(queryKeys.privacyCleanup(eventId), result);
      void queryClient.invalidateQueries({ queryKey: ["events", eventId] });
    },
    onError: (error) => {
      setFailed(true);
      if (isApiError(error, "VALIDATION_FAILED")) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.privacyCleanup(eventId) });
      }
    },
  });

  if (!state.data) return null;
  const { participants, lastRun, retentionMonths, deleteOn } = state.data;
  if (participants === 0 && lastRun) return null;
  const options = RETENTION_CHOICES.map((months) => ({
    value: String(months),
    label: retentionLabel(months),
    disabled: participants > 0 && months > retentionMonths,
  }));

  return (
    <div className="event-create__field privacy-retention">
      <label className="event-create__label" id="privacy-retention-label" htmlFor="privacy-retention">
        참가자 정보 보관
      </label>
      <span className="event-create__control">
        <Select
          id="privacy-retention"
          aria-labelledby="privacy-retention-label"
          aria-describedby={deleteOn ? "privacy-retention-day" : undefined}
          className="event-create__select"
          value={String(retentionMonths)}
          options={options}
          disabled={save.isPending}
          onChange={(value) => {
            const months = Number(value);
            if (isRetentionMonths(months) && months !== retentionMonths) save.mutate(months);
          }}
        />
      </span>
      {deleteOn ? (
        <p id="privacy-retention-day" className="privacy-retention__day">
          {formatKoreanDate(deleteOn)}에 삭제해요.
        </p>
      ) : null}
      {failed ? <p className="event-flow__alert">바꾸지 못했어요. 잠시 후 다시 시도해 주세요.</p> : null}
    </div>
  );
}
