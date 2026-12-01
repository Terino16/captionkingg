"use client";

import { useKingLoader } from "@/components/brand/KingLoaderRoot";

export function KingLoading() {
  useKingLoader(true);
  return <div className="flex flex-1" />;
}
