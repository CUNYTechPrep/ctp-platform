import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** The timeline is with the other teams of the app now. That page decides who may open it. */
export default async function OldTimelinePage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const { show } = await searchParams;
  redirect(`/me/team/others${show === "all" ? "?show=all" : ""}`);
}
