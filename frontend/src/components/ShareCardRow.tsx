import { useRef, useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { deletePoster, getShareCard, posterCardUrl, putPoster } from "../api/shareCard";
import { Button } from "./Button";
import { posterImages } from "./posterImages";
import { RetryButton } from "./RetryButton";
import "./ShareCardRow.css";

/** What a link without a poster shows, the same picture as index.html. */
const DEFAULT_CARD = "/icons/share-1.jpg";

/**
 * 링크 미리보기 in 주소·QR (DEC-174): the card KakaoTalk makes from the address, next to the address itself,
 * and the one place to put the poster. The apply page shows the same poster on top.
 */
export function ShareCardRow({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const card = useQuery({
    queryKey: queryKeys.shareCard(eventId),
    queryFn: ({ signal }) => getShareCard(eventId, signal),
  });
  const save = useMutation({
    mutationFn: async (picked: File | null) => {
      if (!picked) return deletePoster(eventId);
      const images = await posterImages(picked).catch(() => null);
      if (!images) throw new UnreadableFile();
      return putPoster(eventId, images);
    },
    onMutate: () => setProblem(null),
    onSuccess: (saved) => queryClient.setQueryData(queryKeys.shareCard(eventId), saved),
    onError: (error) =>
      setProblem(
        error instanceof UnreadableFile ? "이 파일은 열 수 없어요. JPG나 PNG로 넣어 주세요." : "저장하지 못했어요. 다시 시도해 주세요.",
      ),
  });

  function picked(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (chosen) save.mutate(chosen);
  }

  return (
    <div className="address-sheet__row">
      <dt>링크 미리보기</dt>
      <dd>
        {card.isPending ? <p className="address-sheet__hint">불러오는 중이에요.</p> : null}
        {card.isError ? (
          <>
            <p className="address-sheet__hint">불러오지 못했어요.</p>
            <RetryButton onClick={() => reloadQuery(card)}>다시 시도</RetryButton>
          </>
        ) : null}
        {card.data ? (
          <>
            <div className="share-card" data-testid="share-card">
              <img className="share-card__image" data-photo src={card.data.posterId ? posterCardUrl(card.data.posterId) : DEFAULT_CARD} alt="" />
              <div className="share-card__text">
                <strong className="share-card__title">{card.data.title}</strong>
                {card.data.description ? <span className="share-card__description">{card.data.description}</span> : null}
                <span className="share-card__host">{window.location.host}</span>
              </div>
            </div>
            {card.data.canEdit ? (
              <div className="address-sheet__actions">
                <input ref={file} className="share-card__file" type="file" accept="image/*" aria-label="포스터 파일" tabIndex={-1} onChange={picked} />
                <Button type="button" variant="secondary" size={40} loading={save.isPending} onClick={() => file.current?.click()}>
                  {card.data.posterId ? "포스터 바꾸기" : "포스터 넣기"}
                </Button>
                {card.data.posterId ? (
                  <Button type="button" variant="tertiary" size={40} disabled={save.isPending} onClick={() => save.mutate(null)}>
                    빼기
                  </Button>
                ) : null}
              </div>
            ) : null}
            {problem ? (
              <p className="share-card__problem" role="alert">
                {problem}
              </p>
            ) : null}
          </>
        ) : null}
      </dd>
    </div>
  );
}

class UnreadableFile extends Error {}
