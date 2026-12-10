"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavIcon } from "@/nav/icons";
import { pageMetaFor } from "@/nav/pageMeta";
import { useI18n } from "@/i18n/I18nProvider";
import * as React from "react";
import { cn } from "@/lib/utils";

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-sm font-medium leading-none", className)} {...props} />;
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  error?: string | null;
  hint?: React.ReactNode;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required ? (
          <>
            <span className="text-destructive" aria-hidden>
              {" "}
              *
            </span>
            <span className="sr-only"> ({t("form.required")})</span>
          </>
        ) : null}
      </Label>
      {children}
      {hint && !error ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? (
        <p
          id={htmlFor ? `${htmlFor}-error` : undefined}
          className="text-xs text-destructive"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border bg-card shadow-card", className)} {...props} />;
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5",
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-sm font-semibold tracking-tight", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-4 sm:p-5", className)} {...props} />;
}

const BADGE: Record<string, string> = {
  default: "bg-muted text-foreground",
  primary: "bg-accent text-accent-foreground",
  success: "bg-success/15 text-success",
  warning: "bg-warning/20 text-[oklch(0.45_0.12_75)] dark:text-warning",
  danger: "bg-destructive/15 text-destructive",
  // Holatga bog'liq bo'lmagan turlar (mijoz turi, kanal...) — har biri o'z rangida
  sky: "bg-[var(--color-tone-sky)]/15 text-[oklch(0.45_0.13_238)] dark:text-[var(--color-tone-sky)]",
  violet:
    "bg-[var(--color-tone-violet)]/15 text-[oklch(0.45_0.15_300)] dark:text-[var(--color-tone-violet)]",
  teal: "bg-[var(--color-tone-teal)]/15 text-[oklch(0.45_0.1_185)] dark:text-[var(--color-tone-teal)]",
  amber:
    "bg-[var(--color-tone-amber)]/20 text-[oklch(0.47_0.12_60)] dark:text-[var(--color-tone-amber)]",
  rose: "bg-[var(--color-tone-rose)]/15 text-[oklch(0.5_0.17_12)] dark:text-[var(--color-tone-rose)]",
  indigo: "bg-[var(--color-brand)]/15 text-[oklch(0.45_0.15_272)] dark:text-[var(--color-brand)]",
};

export function Badge({
  tone = "default",
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof BADGE }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        BADGE[tone],
        className,
      )}
      {...props}
    />
  );
}

/** Kartadan ro'yxatga qaytish — hamma sahifada bir xil ko'rinish (sarlavha ustida). */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex w-fit items-center gap-1 rounded text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {label}
    </Link>
  );
}

/**
 * Brauzer yorlig'i: "Bitimlar · Biznes boshqaruv paneli" — joriy tilda (bir nechta yorliq ochilganda
 * farqlanadi). `title` bo'sh bo'lsa faqat mahsulot nomi.
 */
export function useDocumentTitle(title: string | null) {
  const { t } = useI18n();
  const product = t("shell.product");
  React.useEffect(() => {
    const wanted = title ? `${title} · ${product}` : product;
    const apply = () => {
      if (document.title !== wanted) document.title = wanted;
    };
    apply();
    // Next sahifa almashganda umumiy sarlavhani qayta qo'yadi — shu sahifa ochiq ekan o'zimiznikini tutamiz
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [title, product]);
}

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** Ro'yxatga qaytish havolasi (sarlavha ustida) */
  back?: { href: string; label: string };
}) {
  useDocumentTitle(typeof title === "string" ? title : null);
  const meta = pageMetaFor(usePathname() ?? "");
  // Keng ekranda tugmalar doim o'ngda: uzun izoh ularni sarlavha ostiga (chapga) surib yubormaydi
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 animate-fade-up sm:flex-nowrap">
      <div className="min-w-0">
        {back ? (
          <div className="mb-2">
            <BackLink href={back.href} label={back.label} />
          </div>
        ) : null}
        <div className="flex items-center gap-3.5">
          {meta ? (
            <span
              aria-hidden
              className="grid size-11 shrink-0 place-items-center rounded-2xl text-white"
              style={{
                background: `linear-gradient(140deg, color-mix(in oklch, var(${meta.tone}) 88%, white), color-mix(in oklch, var(${meta.tone}) 78%, black))`,
                boxShadow: `0 10px 22px -10px var(${meta.tone}), inset 0 1px 0 rgb(255 255 255 / 0.25)`,
              }}
            >
              <NavIcon name={meta.icon} className="size-5" />
            </span>
          ) : null}
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {description ? (
              <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>
      </div>
      {actions ? (
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  items: { value: T; label: React.ReactNode; count?: number | null }[];
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex flex-wrap gap-1 rounded-xl border bg-muted/60 p-1 shadow-xs",
        className,
      )}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-all duration-200",
              active
                ? "bg-card font-medium text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
            )}
          >
            {item.label}
            {item.count !== undefined && item.count !== null ? (
              <span
                className={cn(
                  "min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums leading-5",
                  active
                    ? "bg-[var(--color-brand)] text-white"
                    : "bg-muted-foreground/15 text-muted-foreground",
                )}
              >
                {item.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function DescList({
  items,
}: {
  items: { label: React.ReactNode; value: React.ReactNode }[];
}) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[minmax(8rem,auto)_1fr]">
      {items.map((item, i) => (
        <React.Fragment key={i}>
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="min-w-0 break-words">{item.value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
