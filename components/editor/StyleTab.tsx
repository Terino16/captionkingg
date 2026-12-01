"use client";

import { useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useEntitlements } from "@/components/billing/BillingProvider";
import { ClearEmphasisDialog } from "@/components/editor/ClearEmphasisDialog";
import { Button } from "@/components/ui/button";
import { EMPHASIS_REPICK_CREDITS, formatCredits } from "@/lib/billing/plans";
import type { EditorAction } from "@/lib/editor/reducer";
import type { EmphasisAmount } from "@/lib/emphasis/pick";
import { LOOK_LIMITS } from "@/lib/timeline/lookScale";
import { isDuoTemplate } from "@/lib/templates/resolveRoleLook";
import { fillInk } from "@/lib/templates/specialColor";
import {
  parseTemplateOverrides,
  type AnimationInOverride,
} from "@/lib/timeline/overrides";
import type { CaptionTrack } from "@/lib/timeline/schema";
import {
  isTemplateId,
  resolveTemplate,
  type TemplateId,
} from "@/remotion/resolveTemplate";

const APPEAR_EFFECTS: readonly {
  id: AnimationInOverride | "default";
  label: string;
}[] = [
  { id: "default", label: "Template default" },
  { id: "scaleUp", label: "Scale up" },
  { id: "scaleDown", label: "Scale down" },
  { id: "pop", label: "Pop" },
  { id: "bounce", label: "Bounce" },
  { id: "slideUp", label: "Slide up" },
  { id: "fade", label: "Fade" },
  { id: "wordReveal", label: "Word reveal" },
  { id: "none", label: "None" },
];

function defaultPrimaryColor(templateId: TemplateId): string {
  const template = resolveTemplate(templateId);
  return template.fill.type === "solid" ? template.fill.color : "#FFFFFF";
}

function defaultActiveColor(templateId: TemplateId): string {
  const template = resolveTemplate(templateId);
  return template.activeWord.color ?? "#FFE14A";
}

const EMPHASIS_AMOUNTS: readonly { id: EmphasisAmount; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "light", label: "Light" },
  { id: "balanced", label: "Balanced" },
  { id: "heavy", label: "Heavy" },
];

