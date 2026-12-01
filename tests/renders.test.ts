import { describe, expect, it } from "vitest";
import {
  buildRenderInputProps,
  downloadFileName,
  hasActiveRender,
} from "@/lib/renders/prepare";
import {
  extractOutputKey,
  handleErrorWebhook,
  handleSuccessWebhook,
  handleTimeoutWebhook,
} from "@/lib/renders/webhook";
import { Timeline } from "@/lib/timeline/schema";

function sampleSavedTimeline(): Timeline {
  return Timeline.parse({
    schemaVersion: 1,
    fps: 30,
    width: 1080,
    height: 1920,
    durationMs: 5000,
    tracks: [
      {
        id: "video",
        type: "video",
        clips: [
          {
            id: "clip",
            type: "video",
            src: "https://example.com/placeholder.mp4",
            srcKey: "u/user_1/proj_1/orig.mp4",
            startMs: 0,
            inMs: 0,
            outMs: 5000,
            volume: 1,
            effects: [],
          },
        ],
      },
      {
        id: "captions",
        type: "captions",
        templateId: "hot-script",
        templateVersion: 1,
        templateOverrides: { yPct: 24 },
        language: "en",
        direction: "ltr",
        words: [
          { id: "w_0", text: "Hello", startMs: 100, endMs: 500, edited: false },
        ],
        lines: [
          { id: "l_0", wordIds: ["w_0"], startMs: 100, endMs: 500 },
        ],
      },
    ],
  });
}

describe("buildRenderInputProps", () => {
  it("injects the presigned source URL into render props without mutating the saved timeline", () => {
    const saved = sampleSavedTimeline();
    const signedUrl =
      "https://bucket.s3.us-east-1.amazonaws.com/u/user_1/proj_1/orig.mp4?X-Amz-Signature=secret";

    const props = buildRenderInputProps(saved, signedUrl);

    expect(props.template).toBe("hot-script");
    const renderVideo = props.timeline.tracks.find((t) => t.type === "video");
    const savedVideo = saved.tracks.find((t) => t.type === "video");
    expect(renderVideo?.type === "video" ? renderVideo.clips[0]?.src : null).toBe(
      signedUrl,
    );
    expect(
      renderVideo?.type === "video" ? renderVideo.clips[0]?.srcKey : null,
    ).toBe("u/user_1/proj_1/orig.mp4");
    // Saved timeline must remain untouched so signed URLs never leak into storage.
    expect(savedVideo?.type === "video" ? savedVideo.clips[0]?.src : null).toBe(
      "https://example.com/placeholder.mp4",
    );
  });
});

describe("hasActiveRender", () => {
  it("enforces one render at a time when queued or rendering", () => {
    expect(hasActiveRender([])).toBe(false);
    expect(hasActiveRender([{ status: "done" }, { status: "failed" }])).toBe(
      false,
    );
    expect(hasActiveRender([{ status: "done" }, { status: "queued" }])).toBe(
      true,
    );
    expect(hasActiveRender([{ status: "rendering" }])).toBe(true);
  });
});

describe("downloadFileName", () => {
  it("builds a safe mp4 attachment filename from the project title", () => {
    expect(downloadFileName("My Cool Reel.mp4")).toBe("my-cool-reel.mp4");
    expect(downloadFileName("Launch Day!! (Final).MOV")).toBe(
      "launch-day-final.mp4",
    );
    expect(downloadFileName("   ")).toBe("captioned-video.mp4");
  });
});

describe("Remotion webhook handling", () => {
  it("extracts output key from outKey or S3 URLs", () => {
    expect(
      extractOutputKey({
        outKey: "renders/abc123/out.mp4",
        bucketName: "remotionlambda-us-east-1-xyz",
      }),
    ).toBe("renders/abc123/out.mp4");

    expect(
      extractOutputKey({
        outputUrl:
          "https://s3.us-east-1.amazonaws.com/remotionlambda-us-east-1-xyz/renders/abc123/out.mp4",
        bucketName: "remotionlambda-us-east-1-xyz",
      }),
    ).toBe("renders/abc123/out.mp4");

    expect(
      extractOutputKey({
        outputFile:
          "https://remotionlambda-us-east-1-xyz.s3.us-east-1.amazonaws.com/renders/abc123/out.mp4",
        bucketName: "remotionlambda-us-east-1-xyz",
      }),
    ).toBe("renders/abc123/out.mp4");
  });

  it("normalizes success, error, and timeout webhook payloads", () => {
    const success = handleSuccessWebhook({
      renderId: "ren_1",
      bucketName: "remotionlambda-us-east-1-xyz",
      outputFile:
        "https://remotionlambda-us-east-1-xyz.s3.us-east-1.amazonaws.com/renders/ren_1/out.mp4",
      outputUrl: undefined,
      timeToFinish: 14250,
      costs: {
        estimatedCost: 0.0042,
        estimatedDisplayCost: "$0.0042",
        currency: "USD",
        disclaimer: "Estimate",
      },
    });
    expect(success).toEqual({
      kind: "done",
      remotionRenderId: "ren_1",
      bucketName: "remotionlambda-us-east-1-xyz",
      outputKey: "renders/ren_1/out.mp4",
      renderMs: 14250,
      costUsd: 0.0042,
    });

    const failed = handleErrorWebhook({
      renderId: "ren_2",
      bucketName: "remotionlambda-us-east-1-xyz",
      errors: [{ name: "Error", message: "Out of memory", stack: "..." }],
    });
    expect(failed).toEqual({
      kind: "failed",
      remotionRenderId: "ren_2",
      bucketName: "remotionlambda-us-east-1-xyz",
      error: "Out of memory",
    });

    const timedOut = handleTimeoutWebhook({
      renderId: "ren_3",
      bucketName: "remotionlambda-us-east-1-xyz",
    });
    expect(timedOut).toEqual({
      kind: "failed",
      remotionRenderId: "ren_3",
      bucketName: "remotionlambda-us-east-1-xyz",
      error: "Render timed out on Lambda",
    });
  });
});
