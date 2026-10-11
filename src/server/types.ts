import type { OrderItem } from "../lib/pricing.ts";
// Tipos compartidos por la capa de datos.
import type { Campaign } from "../lib/campaigns.ts";
import type { OrderInput } from "../lib/order.ts";
import type { CampaignDraft, CampaignSummary } from "../lib/campaignDraft.ts";

export const ORDER_STATUSES = [
  "capturado",
  "confirmado",
  "despachado",
  "entregado",
  "rechazado",
  "cancelado",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const EVENT_TYPES = ["view", "play", "ended", "replay", "store_click", "form_submit", "wa_click", "watch"] as const;

/** Embudo por campaña: sesiones únicas por paso; minutos vistos; pedidos según la tabla de pedidos. */
export type CampaignMetrics = {
  campaignId: string;
  slug: string;
  internalName: string;
  brand: string;
  status: string;
  visitas: number;
  reproducciones: number;
  minutos: number;
  finalizaron: number;
  clicTienda: number;
  formularios: number;
  clicWhatsapp: number;
  pedidos: number;
};
export type EventType = (typeof EVENT_TYPES)[number];

export type StoredCampaign = Campaign & { id: string; brandId: string };

export type NewOrder = OrderInput & {
  requestId: string;
  code: string;
  campaignId: string;
  brandId: string;
  /** Precio unitario. */
  priceCop: number;
  quantity?: number;
  items?: OrderItem[];
  discountCop?: number;
  extrasCop?: number;
  totalCop?: number;
  upsellName?: string | null;
  upsellCop?: number;
  /** Autorización de datos (Ley 1581): texto exacto, versión (hash) y fecha ISO. */
  consent?: { text: string; version: string; at: string };
};

export type StoredOrder = NewOrder & {
  quantity: number;
  items: OrderItem[];
  discountCop: number;
  extrasCop: number;
  totalCop: number;
  id: string;
  status: OrderStatus;
  createdAt: string;
};

export type NewEvent = { campaignId: string; sessionId: string; type: EventType; atSecond: number | null };

export type OrderPage = { items: StoredOrder[]; total: number; page: number; pageSize: number };
export type NewLead = { requestId: string; brandId: string; campaignId: string; email: string | null; whatsapp: string | null; consentText: string };
export type StoredLead = NewLead & { id: string; createdAt: string; brand: string; campaign: string };
export type LeadPage = { items: StoredLead[]; total: number; page: number; pageSize: number };

export interface Store {
  readonly kind: "memory" | "supabase";
  getPublishedCampaign(slug: string): Promise<StoredCampaign | null>;
  /** Crea el pedido; si `requestId` ya existe devuelve el existente (idempotente). */
  createOrder(order: NewOrder): Promise<{ order: StoredOrder; created: boolean }>;
  /** Registra el intento y devuelve si está dentro del límite. */
  allowSubmit(ipHash: string, max: number, windowMs: number): Promise<boolean>;
  recordEvent(event: NewEvent): Promise<void>;
  listOrders(page: number, pageSize: number): Promise<OrderPage>;
  setOrderStatus(id: string, status: OrderStatus): Promise<boolean>;
  campaignMetrics(since: Date): Promise<CampaignMetrics[]>;
  // Editor de campañas (solo panel)
  listCampaigns(): Promise<CampaignSummary[]>;
  getCampaignDraft(id: string): Promise<CampaignDraft | null>;
  /** Guarda todo de forma atómica y devuelve el id. Lanza SlugTakenError si el enlace ya existe. */
  saveCampaign(draft: CampaignDraft): Promise<string>;
  // Seguridad del panel compartida entre instancias (P-23)
  /** Reserva un intento de login; null si la clave está en el tope. */
  reserveLoginAttempt(key: string, max: number, windowMs: number): Promise<string | null>;
  releaseLoginAttempt(id: string): Promise<void>;
  revokeSessionHash(tokenHash: string, expiresAt: Date): Promise<void>;
  isSessionHashRevoked(tokenHash: string): Promise<boolean>;
  // Contactos "Avísame" (D-35)
  /** Idempotente por requestId. */
  createLead(lead: NewLead): Promise<{ created: boolean }>;
  listLeads(page: number, pageSize: number): Promise<LeadPage>;
  // Upsell y conversiones (D-44)
  getOrder(id: string): Promise<StoredOrder | null>;
  /** Suma el upsell al pedido una sola vez; devuelve el total nuevo o null si no aplica. */
  addUpsell(orderId: string, name: string, cop: number, windowSeconds: number): Promise<number | null>;
  /** Reclama el envío de la conversión: total final la primera vez, null después. */
  claimConversion(orderId: string): Promise<number | null>;
}

export class SlugTakenError extends Error {}
export class NotFoundError extends Error {}
export class InvalidDataError extends Error {}
