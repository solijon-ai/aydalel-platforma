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
  "ad-audiences": {
    out: S["AdAudienceOut"];
    create: S["AdAudienceIn"];
    patch: S["AdAudienceInPatch"];
  };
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
  // --- Sotuv metodikasi, KPI, telefoniya, dala savdosi (6-qadam) ---
  playbooks: { out: S["PlaybookOut"]; create: S["PlaybookIn"]; patch: S["PlaybookInPatch"] };
  objections: { out: S["ObjectionOut"]; create: S["ObjectionIn"]; patch: S["ObjectionInPatch"] };
  offers: { out: S["OfferOut"]; create: S["OfferIn"]; patch: S["OfferInPatch"] };
  appointments: {
    out: S["AppointmentOut"];
    create: S["AppointmentIn"];
    patch: S["AppointmentInPatch"];
  };
  "kpi-plans": { out: S["KpiPlanOut"]; create: S["KpiPlanIn"]; patch: S["KpiPlanInPatch"] };
  compensations: {
    out: S["CompensationOut"];
    create: S["CompensationIn"];
    patch: S["CompensationInPatch"];
  };
  /** Faqat holat o'zgartiriladi (hisoblash — `POST /bonuses/calculate`) */
  bonuses: { out: S["_BonusFieldsOut"]; create: never; patch: S["_BonusFieldsPatch"] };
  calls: { out: S["_CallFieldsOut"] } & RO;
  "call-scores": {
    out: S["CallScoreOut"];
    create: S["CallScoreIn"];
    patch: S["CallScoreInPatch"];
  };
  "site-objects": {
    out: S["SiteObjectOut"];
    create: S["SiteObjectIn"];
    patch: S["SiteObjectInPatch"];
  };
  /** Yaratish — tma'dan (`POST /visits`, oflayn navbat) */
  visits: { out: S["VisitOut"]; create: never; patch: S["VisitInPatch"] };
  // --- Marketing, hamkorlar (7-qadam) ---
  "content-items": {
    out: S["ContentItemOut"];
    create: S["ContentItemIn"];
    patch: S["ContentItemInPatch"];
  };
  "content-scripts": {
    out: S["ContentScriptOut"];
    create: S["ContentScriptIn"];
    patch: S["ContentScriptInPatch"];
  };
  "shooting-days": {
    out: S["ShootingDayOut"];
    create: S["ShootingDayIn"];
    patch: S["ShootingDayInPatch"];
  };
  "keyword-autoreplies": {
    out: S["AutoreplyOut"];
    create: S["AutoreplyIn"];
    patch: S["AutoreplyInPatch"];
  };
  partners: { out: S["PartnerOut"]; create: S["PartnerIn"]; patch: S["PartnerInPatch"] };
  "partner-referrals": {
    out: S["ReferralOut"];
    create: S["ReferralIn"];
    patch: S["ReferralInPatch"];
  };
  "cashback-ledger": { out: S["platform_core__resources___LedgerFieldsOut__1"] } & RO;
  "loyalty-points": { out: S["platform_core__resources___LedgerFieldsOut__2"] } & RO;
  // --- Imkoniyatlar radari va eksport (8-qadam) ---
  tenders: { out: S["TenderOut"]; create: S["TenderIn"]; patch: S["TenderInPatch"] };
  "tender-filters": {
    out: S["TenderFilterOut"];
    create: S["TenderFilterIn"];
    patch: S["TenderFilterInPatch"];
  };
  "tender-sources": {
    out: S["TenderSourceOut"];
    create: S["TenderSourceIn"];
    patch: S["TenderSourceInPatch"];
  };
  "tender-awards": { out: S["AwardFieldsOut"] } & RO;
  opportunities: {
    out: S["OpportunityOut"];
    create: S["OpportunityIn"];
    patch: S["OpportunityInPatch"];
  };
  events: { out: S["EventOut"]; create: S["EventIn"]; patch: S["EventInPatch"] };
  "competitor-prices": {
    out: S["CompetitorPriceOut"];
    create: S["CompetitorPriceIn"];
    patch: S["CompetitorPriceInPatch"];
  };
  "export-shipments": {
    out: S["ShipmentOut"];
    create: S["ShipmentIn"];
    patch: S["ShipmentInPatch"];
  };
  samples: { out: S["SampleOut"]; create: S["SampleIn"]; patch: S["SampleInPatch"] };
  /** Yaratish — `POST /export-shipments/{id}/documents` */
  "export-documents": { out: S["_DocFieldsOut"] } & RO;
  "email-sequences": {
    out: S["EmailSequenceOut"];
    create: S["EmailSequenceIn"];
    patch: S["EmailSequenceInPatch"];
  };
  "house-types": {
    out: S["HouseTypeOut"];
    create: S["HouseTypeIn"];
    patch: S["HouseTypeInPatch"];
  };
  "house-plans": {
    out: S["HousePlanOut"];
    create: S["HousePlanIn"];
    patch: S["HousePlanInPatch"];
  };
  // --- "Mening mebelim" (`furniture` moduli) ---
  "furniture-materials": {
    out: S["FurnitureMaterialOut"];
    create: S["FurnitureMaterialIn"];
    patch: S["FurnitureMaterialInPatch"];
  };
  "furniture-templates": {
    out: S["FurnitureTemplateOut"];
    create: S["FurnitureTemplateIn"];
    patch: S["FurnitureTemplateInPatch"];
  };
  "furniture-nodes": {
    out: S["FurnitureNodeOut"];
    create: S["FurnitureNodeIn"];
    patch: S["FurnitureNodeInPatch"];
  };
  "furniture-product-links": {
    out: S["FurnitureProductLinkOut"];
    create: S["FurnitureProductLinkIn"];
    patch: S["FurnitureProductLinkInPatch"];
  };
  "furniture-collections": {
    out: S["FurnitureCollectionOut"];
    create: S["FurnitureCollectionIn"];
    patch: S["FurnitureCollectionInPatch"];
  };
  "furniture-collection-items": {
    out: S["FurnitureCollectionItemOut"];
    create: S["FurnitureCollectionItemIn"];
    patch: S["FurnitureCollectionItemInPatch"];
  };
  /** Saytdan keladi (yaratish yo'q); menejer faqat holat va izohni o'zgartiradi */
  "furniture-preorders": {
    out: S["FurniturePreorderPatchOut"];
    create: never;
    patch: S["FurniturePreorderPatchPatch"];
  };
}

