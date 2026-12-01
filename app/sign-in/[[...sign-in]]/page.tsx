import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import { KingLoading } from "@/components/brand/KingLoading";

export const instant = false;

export default function SignInPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Suspense fallback={<KingLoading />}>
        <SignIn />
      </Suspense>
    </main>
  );
}
