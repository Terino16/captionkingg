"use client";

import { useAuth } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { api } from "@/convex/_generated/api";
import { PLANS, isPlanId, type PlanId, type PlanLimits } from "@/lib/billing/plans";

const STORAGE_KEY = "captioner.billing.display";

type CachedDisplay = {
  plan: PlanId;
  credits: number;
  unverified: true;
};

type LedgerEntry = {
  delta: number;
  bucket: "monthly" | "pack";
  reason: "grant" | "debit" | "refund" | "pack_purchase" | "reset" | "adjustment";
  createdAt: number;
};

export type Entitlements = {
  plan: PlanId;
  status: "active" | "past_due" | "cancelled" | "expired" | null;
  credits: number | null;
  limits: PlanLimits;
  loading: boolean;
  fromCache: boolean;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  monthlyRemaining: number | null;
  packRemaining: number | null;
  ledger: LedgerEntry[];
};

const BillingContext = createContext<Entitlements | null>(null);

export function BillingProvider({ children }: { children: ReactNode }) {
  const { isSignedIn, isLoaded } = useAuth();
  const [nowMs] = useState(() => Date.now());
  const cached = useSyncExternalStore(
    subscribeDisplayCache,
    readStableDisplayCache,
    () => null,
  );
  const live = useQuery(
    api.billing.me,
    isLoaded && isSignedIn ? { nowMs } : "skip",
  );

  useEffect(() => {
    if (!live) {
      return;
    }
    const credits = live.monthlyRemaining + live.packRemaining;
    writeDisplayCache({ plan: live.plan, credits, unverified: true });
  }, [live]);

  const value = useMemo<Entitlements>(() => {
    if (live) {
      return {
        plan: live.plan,
        status: live.status,
        credits: live.monthlyRemaining + live.packRemaining,
        limits: PLANS[live.plan],
        loading: false,
        fromCache: false,
        currentPeriodEnd: live.currentPeriodEnd,
        cancelAtPeriodEnd: live.cancelAtPeriodEnd,
        monthlyRemaining: live.monthlyRemaining,
        packRemaining: live.packRemaining,
        ledger: live.ledger,
      };
    }
    const showCache = Boolean(isSignedIn && cached);
    const plan = showCache && cached ? cached.plan : "free";
    return {
      plan,
      status: null,
      credits: showCache && cached ? cached.credits : null,
      limits: PLANS[plan],
      loading: !isLoaded || Boolean(isSignedIn),
      fromCache: showCache,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      monthlyRemaining: null,
      packRemaining: null,
      ledger: [],
    };
  }, [cached, isLoaded, isSignedIn, live]);

  return <BillingContext.Provider value={value}>{children}</BillingContext.Provider>;
}

export function useEntitlements(): Entitlements {
  const value = useContext(BillingContext);
  if (!value) {
    throw new Error("useEntitlements must be used within BillingProvider");
  }
  return value;
}

let cachedRaw: string | null | undefined;
let cachedSnapshot: CachedDisplay | null = null;

function subscribeDisplayCache(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

function readStableDisplayCache(): CachedDisplay | null {
  const nextRaw = window.localStorage.getItem(STORAGE_KEY);
  if (nextRaw === cachedRaw) {
    return cachedSnapshot;
  }
  cachedRaw = nextRaw;
  cachedSnapshot = readDisplayCache();
  return cachedSnapshot;
}

function readDisplayCache(): CachedDisplay | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.unverified !== true) {
      return null;
    }
    if (typeof parsed.plan !== "string" || !isPlanId(parsed.plan)) {
      return null;
    }
    if (typeof parsed.credits !== "number" || !Number.isFinite(parsed.credits)) {
      return null;
    }
    return { plan: parsed.plan, credits: Math.max(0, parsed.credits), unverified: true };
  } catch {
    return null;
  }
}

function writeDisplayCache(value: CachedDisplay): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Display cache is optional. Ignore storage failures.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
