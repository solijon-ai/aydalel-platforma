"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, GraduationCap, MessageSquareWarning, ShieldCheck } from "lucide-react";
import * as React from "react";
import { api, unwrap, updateResource } from "@/api/client";
import { useResourceAll } from "@/api/hooks";
import type { Deal } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/misc";
import { ErrorState, Spinner, useErrorMessage } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { cn, localized } from "@/lib/utils";

/** Keyingi qadam bormi va muddati hali o'tmaganmi. */
export function nextStepState(
  deal: Pick<Deal, "next_step" | "next_step_at">,
  now: number = Date.now(),
): "ok" | "missing" | "overdue" {
  if (!deal.next_step || !deal.next_step_at) return "missing";
  return new Date(deal.next_step_at).getTime() <= now ? "overdue" : "ok";
}

/**
 * Bitim kartasi tepasidagi sariq ogohlantirishlar: mas'ul yo'q, keyingi qadam belgilanmagan yoki
 * muddati o'tgan. Faqat ochiq bitimda (yopilganida ma'nosi yo'q).
 */
export function DealWarnings({
  deal,
  canManage,
  onAssign,
  onNextStep,
}: {
  deal: Deal;
  canManage: boolean;
  onAssign: () => void;
  onNextStep: () => void;
}) {
  const { t } = useI18n();
  if (deal.stage_kind !== "open") return null;
  const step = nextStepState(deal);
  const items: { key: string; title: string; hint: string; label: string; act: () => void }[] = [];
  if (!deal.owner_id) {
    items.push({
      key: "owner",
      title: t("deals.warn.noOwner"),
      hint: t("deals.warn.noOwnerHint"),
      label: t("deals.warn.assign"),
      act: onAssign,
    });
  }
  if (step !== "ok") {
    items.push({
      key: "step",
      title: step === "missing" ? t("deals.warn.noNextStep") : t("deals.warn.nextStepOverdue"),
      hint: t("deals.warn.nextStepHint"),
      label: t("deals.warn.setNextStep"),
      act: onNextStep,
    });
  }
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {items.map((item) => (
        <Alert
          key={item.key}
          variant="warning"
          title={item.title}
          action={
            canManage ? (
              <Button size="sm" variant="outline" onClick={item.act}>
                {item.label}
              </Button>
            ) : null
          }
        >
          {item.hint}
        </Alert>
      ))}
    </div>
  );
}

