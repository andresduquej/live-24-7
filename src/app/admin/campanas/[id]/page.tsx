import { notFound, redirect } from "next/navigation";
import AdminNav from "@/components/AdminNav";
import CampaignEditor from "@/components/CampaignEditor";
import { campaignAccess } from "@/server/adminGuard";
import { getStore } from "@/server/store";
import { storeZonesForBrand } from "@/server/storePolicy";
import { coverageLabels } from "@/lib/order";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditCampaign({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string }>;
}) {
  const role = await campaignAccess();
  if (!role) redirect("/admin/login");
  const { id } = await params;
  const { ok } = await searchParams;
  const store = getStore();
  if (!UUID.test(id) && !(store.kind === "memory" && /^mem-[a-z0-9-]+$/.test(id))) notFound();
  const draft = await store.getCampaignDraft(id).catch(() => null);
  if (!draft) notFound();
  const editor = role !== "admin";
  if (editor && draft.brand.id !== role.brandId) notFound(); // campaña de otra marca (A8)
  // P-49: zonas sin envío de la tienda (solo lectura); undefined = marca sin integrar, null = la tienda no respondió.
  const info = draft.brand.id ? await store.brandInfo(draft.brand.id).catch(() => null) : null;
  const zones = await storeZonesForBrand(info?.storeKey).catch(() => null);
  const storeZones = zones === undefined || zones === null ? zones : coverageLabels(zones);
  return (
    <main className="store admin">
      <AdminNav current="campanas" editor={editor ? draft.brand.name : undefined} />
      <h1>{draft.internalName}</h1>
      {ok && <p className="ok" role="status">Campaña creada.</p>}
      <CampaignEditor initial={draft} lockBrand={editor} storeZones={storeZones} />
    </main>
  );
}
