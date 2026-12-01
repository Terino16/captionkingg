"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { projectTitleSchema } from "@/lib/projects/title";

const dialogPosition: CSSProperties = {
  position: "fixed",
  inset: "auto",
  top: "50%",
  left: "50%",
  transform: "translate(-50%, -50%)",
  margin: 0,
  maxHeight: "calc(100% - 2rem)",
};

export function RenameDialog(props: {
  open: boolean;
  title: string;
  busy: boolean;
  onClose: () => void;
  onSave: (title: string) => Promise<void>;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (props.open && !dialog.open) {
      dialog.showModal();
    }
    if (!props.open && dialog.open) {
      dialog.close();
    }
  }, [props.open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="w-[min(100%-2rem,28rem)] rounded-xl border border-border bg-background p-6 text-foreground shadow-lg backdrop:bg-black/40"
      style={dialogPosition}
      onClose={props.onClose}
      onClick={(event) => event.stopPropagation()}
    >
      {props.open ? (
        <RenameForm
          key={props.title}
          titleId={titleId}
          initialTitle={props.title}
          busy={props.busy}
          onClose={props.onClose}
          onSave={props.onSave}
        />
      ) : null}
    </dialog>
  );
}

function RenameForm(props: {
  titleId: string;
  initialTitle: string;
  busy: boolean;
  onClose: () => void;
  onSave: (title: string) => Promise<void>;
}) {
  const [value, setValue] = useState(props.initialTitle);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = projectTitleSchema.safeParse(value);
        if (!parsed.success) {
          setMessage(parsed.error.issues[0]?.message ?? "Enter a title");
          return;
        }
        setMessage(null);
        void props.onSave(parsed.data);
      }}
    >
      <div className="flex flex-col gap-2">
        <h2 id={props.titleId} className="text-lg font-semibold">
          Rename project
        </h2>
        <label className="text-sm font-medium" htmlFor={`${props.titleId}-input`}>
          Title
        </label>
        <input
          id={`${props.titleId}-input`}
          value={value}
          maxLength={80}
          autoFocus
          onChange={(event) => setValue(event.target.value)}
          className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {message ? (
          <p className="text-sm text-destructive" role="alert">
            {message}
          </p>
        ) : null}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={props.onClose} disabled={props.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={props.busy}>
          {props.busy ? "Saving" : "Save"}
        </Button>
      </div>
    </form>
  );
}

export function DeleteDialog(props: {
  open: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (props.open && !dialog.open) {
      dialog.showModal();
    }
    if (!props.open && dialog.open) {
      dialog.close();
    }
  }, [props.open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="w-[min(100%-2rem,28rem)] rounded-xl border border-border bg-background p-6 text-foreground shadow-lg backdrop:bg-black/40"
      style={dialogPosition}
      onClose={props.onClose}
      onClick={(event) => event.stopPropagation()}
    >
      {props.open ? (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h2 id={titleId} className="text-lg font-semibold">
            Delete this project?
          </h2>
          <p className="text-sm text-muted-foreground">
            This removes the video, captions and any exports. This cannot be undone.
          </p>
          {props.error ? (
            <p className="text-sm text-destructive" role="alert">
              {props.error}
            </p>
          ) : null}
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={props.onClose} disabled={props.busy}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={props.busy}
            onClick={() => {
              void props.onConfirm();
            }}
          >
            {props.busy ? "Deleting" : "Delete project"}
          </Button>
        </div>
      </div>
      ) : null}
    </dialog>
  );
}
