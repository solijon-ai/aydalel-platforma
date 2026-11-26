import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "wouter";
import { api, ApiError } from "../api/client";
import { invalidateLists, keys, useContact, useList, useTenantSettings } from "../api/queries";
import type { Contact, ContactPatch, Conversation, Deal, Debts, TimelineEntry } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { useUnitLabel } from "../components/catalog";
import { Icon, type IconName } from "../components/icons";
import { go, Screen } from "../components/nav";
import { QuickDealSheet } from "../components/QuickDeal";
import { useToast } from "../components/toast";
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  errorText,
  Field,
  Money,
  Row,
  Section,
  Sheet,
  Spinner,
} from "../components/ui";
import { useI18n } from "../i18n";
import { memoryView, type MemoryView } from "../lib/labels";
import { formatMoney, formatNumber, isPositive } from "../lib/money";
import { cleanCountryCode, normalizePhone } from "../lib/phone";
import { formatDateTime, formatDay } from "../lib/time";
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

/** Mijoz xotirasi (7.16): oxirgi buyurtma, odatdagi mahsulot, to'lov odati, obyekt bosqichi. */
function MemorySection({ memory }: { memory: MemoryView }) {
  const { t, tc, lang } = useI18n();
  const unit = useUnitLabel();
  const order = memory.lastOrder;
  return (
    <Section title={t("contacts.memory")}>
      {order && (
        <div className="kv kv-wrap">
          <span className="muted">{t("contacts.memory.last_order")}</span>
          <span className="kv-value">
            {[formatDay(order.date, lang), formatMoney(order.amount, order.currency, lang)]
              .filter(Boolean)
              .join(" · ")}
            {order.items.slice(0, 3).map((it) => (
              <span key={it.description} className="row-sub">
                {it.description}
                {it.quantity ? ` — ${formatNumber(it.quantity, lang)} ${unit(it.unit)}` : ""}
              </span>
            ))}
          </span>
        </div>
      )}
      {memory.usualProducts.length > 0 && (
        <div className="kv kv-wrap">
          <span className="muted">{t("contacts.memory.usual")}</span>
          <span className="kv-value">{memory.usualProducts.join(", ")}</span>
        </div>
      )}
      {memory.paymentHabit && (
        <div className="kv">
          <span className="muted">{t("contacts.memory.payment")}</span>
          <span>{tc("payment_habit", memory.paymentHabit)}</span>
        </div>
      )}
      {memory.objectStage && (
        <div className="kv">
          <span className="muted">{t("contacts.memory.stage")}</span>
          <span>{tc("object_stage", memory.objectStage)}</span>
        </div>
      )}
    </Section>
  );
}

/** Mijoz qarzi (7.11): jami va muddati o'tgan. Faqat `credit.read` ruxsati bilan ko'rinadi. */
function DebtSection({ contactId }: { contactId: string }) {
  const { t } = useI18n();
  const debts = useQuery({
    // Faqat shu mijoz so'raladi — butun qarzdorlar ro'yxati telefonga tortilmaydi
    queryKey: ["debts", contactId],
    queryFn: ({ signal }) => api.get<Debts>("/debts", { contact_id: contactId }, signal),
    staleTime: 60_000,
  });
  const debt = debts.data?.items.find((d) => d.contact_id === contactId);
  const currency = debts.data?.currency;
  const overdue = isPositive(debt?.overdue_base);
  return (
    <Section title={t("contacts.debt")}>
      {debts.isLoading && <Spinner />}
      {debts.error && <ErrorBox error={debts.error} onRetry={() => void debts.refetch()} />}
      {debts.data && !debt && <div className="kv muted">{t("contacts.debt_none")}</div>}
      {debt && (
        <>
          <div className="kv">
            <span className="muted">{t("contacts.debt_outstanding")}</span>
            <span className="bold">
              <Money value={debt.outstanding_base} currency={currency} />
            </span>
          </div>
          {overdue && (
            <div className="kv">
              <span className="muted">
                {t("contacts.debt_overdue")}
                {debt.max_days_overdue > 0 &&
                  ` · ${t("contacts.debt_days", { days: debt.max_days_overdue })}`}
              </span>
              <span className="danger-text bold">
                <Money value={debt.overdue_base} currency={currency} />
              </span>
            </div>
          )}
        </>
      )}
    </Section>
  );
}

