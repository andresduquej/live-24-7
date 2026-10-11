import { notFound, redirect } from "next/navigation";
import AdminNav from "@/components/AdminNav";
import CampaignEditor from "@/components/CampaignEditor";
import { isAdmin } from "@/server/adminGuard";
import { getStore } from "@/server/store";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditCampaign({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string }>;
}) {
  if (!(await isAdmin())) redirect("/admin/login");
  const { id } = await params;
  const { ok } = await searchParams;
  const store = getStore();
  if (!UUID.test(id) && !(store.kind === "memory" && /^mem-[a-z0-9-]+$/.test(id))) notFound();
  const draft = await store.getCampaignDraft(id).catch(() => null);
  if (!draft) notFound();
  return (
    <main className="store admin">
      <AdminNav current="campanas" />
      <h1>{draft.internalName}</h1>
      {ok && <p className="ok" role="status">Campaña creada.</p>}
      <CampaignEditor initial={draft} />
    </main>
  );
}
