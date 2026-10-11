import { notFound } from "next/navigation";
import LivePlayer from "@/components/LivePlayer";
import { getStore } from "@/server/store";
import { toPublic } from "@/server/publicCampaign";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const campaign = await getStore().getPublishedCampaign(slug);
  if (!campaign) notFound();
  return <LivePlayer campaign={toPublic(campaign)} />;
}
