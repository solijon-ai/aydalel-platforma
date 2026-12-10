"use client";

import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { api, createResource, unwrap } from "@/api/client";
import { isApiError } from "@/api/http";
import { useResourceAll } from "@/api/hooks";
import type { S } from "@/api/types";
import { Money } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { ConfirmDialog, FormDialog } from "@/components/data/Form";
import { useErrorMessage } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { cn } from "@/lib/utils";
import { useContactKinds } from "./contactKinds";
import { collectCustom, customFormFields, useCustomFieldDefs } from "./customFields";
import { nextStepState } from "./dealMethod";

/** Bitimni yutilgan deb belgilashda qarz bo'yicha bloklovchi xatolar → tasdiq so'rash mumkin. */
export const CREDIT_ERRORS = ["credit.overdue", "credit.limit_exceeded", "credit.blocked"];

/** Keyingi qadam: nima va qachon (7.17 — "o'ylab ko'raman" o'rniga aniq sana). */
export const NEXT_STEP_FIELDS: readonly FormField[] = [
  { name: "title", kind: "text", required: true, wide: true, hint: "deals.nextStepTitleHint" },
  { name: "due_at", kind: "datetime", required: true },
  {
    name: "kind",
    kind: "select",
    options: ENUMS.nextStepKind,
    enumGroup: "nextStepKind",
    default: "follow_up",
  },
];

/**
 * Bitim summasi. Pozitsiya qo'shilmagan (summa 0) bitimda "0,00 USD" o'rniga "Summa kiritilmagan" —
 * nol summani haqiqiy summa deb o'qib qolmaslik uchun.
 */
export function DealAmount({
  value,
  currency,
  className,
  emptyClassName,
}: {
  value: string | number | null | undefined;
  currency?: string | null;
  className?: string;
  emptyClassName?: string;
}) {
  const { t } = useI18n();
  if (!Number(value ?? 0)) {
    return (
      <span className={cn("text-sm font-normal italic text-muted-foreground", emptyClassName)}>
        {t("deals.noAmount")}
      </span>
    );
  }
  return <Money value={value} currency={currency} className={className} />;
}