/** Asosiy maydonlarni tahrirlash: ism, telefon, shahar, izoh (`crm.manage`). */
function EditContactSheet({ contact, onClose }: { contact: Contact; onClose: () => void }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(contact.full_name ?? "");
  const [phone, setPhone] = useState(contact.phone ?? "");
  const [city, setCity] = useState(contact.city ?? "");
  const [notes, setNotes] = useState(contact.notes ?? "");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const settings = useTenantSettings(can("tenant.read"));
  const countryCode = cleanCountryCode(settings.data?.phone_country_code);
  const phoneChanged = phone.trim() !== (contact.phone ?? "");
  // O'zgartirilmagan telefon qayta tekshirilmaydi (eski yozuvlar boshqa formatda bo'lishi mumkin).
  const checked = phoneChanged
    ? normalizePhone(phone, countryCode)
    : ({ ok: true, value: contact.phone ?? null } as const);
  const phoneError = phoneTouched && !checked.ok ? checked.error : null;

  const patch: ContactPatch = {};
  if (name.trim() !== (contact.full_name ?? "")) patch.full_name = name.trim();
  if (phoneChanged && checked.ok) patch.phone = checked.value;
  if (city.trim() !== (contact.city ?? "")) patch.city = city.trim() || null;
  if (notes.trim() !== (contact.notes ?? "")) patch.notes = notes.trim() || null;
  const dirty = Object.keys(patch).length > 0 || (phoneChanged && !checked.ok);

  const save = useMutation({
    mutationFn: (body: ContactPatch) => api.patch<Contact>(`/contacts/${contact.id}`, body),
    onSuccess: (next) => {
      qc.setQueryData(keys.item("contacts", contact.id), next);
      void invalidateLists(qc, "contacts", "deals", "conversations");
      toast.show(t("contacts.updated"));
      onClose();
    },
    onError: (e) =>
      toast.show(
        e instanceof ApiError && e.code === "crm.duplicate_phone"
          ? e.message || t("contacts.duplicate")
          : errorText(e, t("error.generic")),
        "error",
      ),
  });

  const submit = () => {
    if (!name.trim() || save.isPending) return;
    if (!checked.ok) {
      setPhoneTouched(true);
      haptic.error();
      return;
    }
    if (Object.keys(patch).length === 0) return onClose();
    save.mutate(patch);
  };

  return (
    <Sheet open onClose={onClose} title={t("contacts.edit_title")} dirty={dirty}>
      <Field label={t("contacts.name")}>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t("contacts.phone")}>
        <input
          className="input"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          placeholder={countryCode ? `+${countryCode}` : "+"}
          aria-invalid={phoneError ? true : undefined}
          onChange={(e) => setPhone(e.target.value)}
          onBlur={() => setPhoneTouched(true)}
        />
      </Field>
      {phoneError && (
        <p className="field-error" role="alert">
          {t(`contacts.phone_error.${phoneError}`)}
        </p>
      )}
      <Field label={t("contacts.city")}>
        <input className="input" value={city} onChange={(e) => setCity(e.target.value)} />
      </Field>
      <Field label={t("contacts.notes")}>
        <textarea
          className="input"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
      <Button
        busy={save.isPending}
        disabled={!name.trim() || (phoneChanged && settings.isLoading)}
        onClick={submit}
      >
        {t("common.save")}
      </Button>
    </Sheet>
  );
}

export default function ContactDetail() {
  const { id = "" } = useParams<{ id: string }>();
  const { t, tc, lang } = useI18n();
  const { can, hasModule } = useAuth();
  const toast = useToast();
  const [newDeal, setNewDeal] = useState(false);
  const [editing, setEditing] = useState(false);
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
  const memory = memoryView(c.memory);

  return (
    <Screen
      title={c.full_name ?? ""}
      back="/contacts"
      actions={
        can("crm.manage") && (
          <button
            type="button"
            className="icon-btn"
            aria-label={t("contacts.edit")}
            onClick={() => setEditing(true)}
          >
            <Icon name="edit" size={20} />
          </button>
        )
      }
    >
      <div className="hero">
        <div className="muted">{[c.phone, c.city].filter(Boolean).join(" · ")}</div>
        {c.notes && <div className="contact-notes">{c.notes}</div>}
        <div className="hero-badges">
          {c.kind && <Badge>{tc("contact.kind", c.kind)}</Badge>}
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

      {hasModule("credit") && can("credit.read") && <DebtSection contactId={c.id} />}

      {memory && <MemorySection memory={memory} />}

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
      {editing && <EditContactSheet contact={c} onClose={() => setEditing(false)} />}
    </Screen>
  );
}
