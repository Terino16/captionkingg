"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { ProjectsScreen } from "@/components/projects/ProjectsScreen";
import type { LibraryProject } from "@/components/projects/ProjectCard";
import { api } from "@/convex/_generated/api";
import { captureThumbnail, captureThumbnailFromUrl } from "@/lib/media/captureThumbnail";
import { probeVideoFile } from "@/lib/media/probeVideoFile";
import {
  confirmProjectUpload,
  confirmThumbnail,
  createProjectUpload,
  deleteProject,
  fetchSourceUrl,
  fetchThumbnailUrls,
  renameProject,
  requestRetryUpload,
  requestThumbnailUpload,
  retryTranscription,
} from "@/lib/projects/clientApi";
import { checkDailyProjectLimit, MAX_UPLOAD_BYTES, utcDayStartMs } from "@/lib/limits";
import { MAX_THUMB_BYTES } from "@/lib/projects/thumbnail";
import { titleFromFilename } from "@/lib/projects/title";
import type { StoredProjectStatus } from "@/lib/projects/status";
import { putWithProgress } from "@/lib/uploads/putWithProgress";
import type { UploadContentType } from "@/lib/uploads/request";

type UploadState = { progress: number; failed: boolean };

type PendingProject = {
  id: string;
  title: string;
  createdAtMs: number;
};

