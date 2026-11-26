import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { api } from "../api/client";
import { invalidateLists, useItem, useList } from "../api/queries";
import { useOpenDeliveries } from "../api/warehouse";
import type { Deal, Delivery, Product, Reservation, StockBatch } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { batchFree, useUnitLabel } from "../components/catalog";
import { go, Screen } from "../components/nav";
import {
  Badge,
  Button,
  Chip,
  Empty,
  ErrorBox,
  errorText,
  Row,
  SearchInput,
  Section,
  Spinner,
} from "../components/ui";
import { useToast } from "../components/toast";
import { useI18n, type MessageKey } from "../i18n";
import { formatNumber, isPositive } from "../lib/money";
import { formatDate, formatDateTime } from "../lib/time";
import { confirmAction, haptic } from "../telegram/webapp";

type Tab = "deliveries" | "reservations" | "stock";

/** Bugungi sana (qurilma vaqti) — `scheduled_on` (sana, vaqt zonasisiz) bilan solishtirish uchun. */
function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function DealTitle({ id }: { id: string | null | undefined }) {
  const deal = useItem<Deal>("deals", id);
  return <>{deal.data?.title ?? "…"}</>;
}

function Deliveries() {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const list = useOpenDeliveries(true);
  const canManage = can("deliveries.manage");
  const today = todayIso();

  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "loaded" | "delivered" }) =>
      api.patch<Delivery>(`/deliveries/${id}`, { status }),
    onSuccess: (_data, { status }) => {
      haptic.success();
      toast.show(t(status === "loaded" ? "wh.done.load" : "wh.done.deliver"));
    },
    onError: (e) => toast.show(errorText(e, t("error.generic")), "error"),
    onSettled: () => invalidateLists(qc, "deliveries", "reservations", "stock-batches", "deals"),
  });

  const advance = async (d: Delivery) => {
    const next = d.status === "loaded" ? "delivered" : "loaded";
    const ok = await confirmAction(t(next === "loaded" ? "wh.confirm.load" : "wh.confirm.deliver"));
    if (ok) move.mutate({ id: d.id, status: next });
  };

  if (list.isLoading) return <Spinner />;
  if (list.error) return <ErrorBox error={list.error} onRetry={list.refetch} />;
  if (list.items.length === 0) return <Empty icon="🚚" text={t("wh.deliveries.empty")} />;
  return (
    <Section>
      {list.items.map((d) => {
        const late = Boolean(d.scheduled_on && d.scheduled_on < today);
        const facts = [
          d.address,
          d.vehicle_type,
          d.weight_kg ? `${formatNumber(d.weight_kg, lang, 0)} ${t("wh.kg")}` : null,
          d.pallets ? t("wh.pallets", { n: d.pallets }) : null,
          d.driver,
        ].filter(Boolean);
        return (
          <div className="row wh-row" key={d.id}>
            <button
              type="button"
              className="row-main row-main-button"
              onClick={() => d.deal_id && go(`/deals/${d.deal_id}`)}
            >
              <span className="row-title">
                <DealTitle id={d.deal_id} />
              </span>
              <span className="row-sub">
                <span className={late ? "text-danger" : undefined}>
                  {d.scheduled_on ? formatDate(d.scheduled_on, lang) : t("wh.unscheduled")}
                  {late ? ` · ${t("wh.late")}` : ""}
                </span>
                {facts.length > 0 && ` · ${facts.join(" · ")}`}
              </span>
            </button>
            <span className="row-right wh-actions">
              <Badge tone={d.status === "loaded" ? "ok" : "warn"}>
                {t(`wh.status.${d.status === "loaded" ? "loaded" : "planned"}` as MessageKey)}
              </Badge>
              {canManage && (
                <Button
                  small
                  variant={d.status === "loaded" ? "primary" : "secondary"}
                  disabled={move.isPending}
                  onClick={() => void advance(d)}
                >
                  {t(d.status === "loaded" ? "wh.action.deliver" : "wh.action.load")}
                </Button>
              )}
            </span>
          </div>
        );
      })}
    </Section>
  );
}

function useProductNames() {
  const products = useList<Product>("products", { limit: 200 });
  return useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products.data?.items ?? []) map.set(p.id, p);
    return map;
  }, [products.data]);
}

