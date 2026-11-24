import type { components } from "./schema";

/** OpenAPI sxemalari (`pnpm gen:api` bilan generatsiya qilinadi). */
export type S = components["schemas"];

export type Me = S["MeOut"];
export type Tenant = S["TenantOut"];
export type TokenOut = S["TokenOut"];
export type Contact = S["ContactOut"];
export type Company = S["CompanyOut"];
export type Deal = S["DealOut"];
export type DealItem = S["DealItemOut"];
export type Product = S["ProductOut"];
export type PriceList = S["PriceListOut"];
export type Price = S["_PriceFieldsOut"];
export type Stage = S["StageOut"];
export type Pipeline = S["PipelineOut"];
export type LostReason = S["LostReasonOut"];
export type Task = S["TaskOut"];
export type Approval = S["_ApprovalFieldsOut"];
export type Notification = S["NotificationOut"];
export type Conversation = S["ConversationOut"];
export type Message = S["MessageOut"];
export type Member = S["MemberOut"];
export type Role = S["RoleOut"];
export type Payment = S["_PaymentFieldsOut"];
export type Quote = S["QuoteOut"];
export type Reservation = S["_ReservationFieldsOut"];
export type StockBatch = S["StockBatchOut"];
export type TimelineEntry = S["TimelineEntry"];
export type ImportJob = S["ImportJobOut"];
export type CustomField = S["CustomFieldOut"];

type RO = { create: never; patch: never };

/** Umumiy CRUD resurslari: kalit → (chiqish, yaratish, o'zgartirish) turlari. */
export interface ResourceTypes {
  contacts: { out: S["ContactOut"]; create: S["ContactIn"]; patch: S["ContactInPatch"] };
  companies: { out: S["CompanyOut"]; create: S["CompanyIn"]; patch: S["CompanyInPatch"] };
  "contact-identities": {
    out: S["IdentityOut"];
    create: S["IdentityIn"];
    patch: S["IdentityInPatch"];
  };
  "lead-sources": {
    out: S["LeadSourceOut"];
    create: S["LeadSourceIn"];
    patch: S["LeadSourceInPatch"];
  };
  products: { out: S["ProductOut"]; create: S["ProductIn"]; patch: S["ProductInPatch"] };
  "price-lists": { out: S["PriceListOut"]; create: S["PriceListIn"]; patch: S["PriceListInPatch"] };
  prices: { out: S["_PriceFieldsOut"] } & RO;
  "price-history": { out: S["_HistoryFieldsOut"] } & RO;
  "product-costs": {
    out: S["ProductCostOut"];
    create: S["ProductCostIn"];
    patch: S["ProductCostInPatch"];
  };
  deals: { out: S["DealOut"]; create: S["DealIn"]; patch: S["DealInPatch"] };
  pipelines: { out: S["PipelineOut"]; create: S["PipelineIn"]; patch: S["PipelineInPatch"] };
  "pipeline-stages": { out: S["StageOut"]; create: S["StageIn"]; patch: S["StageInPatch"] };
  "lost-reasons": {
    out: S["LostReasonOut"];
    create: S["LostReasonIn"];
    patch: S["LostReasonInPatch"];
  };
  tasks: { out: S["TaskOut"]; create: S["TaskIn"]; patch: S["TaskInPatch"] };
  approvals: { out: S["_ApprovalFieldsOut"] } & RO;
  "custom-fields": {
    out: S["CustomFieldOut"];
    create: S["CustomFieldIn"];
    patch: S["CustomFieldInPatch"];
  };
  units: { out: S["UnitOut"]; create: S["UnitIn"]; patch: S["UnitInPatch"] };
  "automation-rules": {
    out: S["AutomationRuleOut"];
    create: S["AutomationRuleIn"];
    patch: S["AutomationRuleInPatch"];
  };
  integrations: {
    out: S["IntegrationOut"];
    create: S["IntegrationIn"];
    patch: S["IntegrationInPatch"];
  };
  channels: { out: S["ChannelOut"]; create: S["ChannelIn"]; patch: S["ChannelInPatch"] };
  conversations: { out: S["ConversationOut"]; create: never; patch: S["ConversationInPatch"] };
  "reply-templates": {
    out: S["ReplyTemplateOut"];
    create: S["ReplyTemplateIn"];
    patch: S["ReplyTemplateInPatch"];
  };
  "ad-accounts": { out: S["AdAccountOut"]; create: S["AdAccountIn"]; patch: S["AdAccountInPatch"] };
  "ad-campaigns": {
    out: S["AdCampaignOut"];
    create: S["AdCampaignIn"];
    patch: S["AdCampaignInPatch"];
  };
  "ad-spend": { out: S["AdSpendOut"]; create: S["AdSpendIn"]; patch: S["AdSpendInPatch"] };
  "social-stats": {
    out: S["SocialStatsOut"];
    create: S["SocialStatsIn"];
    patch: S["SocialStatsInPatch"];
  };
  "site-content": {
    out: S["SiteContentOut"];
    create: S["SiteContentIn"];
    patch: S["SiteContentInPatch"];
  };
  touchpoints: { out: S["_TouchFieldsOut"] } & RO;
  "fx-rates": { out: S["FxRateOut"]; create: S["FxRateIn"]; patch: S["FxRateInPatch"] };
  "expense-categories": {
    out: S["ExpenseCategoryOut"];
    create: S["ExpenseCategoryIn"];
    patch: S["ExpenseCategoryInPatch"];
  };
  expenses: { out: S["ExpenseOut"]; create: S["ExpenseIn"]; patch: S["ExpenseInPatch"] };
  invoices: { out: S["InvoiceOut"]; create: S["InvoiceIn"]; patch: S["InvoiceInPatch"] };
  /** Yaratish — `POST /payments` (PaymentIn), o'zgartirish yo'q */
  payments: { out: S["_PaymentFieldsOut"]; create: S["PaymentIn"]; patch: never };
  "debt-limits": { out: S["DebtLimitOut"]; create: S["DebtLimitIn"]; patch: S["DebtLimitInPatch"] };
  returns: { out: S["ReturnOut"]; create: S["ReturnIn"]; patch: S["ReturnInPatch"] };
  quotes: { out: S["QuoteOut"]; create: never; patch: S["QuoteInPatch"] };
  contracts: { out: S["ContractOut"]; create: S["ContractIn"]; patch: S["ContractInPatch"] };
  "stock-batches": {
    out: S["StockBatchOut"];
    create: S["StockBatchIn"];
    patch: S["StockBatchInPatch"];
  };
  reservations: { out: S["_ReservationFieldsOut"] } & RO;
  deliveries: { out: S["DeliveryOut"]; create: S["DeliveryIn"]; patch: S["DeliveryInPatch"] };
}

