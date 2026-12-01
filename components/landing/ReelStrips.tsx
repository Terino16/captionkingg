"use client";

import { useEffect, useRef } from "react";

const LEFT_REELS = [
  "/landing/1.mp4",
  "/landing/3.mp4",
  "/landing/5.mp4",
  "/landing/7.mp4",
  "/landing/2.mp4",
  "/landing/4.mp4",
  "/landing/6.mp4",
  "/landing/8.mp4",
] as const;

const RIGHT_REELS = [
  "/landing/8.mp4",
  "/landing/6.mp4",
  "/landing/4.mp4",
  "/landing/2.mp4",
  "/landing/7.mp4",
  "/landing/5.mp4",
  "/landing/3.mp4",
  "/landing/1.mp4",
] as const;

function ReelSet({ sources, copy }: { sources: readonly string[]; copy: string }) {
  return (
    <div className="lk-reel-set">
      {sources.map((src) => (
        <div className="lk-reel-frame" key={`${copy}-${src}`}>
          <video
            src={src}
            muted
            loop
            playsInline
            preload="auto"
            disablePictureInPicture
            tabIndex={-1}
          />
        </div>
      ))}
    </div>
  );
}

function ReelStrip({
  sources,
  side,
}: {
  sources: readonly string[];
  side: "left" | "right";
}) {
  const clipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const clip = clipRef.current;
    if (!clip) return;

    const videos = Array.from(clip.querySelectorAll("video"));
    const play = (video: HTMLVideoElement) => {
      video.muted = true;
      void video.play().catch(() => {});
    };

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      videos.slice(0, 3).forEach(play);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const video = entry.target as HTMLVideoElement;
          if (entry.isIntersecting) play(video);
          else video.pause();
        }
      },
      { root: clip, rootMargin: "40% 0px", threshold: 0 },
    );

    videos.forEach((video) => observer.observe(video));
    return () => observer.disconnect();
  }, []);

  return (
    <div className={side === "left" ? "lk-reel lk-reel-left" : "lk-reel lk-reel-right"}>
      <div className="lk-reel-shell">
        <div className="lk-reel-clip" ref={clipRef}>
          <div className="lk-reel-loop">
            <ReelSet sources={sources} copy="a" />
            <ReelSet sources={sources} copy="b" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReelStrips() {
  return (
    <div className="lk-reels" aria-hidden>
      <ReelStrip side="left" sources={LEFT_REELS} />
      <ReelStrip side="right" sources={RIGHT_REELS} />
    </div>
  );
}
