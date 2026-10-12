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
export type BrandLive = { slug: string; nombre: string; estado: string; visitas: number; pedidos: number; ventasCop: number; upsellPct: number; creado: string };
/** Resumen v2 para la tienda (RESPUESTA-4 §3): sin dinero; visitas reales y pedidos que se quedaron en Live. */
/** Supresión pedida directamente a Live (T3): historial del panel. `subject` solo mientras falta reenviarla. */
export type SuppressionState = "local" | "pendiente" | "enviado" | "fallido";
export type SuppressionRow = {
  id: string; brandId: string; brand: string; kind: "pedido" | "whatsapp" | "correo"; subject: string | null; localRecords: number;
  state: SuppressionState; attempts: number; lastError: string | null; storeRequest: string | null; storeDeadline: string | null;
  createdAt: string; sentAt: string | null;
};
export type SuppressionJob = { id: string; brandId: string; storeKey: string | null; pedidoLive: string | null; whatsapp: string | null; attempts: number; createdAt: string; retryFrom: string | null };
export type SuppressionFinish = { state: "pendiente" | "enviado" | "fallido"; attempts: number; nextAt?: Date; error?: string | null; request?: string | null; deadline?: string | null };
export type BrandLiveV2 = { campanaId: string; slug: string; nombre: string; estado: string; visitas: number; porRevisar: number; rechazadosTienda: number; sinEnviar: number; actualizado: string };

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

/** storeKey: clave de la marca integrada con la tienda (null = sin integrar). */
export type StoredCampaign = Campaign & { id: string; brandId: string; storeKey?: string | null };

/** Estado del envío a la tienda (contrato integracion-live-v1 §6). */
export const STORE_STATES = ["pendiente_envio", "enviado", "por_revisar", "rechazado_tienda", "sin_enviar", "config"] as const;
export type StoreState = (typeof STORE_STATES)[number];
export type StoreFields = {
  storeState?: StoreState | null;
  storeCode?: string | null;
  storeStatus?: string | null;
  storeTotalCop?: number | null;
  storeError?: string | null;
  storeGuide?: string | null;
  storeCarrier?: string | null;
  storeTrackingUrl?: string | null;
  storeCheckedAt?: string | null;
};
export type OutboxRow = { orderId: string; brandId: string; body: Record<string, unknown> | null; attempts: number; createdAt: string; retryFrom?: string | null };
/** Todo lo que se necesita para armar el envío de un pedido. */
export type IntegrationContext = {
  order: StoredOrder;
  storeKey: string | null;
  slug: string;
  options: import("../lib/pricing.ts").ProductOptions;
  upsellSku: string;
};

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
  /** Integración con la tienda. */
  daneCode?: string | null;
  consentStoreVersion?: string | null;
  storeState?: StoreState | null;
  storeSendAfter?: string | null;
  /** Fin de la ventana del upsell, fijada al crear el pedido (A12-02). */
  upsellUntil?: string | null;
  /** Enlace personal del seguimiento por el que llegó (D-52). */
  refCode?: string | null;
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
  suppressedAt?: string | null;
} & StoreFields;

export type NewEvent = { campaignId: string; sessionId: string; type: EventType; atSecond: number | null };

export type OrderPage = { items: StoredOrder[]; total: number; page: number; pageSize: number };
export type ChatIntent = import("../lib/chatIntent.ts").Intent;
export type NewChatMessage = {
  campaignId: string; brandId: string; sessionHash: string | null; viewerName: string; body: string;
  phone: string | null; email: string | null; intent: ChatIntent; atSecond: number | null;
};
export type ChatRow = NewChatMessage & {
  id: string; createdAt: string; campaign: string; slug: string;
  lead: null | { refCode: string | null; followupState: string | null; followupAt: string | null; followupError: string | null; lastVisitAt: string | null; orders: number };
};
export type ChatPage = { items: ChatRow[]; total: number; page: number; pageSize: number };
/** consentAt: cuándo autorizó (para «ya compró», A11-12). */
export type FollowupLead = { id: string; brandId: string; campaignId: string | null; whatsapp: string; refCode: string; intent: ChatIntent | null; consentAt: string };
export type NewLead = { requestId: string; brandId: string; campaignId: string; email: string | null; whatsapp: string | null; consentText: string };
export type StoredLead = NewLead & { id: string; createdAt: string; brand: string; campaign: string };
export type LeadPage = { items: StoredLead[]; total: number; page: number; pageSize: number };

