"use client";

import * as Popover from "@radix-ui/react-popover";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { Notification } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { ErrorState, Spinner } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const UNREAD_KEY = ["notifications", "unread"] as const;

export function NotificationsBell() {
  const { t, lang } = useI18n();
  const { me } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);

  const unread = useQuery({
    queryKey: UNREAD_KEY,
    queryFn: () => unwrap(api.GET("/api/v1/notifications/unread-count")),
    refetchInterval: 60_000,
    // Yashirin yorliqda so'ramaydi
    refetchIntervalInBackground: false,
  });

  const recent = useQuery({
    queryKey: ["notifications", "recent"],
    queryFn: () => unwrap(api.GET("/api/v1/notifications", { params: { query: { limit: 20 } } })),
    enabled: open,
  });

  const markRead = useMutation({
    mutationFn: (ids: string[] | null) =>
      unwrap(api.POST("/api/v1/notifications/read", { body: { ids } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const count = unread.data?.count ?? 0;
  const label = count > 99 ? "99+" : String(count);

  function openItem(item: Notification) {
    if (!item.read_at) markRead.mutate([item.id]);
    if (item.link && item.link.startsWith("/") && !item.link.startsWith("//")) {
      setOpen(false);
      router.push(item.link);
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={
            count ? t("notifications.titleCount", { count: label }) : t("notifications.title")
          }
          className="relative size-9 rounded-full border border-input bg-card shadow-xs hover:border-primary/40"
        >
          <Bell className={cn(count > 0 && "origin-top animate-[bell_2.4s_ease-in-out_1]")} />
          {count > 0 ? (
            <span className="absolute -right-1 -top-1 grid min-w-[18px] place-items-center rounded-full bg-gradient-to-br from-[oklch(0.66_0.22_15)] to-[oklch(0.58_0.23_350)] px-1 text-[10px] font-bold leading-[18px] text-white shadow-md ring-2 ring-card">
              {label}
            </span>
          ) : null}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 w-[min(24rem,calc(100vw-1rem))] animate-fade-up overflow-hidden rounded-2xl border bg-card shadow-xl"
        >
          <div className="flex items-center justify-between border-b px-3 py-2">
            <p className="text-sm font-semibold">{t("notifications.title")}</p>
            <Button
              variant="link"
              size="sm"
              disabled={count === 0}
              loading={markRead.isPending}
              onClick={() => markRead.mutate(null)}
            >
              {t("notifications.markAll")}
            </Button>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {recent.isPending ? (
              <Spinner />
            ) : recent.isError ? (
              <ErrorState error={recent.error} onRetry={() => void recent.refetch()} />
            ) : recent.data.items.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                {t("notifications.empty")}
              </p>
            ) : (
              <ul>
                {recent.data.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openItem(item)}
                      className={cn(
                        "flex w-full flex-col gap-0.5 border-b px-3 py-2 text-left text-sm hover:bg-muted",
                        !item.read_at && "bg-accent/40",
                      )}
                    >
                      <span className={cn("whitespace-pre-line", !item.read_at && "font-medium")}>
                        {item.title}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(item.created_at, lang, me?.tenant.timezone)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
