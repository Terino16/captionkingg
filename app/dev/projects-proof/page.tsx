"use client";

import { useState } from "react";
import { ProjectsScreen } from "@/components/projects/ProjectsScreen";
import type { LibraryProject } from "@/components/projects/ProjectCard";

const NOW = Date.UTC(2026, 10, 28, 9, 16, 0);
const MINUTE = 60_000;

const initialProjects: LibraryProject[] = [
  {
    id: "ready-summer",
    title: "Summer market",
    status: "ready",
    createdAtMs: NOW - 2 * 60 * MINUTE,
    durationMs: 42_000,
    templateId: "clean-white",
    thumbnailUrl: placeholder("#d6d3d1", "#78716c"),
    hasExport: false,
    error: null,
  },
  {
    id: "uploading-beach",
    title: "Beach walk",
    status: "created",
    createdAtMs: NOW - 20_000,
    durationMs: 38_000,
    templateId: null,
    thumbnailUrl: null,
    hasExport: false,
    error: null,
  },
  {
    id: "transcribing-interview",
    title: "Studio interview",
    status: "transcribing",
    createdAtMs: NOW - 8 * MINUTE,
    durationMs: 65_000,
    templateId: null,
    thumbnailUrl: placeholder("#e7e5e4", "#57534e"),
    hasExport: false,
    error: null,
  },
  {
    id: "failed-take",
    title: "Take three",
    status: "failed",
    createdAtMs: NOW - 60 * MINUTE,
    durationMs: 28_000,
    templateId: null,
    thumbnailUrl: null,
    hasExport: false,
    error: "Transcription could not finish. Try again.",
  },
  {
    id: "stuck-upload",
    title: "Street reel (1)",
    status: "created",
    createdAtMs: NOW - 20 * MINUTE,
    durationMs: null,
    templateId: null,
    thumbnailUrl: null,
    hasExport: false,
    error: null,
  },
  {
    id: "exported-demo",
    title: "Product demo",
    status: "ready",
    createdAtMs: NOW - 3 * 24 * 60 * MINUTE,
    durationMs: 54_000,
    templateId: "hot-script",
    thumbnailUrl: placeholder("#44403c", "#1c1917"),
    hasExport: true,
    error: null,
  },
];

export default function ProjectsProofPage() {
  const [projects, setProjects] = useState(initialProjects);
  return (
    <ProjectsScreen
      projects={projects}
      blockedMessage={null}
      uploadMessage={null}
      error={null}
      nowMs={NOW}
      uploads={{ "uploading-beach": { progress: 64, failed: false } }}
      retryingId={null}
      busy={false}
      onChooseFile={() => undefined}
      onDropFile={() => undefined}
      onRetryUpload={() => undefined}
      onRetryTranscription={() => undefined}
      onRename={async (projectId, title) => {
        setProjects((current) =>
          current.map((project) => (project.id === projectId ? { ...project, title } : project)),
        );
      }}
      onDelete={async (projectId) => {
        setProjects((current) => current.filter((project) => project.id !== projectId));
      }}
    />
  );
}

function placeholder(from: string, to: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
