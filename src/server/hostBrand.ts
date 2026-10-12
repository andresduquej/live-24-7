// Marca del dominio por el que entró la visita (D-59): null = dominio principal.
import { headers } from "next/headers";
import { brandForHost } from "./domains";
import { getStore } from "./store";

export async function hostBrand(): Promise<string | null> {
  const h = await headers();
  return brandForHost(getStore(), h.get("x-forwarded-host") && process.env.TRUSTED_PROXY ? h.get("x-forwarded-host") : h.get("host"));
}
