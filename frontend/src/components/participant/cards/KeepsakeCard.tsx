import { useEffect, useState } from "react";
import { posterUrl } from "../../../api/shareCard";
import { openOutsideKakaoTalk } from "../../../pwa/installPrompt";
import { Button } from "../../Button";
import { eventDateRange } from "../../eventFormat";
import { useParticipantGroupQuery } from "../groupQuery";
import { HomeCard } from "../HomeCard";
import { keepsakeFile, keepsakeSaving, saveKeepsake } from "../keepsakeSave";
import { useParticipantFeed } from "../participantFeed";
import "./KeepsakeCard.css";

type Picture = { url: string; file: File };

/**
 * 간직할 추억 (DEC-184): once the event has ended it stands where 도착 QR was, a picture with the event's name, days,
 * place and the person's own group. Drawn on the phone and shown as a real <img>, so a long press works too. A phone
 * that cannot draw it has no card.
 */
export function KeepsakeCard() {
  const { eventId, home, features } = useParticipantFeed();
  const grouped = Boolean(features?.groups);
  const group = useParticipantGroupQuery(eventId, { enabled: grouped });
  const [picture, setPicture] = useState<Picture | "failed" | null>(null);
  const event = home?.event;
  const ready = Boolean(event) && (!grouped || !group.isPending);
  const name = event?.name ?? "";
  const days = event ? eventDateRange(event) : "";
  const place = event?.place ?? null;
  const posterId = event?.posterId ?? null;
  const groupName = group.data?.group?.name ?? null;

  useEffect(() => {
    if (!ready) return;
    let live = true;
    let url: string | null = null;
    void (async () => {
      try {
        const { keepsakeImage } = await import("../keepsakeImage");
        // A poster that does not load leaves SCENE's own picture in its place.
        const poster = posterId ? await load(posterUrl(posterId)).catch(() => null) : null;
        const file = keepsakeFile(await keepsakeImage({ name, days, place, group: groupName }, poster), name);
        if (!live) return;
        url = URL.createObjectURL(file);
        setPicture({ url, file });
      } catch {
        if (live) setPicture("failed");
      }
    })();
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [ready, name, days, place, posterId, groupName]);

  if (picture === "failed") return null;
  return (
    <HomeCard title="간직할 추억">
      {picture ? (
        <img className="keepsake__picture" src={picture.url} alt={[name, days, place, groupName].filter(Boolean).join(", ")} />
      ) : (
        <div className="keepsake__picture" aria-hidden="true" />
      )}
      {picture && keepsakeSaving(picture.file) === "outside" ? (
        <a className="keepsake__save scene-button scene-button--primary scene-button--size-48" href={openOutsideKakaoTalk()}>
          브라우저로 열어 저장
        </a>
      ) : (
        <Button className="keepsake__save" size={48} disabled={!picture} onClick={() => picture && void saveKeepsake(picture.file)}>
          이미지 저장
        </Button>
      )}
    </HomeCard>
  );
}

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("no poster"));
    image.src = url;
  });
}
