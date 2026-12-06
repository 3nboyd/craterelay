import { useEffect, useRef, useState } from "react";
import { Disc3 } from "lucide-react";
import type { Track } from "./types";
const cache = new Map<string, Promise<string | null>>();
export function clearArtworkCache() {
  cache.clear();
}
export function Artwork({
  track,
  enabled = true,
}: {
  track: Track;
  enabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (!enabled || !window.crate || track.id.startsWith("demo-")) return;
    let alive = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        let job = cache.get(track.id);
        if (!job) {
          job = window.crate!.artwork(track.id).catch(() => null);
          cache.set(track.id, job);
        }
        job.then((value) => {
          if (alive) setSrc(value);
        });
      },
      { rootMargin: "150px" },
    );
    observer.observe(ref.current!);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [track.id, enabled]);
  return (
    <div ref={ref} className="track-artwork">
      {src ? (
        <img src={src} alt={`${track.title} artwork`} />
      ) : (
        <>
          <Disc3 size={23} />
          <span>{(track.artist || track.title).slice(0, 1)}</span>
        </>
      )}
    </div>
  );
}