function ScriptSection({ deal, canManage }: { deal: Deal; canManage: boolean }) {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [busy, setBusy] = React.useState<string | null>(null);
  const script = useQuery({
    queryKey: ["deals", "script", deal.id],
    queryFn: () =>
      unwrap(api.GET("/api/v1/deals/{deal_id}/script", { params: { path: { deal_id: deal.id } } })),
  });
  const playbooks = useResourceAll("playbooks", {}, { enabled: can("sales_method.read") });

  if (script.isPending) return <Spinner className="py-4" />;
  if (script.isError) {
    return <ErrorState error={script.error} onRetry={() => void script.refetch()} />;
  }
  const { steps, playbook_code } = script.data;
  if (steps.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("deals.method.noScript")}</p>;
  }
  const playbook = (playbooks.data ?? []).find((p) => p.code === playbook_code);
  const done = steps.filter((s) => s.done).length;
  // Birinchi bajarilmagan qadam — menejer hozir shu yerda
  const currentCode = steps.find((s) => !s.done)?.code;

  const toggle = async (code: string, value: boolean) => {
    setBusy(code);
    try {
      const updated = await unwrap(
        api.POST("/api/v1/deals/{deal_id}/script", {
          params: { path: { deal_id: deal.id } },
          body: { step_code: code, done: value },
        }),
      );
      qc.setQueryData(["deals", "script", deal.id], updated);
      await qc.invalidateQueries({ queryKey: ["audit", "deal", deal.id] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {playbook
            ? localized(playbook.name, lang, playbook.code ?? "")
            : t("deals.method.script")}
        </p>
        <span className="text-xs tabular-nums text-muted-foreground">
          {t("deals.method.progress", { done, total: steps.length })}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-[var(--color-success)] transition-all"
          style={{ width: `${Math.round((done / steps.length) * 100)}%` }}
        />
      </div>
      <ol className="flex flex-col gap-1.5">
        {steps.map((step) => {
          const current = step.code === currentCode;
          return (
            <li
              key={step.code}
              className={cn(
                "flex items-start gap-3 rounded-lg border px-3 py-2",
                current && "border-[var(--color-brand)]/40 bg-[var(--color-brand)]/5",
                step.done && "bg-success/5",
              )}
            >
              <input
                type="checkbox"
                aria-label={step.title}
                className="mt-0.5 size-4 shrink-0 rounded border-input accent-primary"
                checked={step.done}
                disabled={!canManage || busy === step.code}
                onChange={(e) => void toggle(step.code, e.target.checked)}
              />
              <span className="flex min-w-0 flex-col">
                <span
                  className={cn(
                    "text-sm font-medium",
                    step.done && "text-muted-foreground line-through",
                  )}
                >
                  {step.title}
                </span>
                {step.hint ? (
                  <span className="text-xs text-muted-foreground">{step.hint}</span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ObjectionSection() {
  const { t, lang, te } = useI18n();
  const toast = useToast();
  const objections = useResourceAll("objections", { active: true });
  const [picked, setPicked] = React.useState("");
  const list = [...(objections.data ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const chosen = list.find((o) => o.id === picked);
  const responses = chosen?.responses as Record<string, string[]> | null | undefined;
  const answers = responses
    ? (responses[lang] ?? responses.uz ?? Object.values(responses)[0] ?? [])
    : [];

  if (objections.isPending) return <Spinner className="py-2" />;
  if (list.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("deals.method.noObjections")}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <label className="sr-only" htmlFor="deal-objection">
        {t("deals.method.objectionPick")}
      </label>
      <Select id="deal-objection" value={picked} onChange={(e) => setPicked(e.target.value)}>
        <option value="">{t("deals.method.objectionPick")}</option>
        {list.map((o) => (
          <option key={o.id} value={o.id}>
            {localized(o.title, lang, o.code ?? "")} · {te("lostCategory", o.category)}
          </option>
        ))}
      </Select>
      {chosen ? (
        answers.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("deals.method.noAnswers")}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {answers.map((text, i) => (
              <li
                key={i}
                className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm leading-relaxed"
              >
                <span className="flex-1">{text}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  aria-label={t("deals.method.copy")}
                  title={t("deals.method.copy")}
                  onClick={() =>
                    void navigator.clipboard
                      ?.writeText(text)
                      .then(() => toast.success(t("deals.method.copied")))
                  }
                >
                  <Copy className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}

function OfferSection({ deal, canManage }: { deal: Deal; canManage: boolean }) {
  const { t, lang, te } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const offers = useResourceAll("offers", { active: true });
  const [busy, setBusy] = React.useState(false);
  const selected = new Set(deal.offer_codes ?? []);

  if (offers.isPending) return <Spinner className="py-2" />;
  const list = offers.data ?? [];
  if (list.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("deals.method.noOffers")}</p>;
  }
  const toggle = async (code: string) => {
    const next = new Set(selected);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    setBusy(true);
    try {
      await updateResource("deals", deal.id, { offer_codes: [...next].sort() });
      await qc.invalidateQueries({ queryKey: ["deals"] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">{t("deals.method.offersHint")}</p>
      <ul className="flex flex-col gap-1.5">
        {list.map((offer) => {
          const code = offer.code ?? "";
          const on = selected.has(code);
          const description = localized(offer.description, lang, "");
          return (
            <li key={offer.id}>
              <button
                type="button"
                disabled={!canManage || busy || !code}
                aria-pressed={on}
                onClick={() => void toggle(code)}
                className={cn(
                  "flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-default",
                  on ? "border-success/40 bg-success/5" : "hover:bg-muted/60",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "mt-0.5 grid size-4 shrink-0 place-items-center rounded border",
                    on && "border-success bg-success text-white",
                  )}
                >
                  {on ? <Check className="size-3" /> : null}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {localized(offer.title, lang, offer.code ?? "")}
                    <Badge tone="teal">{te("offerKind", offer.kind)}</Badge>
                  </span>
                  {description ? (
                    <span className="text-xs text-muted-foreground">{description}</span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Sotuv metodikasi bitim kartasining o'zida (CLAUDE.md 7.17): mijoz turiga mos skript qadamlari,
 * e'tirozga tayyor javoblar va takliflar (kafolat, to'plam). Alohida sahifalarga o'tish shart emas.
 */
export function DealMethodCard({ deal, canManage }: { deal: Deal; canManage: boolean }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const canMethod = can("sales_method.read");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <GraduationCap className="size-4 text-primary" aria-hidden />
          {t("deals.method.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <section aria-label={t("deals.method.script")}>
          <ScriptSection deal={deal} canManage={canManage && deal.stage_kind === "open"} />
        </section>
        {canMethod ? (
          <section className="flex flex-col gap-2 border-t pt-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <MessageSquareWarning className="size-4 text-[var(--color-tone-amber)]" aria-hidden />
              {t("deals.method.objections")}
            </h3>
            <ObjectionSection />
          </section>
        ) : null}
        <section className="flex flex-col gap-2 border-t pt-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="size-4 text-success" aria-hidden />
            {t("deals.method.offers")}
          </h3>
          <OfferSection deal={deal} canManage={canManage} />
        </section>
      </CardContent>
    </Card>
  );
}
