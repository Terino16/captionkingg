import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { KingLoading } from "@/components/brand/KingLoading";
import { ProjectEditor } from "@/components/editor/ProjectEditor";

export const instant = false;

export default async function ProjectEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const { id } = await params;

  return (
    <Suspense
      fallback={<KingLoading />}
    >
      <ProjectEditor projectId={id} />
    </Suspense>
  );
}
