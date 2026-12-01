import {
  MAX_THUMB_BYTES,
  THUMB_JPEG_QUALITY,
  THUMB_SEEK_SECONDS,
  THUMB_WIDTH_PX,
} from "@/lib/projects/thumbnail";

export type CapturedThumbnail = {
  blob: Blob;
  durationMs: number;
};

export function captureThumbnail(file: File): Promise<CapturedThumbnail> {
  const objectUrl = URL.createObjectURL(file);
  return captureFromVideoSrc(objectUrl, () => URL.revokeObjectURL(objectUrl), false);
}

export function captureThumbnailFromUrl(url: string): Promise<CapturedThumbnail> {
  return captureFromVideoSrc(url, () => undefined, true);
}

function captureFromVideoSrc(
  src: string,
  release: () => void,
  remote: boolean,
): Promise<CapturedThumbnail> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    if (remote) {
      video.crossOrigin = "anonymous";
    }
    video.setAttribute("aria-hidden", "true");
    video.tabIndex = -1;
    video.style.position = "fixed";
    video.style.left = "-9999px";
    video.style.width = "1px";
    video.style.height = "1px";
    document.body.appendChild(video);

    let settled = false;
    const finish = (result: CapturedThumbnail | Error) => {
      if (settled) {
        return;
      }
      settled = true;
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
      release();
      if (result instanceof Error) {
        reject(result);
        return;
      }
      resolve(result);
    };

    const draw = () => {
      const durationMs = Math.round(video.duration * 1000);
      if (!video.videoWidth || !video.videoHeight || !Number.isFinite(durationMs) || durationMs <= 0) {
        finish(new Error("Could not read a thumbnail from this video"));
        return;
      }
      const height = Math.max(1, Math.round((THUMB_WIDTH_PX / video.videoWidth) * video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = THUMB_WIDTH_PX;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) {
        finish(new Error("Could not read a thumbnail from this video"));
        return;
      }
      context.drawImage(video, 0, 0, THUMB_WIDTH_PX, height);
      encodeJpeg(canvas, THUMB_JPEG_QUALITY)
        .then((blob) => {
          if (blob.size <= MAX_THUMB_BYTES) {
            finish({ blob, durationMs });
            return;
          }
          return encodeJpeg(canvas, 0.5).then((smaller) => {
            if (smaller.size <= MAX_THUMB_BYTES) {
              finish({ blob: smaller, durationMs });
              return;
            }
            finish(new Error("Thumbnail is too large"));
          });
        })
        .catch(() => {
          finish(new Error("Could not read a thumbnail from this video"));
        });
    };

    video.addEventListener("error", () => {
      finish(new Error("Could not read a thumbnail from this video"));
    });
    video.addEventListener("loadedmetadata", () => {
      const duration = video.duration;
      if (!Number.isFinite(duration) || duration <= 0) {
        finish(new Error("Could not read a thumbnail from this video"));
        return;
      }
      const target = Math.min(THUMB_SEEK_SECONDS, Math.max(0, duration / 2));
      if (target <= 0.05) {
        draw();
        return;
      }
      const timer = window.setTimeout(draw, 2000);
      video.addEventListener(
        "seeked",
        () => {
          window.clearTimeout(timer);
          draw();
        },
        { once: true },
      );
      video.currentTime = target;
    });
    video.src = src;
  });
}

function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Could not encode the thumbnail"));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      quality,
    );
  });
}
