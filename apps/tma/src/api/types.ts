// Generatsiya qilingan sxemadan qisqa nomlar. Rejadagi (hali sxemada yo'q) endpointlar — pastda.
import type { components } from "./schema";

type S = components["schemas"];

export type TokenOut = S["TokenOut"];
export type Me = S["MeOut"];
export type Task = S["TaskOut"];
export type Deal = S["DealOut"];
export type DealIn = S["DealIn"];
export type Kanban = S["KanbanOut"];
export type KanbanStage = S["KanbanStage"];
export type Stage = S["StageOut"];
export type LostReason = S["LostReasonOut"];
export type DealItem = S["DealItemOut"];
export type Approval = S["_ApprovalFieldsOut"];
export type Contact = S["ContactOut"];
export type ContactIn = S["ContactIn"];
export type TimelineEntry = S["TimelineEntry"];
export type Product = S["ProductOut"];
export type Price = S["_PriceFieldsOut"];
export type PriceList = S["PriceListOut"];
export type StockBatch = S["StockBatchOut"];
export type Reservation = S["_ReservationFieldsOut"];
export type Delivery = S["DeliveryOut"];
export type StoneCalcIn = S["StoneCalcIn"];
export type StoneCalcOut = S["StoneCalcOut"];
export type Quote = S["QuoteOut"];
export type Conversation = S["ConversationOut"];
export type Message = S["MessageOut"];
export type ReplyTemplate = S["ReplyTemplateOut"];
export type Notification = S["NotificationOut"];
export type CustomField = S["CustomFieldOut"];
export type Pipeline = S["PipelineOut"];
export type Unit = S["UnitOut"];
export type Objection = S["ObjectionOut"];
export type RouteStop = S["RouteStopOut"];
export type Debts = S["DebtsOut"];
export type Debt = S["DebtOut"];
export type ContactPatch = S["ContactInPatch"];

/** Tarjima qilinadigan nom: `{"uz": ..., "ru": ..., "en": ...}`. */
export type LocalizedText = Record<string, string | undefined> | null | undefined;

export interface Page<T> {
  items: T[];
  next_cursor?: string | null;
  /** Filtrga mos yozuvlar jami soni — faqat `with_total=true` so'ralganda. */
  total?: number | null;
}

// --- Rejadagi endpointlar (backend hozir quryapti; shartnoma TZ bo'yicha) ---

export type VisitResult = "met" | "not_met" | "offer" | "contract" | "other";

/**
 * Tashrif joylashuvi manbasi: `gps` — telefon koordinatasi; `object` — tanlangan obyektniki
 * (server obyekt yozuvidan oladi, mijoz koordinata yubormaydi); `none` — joylashuvsiz.
 */
export type LocationSource = "gps" | "object" | "none";

export interface VisitIn {
  client_ref: string;
  deal_id?: string | null;
  contact_id?: string | null;
  site_object_id?: string | null;
  /** Eski versiyada navbatga yozilganlarda yo'q — server lat/lng bo'yicha o'zi aniqlaydi. */
  location_source?: LocationSource | null;
  lat?: number | null;
  lng?: number | null;
  accuracy_m?: number | null;
  result: VisitResult;
  notes?: string | null;
  next_step?: string | null;
  next_step_at?: string | null;
  photo_keys: string[];
  visited_at: string;
}

export interface Visit extends VisitIn {
  id: string;
  created_at?: string;
}

export type SiteObjectStatus = "new" | "visited" | "offer" | "contract";

export interface SiteObject {
  id: string;
  name: string;
  lat: number;
  lng: number;
  status: SiteObjectStatus;
  address?: string | null;
}

export interface ScriptStep {
  code: string;
  title: string;
  hint?: string | null;
  done: boolean;
  note?: string | null;
}

export interface DealScript {
  playbook_code: string | null;
  steps: ScriptStep[];
}

export interface KpiValues {
  leads?: string | number | null;
  contracts?: string | number | null;
  quantity?: string | number | null;
  revenue?: string | number | null;
}

export interface KpiMe {
  period: string;
  plan: KpiValues;
  fact: KpiValues;
  progress: KpiValues;
  forecast: KpiValues;
  rank: number | null;
  bonus: { amount: string; currency: string; details: Record<string, unknown> };
}