export type BrandDomain = { domain: string; token: string; setAt: string; verifiedAt: string | null; activeAt: string | null; failAt: string | null; taken?: boolean };
export type DomainPatch = Partial<{ setAt: string; verifiedAt: string | null; activeAt: string | null; failAt: string | null }>;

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
  /** Pedido ya registrado con esa solicitud (reintentos, A13-01). */
  findOrderByRequest(requestId: string): Promise<StoredOrder | null>;
  campaignMetrics(since: Date): Promise<CampaignMetrics[]>;
  // Editor de campañas (solo panel)
  listCampaigns(): Promise<CampaignSummary[]>;
  /** Datos de una marca (editor de marca, A8). */
  brandInfo(brandId: string): Promise<{ id: string; name: string; whatsapp: string; storeKey: string | null } | null>;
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
  /** «No, gracias» al upsell: fija la decisión (A12-02). */
  declineUpsell(orderId: string): Promise<void>;
  /** Pedidos sin conversión enviada, creados hace más de N segundos (máx. 24 h): barrido tras reinicios (A12-06). */
  pendingConversions(olderThanSeconds: number, limit: number): Promise<{ id: string; campaignId: string }[]>;
  claimConversion(orderId: string): Promise<number | null>;
  // Integración con la tienda (P-36)
  /** Adelanta el envío (el comprador ya resolvió el upsell). */
  releaseOutbox(orderId: string): Promise<void>;
  /** owner: quien toma el envío; solo él lo puede congelar o cerrar (A10-04). */
  claimOutbox(limit: number, leaseSeconds: number, owner: string): Promise<OutboxRow[]>;
  integrationContext(orderId: string): Promise<IntegrationContext | null>;
  /** Congela el cuerpo y devuelve el que quedó guardado (si otro ya lo congeló, ese). */
  freezeOutboxBody(orderId: string, body: Record<string, unknown>, owner: string): Promise<Record<string, unknown> | null>;
  /** A18-01: barrera justo antes de enviar: el envío sigue abierto y tomado por este ciclo (una supresión lo cierra). */
  outboxStillMine(orderId: string, owner: string, leaseSeconds?: number): Promise<boolean>; // A19-01: exige el arriendo vigente y lo renueva
  /** done=true cierra el envío; si no, se reprograma en nextAt. */
  finishOutbox(orderId: string, r: { done: boolean; nextAt?: Date; attempts: number; lastError?: string | null; clearBody?: boolean }, owner?: string): Promise<void>;
  /** «Reintentar»: reabre un envío cerrado (nuevo plazo de 72 h), adelanta uno en espera por configuración
   *  o crea la fila si faltaba (A10-05/12/16). */
  retryOutbox(orderId: string): Promise<boolean>;
  updateStoreFields(orderId: string, f: StoreFields & { status?: OrderStatus }): Promise<void>;
  /** Pedidos enviados con estado no final, de los últimos 30 días, sin consultar hace 10 min. */
  ordersToPoll(limit: number): Promise<{ id: string; requestId: string; brandId: string; storeKey: string | null }[]>;
  integratedBrands(): Promise<{ id: string; storeKey: string }[]>;
  /** Dominio propio del live (D-59, fases A-014). */
  brandDomain(brandId: string): Promise<BrandDomain | null>;
  /** Cambia el dominio (null = quitar); queda pendiente de DNS. false = otra marca ya lo tiene VERIFICADO. */
  setBrandDomain(brandId: string, domain: string | null, token: string | null): Promise<boolean>;
  /** Cambia las fases de ESE dominio de la marca. false = no aplicó (cambió el dominio u otra marca lo verificó). */
  patchDomain(brandId: string, domain: string, patch: DomainPatch): Promise<boolean>;
  /** Dominios ACTIVOS (los únicos que se sirven). */
  activeDomains(): Promise<{ domain: string; brandId: string }[]>;
  /** Dominios para el barrido: verificados y pendientes de menos de `pendingDays` días. */
  domainsToCheck(pendingDays: number): Promise<(BrandDomain & { brandId: string })[]>;
  /** Último live publicado de la marca (para la raíz de su dominio). */
  latestPublishedSlug(brandId: string): Promise<string | null>;
  /** Resumen agregado de los lives de una marca (sección «🔴 Live» del panel de la tienda). */
  brandLiveSummary(brandId: string, since: Date, until: Date): Promise<BrandLive[]>;
  brandLiveSummaryV2(brandId: string, since: Date, until: Date): Promise<BrandLiveV2[]>;
  /** Registra una firma; false si ya se usó. */
  useNonce(sigHash: string, ttlSeconds: number): Promise<boolean>;
  suppressSubject(brandId: string, orderCode: string | null, phone: string | null): Promise<number>;
  /** Firma de un solo uso + supresión en una transacción; null = firma repetida (A10-11). */
  suppressSigned(sigHash: string, ttlSeconds: number, brandId: string, orderCode: string | null, phone: string | null): Promise<number | null>;
  /** Supresión pedida directamente a Live (T3): suprime lo de Live y, si la marca está integrada, deja el reenvío a la
   *  tienda en la misma transacción. Un solo titular: pedido (LV-…) o WhatsApp. Repetida y pendiente → la misma. */
  suppressDirect(brandId: string, orderCode: string | null, phone: string | null): Promise<{ id: string; registros: number; reenvio: boolean }>;
  /** Supresión por correo (P-29): solo en Live (la tienda no recibe correos); sus pedidos se suprimen y, en marca
   *  integrada, se reenvían por pedido. */
  suppressEmail(brandId: string, email: string): Promise<{ id: string; registros: number; pedidos: number }>;
  /** Reenvíos vencidos, con arriendo (solo quien los toma los cierra). */
  claimSuppressions(limit: number, leaseSeconds: number, owner: string): Promise<SuppressionJob[]>;
  finishSuppression(id: string, owner: string, r: SuppressionFinish): Promise<boolean>;
  /** «Reintentar» de un reenvío fallido. */
  retrySuppression(id: string): Promise<boolean>;
  listSuppressions(limit: number): Promise<SuppressionRow[]>;
  // Chat y seguimiento (D-52)
  createChatMessage(m: NewChatMessage): Promise<string>;
  getChatMessage(id: string): Promise<(NewChatMessage & { id: string }) | null>;
  /** Contacto autorizado desde el chat; devuelve el código de su enlace, o null si ese número ya autorizó hace < 7 días. */
  chatLeadUpsert(messageId: string, consent: string, refCode: string, intent: ChatIntent, followupAt: Date | null): Promise<string | null>;
  listChat(page: number, pageSize: number, filter: "todos" | "telefono" | ChatIntent): Promise<ChatPage>;
  claimFollowups(limit: number, leaseSeconds: number, owner: string): Promise<FollowupLead[]>;
  /** Solo el dueño del arriendo cierra; «pendiente» reintenta (máx. 3 intentos) tras retrySeconds. */
  finishFollowup(leadId: string, owner: string, state: "enviado" | "sin_canal" | "fallido" | "compro" | "pendiente" | "revisar", error?: string | null, retrySeconds?: number): Promise<boolean>;
  /** ¿El enlace personal existe y es de esa marca? (A11-11) */
  refBelongs(refCode: string, brandId: string): Promise<boolean>;
  /** ¿Esa persona ya compró en la marca desde una fecha? (no se le escribe como «carrito abandonado»). */
  hasOrderSince(brandId: string, whatsapp: string, since: string): Promise<boolean>;
  markRefVisit(refCode: string): Promise<boolean>;
  campaignSlugById(id: string): Promise<{ slug: string; experience: import("../lib/experience.ts").Experience; product: string; brand: string; storeKey: string | null } | null>;
}

export class SlugTakenError extends Error {}
export class NotFoundError extends Error {}
export class InvalidDataError extends Error {}
