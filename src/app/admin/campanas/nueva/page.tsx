import { redirect } from "next/navigation";
import AdminNav from "@/components/AdminNav";
import CampaignEditor from "@/components/CampaignEditor";
import { emptyDraft } from "@/lib/campaignDraft";
import { campaignAccess } from "@/server/adminGuard";
import { getStore } from "@/server/store";

export const dynamic = "force-dynamic";

export default async function NewCampaign() {
  const role = await campaignAccess();
  if (!role) redirect("/admin/login");
  const draft = emptyDraft();
  let editor: string | undefined;
  if (role !== "admin") {
    const b = await getStore().brandInfo(role.brandId);
    if (!b) redirect("/admin/login");
    draft.brand = { id: b.id, name: b.name, whatsapp: b.whatsapp };
    editor = b.name;
  }
  return (
    <main className="store admin">
      <AdminNav current="campanas" editor={editor} />
      <h1>Nueva campaña</h1>
      <CampaignEditor initial={draft} lockBrand={Boolean(editor)} />
    </main>
  );
}
