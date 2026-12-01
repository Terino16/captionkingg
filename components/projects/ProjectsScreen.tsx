"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeleteDialog, RenameDialog } from "@/components/projects/ProjectDialogs";
import { ProjectCard, ProjectCardSkeleton, type LibraryProject } from "@/components/projects/ProjectCard";
import { cn } from "cn";

export function ProjectsScreen(props: {
  projects: LibraryProject[] | undefined;
  blockedMessage: string | null;
  uploadMessage: string | null;
  error: string | null;
  nowMs: number;
  uploads: Record<string, { progress: number; failed: boolean }>;
  retryingId: string | null;
  busy: boolean;
  onChooseFile: () => void;
  onDropFile: (file: File) => void;
  onRetryUpload: (projectId: string) => void;
  onRetryTranscription: (projectId: string) => void;
  onRename: (projectId: string, title: string) => Promise<void>;
  onDelete: (projectId: string) => Promise<void>;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const disabled = props.blockedMessage !== null || props.busy;
  const renameProject = props.projects?.find((project) => project.id === renameId) ?? null;
  const deleteProject = props.projects?.find((project) => project.id === deleteId) ?? null;

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <section
        aria-label="Upload a video"
        className={cn(
          "flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center transition-colors",
          dragOver && !disabled && "border-foreground bg-muted",
          disabled && "opacity-70",
        )}
        onDragEnter={(event) => {
          event.preventDefault();
          if (!disabled) {
            setDragOver(true);
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) {
            setDragOver(true);
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragOver(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          if (disabled) {
            return;
          }
          const file = event.dataTransfer.files[0];
          if (file) {
            props.onDropFile(file);
          }
        }}
      >
        <span className="flex size-12 items-center justify-center rounded-full bg-muted text-foreground">
          <Upload className="size-5" aria-hidden="true" />
        </span>
        <div className="flex w-full min-w-0 max-w-md flex-col items-center gap-1">
          <h1 className="text-xl font-semibold tracking-tight">Upload a video</h1>
          <p className="text-balance text-sm text-muted-foreground">
            {props.blockedMessage ??
              props.uploadMessage ??
              "Drop a file here, or choose one from your computer."}
          </p>
        </div>
        <Button type="button" size="lg" disabled={disabled} onClick={props.onChooseFile}>
          Choose a video
        </Button>
        <p className="text-xs text-muted-foreground">
          MP4 or MOV, up to 200 MB. Length depends on your plan: 60s, 90s, or 120s.
        </p>
        {props.error ? (
          <p className="text-sm text-destructive" role="alert">
            {props.error}
          </p>
        ) : null}
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="your-projects">
        <h2 id="your-projects" className="text-lg font-semibold tracking-tight">
          Your projects
        </h2>
        {props.projects === undefined ? (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true" aria-label="Loading projects">
            {Array.from({ length: 8 }, (_, index) => (
              <li key={index}>
                <ProjectCardSkeleton />
              </li>
            ))}
          </ul>
        ) : props.projects.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-muted/40 px-6 py-8">
            <p className="text-sm font-medium">No projects yet</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Upload a short video and captions will be ready to edit.
            </p>
            <Button type="button" disabled={disabled} onClick={props.onChooseFile}>
              Choose a video
            </Button>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {props.projects.map((project) => {
              const upload = props.uploads[project.id];
              return (
                <li key={project.id} className="min-w-0">
                  <ProjectCard
                    project={project}
                    nowMs={props.nowMs}
                    uploadPercent={upload && !upload.failed ? upload.progress : null}
                    uploadFailed={upload?.failed ?? false}
                    retrying={props.retryingId === project.id}
                    busy={props.busy}
                    onRename={() => {
                      setDialogError(null);
                      setRenameId(project.id);
                    }}
                    onDelete={() => {
                      setDialogError(null);
                      setDeleteId(project.id);
                    }}
                    onRetryUpload={() => props.onRetryUpload(project.id)}
                    onRetryTranscription={() => props.onRetryTranscription(project.id)}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <RenameDialog
        open={renameProject !== null}
        title={renameProject?.title ?? ""}
        busy={dialogBusy}
        onClose={() => {
          if (!dialogBusy) {
            setRenameId(null);
          }
        }}
        onSave={async (title) => {
          if (!renameProject) {
            return;
          }
          setDialogBusy(true);
          setDialogError(null);
          try {
            await props.onRename(renameProject.id, title);
            setRenameId(null);
          } catch (error) {
            setDialogError(error instanceof Error ? error.message : "Could not rename the project");
          } finally {
            setDialogBusy(false);
          }
        }}
      />
      <DeleteDialog
        open={deleteProject !== null}
        busy={dialogBusy}
        error={dialogError}
        onClose={() => {
          if (!dialogBusy) {
            setDeleteId(null);
          }
        }}
        onConfirm={async () => {
          if (!deleteProject) {
            return;
          }
          setDialogBusy(true);
          setDialogError(null);
          try {
            await props.onDelete(deleteProject.id);
            setDeleteId(null);
          } catch (error) {
            setDialogError(error instanceof Error ? error.message : "Could not delete the project");
          } finally {
            setDialogBusy(false);
          }
        }}
      />
    </main>
  );
}
