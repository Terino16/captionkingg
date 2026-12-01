import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { ProfileScreen } from "@/components/account/ProfileScreen";

export default async function ProfilePage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }
  return <ProfileScreen />;
}
