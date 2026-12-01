import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { BillingScreen } from "@/components/billing/BillingScreen";

export default async function BillingPage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }
  return <BillingScreen />;
}
