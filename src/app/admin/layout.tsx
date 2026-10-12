import { notFound } from "next/navigation";
import { hostBrand } from "@/server/hostBrand";

export const dynamic = "force-dynamic";

// El panel solo existe en el dominio principal; en el dominio de una marca no aparece (D-59).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (await hostBrand()) notFound();
  return children;
}
