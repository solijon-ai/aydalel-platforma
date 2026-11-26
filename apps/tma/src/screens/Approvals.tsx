import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import { invalidateLists, keys, useList } from "../api/queries";
import type { Approval, Page } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { go, Screen } from "../components/nav";
import { useToast } from "../components/toast";
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  errorText,
  Row,
  Section,
  Sheet,
  Spinner,
} from "../components/ui";
import { useI18n, type MessageKey } from "../i18n";
import { approvalFacts } from "../lib/labels";
import { formatMoney, formatNumber } from "../lib/money";
import { formatDateTime } from "../lib/time";

const TONE: Record<string, "warn" | "ok" | "danger" | "default"> = {
  pending: "warn",
  approved: "ok",
  rejected: "danger",
};

const PENDING_QUERY = { status: "pending", limit: 50 } as const;

interface Decision {
  approval: Approval;
  approve: boolean;
}

/** So'rovdagi raqamlar bir qatorda: "Chegirma 15% (chegara 10%) · Summa: 1 275 USD". */
function useFactsText(): (a: Approval) => string {
  const { t, lang } = useI18n();
  return (a) => {
    const f = approvalFacts(a.payload);
    const money = (v: string) => formatMoney(v, f.currency, lang);
    const parts: string[] = [];
    if (f.pct && f.maxPct) {
      parts.push(
        t("approvals.fact.discount", {
          pct: formatNumber(f.pct, lang, 1),
          max: formatNumber(f.maxPct, lang, 1),
        }),
      );
    } else if (f.discount) {
      parts.push(t("approvals.fact.discount_amount", { amount: money(f.discount) }));
    }
    if (f.belowPrice) parts.push(t("approvals.fact.below_price", { count: f.belowPrice }));
    if (f.unpaid) parts.push(t("approvals.fact.unpaid", { amount: money(f.unpaid) }));
    if (f.amount) parts.push(t("approvals.fact.amount", { amount: money(f.amount) }));
    return parts.join(" · ");
  };
}

/**
 * Tasdiqlar (7.11). Qaror qila oladigan xodim (`approvals.decide`) uchun — qarorini kutayotgan
 * so'rovlar va "Tasdiqlash / Rad etish"; hamma uchun — o'zi yuborgan so'rovlar holati.
 */
