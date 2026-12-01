import { FALLBACK_FPS, fpsFromMediaTimes } from "@/lib/media/fps";
import type { VideoMetadata } from "@/lib/media/metadata";

/**
 * Browser probe preferred over ffprobe. Vercel does not ship ffprobe.
 * Frame rate is estimated from presented video frames, then clamped to the
 * timeline range. If the browser will not play the file, the estimate is 30.
 */
export function probeVideoFile(file: File): Promise<VideoMetadata> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    let settled = false;

    const finish = (result: VideoMetadata | Error) => {
      if (settled) {
        return;
      }
      settled = true;
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      if (result instanceof Error) {
        reject(result);
        return;
      }
      resolve(result);
    };

    video.addEventListener("error", () => {
      finish(new Error("Could not read the video"));
    });
    video.addEventListener("loadedmetadata", () => {
      const width = video.videoWidth;
      const height = video.videoHeight;
      const durationMs = Math.round(video.duration * 1000);
      if (!width || !height || !Number.isFinite(video.duration) || durationMs <= 0) {
        finish(new Error("Could not read the video"));
        return;
      }
      void estimateFps(video).then((fps) => {
        finish({ width, height, durationMs, fps });
      });
    });
    video.src = objectUrl;
  });
}

function estimateFps(video: HTMLVideoElement): Promise<number> {
  return new Promise((resolve) => {
    const times: number[] = [];
    let settled = false;
    const finish = (fps: number) => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timer);
      video.pause();
      resolve(fps);
    };
    const timer = window.setTimeout(() => {
      finish(fpsFromMediaTimes(times) ?? FALLBACK_FPS);
    }, 1500);

    if (typeof video.requestVideoFrameCallback !== "function") {
      finish(FALLBACK_FPS);
      return;
    }

    const onFrame: VideoFrameRequestCallback = (_now, metadata) => {
      times.push(metadata.mediaTime);
      if (times.length >= 6) {
        finish(fpsFromMediaTimes(times) ?? FALLBACK_FPS);
        return;
      }
      video.requestVideoFrameCallback(onFrame);
    };

    video
      .play()
      .then(() => {
        if (!settled) {
          video.requestVideoFrameCallback(onFrame);
        }
      })
      .catch(() => {
        finish(FALLBACK_FPS);
      });
  });
}
