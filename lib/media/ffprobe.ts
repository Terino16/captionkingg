import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseFfprobeOutput } from "@/lib/media/ffprobeParse";
import type { VideoMetadata } from "@/lib/media/metadata";

const execFileAsync = promisify(execFile);

let available: Promise<boolean> | undefined;

function ffprobeAvailable(): Promise<boolean> {
  if (!available) {
    available = execFileAsync("ffprobe", ["-version"])
      .then(() => true)
      .catch(() => false);
  }
  return available;
}

/**
 * Server probe used only when the browser did not send metadata.
 * Returns null when ffprobe is not installed, which is the case on Vercel.
 * Errors are swallowed so a signed media URL never leaves this function.
 */
export async function probeMediaWithFfprobe(source: string): Promise<VideoMetadata | null> {
  if (!(await ffprobeAvailable())) {
    return null;
  }
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,avg_frame_rate,r_frame_rate",
        "-show_entries",
        "format=duration",
        "-of",
        "json",
        source,
      ],
      { timeout: 20_000, encoding: "utf8", maxBuffer: 1024 * 1024 },
    );
    const raw: unknown = JSON.parse(stdout);
    const parsed = parseFfprobeOutput(raw);
    return parsed.ok ? parsed.media : null;
  } catch {
    return null;
  }
}