export default function Approvals() {
  const { t, tc, lang } = useI18n();
  const { me, can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const facts = useFactsText();
  const canDecide = can("approvals.decide") && can("approvals.read");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [note, setNote] = useState("");

  const pending = useList<Approval>("approvals", PENDING_QUERY, {
    enabled: canDecide,
    refetchInterval: 60_000,
  });
  const mine = useList<Approval>(
    "approvals",
    { requested_by: me.membership_id, limit: 50 },
    { refetchInterval: 60_000 },
  );
  const byNewest = (a: Approval, b: Approval) => b.created_at.localeCompare(a.created_at);
  const toDecide = (pending.data?.items ?? []).slice().sort(byNewest);
  const myItems = (mine.data?.items ?? []).slice().sort(byNewest);

  const pendingKey = keys.list("approvals", PENDING_QUERY);
  const decide = useMutation({
    mutationFn: (v: { id: string; approve: boolean; note: string; dealId: string | null }) =>
      api.post<Approval>(`/approvals/${v.id}/decide`, { approve: v.approve, note: v.note || null }),
    onMutate: async (v) => {
      // Optimistik: qator darhol ro'yxatdan chiqadi; xato bo'lsa qaytariladi.
      await qc.cancelQueries({ queryKey: pendingKey });
      const previous = qc.getQueryData<Page<Approval>>(pendingKey);
      qc.setQueryData<Page<Approval>>(pendingKey, (old) =>
        old ? { ...old, items: old.items.filter((a) => a.id !== v.id) } : old,
      );
      return { previous };
    },
    onSuccess: (_result, v) =>
      toast.show(t(v.approve ? "approvals.approved" : "approvals.rejected"), "ok"),
    onError: (e, _v, context) => {
      if (context?.previous) qc.setQueryData(pendingKey, context.previous);
      toast.show(errorText(e, t("error.generic")), "error");
    },
    onSettled: (_result, _error, v) => {
      void invalidateLists(qc, "approvals", "deals");
      void qc.invalidateQueries({ queryKey: ["kanban"] });
      if (v.dealId) void qc.invalidateQueries({ queryKey: keys.item("deals", v.dealId) });
    },
  });

  const openDecision = (approval: Approval, approve: boolean) => {
    setNote("");
    setDecision({ approval, approve });
  };
  const confirmDecision = () => {
    if (!decision || decide.isPending) return;
    const { approval, approve } = decision;
    setDecision(null);
    decide.mutate({
      id: approval.id,
      approve,
      note: note.trim(),
      dealId: approval.object_type === "deal" ? (approval.object_id ?? null) : null,
    });
  };

  const dealOf = (a: Approval) =>
    a.object_type === "deal" && a.object_id ? `/deals/${a.object_id}` : null;

  const loading = mine.isLoading || (canDecide && pending.isLoading);

  return (
    <Screen title={t(canDecide ? "more.approvals_decide" : "more.approvals")} back="/more">
      {loading && <Spinner />}

      {canDecide && pending.error && (
        <ErrorBox error={pending.error} onRetry={() => void pending.refetch()} />
      )}
      {canDecide && pending.data && (
        <Section title={t("approvals.to_decide", { count: toDecide.length })}>
          {toDecide.length === 0 && <Empty icon="✅" text={t("approvals.none_to_decide")} />}
          {toDecide.map((a) => {
            const deal = dealOf(a);
            const body = (
              <>
                <span className="row-title">{tc("approval.kind", a.kind ?? "other")}</span>
                {a.reason && <span className="row-sub">{a.reason}</span>}
                {facts(a) && <span className="row-sub approval-facts">{facts(a)}</span>}
                <span className="row-sub">{formatDateTime(a.created_at, lang)}</span>
              </>
            );
            return (
              <div className="row approval-row" key={a.id}>
                {deal ? (
                  <button
                    type="button"
                    className="row-main row-main-button"
                    aria-label={`${tc("approval.kind", a.kind ?? "other")}. ${t("approvals.open_deal")}`}
                    onClick={() => go(deal)}
                  >
                    {body}
                  </button>
                ) : (
                  <span className="row-main">{body}</span>
                )}
                <div className="approval-actions">
                  <Button small onClick={() => openDecision(a, true)}>
                    {t("approvals.approve")}
                  </Button>
                  <Button small variant="secondary" onClick={() => openDecision(a, false)}>
                    {t("approvals.reject")}
                  </Button>
                </div>
              </div>
            );
          })}
        </Section>
      )}

      {mine.error && <ErrorBox error={mine.error} onRetry={() => void mine.refetch()} />}
      {mine.data && (!canDecide || myItems.length > 0) && (
        <Section title={canDecide ? t("approvals.mine") : undefined}>
          {myItems.length === 0 && <Empty icon="✅" text={t("approvals.empty")} />}
          {myItems.map((a) => {
            const deal = dealOf(a);
            return (
              <Row
                key={a.id}
                title={tc("approval.kind", a.kind ?? "other")}
                subtitle={[formatDateTime(a.created_at, lang), a.reason, a.decision_note]
                  .filter(Boolean)
                  .join(" · ")}
                right={
                  <Badge tone={TONE[a.status ?? ""] ?? "default"}>
                    {t(`approval.status.${a.status ?? "pending"}` as MessageKey)}
                  </Badge>
                }
                onClick={deal ? () => go(deal) : undefined}
              />
            );
          })}
        </Section>
      )}

      {decision && (
        <Sheet
          open
          onClose={() => setDecision(null)}
          title={t(decision.approve ? "approvals.approve_title" : "approvals.reject_title")}
          dirty={Boolean(note.trim())}
        >
          <div>
            <div className="bold">{tc("approval.kind", decision.approval.kind ?? "other")}</div>
            {decision.approval.reason && <div className="muted">{decision.approval.reason}</div>}
            {facts(decision.approval) && <div className="muted">{facts(decision.approval)}</div>}
          </div>
          <textarea
            className="input"
            rows={2}
            aria-label={t("approvals.note")}
            placeholder={t("approvals.note")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="row-actions">
            <Button variant="secondary" onClick={() => setDecision(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant={decision.approve ? "primary" : "danger"} onClick={confirmDecision}>
              {t(decision.approve ? "approvals.approve" : "approvals.reject")}
            </Button>
          </div>
        </Sheet>
      )}
    </Screen>
  );
}
