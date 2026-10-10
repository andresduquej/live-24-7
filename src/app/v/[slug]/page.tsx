import { notFound } from "next/navigation";
import LivePlayer from "@/components/LivePlayer";
import { getCampaign } from "@/lib/campaigns";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const campaign = getCampaign(slug);
  if (!campaign) notFound();
  return <LivePlayer campaign={campaign} />;
}