export function ProjectLibrary() {
  const projects = useQuery(api.projects.listMine);
  const usage = useQuery(api.projects.usageMine, { dayStartMs: utcDayStartMs() });
  const inputRef = useRef<HTMLInputElement>(null);
  const retryIdRef = useRef<string | null>(null);
  const previewAttempted = useRef(new Set<string>());
  const [uploads, setUploads] = useState<Record<string, UploadState>>({});
  const [pending, setPending] = useState<PendingProject[]>([]);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const thumbIds = useMemo(() => {
    if (!projects) {
      return "";
    }
    return projects
      .filter((project) => project.hasThumbnail)
      .map((project) => project._id)
      .sort()
      .join(",");
  }, [projects]);

  useEffect(() => {
    if (!thumbIds) {
      return;
    }
    let cancelled = false;
    void fetchThumbnailUrls(thumbIds.split(",")).then((urls) => {
      if (!cancelled) {
        setThumbUrls((current) => ({ ...current, ...urls }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [thumbIds]);

  const previewIds = useMemo(() => {
    if (!projects) {
      return "";
    }
    return projects
      .filter((project) => !project.hasThumbnail && uploads[project._id] === undefined)
      .map((project) => project._id)
      .sort()
      .join(",");
  }, [projects, uploads]);

  useEffect(() => {
    if (!previewIds) {
      return;
    }
    let cancelled = false;
    const ids = previewIds.split(",");
    void (async () => {
      for (const id of ids) {
        if (cancelled || previewAttempted.current.has(id)) {
          continue;
        }
        try {
          const sourceUrl = await fetchSourceUrl(id);
          if (cancelled) {
            return;
          }
          const captured = await captureThumbnailFromUrl(sourceUrl);
          if (cancelled || captured.blob.size <= 0 || captured.blob.size > MAX_THUMB_BYTES) {
            continue;
          }
          const localUrl = URL.createObjectURL(captured.blob);
          setThumbUrls((current) => ({ ...current, [id]: localUrl }));
          const uploadUrl = await requestThumbnailUpload(id, captured.blob.size);
          await putWithProgress({
            url: uploadUrl,
            body: captured.blob,
            contentType: "image/jpeg",
          });
          await confirmThumbnail(id, captured.durationMs);
          previewAttempted.current.add(id);
        } catch {
          if (!cancelled) {
            previewAttempted.current.add(id);
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [previewIds]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const transcribingIds = (projects ?? [])
    .filter((project) => project.status === "transcribing")
    .map((project) => project._id)
    .join(",");

  useEffect(() => {
    if (!transcribingIds) {
      return;
    }
    const ids = transcribingIds.split(",");
    let stopped = false;
    const sync = () => {
      if (stopped) {
        return;
      }
      for (const id of ids) {
        void fetch(`/api/projects/${id}/sync-transcript`, { method: "POST" });
      }
    };
    sync();
    const timer = window.setInterval(sync, 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [transcribingIds]);

  const limitCheck = usage ? checkDailyProjectLimit(usage.projectsCreatedToday) : null;
  const blockedMessage = limitCheck && !limitCheck.ok ? limitCheck.message : null;

  const visiblePending = pending.filter(
    (item) => !projects?.some((project) => project._id === item.id),
  );
  const libraryProjects = mergeProjects(projects, visiblePending, thumbUrls);

  async function uploadFile(file: File, existingProjectId?: string) {
    const contentType = contentTypeForFile(file);
    if (!contentType) {
      setError("Only mp4 and mov videos are supported.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError("Video must be 200 MB or smaller.");
      return;
    }
    if (!existingProjectId && blockedMessage) {
      setError(blockedMessage);
      return;
    }

    setError(null);
    setBusy(true);
    const title = titleFromFilename(file.name);
    const poster = captureThumbnail(file).catch(() => null);
    const metadataPromise = probeVideoFile(file).catch(() => null);
    let projectId = existingProjectId ?? "";
    try {
      const uploadUrl = existingProjectId
        ? await requestRetryUpload({
            projectId: existingProjectId,
            filename: file.name,
            contentType,
            sizeBytes: file.size,
          })
        : await (async () => {
            const created = await createProjectUpload({
              filename: file.name,
              contentType,
              sizeBytes: file.size,
            });
            projectId = created.projectId;
            setPending((current) => [
              { id: created.projectId, title, createdAtMs: Date.now() },
              ...current.filter((item) => item.id !== created.projectId),
            ]);
            return created.uploadUrl;
          })();
      if (existingProjectId) {
        projectId = existingProjectId;
      }
      setUploads((current) => ({ ...current, [projectId]: { progress: 0, failed: false } }));
      await putWithProgress({
        url: uploadUrl,
        body: file,
        contentType,
        onProgress: (progress) => {
          setUploads((current) => ({ ...current, [projectId]: { progress, failed: false } }));
        },
      });
      const captured = await poster;
      if (captured && captured.blob.size > 0 && captured.blob.size <= MAX_THUMB_BYTES) {
        try {
          const thumbUrl = await requestThumbnailUpload(projectId, captured.blob.size);
          await putWithProgress({
            url: thumbUrl,
            body: captured.blob,
            contentType: "image/jpeg",
          });
          await confirmThumbnail(projectId, captured.durationMs);
        } catch {
          // The video upload still stands if the thumbnail cannot be saved.
        }
      }
      const metadata = await metadataPromise;
      const confirmed = await confirmProjectUpload(projectId, metadata);
      if (!confirmed.ok) {
        setError(confirmed.message);
        setUploads((current) => ({
          ...current,
          [projectId]: { progress: current[projectId]?.progress ?? 0, failed: true },
        }));
        return;
      }
      setUploads((current) => {
        const next = { ...current };
        delete next[projectId];
        return next;
      });
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Upload failed");
      if (projectId) {
        setUploads((current) => ({
          ...current,
          [projectId]: { progress: current[projectId]?.progress ?? 0, failed: true },
        }));
      }
    } finally {
      setBusy(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept=".mp4,.mov,video/mp4,video/quicktime"
        aria-label="Choose a video"
        onChange={(event) => {
          const file = event.target.files?.[0];
          const retryId = retryIdRef.current ?? undefined;
          retryIdRef.current = null;
          if (file) {
            void uploadFile(file, retryId);
          }
        }}
      />
      <ProjectsScreen
        projects={projects === undefined && pending.length === 0 ? undefined : libraryProjects}
        blockedMessage={blockedMessage}
        uploadMessage={busy ? "An upload is already in progress." : null}
        error={error}
        nowMs={nowMs}
        uploads={uploads}
        retryingId={retryingId}
        busy={busy}
        onChooseFile={() => {
          retryIdRef.current = null;
          inputRef.current?.click();
        }}
        onDropFile={(file) => {
          void uploadFile(file);
        }}
        onRetryUpload={(projectId) => {
          if (busy) {
            return;
          }
          retryIdRef.current = projectId;
          inputRef.current?.click();
        }}
        onRetryTranscription={(projectId) => {
          setRetryingId(projectId);
          setError(null);
          void retryTranscription(projectId)
            .catch((retryError: unknown) => {
              setError(retryError instanceof Error ? retryError.message : "Could not retry transcription");
            })
            .finally(() => setRetryingId(null));
        }}
        onRename={renameProject}
        onDelete={deleteProject}
      />
    </>
  );
}

function mergeProjects(
  remote: ReadonlyArray<{
    _id: string;
    _creationTime: number;
    title: string;
    status: StoredProjectStatus;
    durationMs?: number;
    templateId?: string;
    hasThumbnail: boolean;
    hasExport: boolean;
    error?: string;
  }> | undefined,
  pending: readonly PendingProject[],
  thumbUrls: Record<string, string>,
): LibraryProject[] {
  const remoteCards: LibraryProject[] = (remote ?? []).map((project) => ({
    id: project._id,
    title: project.title,
    status: project.status,
    createdAtMs: project._creationTime,
    durationMs: project.durationMs ?? null,
    templateId: project.templateId ?? null,
    thumbnailUrl: thumbUrls[project._id] ?? null,
    hasExport: project.hasExport,
    error: project.error ?? null,
  }));
  const remoteIds = new Set(remoteCards.map((project) => project.id));
  const pendingCards: LibraryProject[] = pending
    .filter((project) => !remoteIds.has(project.id))
    .map((project) => ({
      id: project.id,
      title: project.title,
      status: "created",
      createdAtMs: project.createdAtMs,
      durationMs: null,
      templateId: null,
      thumbnailUrl: null,
      hasExport: false,
      error: null,
    }));
  return [...pendingCards, ...remoteCards].sort((left, right) => right.createdAtMs - left.createdAtMs);
}

function contentTypeForFile(file: File): UploadContentType | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".mp4")) {
    return "video/mp4";
  }
  if (name.endsWith(".mov")) {
    return "video/quicktime";
  }
  if (file.type === "video/mp4" || file.type === "video/quicktime") {
    return file.type;
  }
  return null;
}
