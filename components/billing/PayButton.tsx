"use client";

import { useState } from "react";

export function PayButton({
  enabled,
  label,
  idleLabel,
}: {
  enabled: boolean;
  label: string;
  idleLabel: string;
}) {
  const [note, setNote] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={!enabled}
        onClick={() => setNote("Checkout is not available yet.")}
        className="inline-flex h-9 items-center justify-center rounded-lg border border-border px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60"
      >
        {enabled ? label : idleLabel}
      </button>
      {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
    </div>
  );
}