function Reservations({ products }: { products: Map<string, Product> }) {
  const { t, lang, pick } = useI18n();
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const unit = useUnitLabel();
  const list = useList<Reservation>("reservations", { status: "active", limit: 200 });
  const batches = useList<StockBatch>("stock-batches", { limit: 200 });
  const batchById = useMemo(() => {
    const map = new Map<string, StockBatch>();
    for (const b of batches.data?.items ?? []) map.set(b.id, b);
    return map;
  }, [batches.data]);

  const release = useMutation({
    mutationFn: (id: string) => api.post<Reservation>(`/reservations/${id}/release`),
    onSuccess: () => {
      haptic.success();
      toast.show(t("wh.done.release"));
    },
    onError: (e) => toast.show(errorText(e, t("error.generic")), "error"),
    onSettled: () => invalidateLists(qc, "reservations", "stock-batches"),
  });

  if (list.isLoading) return <Spinner />;
  if (list.error) return <ErrorBox error={list.error} onRetry={() => void list.refetch()} />;
  const items = list.data?.items ?? [];
  if (items.length === 0) return <Empty icon="🔓" text={t("wh.reservations.empty")} />;
  return (
    <Section>
      {items.map((r) => {
        const product = r.product_id ? products.get(r.product_id) : undefined;
        const batch = r.batch_id ? batchById.get(r.batch_id) : undefined;
        return (
          <div className="row wh-row" key={r.id}>
            <button
              type="button"
              className="row-main row-main-button"
              onClick={() => r.deal_id && go(`/deals/${r.deal_id}`)}
            >
              <span className="row-title">
                {product ? pick(product.name) : "…"} · {formatNumber(r.quantity, lang)}{" "}
                {unit(batch?.unit_code ?? product?.unit_code)}
              </span>
              <span className="row-sub">
                <DealTitle id={r.deal_id} />
                {batch?.batch_code ? ` · ${batch.batch_code}` : ""}
                {r.expires_at
                  ? ` · ${t("wh.until", { date: formatDateTime(r.expires_at, lang) })}`
                  : ""}
              </span>
            </button>
            {can("stock.reserve") && (
              <span className="row-right">
                <Button
                  small
                  variant="secondary"
                  disabled={release.isPending}
                  onClick={() =>
                    void confirmAction(t("wh.confirm.release")).then(
                      (ok) => ok && release.mutate(r.id),
                    )
                  }
                >
                  {t("wh.action.release")}
                </Button>
              </span>
            )}
          </div>
        );
      })}
    </Section>
  );
}

function Stock({ products }: { products: Map<string, Product> }) {
  const { t, lang, pick } = useI18n();
  const unit = useUnitLabel();
  const [search, setSearch] = useState("");
  const list = useList<StockBatch>("stock-batches", { limit: 200 });
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (list.data?.items ?? [])
      .map((b) => {
        const product = b.product_id ? products.get(b.product_id) : undefined;
        const name = product ? pick(product.name) : "";
        return { b, name, sku: product?.sku ?? "" };
      })
      .filter(
        ({ b, name, sku }) =>
          !needle ||
          [name, sku, b.batch_code ?? "", b.location ?? ""].some((v) =>
            v.toLowerCase().includes(needle),
          ),
      )
      .sort((a, z) => a.name.localeCompare(z.name));
  }, [list.data, products, pick, search]);

  return (
    <>
      <SearchInput value={search} onChange={setSearch} placeholder={t("wh.search")} />
      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox error={list.error} onRetry={() => void list.refetch()} />}
      {list.data && rows.length === 0 && <Empty icon="📦" text={t("wh.stock.empty")} />}
      {rows.length > 0 && (
        <Section>
          {rows.map(({ b, name }) => {
            const free = batchFree(b);
            const u = unit(b.unit_code);
            return (
              <Row
                key={b.id}
                title={name || b.batch_code}
                subtitle={[b.batch_code, b.grade, b.location].filter(Boolean).join(" · ")}
                right={
                  <span className="wh-qty">
                    <b className={isPositive(free) ? undefined : "text-danger"}>
                      {formatNumber(free, lang)} {u}
                    </b>
                    {isPositive(b.reserved) && (
                      <small>
                        {t("wh.reserved")}: {formatNumber(b.reserved, lang)}
                      </small>
                    )}
                  </span>
                }
              />
            );
          })}
        </Section>
      )}
    </>
  );
}

/** Omborchi ish joyi: yuk chiqarish navbati, faol bronlar, partiyalar bo'yicha qoldiq. */
export default function Warehouse() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>("deliveries");
  const products = useProductNames();
  const tabs: { key: Tab; label: MessageKey }[] = [
    { key: "deliveries", label: "wh.tab.deliveries" },
    { key: "reservations", label: "wh.tab.reservations" },
    { key: "stock", label: "wh.tab.stock" },
  ];
  return (
    <Screen title={t("tab.warehouse")}>
      <div className="chips">
        {tabs.map((x) => (
          <Chip key={x.key} active={tab === x.key} onClick={() => setTab(x.key)}>
            {t(x.label)}
          </Chip>
        ))}
      </div>
      {tab === "deliveries" && <Deliveries />}
      {tab === "reservations" && <Reservations products={products} />}
      {tab === "stock" && <Stock products={products} />}
    </Screen>
  );
}
