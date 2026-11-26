import { sortConversations, useConversations } from "../api/inbox";
import type { Conversation } from "../api/types";
import { go, Screen } from "../components/nav";
import { Badge, Empty, ErrorBox, Section, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { formatDateTime, waitingParts } from "../lib/time";

export function WaitBadge({ since }: { since: string | null | undefined }) {
  const { t } = useI18n();
  const w = waitingParts(since);
  if (!w) return null;
  const tone =
    w.unit === "m" && w.value < 5 ? "accent" : w.unit === "m" && w.value < 15 ? "warn" : "danger";
  return <Badge tone={tone}>{t(`wait.${w.unit}`, { n: w.value })}</Badge>;
}

function ConversationRow({ c }: { c: Conversation }) {
  const { lang, t } = useI18n();
  // Mijoz nomi ro'yxat javobida keladi (`contact_name`) — har qatorga alohida so'rov yo'q.
  const name = c.contact_name?.trim() || "";
  const unread = c.unread_count ?? 0;
  return (
    <button type="button" className="row row-button" onClick={() => go(`/inbox/${c.id}`)}>
      <span className="avatar" aria-hidden="true">
        {(name || "?").slice(0, 1).toUpperCase()}
      </span>
      <span className="row-main">
        <span className={`row-title${unread ? " bold" : ""}`}>
          {name || t("inbox.unknown_contact")}
        </span>
        <span className="row-sub">
          {formatDateTime(c.last_message_at, lang)}
          {c.handler === "ai" ? ` · ${t("inbox.ai_handling")}` : ""}
        </span>
      </span>
      <span className="row-right stack-right">
        {unread > 0 && <span className="count-badge">{unread}</span>}
        <WaitBadge since={c.awaiting_since} />
      </span>
    </button>
  );
}

export default function Inbox() {
  const { t } = useI18n();
  const convs = useConversations();
  const items = sortConversations(convs.data?.items ?? []);
  return (
    <Screen title={t("tab.inbox")}>
      {convs.isLoading && <Spinner />}
      {convs.error && <ErrorBox error={convs.error} onRetry={() => void convs.refetch()} />}
      {convs.data && items.length === 0 && <Empty icon="💬" text={t("inbox.empty")} />}
      {items.length > 0 && (
        <Section>
          {items.map((c) => (
            <ConversationRow key={c.id} c={c} />
          ))}
        </Section>
      )}
    </Screen>
  );
}
