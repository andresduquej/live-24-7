// Supresión pedida directamente a Live (Ley 1581, T3): solo el operador, mismo origen. Live suprime lo suyo y, si la
// marca está integrada, deja el reenvío a la tienda en la misma transacción (lo envía el ciclo de la tienda).
import { guardMutation } from "@/server/adminGuard";
import { getStore, readBody } from "@/server/store";
import { InvalidDataError } from "@/server/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const back = (m: string) => new Response(null, { status: 303, headers: { location: `/admin/supresion?m=${m}` } });

export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const raw = await readBody(req, 1_000);
  if (raw === null) return new Response("Solicitud demasiado grande", { status: 413 });
  const f = new URLSearchParams(raw);
  const marca = f.get("marca") ?? "";
  const pedido = (f.get("pedido") ?? "").trim().toUpperCase();
  const tel = (f.get("whatsapp") ?? "").replace(/\D/g, "");
  if (f.get("confirmo") !== "1") return back("confirma");
  const phone = tel ? tel.slice(-10) : "";
  // Un solo titular por solicitud, con la misma forma que acepta la tienda.
  if (!UUID.test(marca) || Boolean(pedido) === Boolean(phone) || (pedido && !/^LV-[0-9A-F]{8}$/.test(pedido)) ||
      (phone && (!/^3\d{9}$/.test(phone) || (tel.length > 10 && !/^57\d{10}$/.test(tel))))) return back("datos");
  try {
    const r = await getStore().suppressDirect(marca, pedido || null, phone || null);
    console.info(`[supresion] solicitud directa registrada (${pedido ? "pedido" : "whatsapp"}), ${r.registros} registro(s), reenvío: ${r.reenvio ? "sí" : "no"}`);
    return back(r.reenvio ? "okt" : "ok");
  } catch (e) {
    return back(e instanceof InvalidDataError ? "datos" : "base");
  }
}