export type ResourceKey = keyof ResourceTypes;
export type OutOf<K extends ResourceKey> = ResourceTypes[K]["out"];
export type CreateOf<K extends ResourceKey> = ResourceTypes[K]["create"];
export type PatchOf<K extends ResourceKey> = ResourceTypes[K]["patch"];

export interface Page<T> {
  items: T[];
  next_cursor?: string | null;
  /** Filtrga mos yozuvlar jami soni — faqat `with_total=true` so'ralganda */
  total?: number | null;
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
  compare: DirectorCompare;
  debts: {
    aging: Record<string, string>;
    overdue_total: string;
    top: { contact_id: string; name: string; overdue: string; outstanding: string; days: number }[];
  };
  recommendations: Recommendation[];
  open_pipeline: {
    count: number;
    amount: string;
    /** Ochiq bosqichlar tartib bilan (summalar asosiy valyutada) */
    stages?: { stage_id: string; name: Record<string, string>; count: number; amount: string }[];
  };
  /** Joriy oyning kompaniya sotuv rejasi; belgilanmagan bo'lsa — null */
  plan?: { period: string; target: string; fact: string; forecast: string } | null;
  /** So'rovga javob me'yori (daqiqa): `warn` — ogohlantirish, `escalate` — jiddiy */
  speed_norm?: { warn: number; escalate: number } | null;
  /** Bitim yuritadigan faol xodimlar soni */
  sales_team?: number | null;
  /** Davrda kelgan so'rovlar voronkasi (har bosqich oldingisining ichida) */
  funnel?: S["FunnelOut"] | null;
  /** Ochiq tenderlar; `radar.read` ruxsati yoki modul bo'lmasa — null */
  radar?: DirectorRadar | null;
}

/** Muddati o'tmagan ochiq tenderlar (summalar asosiy valyutada). */
export interface DirectorRadar {
  count: number;
  amount: string;
  lots: {
    id: string;
    title: string;
    region: string | null;
    /** E'lon qilinmagan yoki kursi yo'q bo'lsa — null */
    amount: string | null;
    days_left: number;
    score: number;
    participating: boolean;
  }[];
}

/** Oldingi davrning o'zi — o'zgarish foizi yonida ko'rsatiladi. */
export interface DirectorPrevious {
  start: string;
  end: string;
  leads: number;
  won: number;
  revenue: string;
  cash_in: string;
  profit?: string | null;
}

/** Oldingi davrga nisbatan o'zgarish (ulush); oldingi davr nol bo'lsa — null. */
export interface DirectorCompare {
  leads: string | null;
  won: string | null;
  revenue: string | null;
  cash_in: string | null;
  profit?: string | null;
  previous?: DirectorPrevious | null;
}

export interface TrendPoint {
  day: string;
  leads: number;
  won: number;
  revenue: string;
  cash: string;
  /** Chiqim: xarajatlar + reklama + mijozlarga qaytarilgan pul */
  outflow: string;
  profit?: string;
}

// --- 6–9-qadam maxsus ekranlari (sxemadagi turlar) ---
export type Tender = S["TenderOut"];
export type Shipment = S["ShipmentOut"];
export type ExportDocument = S["_DocFieldsOut"];
export type Call = S["_CallFieldsOut"];
export type Funnel = S["FunnelOut"];
export type KpiTeamRow = S["KpiTeamRowOut"];
export type ContentReport = S["ContentReportOut"];
export type LeaderboardRow = S["LeaderboardRowOut"];
export type RetentionMetrics = S["RetentionMetricsOut"];
export type Competitors = S["CompetitorsOut"];
export type ExportPrice = S["ExportPriceOut"];
export type Insight = S["InsightOut"];
export type Billing = S["BillingOut"];
export type Plan = S["PlanOut"];
export type Onboarding = S["OnboardingOut"];
export type FurniturePreorder = S["FurniturePreorderPatchOut"];
export type FurnitureSettings = S["FurnitureSettingsIn-Output"];
export type NasiyaProvider = S["NasiyaProviderOut"];
export type FurnitureNode = S["FurnitureNodeOut"];
export type FurnitureCollection = S["FurnitureCollectionOut"];
export type FurnitureCollectionItem = S["FurnitureCollectionItemOut"];
export type FurnitureProductLink = S["FurnitureProductLinkOut"];
export type CharacteristicGroup = S["CharacteristicGroup"];
export type SetQuote = S["SetQuoteOut"];
