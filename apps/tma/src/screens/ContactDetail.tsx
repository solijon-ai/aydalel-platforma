import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "wouter";
import { api } from "../api/client";
import { keys, useContact, useList } from "../api/queries";
import type { Conversation, Deal, TimelineEntry } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Icon, type IconName } from "../components/icons";
import { go, Screen } from "../components/nav";
import { QuickDealSheet } from "../components/QuickDeal";
import { useToast } from "../components/toast";
import { Badge, Empty, ErrorBox, Money, Row, Section, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { formatDateTime } from "../lib/time";
import { haptic } from "../telegram/webapp";

const TIMELINE_ICON: Record<string, IconName> = {
  deal: "deals",
  message: "chat",
  call: "phone",
  visit: "pin",
  task: "check",
  payment: "tag",
  quote: "doc",
};

function memoryLines(memory: Record<string, unknown> | null | undefined): [string, string][] {
  if (!memory) return [];
  return Object.entries(memory)
    .filter(([, v]) => v !== null && v !== "" && typeof v !== "object")
    .slice(0, 6)
    .map(([k, v]) => [k, String(v)]);
}

export default function ContactDetail() {
  const { id = "" } = useParams<{ id: string }>();
  const { t, lang } = useI18n();
  const { can, hasModule } = useAuth();
  const toast = useToast();
  const [newDeal, setNewDeal] = useState(false);
  const contact = useContact(id);
  const deals = useList<Deal>(
    "deals",
    { contact_id: id, limit: 50 },
    { enabled: can("deals.read") },
  );
  const timeline = useQuery({
    queryKey: keys.sub("contacts", id, "timeline"),
    queryFn: () => api.get<TimelineEntry[]>(`/contacts/${id}/timeline`, { limit: 50 }),
  });
  const inboxOn = hasModule("inbox") && can("inbox.read");
  const convs = useList<Conversation>(
    "conversations",
    { contact_id: id, limit: 1 },
    { enabled: inboxOn },
  );

  if (contact.isLoading) {
    return (
      <Screen title={t("tab.contacts")} back="/contacts">
        <Spinner />
      </Screen>
    );
  }
  const c = contact.data;
  if (!c) {
    return (
      <Screen title={t("tab.contacts")} back="/contacts">
        <ErrorBox error={contact.error} onRetry={() => void contact.refetch()} />
      </Screen>
    );
  }
  const open = (deals.data?.items ?? []).filter((d) => d.stage_kind === "open");
  const closed = (deals.data?.items ?? []).filter((d) => d.stage_kind !== "open");
  const memory = memoryLines(c.memory as Record<string, unknown> | null);

  return (
    <Screen title={c.full_name ?? ""} back="/contacts">
      <div className="hero">
        <div className="muted">{[c.phone, c.city].filter(Boolean).join(" · ")}</div>
        <div className="hero-badges">
          {c.kind && <Badge>{c.kind}</Badge>}
          {c.retention_status === "at_risk" && <Badge tone="warn">{t("contacts.at_risk")}</Badge>}
          {(c.purchase_count ?? 0) > 0 && (
            <Badge tone="ok">{t("contacts.purchases", { count: c.purchase_count ?? 0 })}</Badge>
          )}
        </div>
      </div>
      <div className="action-bar">
        {c.phone && (
          <a className="action" href={`tel:${c.phone}`} onClick={() => haptic.tap()}>
            <Icon name="phone" />
            <span>{t("action.call")}</span>
          </a>
        )}
        {inboxOn && (
          <button
            type="button"
            className="action"
            onClick={() => {
              const conv = convs.data?.items[0];
              if (conv) go(`/inbox/${conv.id}`);
              else toast.show(t("deals.no_conversation"), "info");
            }}
          >
            <Icon name="chat" />
            <span>{t("action.message")}</span>
          </button>
        )}
        {can("deals.manage") && (
          <button type="button" className="action" onClick={() => setNewDeal(true)}>
            <Icon name="plus" />
            <span>{t("deals.new_short")}</span>
          </button>
        )}
        {hasModule("field_sales") && can("visits.manage") && (
          <button
            type="button"
            className="action"
            onClick={() => go("/more/visits/new", { contact_id: c.id })}
          >
            <Icon name="pin" />
            <span>{t("action.visit")}</span>
          </button>
        )}
      </div>

      {memory.length > 0 && (
        <Section title={t("contacts.memory")}>
          {memory.map(([k, v]) => (
            <div className="kv" key={k}>
              <span className="muted">{k}</span>
              <span>{v}</span>
            </div>
          ))}
        </Section>
      )}

      {open.length > 0 && (
        <Section title={t("contacts.open_deals", { count: open.length })}>
          {open.map((d) => (
            <Row
              key={d.id}
              title={d.title}
              subtitle={d.next_step ?? undefined}
              right={<Money value={d.amount} currency={d.currency} short />}
              onClick={() => go(`/deals/${d.id}`)}
              chevron
            />
          ))}
        </Section>
      )}
      {closed.length > 0 && (
        <Section title={t("contacts.closed_deals")}>
          {closed.slice(0, 5).map((d) => (
            <Row
              key={d.id}
              title={d.title}
              right={
                <Badge tone={d.stage_kind === "won" ? "ok" : "danger"}>
                  {d.stage_kind === "won" ? t("deals.won") : t("deals.lost")}
                </Badge>
              }
              onClick={() => go(`/deals/${d.id}`)}
            />
          ))}
        </Section>
      )}

      <Section title={t("contacts.timeline")}>
        {timeline.isLoading && <Spinner />}
        {timeline.error && (
          <ErrorBox error={timeline.error} onRetry={() => void timeline.refetch()} />
        )}
        {timeline.data?.length === 0 && <Empty text={t("contacts.timeline_empty")} />}
        {(timeline.data ?? []).map((e) => (
          <Row
            key={`${e.object_type}-${e.object_id}-${e.at}`}
            left={
              <Icon
                name={TIMELINE_ICON[e.object_type] ?? TIMELINE_ICON[e.kind] ?? "clock"}
                size={18}
              />
            }
            title={e.title}
            subtitle={formatDateTime(e.at, lang)}
            onClick={
              e.object_type === "deal"
                ? () => go(`/deals/${e.object_id}`)
                : e.object_type === "conversation"
                  ? () => go(`/inbox/${e.object_id}`)
                  : undefined
            }
          />
        ))}
      </Section>
      {newDeal && <QuickDealSheet open contact={c} onClose={() => setNewDeal(false)} />}
    </Screen>
  );
}
