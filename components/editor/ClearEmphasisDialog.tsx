"use client";

import { useEffect, useId, useRef, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";

const dialogPosition: CSSProperties = {
  position: "fixed",
  inset: "auto",
  top: "50%",
  left: "50%",
  transform: "translate(-50%, -50%)",
  margin: 0,
  maxHeight: "calc(100% - 2rem)",
};

export function ClearEmphasisDialog(props: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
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
              Clear auto emphasis?
            </h2>
            <p className="text-sm text-muted-foreground">
              This will remove all the auto emphasized words from the template.
              Words you emphasized yourself stay.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={props.onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                props.onConfirm();
                props.onClose();
              }}
            >
              Clear auto emphasis
            </Button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
