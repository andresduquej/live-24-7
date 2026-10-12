// Qué es el host por el que entró la visita (D-59, A14-02/07): dominio principal, dominio activo de una marca o
// desconocido. Solo la cabecera Host: Vercel y Traefik la conservan; X-Forwarded-Host la podría elegir el cliente.
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { resolveHost, type HostKind } from "./domains";
import { getStore } from "./store";

export async function hostKind(): Promise<HostKind> {
  return resolveHost(getStore(), (await headers()).get("host"));
}

/** Marca del dominio (null = principal). Un host desconocido termina en 404. */
export async function hostBrand(): Promise<string | null> {
  const k = await hostKind();
  if (k.kind === "unknown") notFound();
  return k.kind === "brand" ? k.brandId : null;
}
