import { useEffect, useState } from "react";
import { Button } from "../../Button";
import { eventDateRange } from "../../eventFormat";
import { useParticipantGroupQuery } from "../groupQuery";
import { HomeCard } from "../HomeCard";
import type { KeepsakeStyle } from "../keepsakeImage";
import { useParticipantFeed } from "../participantFeed";
import "./KeepsakeCard.css";

/**
 * 간직할 한 장 (DEC-184): once the event has ended it stands where 도착 QR was. The picture is a real <img>, so a
 * long press saves it where a messenger's browser blocks downloads.
 */
export function KeepsakeCard({ look = "print" }: { look?: KeepsakeStyle }) {
  const { eventId, home, features } = useParticipantFeed();
  const group = useParticipantGroupQuery(eventId, { enabled: Boolean(features?.groups) });
  const [picture, setPicture] = useState<{ url: string; blob: Blob } | null>(null);
  const event = home?.event;
  const groupName = group.data?.group?.name ?? null;
  const ready = Boolean(event) && (!features?.groups || !group.isPending);
  const name = event?.name ?? "";
  const days = event ? eventDateRange(event) : "";
  const place = event?.place ?? null;
  const lab = window as { keepsakePoster?: string; keepsakeLook?: KeepsakeStyle };
  const posterUrl = lab.keepsakePoster ?? null;

  useEffect(() => {
    if (!ready) return;
    let live = true;
    let url: string | null = null;
    void (async () => {
      const { keepsakeImage } = await import("../keepsakeImage");
      const poster = posterUrl ? await load(posterUrl).catch(() => null) : null;
      const blob = await keepsakeImage({ name, days, place, group: groupName }, poster, lab.keepsakeLook ?? look);
      if (!live) return;
      url = URL.createObjectURL(blob);
      setPicture({ url, blob });
    })();
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [ready, name, days, place, groupName, posterUrl, look]);

  if (!picture) return null;
  const alt = [name, days, place, groupName].filter(Boolean).join(", ");
  return (
    <HomeCard title="간직할 한 장">
      <img className="keepsake__picture" src={picture.url} alt={alt} width={1080} height={1350} />
      <div className="keepsake__save">
        <Button size={48} onClick={() => save(picture.blob, name)}>
          이미지 저장
        </Button>
      </div>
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

function save(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${name.replace(/[\\/:*?"<>|]/g, " ").trim() || "SCENE"}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