export function StyleTab({
  track,
  dispatch,
  onRepick,
  repickLoading = false,
  emphasisNote,
}: {
  track: CaptionTrack;
  dispatch: (action: EditorAction) => void;
  onRepick?: () => void;
  repickLoading?: boolean;
  emphasisNote?: string | null;
}) {
  const templateId: TemplateId = isTemplateId(track.templateId)
    ? track.templateId
    : "clean-white";
  const baseTemplate = resolveTemplate(templateId);
  const overrides = parseTemplateOverrides(track.templateOverrides);

  const yPct = overrides.yPct ?? baseTemplate.layout.yPct;
  const tracking = overrides.tracking ?? 0;
  const lineHeightScale = overrides.lineHeightScale ?? 1;
  const showSpecialColor = isDuoTemplate(baseTemplate);
  const templateSpecialColor = fillInk(baseTemplate.looks?.special.fill).toUpperCase();
  const specialColor = (overrides.specialColor ?? templateSpecialColor).toUpperCase();
  const primaryColor =
    overrides.primaryColor ?? defaultPrimaryColor(templateId);
  const activeWordColor =
    overrides.activeWordColor ?? defaultActiveColor(templateId);
  const selectedEffect = overrides.animationIn ?? "default";
  const animationSpeed = overrides.animationSpeed ?? 1;

  const hasOverrides = Object.keys(track.templateOverrides).length > 0;
  const [confirmClear, setConfirmClear] = useState(false);
  const { credits } = useEntitlements();
  const shortOnCredits = credits !== null && credits < EMPHASIS_REPICK_CREDITS;
  const emphasisAmount = track.emphasis?.amount ?? "balanced";
  const emphasisLabel =
    track.emphasis?.source === "ai"
      ? `Auto: AI (${track.emphasis.model ?? "model"})`
      : "Auto: rules";
  const fallbackHop = track.emphasis?.fallbackChain?.[0];
  const colorDrag = useRef(false);
  const textDrag = useRef(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold">
            {baseTemplate.name}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Selected template controls
          </p>
        </div>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={!hasOverrides}
          onClick={() => dispatch({ type: "RESET_TEMPLATE_OVERRIDES" })}
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </Button>
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium">Emphasis amount</span>
          <span className="text-[11px] text-muted-foreground">{emphasisLabel}</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {EMPHASIS_AMOUNTS.map((amount) => {
            const active = emphasisAmount === amount.id;
            return (
              <button
                key={amount.id}
                type="button"
                onClick={() =>
                  dispatch({ type: "SET_EMPHASIS_AMOUNT", amount: amount.id })
                }
                className={`rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {amount.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={!onRepick || repickLoading || shortOnCredits}
            onClick={() => onRepick?.()}
          >
            {repickLoading
              ? "Re-picking..."
              : `Re-pick · ${formatCredits(EMPHASIS_REPICK_CREDITS)} credit`}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => setConfirmClear(true)}
          >
            Clear auto emphasis
          </Button>
          <ClearEmphasisDialog
            open={confirmClear}
            onClose={() => setConfirmClear(false)}
            onConfirm={() => dispatch({ type: "CLEAR_WORD_STYLES" })}
          />
        </div>
        {fallbackHop ? (
          <p className="text-[11px] text-muted-foreground">
            Used fallback. {fallbackHop.reason}
          </p>
        ) : null}
        {emphasisNote ? (
          <p className="text-[11px] text-muted-foreground">{emphasisNote}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium">Appear effect</span>
          <div className="flex flex-wrap gap-1">
            {APPEAR_EFFECTS.map((effect) => {
              const active = selectedEffect === effect.id;
              return (
                <button
                  key={effect.id}
                  type="button"
                  onClick={() =>
                    dispatch({
                      type: "SET_TEMPLATE_OVERRIDES",
                      patch: {
                        animationIn:
                          effect.id === "default" ? undefined : effect.id,
                      },
                    })
                  }
                  className={`rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {effect.label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex flex-col gap-1.5" htmlFor="style-animation-speed">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">Animation speed</span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {animationSpeed.toFixed(1)}x
            </span>
          </div>
          <input
            id="style-animation-speed"
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={animationSpeed}
            onChange={(event) =>
              dispatch({
                type: "SET_TEMPLATE_OVERRIDES",
                patch: { animationSpeed: Number(event.target.value) },
              })
            }
            className="w-full accent-foreground"
          />
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>0.5x</span>
            <span>1.0x</span>
            <span>2.0x</span>
          </div>
        </label>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium">Text</span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() =>
              dispatch({
                type: "SET_TEMPLATE_OVERRIDES",
                patch: {
                  tracking: undefined,
                  lineHeightScale: undefined,
                  specialColor: undefined,
                },
              })
            }
          >
            Reset to template
          </Button>
        </div>
        <LookSlider
          id="style-tracking"
          label="Tightness"
          min={LOOK_LIMITS.tracking.min}
          max={LOOK_LIMITS.tracking.max}
          step={0.5}
          value={tracking}
          display={`${tracking > 0 ? "+" : ""}${tracking.toFixed(1)}`}
          onPointerDown={() => {
            textDrag.current = false;
          }}
          onChange={(value) => {
            const recordHistory = !textDrag.current;
            textDrag.current = true;
            dispatch({
              type: "SET_TEMPLATE_OVERRIDES",
              patch: { tracking: value },
              recordHistory,
            });
          }}
        />
        <LookSlider
          id="style-line-height"
          label="Line height"
          min={LOOK_LIMITS.lineHeightScale.min}
          max={LOOK_LIMITS.lineHeightScale.max}
          step={0.05}
          value={lineHeightScale}
          display={`${lineHeightScale.toFixed(2)}x`}
          onPointerDown={() => {
            textDrag.current = false;
          }}
          onChange={(value) => {
            const recordHistory = !textDrag.current;
            textDrag.current = true;
            dispatch({
              type: "SET_TEMPLATE_OVERRIDES",
              patch: { lineHeightScale: value },
              recordHistory,
            });
          }}
        />
        {showSpecialColor ? (
          <label className="flex flex-col gap-1" htmlFor="style-special-color">
            <span className="text-xs font-medium">Special color</span>
            <div className="flex items-center gap-2 rounded-md border border-border px-2 py-1">
              <input
                id="style-special-color"
                type="color"
                value={specialColor}
                onPointerDown={() => {
                  colorDrag.current = false;
                }}
                onChange={(event) => {
                  const recordHistory = !colorDrag.current;
                  colorDrag.current = true;
                  dispatch({
                    type: "SET_TEMPLATE_OVERRIDES",
                    patch: { specialColor: event.target.value },
                    recordHistory,
                  });
                }}
                className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-mono text-[11px] uppercase text-muted-foreground">
                {specialColor}
              </span>
            </div>
          </label>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <label className="flex flex-col gap-1.5" htmlFor="style-y-pct">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">Vertical position</span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {yPct}%
            </span>
          </div>
          <input
            id="style-y-pct"
            type="range"
            min={5}
            max={95}
            step={1}
            value={yPct}
            onChange={(event) =>
              dispatch({
                type: "SET_TEMPLATE_OVERRIDES",
                patch: { yPct: Number(event.target.value) },
              })
            }
            className="w-full accent-foreground"
          />
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1" htmlFor="style-primary-color">
            <span className="text-xs font-medium">Primary color</span>
            <div className="flex items-center gap-2 rounded-md border border-border px-2 py-1">
              <input
                id="style-primary-color"
                type="color"
                value={primaryColor}
                onChange={(event) =>
                  dispatch({
                    type: "SET_TEMPLATE_OVERRIDES",
                    patch: { primaryColor: event.target.value },
                  })
                }
                className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-mono text-[11px] uppercase text-muted-foreground">
                {primaryColor}
              </span>
            </div>
          </label>

          <label className="flex flex-col gap-1" htmlFor="style-active-color">
            <span className="text-xs font-medium">Active word</span>
            <div className="flex items-center gap-2 rounded-md border border-border px-2 py-1">
              <input
                id="style-active-color"
                type="color"
                value={activeWordColor}
                onChange={(event) =>
                  dispatch({
                    type: "SET_TEMPLATE_OVERRIDES",
                    patch: { activeWordColor: event.target.value },
                  })
                }
                className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-mono text-[11px] uppercase text-muted-foreground">
                {activeWordColor}
              </span>
            </div>
          </label>
        </div>
      </div>
    </div>
  );
}

function LookSlider({
  id,
  label,
  min,
  max,
  step,
  value,
  display,
  note,
  onPointerDown,
  onChange,
}: {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  display: string;
  note?: string;
  onPointerDown: () => void;
  onChange: (value: number) => void;
}) {
  const ceiling = Math.max(min, max);
  const shown = Math.min(ceiling, Math.max(min, value));
  return (
    <label className="flex flex-col gap-1.5" htmlFor={id}>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="font-mono text-[11px] text-muted-foreground">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={ceiling}
        step={step}
        value={shown}
        onPointerDown={onPointerDown}
        onChange={(event) => {
          const next = Number(event.target.value);
          onChange(Math.min(ceiling, Math.max(min, next)));
        }}
        className="w-full accent-foreground"
      />
      {note ? <span className="text-[10px] text-muted-foreground">{note}</span> : null}
    </label>
  );
}
