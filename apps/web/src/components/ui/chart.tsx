"use client";

/**
 * shadcn/ui `chart` komponenti (ui.shadcn.com/charts) — Recharts ustida yupqa qobiq:
 * `config` har bir seriyaga nom va rang beradi, rang `--color-<kalit>` CSS o'zgaruvchisi bo'lib
 * ichkariga tushadi (`fill="var(--color-revenue)"`). Tooltip va legend shu config'dan chiziladi.
 */
import * as React from "react";
import * as Recharts from "recharts";
import { cn } from "@/lib/utils";

export type ChartConfig = Record<
  string,
  { label: React.ReactNode; color: string; icon?: React.ComponentType }
>;

const ChartContext = React.createContext<ChartConfig | null>(null);

function useChart(): ChartConfig {
  const ctx = React.useContext(ChartContext);
  if (!ctx) throw new Error("useChart: <ChartContainer> ichida ishlating");
  return ctx;
}

export function ChartContainer({
  config,
  className,
  children,
  label,
}: {
  config: ChartConfig;
  className?: string;
  children: React.ReactElement;
  /** Ekran o'quvchi uchun qisqa tavsif */
  label?: string;
}) {
  const style = Object.fromEntries(
    Object.entries(config).map(([key, v]) => [`--color-${key}`, v.color]),
  ) as React.CSSProperties;
  return (
    <ChartContext.Provider value={config}>
      <div
        role="img"
        aria-label={label}
        style={style}
        className={cn(
          "aspect-auto w-full text-xs",
          "[&_.recharts-cartesian-axis-tick-value]:fill-muted-foreground",
          "[&_.recharts-cartesian-grid_line]:stroke-border/70",
          "[&_.recharts-curve.recharts-tooltip-cursor]:stroke-border",
          "[&_.recharts-rectangle.recharts-tooltip-cursor]:fill-muted/60",
          "[&_.recharts-surface]:outline-none [&_.recharts-wrapper]:outline-none",
          className,
        )}
      >
        <Recharts.ResponsiveContainer width="100%" height="100%">
          {children}
        </Recharts.ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  );
}

export const ChartTooltip = Recharts.Tooltip;
export const ChartLegend = Recharts.Legend;

interface TooltipPayloadItem {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string;
  color?: string;
}

/** shadcn `ChartTooltipContent`: sarlavha + rang nuqtasi, nom va qiymat qatorlari. */
export function ChartTooltipContent({
  active,
  payload,
  label,
  labelFormatter,
  valueFormatter,
  indicator = "dot",
}: {
  active?: boolean;
  payload?: readonly TooltipPayloadItem[];
  label?: string | number;
  labelFormatter?: (label: string) => React.ReactNode;
  valueFormatter?: (value: number, key: string) => React.ReactNode;
  indicator?: "dot" | "line";
}) {
  const config = useChart();
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-40 rounded-lg border bg-card px-3 py-2 text-xs shadow-xl">
      {label !== undefined ? (
        <p className="mb-1.5 font-medium text-foreground">
          {labelFormatter ? labelFormatter(String(label)) : label}
        </p>
      ) : null}
      <ul className="flex flex-col gap-1">
        {payload.map((item) => {
          const key = String(item.dataKey ?? item.name ?? "");
          const entry = config[key];
          return (
            <li key={key} className="flex items-center gap-2">
              <span
                aria-hidden
                className={cn(
                  "shrink-0 rounded-[2px]",
                  indicator === "dot" ? "size-2.5" : "h-3 w-1",
                )}
                style={{ background: item.color ?? `var(--color-${key})` }}
              />
              <span className="text-muted-foreground">{entry?.label ?? key}</span>
              <span className="ml-auto pl-3 font-medium tabular-nums text-foreground">
                {valueFormatter && typeof item.value === "number"
                  ? valueFormatter(item.value, key)
                  : item.value}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** shadcn `ChartLegendContent`: rangli kvadrat + nom, grafik ostida markazda. */
export function ChartLegendContent({
  payload,
}: {
  payload?: readonly { dataKey?: string | number; value?: string; color?: string }[];
}) {
  const config = useChart();
  if (!payload?.length) return null;
  return (
    <ul className="flex flex-wrap items-center justify-center gap-4 pt-3">
      {payload.map((item) => {
        const key = String(item.dataKey ?? item.value ?? "");
        return (
          <li key={key} className="flex items-center gap-1.5 text-muted-foreground">
            <span
              aria-hidden
              className="size-2.5 rounded-[2px]"
              style={{ background: item.color ?? `var(--color-${key})` }}
            />
            {config[key]?.label ?? key}
          </li>
        );
      })}
    </ul>
  );
}
