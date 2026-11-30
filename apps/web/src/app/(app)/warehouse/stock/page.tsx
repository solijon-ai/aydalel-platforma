"use client";

import { Boxes, Layers, Lock } from "lucide-react";
import type * as React from "react";
import { useResourceAll } from "@/api/hooks";
import { CrudPage } from "@/components/data/CrudPage";
import { Num } from "@/components/data/display";
import { CodeRefName } from "@/components/data/refs";
import { useI18n } from "@/i18n/I18nProvider";
import { sub, parseDec, sumStrings, toFixed } from "@/lib/decimal";

function available(quantity: unknown, reserved: unknown): string | null {
  const q = parseDec(typeof quantity === "string" ? quantity : null);
  if (!q) return null;
  const r = parseDec(typeof reserved === "string" ? reserved : null) ?? { units: 0n, scale: 0 };
  return toFixed(sub(q, r), Math.max(q.scale, r.scale, 2));
}

/** Bo'sh qoldiq ulushi (chiziq uchun; faqat ko'rsatish). */
function share(part: string | null, whole: unknown): number {
  const w = Number(typeof whole === "string" ? whole : 0);
  return w > 0 ? Math.max(0, Math.min(1, Number(part ?? 0) / w)) : 0;
}

const UNIT_TONES = [
  "--color-brand",
  "--color-tone-teal",
  "--color-tone-amber",
  "--color-tone-violet",
];

/**
 * Yuqoridagi xulosa: birlik bo'yicha (m², dona...) jami, bron va bo'sh qoldiq.
 * Turli birliklar qo'shilmaydi — har biri o'z kartasida.
 */
function StockSummary() {
  const { t } = useI18n();
  const all = useResourceAll("stock-batches");
  const rows = all.data ?? [];
  if (rows.length === 0) return null;
  const units = [...new Set(rows.map((r) => r.unit_code ?? ""))].slice(0, 3);
  return (
    <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-3">
      <SummaryTile tone="--color-tone-sky" icon={<Layers className="size-5" />} delay={0}>
        <span className="block text-xs text-muted-foreground">{t("page.stock.batches")}</span>
        <span className="block font-display text-2xl font-bold tabular-nums">{rows.length}</span>
      </SummaryTile>
      {units.map((u, i) => {
        const list = rows.filter((r) => (r.unit_code ?? "") === u);
        const qty = sumStrings(list.map((r) => r.quantity));
        const reserved = sumStrings(list.map((r) => r.reserved));
        const free = available(qty, reserved);
        const tone = UNIT_TONES[i % UNIT_TONES.length] ?? "--color-brand";
        return (
          <SummaryTile
            key={u || i}
            tone={tone}
            icon={<Boxes className="size-5" />}
            delay={(i + 1) * 60}
          >
            <span className="block text-xs text-muted-foreground">
              {t("page.stock.available")} · <CodeRefName resource="units" code={u || null} />
            </span>
            <span className="block font-display text-2xl font-bold tabular-nums">
              <Num value={free} />
            </span>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full animate-grow-x rounded-full"
                style={{ width: `${share(free, qty) * 100}%`, background: `var(${tone})` }}
              />
            </span>
            <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <Lock className="size-3" aria-hidden />
              {t("page.stock.reservedOf")} <Num value={reserved} /> / <Num value={qty} />
            </span>
          </SummaryTile>
        );
      })}
    </div>
  );
}

function SummaryTile({
  tone,
  icon,
  delay,
  children,
}: {
  tone: string;
  icon: React.ReactNode;
  delay: number;
  children: React.ReactNode;
}) {
  return (
    <div
      className="flex animate-fade-up items-start gap-3 rounded-2xl border bg-card p-4 shadow-card"
      style={{ animationDelay: `${delay}ms` }}
    >
      <span
        aria-hidden
        className="grid size-11 shrink-0 place-items-center rounded-xl text-white"
        style={{
          background: `linear-gradient(140deg, color-mix(in oklch, var(${tone}) 88%, white), var(${tone}))`,
          boxShadow: `0 8px 18px -10px var(${tone})`,
        }}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}

export default function StockPage() {
  return (
    <CrudPage
      resource="stock-batches"
      title="nav.stock"
      description="page.stock.description"
      managePermission="stock.manage"
      search
      wideForm
      filters={[
        { name: "product_id", kind: "ref", ref: { resource: "products" } },
        { name: "location", kind: "text" },
        { name: "grade", kind: "text" },
      ]}
      columns={[
        { key: "batch_code", kind: "mono" },
        { key: "product_id", kind: "ref", ref: "products" },
        {
          key: "grade",
          render: (row) =>
            row.grade ? (
              <span
                className={
                  "inline-grid min-w-7 place-items-center rounded-lg px-2 py-0.5 text-xs font-bold " +
                  (String(row.grade).toUpperCase().startsWith("A")
                    ? "bg-[var(--color-tone-teal)]/15 text-[oklch(0.45_0.1_185)] dark:text-[var(--color-tone-teal)]"
                    : "bg-[var(--color-tone-amber)]/20 text-[oklch(0.47_0.12_60)] dark:text-[var(--color-tone-amber)]")
                }
              >
                {row.grade}
              </span>
            ) : (
              "—"
            ),
        },
        { key: "location" },
        { key: "quantity", kind: "decimal" },
        { key: "reserved", kind: "decimal" },
        {
          key: "available",
          label: "page.stock.available",
          className: "min-w-[9rem]",
          render: (row) => {
            const free = available(row.quantity, row.reserved);
            const part = share(free, row.quantity);
            return (
              <span className="flex flex-col gap-1">
                <span className="font-display font-semibold">
                  <Num value={free} />
                </span>
                <span className="block h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${part * 100}%`,
                      background:
                        part < 0.2
                          ? "var(--color-destructive)"
                          : part < 0.5
                            ? "var(--color-tone-amber)"
                            : "var(--color-tone-teal)",
                    }}
                  />
                </span>
              </span>
            );
          },
        },
        { key: "unit_code", kind: "codeRef", ref: "units" },
        { key: "cost_price", kind: "decimal", margin: true },
        { key: "received_on", kind: "date" },
      ]}
      fields={[
        {
          name: "product_id",
          kind: "ref",
          ref: { resource: "products" },
          required: true,
          createOnly: true,
        },
        { name: "batch_code", kind: "text", required: true },
        { name: "quantity", kind: "decimal", required: true },
        {
          name: "unit_code",
          kind: "ref",
          ref: { resource: "units", valueKey: "code" },
          required: true,
        },
        { name: "grade", kind: "text" },
        { name: "location", kind: "text" },
        { name: "received_on", kind: "date" },
        { name: "note", kind: "textarea" },
      ]}
    >
      <StockSummary />
    </CrudPage>
  );
}
