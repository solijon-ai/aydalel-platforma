"use client";

import { AlertTriangle, Inbox, Loader2 } from "lucide-react";
import * as React from "react";
import { isApiError } from "@/api/http";
import { useI18n } from "@/i18n/I18nProvider";
import { PopupBlockedError } from "@/lib/documents";
import { cn } from "@/lib/utils";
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
      <Loader2 className="size-4 animate-spin" aria-hidden />
      <span>{label ?? t("common.loading")}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-muted", className)} aria-hidden />;
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <div className={cn("flex flex-col items-center gap-2 py-10 text-center", className)}>
      <Inbox className="size-8 text-muted-foreground" aria-hidden />
      <p className="text-sm font-medium">{title ?? t("common.empty")}</p>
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
    <div
      role="alert"
      className={cn("flex flex-col items-center gap-2 py-10 text-center text-sm", className)}
    >
      <AlertTriangle className="size-8 text-destructive" aria-hidden />
      <p className="font-medium">{forbidden ? t("error.forbidden") : t("error.title")}</p>
      <p className="max-w-md text-muted-foreground">{message}</p>
      {onRetry && !forbidden ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      ) : null}
    </div>
  );
}

export function InlineError({ error }: { error: unknown }) {
  const message = useErrorMessage()(error);
  if (!error) return null;
  return (
    <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  );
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