export type ResourceKey = keyof ResourceTypes;
export type OutOf<K extends ResourceKey> = ResourceTypes[K]["out"];
export type CreateOf<K extends ResourceKey> = ResourceTypes[K]["create"];
export type PatchOf<K extends ResourceKey> = ResourceTypes[K]["patch"];

export interface Page<T> {
  items: T[];
  next_cursor?: string | null;
}

export type QueryValue = string | number | boolean | null | undefined;
export type ListParams = Record<string, QueryValue>;

/** Direktor ekrani (`GET /analytics/director`) — sxemada umumiy obyekt, shu yerda aniqlangan. */
export interface Bucket {
  leads: number;
  won: number;
  lost: number;
  conversion: string | null;
  revenue: string;
  avg_deal: string | null;
  spend: string;
  cpl: string | null;
  quantity: string;
  profit?: string;
  margin?: string | null;
  roas?: string | null;
}

export interface SourceRow extends Bucket {
  source_id: string | null;
  name: string;
  channel: string;
  code: string;
}

export interface OwnerRow extends Bucket {
  owner_id: string | null;
  name?: string | null;
}

export interface Recommendation {
  code: string;
  severity: "high" | "medium" | "low";
  params: Record<string, string | number>;
}

export interface DirectorData {
  period: { label: string; start: string; end: string };
  currency: string;
  totals: Bucket;
  cash_in: string;
  refunds: string;
  expenses: string;
  ad_spend: string;
  new_customers: number;
  cac: string | null;
  avg_first_response_seconds: number | null;
  avg_speed_to_lead_minutes: number | null;
  lost_by_category: Record<string, number>;
  by_source: SourceRow[];
  by_owner: OwnerRow[];
  by_market: (Bucket & { market: string })[];
  fx_missing: string[];
  net_profit?: string;
  compare: Record<string, string | null>;
  debts: {
    aging: Record<string, string>;
    overdue_total: string;
    top: { contact_id: string; name: string; overdue: string; outstanding: string; days: number }[];
  };
  recommendations: Recommendation[];
  open_pipeline: { count: number; amount: string };
}

export interface TrendPoint {
  day: string;
  leads: number;
  won: number;
  revenue: string;
  cash: string;
  profit?: string;
}
