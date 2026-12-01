"use client";

import { useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import type { ReactNode } from "react";
import { BillingProvider } from "@/components/billing/BillingProvider";
import { getPublicEnv } from "@/lib/env";

const convex = new ConvexReactClient(getPublicEnv().NEXT_PUBLIC_CONVEX_URL);

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      <BillingProvider>{children}</BillingProvider>
    </ConvexProviderWithClerk>
  );
}
