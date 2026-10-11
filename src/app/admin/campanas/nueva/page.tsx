import { redirect } from "next/navigation";
import AdminNav from "@/components/AdminNav";
import CampaignEditor from "@/components/CampaignEditor";
import { emptyDraft } from "@/lib/campaignDraft";
import { isAdmin } from "@/server/adminGuard";

export const dynamic = "force-dynamic";

export default async function NewCampaign() {
  if (!(await isAdmin())) redirect("/admin/login");
  return (
    <main className="store admin">
      <AdminNav current="campanas" />
      <h1>Nueva campaña</h1>
      <CampaignEditor initial={emptyDraft()} />
    </main>
  );
}
