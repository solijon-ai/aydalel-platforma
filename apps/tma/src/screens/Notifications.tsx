import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { invalidateLists, useInfiniteList } from "../api/queries";
import type { Notification } from "../api/types";
import { go, Screen } from "../components/nav";
import { Button, Empty, ErrorBox, Section, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { formatDateTime } from "../lib/time";

/** Backend havolasini ilova yo'liga moslash ("/approvals/<id>" → "/more/approvals"). */
export function appPath(link: string | null | undefined): string | null {
  if (!link || !link.startsWith("/")) return null;
  const [, section, id] = link.split("/");
  if ((section === "deals" || section === "contacts" || section === "inbox") && id)
    return `/${section}/${id}`;
  if (section === "approvals") return "/more/approvals";
  return null;
}

export default function Notifications() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const list = useInfiniteList<Notification>("notifications", { limit: 30 });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const markRead = useMutation({
    mutationFn: (ids: string[] | null) => api.post("/notifications/read", { ids }),
    onSettled: () => invalidateLists(qc, "notifications"),
  });
  const unread = items.filter((n) => !n.read_at);

  return (
    <Screen
      title={t("more.notifications")}
      back="/more"
      actions={
        unread.length > 0 && (
          <button type="button" className="link-btn" onClick={() => markRead.mutate(null)}>
            {t("notifications.read_all")}
          </button>
        )
      }
    >
      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox error={list.error} onRetry={() => void list.refetch()} />}
      {list.data && items.length === 0 && <Empty icon="🔔" text={t("notifications.empty")} />}
      {items.length > 0 && (
        <Section>
          {items.map((n) => {
            const path = appPath(n.link);
            return (
              <button
                key={n.id}
                type="button"
                className={`row row-button${n.read_at ? "" : " row-unread"}`}
                onClick={() => {
                  if (!n.read_at) markRead.mutate([n.id]);
                  if (path) go(path);
                }}
              >
                {!n.read_at && <span className="dot" />}
                <span className="row-main">
                  <span className="row-title">{n.title}</span>
                  <span className="row-sub">{formatDateTime(n.created_at, lang)}</span>
                </span>
                {path && <span className="chevron">›</span>}
              </button>
            );
          })}
        </Section>
      )}
      {list.hasNextPage && (
        <Button
          variant="plain"
          busy={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          {t("common.load_more")}
        </Button>
      )}
    </Screen>
  );
}
