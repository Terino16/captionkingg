import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { KingLoading } from "@/components/brand/KingLoading";
import { ProjectLibrary } from "@/components/projects/ProjectLibrary";

export const instant = false;

export default async function ProjectsPage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  return (
    <div className="flex flex-1 flex-col">
      <Suspense fallback={<KingLoading />}>
        <ProjectLibrary />
      </Suspense>
    </div>
  );
}
