"use client";

import { Inbox, Loader2, type LucideIcon } from "lucide-react";
import * as React from "react";
import { usePathname } from "next/navigation";
import { isApiError } from "@/api/http";
import { useI18n } from "@/i18n/I18nProvider";
import { PopupBlockedError } from "@/lib/documents";
import { cn } from "@/lib/utils";
import { NavIcon } from "@/nav/icons";
import { pageMetaFor } from "@/nav/pageMeta";
import { Alert } from "./alert";
import { Button } from "./button";

export function Spinner({ className, label }: { className?: string; label?: string }) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      className={cn(
        "flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground",
        className,
      )}
    >
      <Loader2 className="size-4 animate-spin text-[var(--color-brand)]" aria-hidden />
      <span>{label ?? t("common.loading")}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  // Yaltiroq skeleton: ustidan yorug'lik o'tadi (oddiy "miltillash"dan jonliroq)
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-md bg-muted before:absolute before:inset-0 before:-translate-x-full before:animate-[shimmer_1.6s_infinite] before:bg-gradient-to-r before:from-transparent before:via-card/70 before:to-transparent",
        className,
      )}
      aria-hidden
    />
  );
}

export function EmptyState({
  title,
  description,
  action,
  className,
  icon,
  tone: toneProp,
  size = "md",
}: {
  /** "sm" — karta ichidagi kichik bo'lim uchun */
  size?: "sm" | "md";
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  icon?: LucideIcon;
  /** CSS rang o'zgaruvchisi, masalan `--color-tone-teal` */
  tone?: string;
}) {
  const { t } = useI18n();
  // Belgi va rang ko'rsatilmasa — joriy bo'limnikidan (sarlavha bilan bir xil)
  const meta = pageMetaFor(usePathname() ?? "");
  const Icon = icon;
  const tone = toneProp ?? meta?.tone ?? "--color-brand";
  return (
    <div
      className={cn(
        "flex animate-fade-up flex-col items-center gap-2 text-center",
        size === "sm" ? "py-6" : "py-12",
        className,
      )}
    >
      <div
        aria-hidden
        className={cn(
          "relative grid place-items-center",
          size === "sm" ? "mb-0 size-16" : "mb-2 size-24",
        )}
      >
        <span
          className="absolute inset-0 rounded-full"
          style={{ background: `color-mix(in oklch, var(${tone}) 9%, transparent)` }}
        />
        <span
          className="absolute inset-3 rounded-full"
          style={{ background: `color-mix(in oklch, var(${tone}) 16%, transparent)` }}
        />
        <span
          className={cn(
            "relative grid animate-float place-items-center rounded-2xl text-white",
            size === "sm" ? "size-9 rounded-xl" : "size-12",
          )}
          style={{
            background: `linear-gradient(140deg, color-mix(in oklch, var(${tone}) 85%, white), color-mix(in oklch, var(${tone}) 80%, black))`,
            boxShadow: `0 12px 24px -10px var(${tone})`,
          }}
        >
          {Icon ? (
            <Icon className="size-6" />
          ) : meta ? (
            <NavIcon name={meta.icon} className="size-6" />
          ) : (
            <Inbox className="size-6" />
          )}
        </span>
      </div>
      <p className={cn("font-semibold", size === "sm" ? "text-sm" : "text-base")}>
        {title ?? t("common.empty")}
      </p>
      {description ? <p className="max-w-md text-sm text-muted-foreground">{description}</p> : null}
      {action}
    </div>
  );
}

/** Xatoni foydalanuvchi tilida ko'rsatadi (API `message` allaqachon tarjima qilingan). */
export function useErrorMessage() {
  const { t } = useI18n();
  return React.useCallback(
    (error: unknown): string => {
      if (isApiError(error)) return error.message || t("error.generic");
      if (error instanceof PopupBlockedError) return t("error.popupBlocked");
      if (error instanceof TypeError) return t("error.network");
      return t("error.generic");
    },
    [t],
  );
}

export function ErrorState({
  error,
  onRetry,
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const message = useErrorMessage()(error);
  const forbidden = isApiError(error) && error.status === 403;
  return (
    <div className={cn("p-4", className)}>
      <Alert
        variant={forbidden ? "warning" : "destructive"}
        title={forbidden ? t("error.forbidden") : t("error.title")}
        action={
          onRetry && !forbidden ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t("common.retry")}
            </Button>
          ) : null
        }
      >
        {message}
      </Alert>
    </div>
  );
}

export function InlineError({ error }: { error: unknown }) {
  const message = useErrorMessage()(error);
  if (!error) return null;
  return <Alert variant="destructive">{message}</Alert>;
}

export function LoadMore({
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
}: {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
}) {
  const { t } = useI18n();
  if (!hasNextPage) return null;
  return (
    <div className="flex justify-center py-3">
      <Button
        variant="outline"
        size="sm"
        loading={isFetchingNextPage}
        onClick={() => fetchNextPage()}
      >
        {t("common.loadMore")}
      </Button>
    </div>
  );
}
