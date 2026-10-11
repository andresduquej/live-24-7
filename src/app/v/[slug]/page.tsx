import { notFound } from "next/navigation";
import LivePlayer from "@/components/LivePlayer";
import { getStore } from "@/server/store";
import { withStorePolicy } from "@/server/storePolicy";
import { toPublic } from "@/server/publicCampaign";

export const dynamic = "force-dynamic";

// En el live no hay zoom (pellizco ni doble toque): la página se comporta como una app (D-51).
export const viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, themeColor: "#000000" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await getStore().getPublishedCampaign(slug);
  const campaign = found && (await withStorePolicy(found));
  if (!campaign) notFound();
  return <LivePlayer campaign={toPublic(campaign)} />;
}