export function useDealFields(options: { withStage?: boolean } = {}): FormField[] {
  const { lang } = useI18n();
  const defs = useCustomFieldDefs("deal");
  const kinds = useContactKinds();
  const withStage = options.withStage ?? true;
  return React.useMemo<FormField[]>(
    () => [
      { name: "title", kind: "text", required: true, wide: true },
      ...(withStage
        ? ([
            { name: "pipeline_id", kind: "ref", ref: { resource: "pipelines" }, createOnly: true },
            {
              name: "stage_id",
              kind: "ref",
              createOnly: true,
              ref: {
                resource: "pipeline-stages",
                paramsFrom: (v) => ({
                  pipeline_id:
                    typeof v.pipeline_id === "string" && v.pipeline_id ? v.pipeline_id : undefined,
                }),
              },
              visible: (v) => Boolean(v.pipeline_id),
            },
          ] satisfies FormField[])
        : []),
      { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
      { name: "company_id", kind: "ref", ref: { resource: "companies" } },
      { name: "owner_id", kind: "member" },
      { name: "source_id", kind: "ref", ref: { resource: "lead-sources" } },
      { name: "currency", kind: "currency" },
      { name: "market", kind: "select", options: ENUMS.market, enumGroup: "market" },
      {
        name: "client_kind",
        kind: "select",
        options: kinds.options,
        optionLabels: kinds.labels,
        enumGroup: "contactKind",
      },
      { name: "expected_close_on", kind: "date" },
      { name: "delivery_cost", kind: "decimal" },
      { name: "cashback_amount", kind: "decimal" },
      ...customFormFields(defs.data, lang),
      { name: "tags", kind: "tags" },
    ],
    [defs.data, lang, withStage, kinds],
  );
}

export function useStages(pipelineId: string | null | undefined) {
  const query = useResourceAll(
    "pipeline-stages",
    { pipeline_id: pipelineId ?? undefined },
    { enabled: Boolean(pipelineId) },
  );
  const stages = React.useMemo(
    () => [...(query.data ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    [query.data],
  );
  return { ...query, stages };
}

const LOST_FIELDS: readonly FormField[] = [
  {
    name: "lost_reason_id",
    kind: "ref",
    ref: { resource: "lost-reasons", params: { active: true } },
    required: true,
  },
  { name: "lost_note", kind: "textarea" },
];

const CREDIT_FIELDS: readonly FormField[] = [{ name: "reason", kind: "textarea", required: true }];

/** Bosqichni o'zgartirish: "yo'qotildi" sababi, qarz bloki → tasdiq so'rovi. */
export function useStageMove(onMoved?: () => void) {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const errorMessage = useErrorMessage();
  const [lost, setLost] = React.useState<{ dealId: string; stageId: string } | null>(null);
  const [credit, setCredit] = React.useState<{ dealId: string; message: string } | null>(null);
  const [moving, setMoving] = React.useState<string | null>(null);
  const [won, setWon] = React.useState<{ dealId: string; stageId: string } | null>(null);
  // Ochiq bosqichga o'tkazishdan oldin keyingi qadam (sana bilan) so'raladi
  const [step, setStep] = React.useState<{ dealId: string; stageId: string } | null>(null);

  const done = React.useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ["deals"] });
    await qc.invalidateQueries({ queryKey: ["kanban"] });
    // Bitim tarixi va mijoz vaqt chizig'i ham yangilansin
    await qc.invalidateQueries({ queryKey: ["audit"] });
    await qc.invalidateQueries({ queryKey: ["contacts", "timeline"] });
    onMoved?.();
  }, [qc, onMoved]);

  const post = React.useCallback(
    (
      dealId: string,
      body: { stage_id: string; lost_reason_id?: string | null; lost_note?: string | null },
    ) =>
      unwrap(
        api.POST("/api/v1/deals/{deal_id}/stage", { params: { path: { deal_id: dealId } }, body }),
      ),
    [],
  );

  const submit = React.useCallback(
    async (dealId: string, stageId: string) => {
      setMoving(dealId);
      try {
        await post(dealId, { stage_id: stageId });
        toast.success(t("deals.moved"));
        await done();
      } catch (err) {
        if (isApiError(err) && CREDIT_ERRORS.includes(err.code)) {
          setCredit({ dealId, message: errorMessage(err) });
        } else if (isApiError(err) && err.code === "deals.next_step_required") {
          setStep({ dealId, stageId });
        } else if (isApiError(err) && err.code === "deals.approval_pending") {
          toast.info(errorMessage(err));
        } else {
          toast.error(errorMessage(err));
        }
      } finally {
        setMoving(null);
      }
    },
    [post, toast, t, done, errorMessage],
  );

  /**
   * `fromStageId` — bitimning hozirgi bosqichi: o'sha bosqichning o'ziga tashlansa so'rov ketmaydi.
   * "Yo'qotildi" — sabab so'raladi; "yutildi" — tasdiq (bitim yopiladi, hisobotlarga tushadi).
   * `deal` berilsa va unda kelajakdagi keyingi qadam bo'lmasa — ochiq bosqichga o'tkazishdan oldin
   * keyingi qadam so'raladi (sotuv metodikasi: har bitimda aniq sanali keyingi qadam).
   */
  const move = React.useCallback(
    async (
      dealId: string,
      stage: { id: string; kind?: string | null },
      fromStageId?: string | null,
      deal?: { next_step?: string | null; next_step_at?: string | null },
    ) => {
      if (fromStageId && fromStageId === stage.id) return;
      if (stage.kind === "lost") setLost({ dealId, stageId: stage.id });
      else if (stage.kind === "won") setWon({ dealId, stageId: stage.id });
      else if (deal && nextStepState(deal) !== "ok") setStep({ dealId, stageId: stage.id });
      else await submit(dealId, stage.id);
    },
    [submit],
  );

  const dialogs = (
    <>
      <ConfirmDialog
        open={Boolean(won)}
        onOpenChange={(v) => !v && setWon(null)}
        title={t("deals.wonConfirmTitle")}
        description={t("deals.wonConfirmText")}
        confirmLabel={t("deals.wonConfirm")}
        onConfirm={async () => {
          const target = won;
          setWon(null);
          if (target) await submit(target.dealId, target.stageId);
        }}
      />
      <FormDialog
        open={Boolean(step)}
        onOpenChange={(v) => !v && setStep(null)}
        title={t("deals.nextStepRequired")}
        fields={NEXT_STEP_FIELDS}
        mode="create"
        submitLabel={t("deals.nextStepAndMove")}
        onSubmit={async (body) => {
          if (!step) return;
          await unwrap(
            api.POST("/api/v1/deals/{deal_id}/next-step", {
              params: { path: { deal_id: step.dealId } },
              body: body as S["NextStepIn"],
            }),
          );
          const target = step;
          setStep(null);
          await qc.invalidateQueries({ queryKey: ["tasks"] });
          await submit(target.dealId, target.stageId);
        }}
      />
      <FormDialog
        open={Boolean(lost)}
        onOpenChange={(v) => !v && setLost(null)}
        title={t("deals.lostTitle")}
        fields={LOST_FIELDS}
        mode="create"
        submitLabel={t("deals.markLost")}
        onSubmit={async (body) => {
          if (!lost) return;
          await post(lost.dealId, {
            stage_id: lost.stageId,
            lost_reason_id: body.lost_reason_id as string,
            lost_note: (body.lost_note as string | undefined) ?? null,
          });
          setLost(null);
          toast.success(t("deals.moved"));
          await done();
        }}
      />
      <FormDialog
        open={Boolean(credit)}
        onOpenChange={(v) => !v && setCredit(null)}
        title={t("deals.creditTitle")}
        fields={CREDIT_FIELDS}
        mode="create"
        submitLabel={t("deals.requestApproval")}
        extraFooter={
          credit ? (
            <p className="mr-auto self-center text-sm text-destructive">{credit.message}</p>
          ) : null
        }
        onSubmit={async (body) => {
          if (!credit) return;
          await unwrap(
            api.POST("/api/v1/deals/{deal_id}/credit-request", {
              params: { path: { deal_id: credit.dealId } },
              body: { reason: (body.reason as string) ?? null },
            }),
          );
          setCredit(null);
          toast.success(t("deals.approvalRequested"));
          await done();
        }}
      />
    </>
  );

  return { move, moving, dialogs };
}

/** Yangi bitim (yaratilgach bitim sahifasiga o'tiladi). */
export function DealCreateDialog({
  open,
  onOpenChange,
  defaults,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaults?: Record<string, unknown>;
  onCreated: (dealId: string) => void;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const fields = useDealFields();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("deals.new")}
      wide
      fields={fields}
      source={defaults}
      mode="create"
      onSubmit={async (body) => {
        const deal = await createResource(
          "deals",
          collectCustom(body, "custom_fields") as S["DealIn"],
        );
        await qc.invalidateQueries({ queryKey: ["deals"] });
        await qc.invalidateQueries({ queryKey: ["kanban"] });
        onOpenChange(false);
        onCreated(deal.id);
      }}
    />
  );
}
