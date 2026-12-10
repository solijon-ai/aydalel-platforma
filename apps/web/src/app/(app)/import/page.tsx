"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileSpreadsheet, FlaskConical, Landmark, RotateCcw, Upload } from "lucide-react";
import * as React from "react";
import { request } from "@/api/client";
import type { ImportJob } from "@/api/types";
import { DateText, Money } from "@/components/data/display";
import { EntityPicker } from "@/components/data/refs";
import { DateInput } from "@/components/ui/date-input";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/input";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Field,
  PageHeader,
} from "@/components/ui/misc";
import { InlineError } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { StatCard } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = ".xlsx,.csv,.txt";
const PROFILE_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;

type Entity = (typeof ENUMS.importEntity)[number];
type JobOptions = Record<string, string | boolean | number>;

/** `options` (profil, sinov) generatsiya qilingan turda hali bo'lmasligi mumkin. */
function jobOptions(job: ImportJob | null): JobOptions {
  return ((job as { options?: JobOptions } | null)?.options ?? {}) as JobOptions;
}

type BankCandidate = {
  kind: "invoice" | "deal";
  id: string;
  deal_id: string | null;
  label: string;
  outstanding: string;
  currency: string;
  reasons: string[];
  score: number;
};
type BankMatch = {
  payment_id: string;
  reference: string | null;
  received_at: string;
  amount: string;
  unallocated: string;
  currency: string;
  note: string | null;
  candidates: BankCandidate[];
};

function Steps({ step }: { step: 1 | 2 | 3 }) {
  const { t } = useI18n();
  const items = [t("import.stepUpload"), t("import.stepMapping"), t("import.stepResult")];
  return (
    <ol className="mb-4 flex flex-wrap gap-2 text-sm">
      {items.map((label, i) => (
        <li key={label} aria-current={step === i + 1 ? "step" : undefined}>
          <Badge tone={step === i + 1 ? "primary" : step > i + 1 ? "success" : "default"}>
            {i + 1}. {label}
          </Badge>
        </li>
      ))}
    </ol>
  );
}

function Counts({ job }: { job: ImportJob }) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {[
        { label: t("import.total"), value: job.total_rows },
        { label: t("import.created"), value: job.created_count },
        { label: t("import.updated"), value: job.updated_count },
        { label: t("import.skipped"), value: job.skipped_count },
      ].map((x) => (
        <StatCard key={x.label} label={x.label} value={x.value} />
      ))}
    </div>
  );
}

function Errors({ job }: { job: ImportJob }) {
  const { t, tx } = useI18n();
  if (job.errors.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("import.errors", { count: job.errors.length })}</CardTitle>
      </CardHeader>
      <Table>
        <THead>
          <tr>
            <TH>{t("import.row")}</TH>
            <TH>{t("import.error")}</TH>
            <TH>{t("import.details")}</TH>
          </tr>
        </THead>
        <TBody>
          {job.errors.slice(0, 500).map((err, i) => {
            const e = err as { row?: number; code?: string; details?: unknown };
            return (
              <TR key={i}>
                <TD className="tabular-nums">{e.row ?? "—"}</TD>
                <TD>{e.code ? tx(`importError.${e.code}`, undefined, e.code) : "—"}</TD>
                <TD className="break-all font-mono text-xs text-muted-foreground">
                  {e.details ? JSON.stringify(e.details) : ""}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
    </Card>
  );
}

/** Bank ko'chirmasidan kelgan taqsimlanmagan kirimlar: buxgalter taklifni tasdiqlaydi. */
function BankMatches() {
  const { t, tx } = useI18n();
  const qc = useQueryClient();
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const matches = useQuery({
    queryKey: ["imports", "bank-matches"],
    queryFn: () => request<BankMatch[]>("GET", "/imports/bank/matches"),
  });

  async function confirm(match: BankMatch, c: BankCandidate) {
    setError(null);
    setBusy(`${match.payment_id}:${c.id}`);
    // Decimal satr sifatida: kichigi (float'siz taqqoslash — server baribir tekshiradi).
    const amount =
      Number(c.outstanding) < Number(match.unallocated) ? c.outstanding : match.unallocated;
    try {
      await request("POST", `/payments/${match.payment_id}/allocate`, {
        body: c.kind === "invoice" ? { invoice_id: c.id, amount } : { deal_id: c.id, amount },
      });
      await qc.invalidateQueries({ queryKey: ["imports", "bank-matches"] });
      await qc.invalidateQueries({ queryKey: ["payments"] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Landmark className="size-4" />
          {t("import.bankMatches")}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{t("import.bankMatchesHint")}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <InlineError error={error ?? matches.error} />
        {matches.data && matches.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("import.noMatches")}</p>
        ) : null}
        {(matches.data ?? []).map((m) => (
          <div key={m.payment_id} className="rounded-md border p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Money
                value={m.unallocated}
                currency={m.currency}
                className="font-medium tabular-nums"
              />
              <span className="text-xs text-muted-foreground">
                № {m.reference ?? "—"} · <DateText value={m.received_at} />
              </span>
            </div>
            {m.note ? <p className="mt-1 text-xs text-muted-foreground">{m.note}</p> : null}
            {m.candidates.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">{t("import.noCandidates")}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {m.candidates.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm">
                      {c.label} ·{" "}
                      <Money value={c.outstanding} currency={c.currency} className="tabular-nums" />{" "}
                      {c.reasons.map((r) => (
                        <Badge key={r} tone="success" className="ml-1">
                          {tx(`import.reason.${r}`, undefined, r)}
                        </Badge>
                      ))}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busy === `${m.payment_id}:${c.id}`}
                      onClick={() => void confirm(m, c)}
                    >
                      <Check />
                      {t("import.confirmMatch")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export default function ImportPage() {
  const { t, te, tf } = useI18n();
  const qc = useQueryClient();
  const [chosenEntity, setEntity] = React.useState<Entity>("contacts");
  const [profile, setProfile] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [job, setJob] = React.useState<ImportJob | null>(null);
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const [updateExisting, setUpdateExisting] = React.useState(false);
  const [priceList, setPriceList] = React.useState<string | null>(null);
  const [defaultUnit, setDefaultUnit] = React.useState<string | null>(null);
  const [currency, setCurrency] = React.useState("");
  const [validFrom, setValidFrom] = React.useState("");
  const [defaultBatch, setDefaultBatch] = React.useState("");
  const [accountRef, setAccountRef] = React.useState("");
  const [preview, setPreview] = React.useState<ImportJob | null>(null);
  const [result, setResult] = React.useState<ImportJob | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [localError, setLocalError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Faqat ruxsati yetadigan turlar (server aytadi); javobgacha — umumiy ro'yxat.
  const kinds = useQuery({
    queryKey: ["imports", "kinds"],
    queryFn: () => request<{ entities: string[] }>("GET", "/imports/kinds"),
  });
  const entities = React.useMemo(() => {
    const allowed = kinds.data?.entities;
    return allowed ? ENUMS.importEntity.filter((x) => allowed.includes(x)) : ENUMS.importEntity;
  }, [kinds.data]);
  // Tanlangani ruxsat ro'yxatida bo'lmasa — birinchi ruxsat etilgani.
  const entity: Entity = entities.includes(chosenEntity)
    ? chosenEntity
    : (entities[0] ?? chosenEntity);
  const profiles = useQuery({
    queryKey: ["imports", "profiles", entity],
    queryFn: () =>
      request<{ profile: string }[]>("GET", "/imports/profiles", { query: { entity } }),
    enabled: entities.includes(entity),
  });

  const step: 1 | 2 | 3 = result ? 3 : job ? 2 : 1;
  const usedEntity = (job?.entity ?? entity) as Entity;

  function reset() {
    setFile(null);
    setJob(null);
    setResult(null);
    setPreview(null);
    setMapping({});
    setError(null);
  }

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLocalError(null);
    if (!file) return setLocalError(t("import.chooseFile"));
    if (file.size > MAX_BYTES) return setLocalError(t("import.tooLarge", { mb: 5 }));
    const name = profile.trim();
    if (name && !PROFILE_RE.test(name)) return setLocalError(t("import.profileHint"));
    const form = new FormData();
    form.set("entity", entity);
    form.set("file", file);
    if (name) form.set("profile", name);
    setBusy(true);
    try {
      const created = await request<ImportJob>("POST", "/imports", { form });
      setJob(created);
      // 1C kunlik kabi qoldiq/profil importlarida mavjudini yangilash odatiy holat.
      setUpdateExisting(Boolean(name) || created.entity === "stock");
      const initial: Record<string, string> = {};
      for (const h of created.headers) {
        const suggested = (created.mapping as Record<string, unknown>)[h];
        initial[h] = typeof suggested === "string" ? suggested : "";
      }
      setMapping(initial);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function commit(dryRun: boolean) {
    if (!job) return;
    setError(null);
    const used = Object.values(mapping).filter(Boolean);
    if (new Set(used).size !== used.length) return setLocalError(t("import.duplicateField"));
    setLocalError(null);
    const options: Record<string, string | boolean> = { update_existing: updateExisting };
    if (dryRun) options.dry_run = true;
    const savedProfile = jobOptions(job).profile;
    if (typeof savedProfile === "string") options.profile = savedProfile;
    if (usedEntity === "prices" && priceList) options.price_list = priceList;
    if (usedEntity === "products" && defaultUnit) options.default_unit = defaultUnit;
    if ((usedEntity === "costs" || usedEntity === "bank") && currency.trim())
      options.currency = currency.trim().toUpperCase();
    if (usedEntity === "costs" && validFrom) options.valid_from = validFrom;
    if (usedEntity === "stock" && defaultBatch.trim()) options.default_batch = defaultBatch.trim();
    if (usedEntity === "social" && accountRef.trim()) options.account_ref = accountRef.trim();
    setBusy(true);
    try {
      const done = await request<ImportJob>("POST", `/imports/${job.id}/commit`, {
        body: {
          mapping: Object.fromEntries(Object.entries(mapping).filter(([, v]) => v)),
          options,
        },
      });
      if (dryRun) {
        setPreview(done);
        return;
      }
      setResult(done);
      const keys: Record<string, string> = {
        prices: "prices",
        stock: "stock-batches",
        costs: "product-costs",
        bank: "payments",
        social: "social-stats",
      };
      await qc.invalidateQueries({ queryKey: [keys[usedEntity] ?? usedEntity] });
      await qc.invalidateQueries({ queryKey: ["imports"] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const appliedProfile = jobOptions(job).profile;

  return (
    <div>
      <PageHeader title={t("nav.import")} description={t("import.description")} />
      <Steps step={step} />

      {step === 1 ? (
        <Card className="max-w-xl">
          <CardContent>
            <form className="flex flex-col gap-4" onSubmit={upload}>
              <Field label={t("import.entity")} htmlFor="imp-entity">
                <Select
                  id="imp-entity"
                  value={entity}
                  onChange={(e) => setEntity(e.target.value as Entity)}
                >
                  {entities.map((x) => (
                    <option key={x} value={x}>
                      {te("importEntity", x)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("import.file")} htmlFor="imp-file" hint={t("import.fileHint")}>
                <Input
                  id="imp-file"
                  type="file"
                  accept={ACCEPT}
                  className="h-auto py-1.5"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </Field>
              <Field
                label={t("import.profile")}
                htmlFor="imp-profile"
                hint={t("import.profileHint")}
              >
                <Input
                  id="imp-profile"
                  value={profile}
                  list="imp-profiles"
                  maxLength={40}
                  placeholder="1c_daily"
                  onChange={(e) => setProfile(e.target.value)}
                />
                <datalist id="imp-profiles">
                  {(profiles.data ?? []).map((p) => (
                    <option key={p.profile} value={p.profile} />
                  ))}
                </datalist>
              </Field>
              {localError ? (
                <p className="text-sm text-destructive" role="alert">
                  {localError}
                </p>
              ) : null}
              <InlineError error={error} />
              <Button type="submit" loading={busy} className="self-start">
                <Upload />
                {t("import.upload")}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {step === 2 && job ? (
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                <FileSpreadsheet className="size-4" />
                {job.filename} · {t("import.rows", { count: job.total_rows })}
                {typeof appliedProfile === "string" ? (
                  <Badge tone="primary">{appliedProfile}</Badge>
                ) : null}
              </CardTitle>
            </CardHeader>
            <Table>
              <THead>
                <tr>
                  <TH>{t("import.column")}</TH>
                  <TH>{t("import.field")}</TH>
                  <TH>{t("import.sample")}</TH>
                </tr>
              </THead>
              <TBody>
                {job.headers.map((h) => (
                  <TR key={h}>
                    <TD className="font-medium">{h}</TD>
                    <TD>
                      <label className="sr-only" htmlFor={`map-${h}`}>
                        {h}
                      </label>
                      <Select
                        id={`map-${h}`}
                        value={mapping[h] ?? ""}
                        onChange={(e) => setMapping((m) => ({ ...m, [h]: e.target.value }))}
                        className="min-w-44"
                      >
                        <option value="">{t("import.skip")}</option>
                        {job.fields.map((f) => (
                          <option key={f} value={f}>
                            {tf(f)}
                          </option>
                        ))}
                      </Select>
                    </TD>
                    <TD className="max-w-xs truncate text-xs text-muted-foreground">
                      {job.sample
                        .slice(0, 3)
                        .map((row) => String((row as Record<string, unknown>)[h] ?? ""))
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <Card>
            <CardContent className="flex flex-col gap-3">
              <Checkbox
                checked={updateExisting}
                onChange={(e) => setUpdateExisting(e.target.checked)}
                label={t("import.updateExisting")}
              />
              {usedEntity === "prices" ? (
                <Field
                  label={t("field.price_list_id")}
                  htmlFor="imp-pl"
                  hint={t("import.priceListHint")}
                >
                  <EntityPicker
                    id="imp-pl"
                    resource="price-lists"
                    valueKey="code"
                    value={priceList}
                    onChange={setPriceList}
                  />
                </Field>
              ) : null}
              {usedEntity === "products" ? (
                <Field label={t("import.defaultUnit")} htmlFor="imp-unit">
                  <EntityPicker
                    id="imp-unit"
                    resource="units"
                    valueKey="code"
                    value={defaultUnit}
                    onChange={setDefaultUnit}
                  />
                </Field>
              ) : null}
              {usedEntity === "costs" || usedEntity === "bank" ? (
                <Field label={t("import.currencyDefault")} htmlFor="imp-cur">
                  <Input
                    id="imp-cur"
                    value={currency}
                    maxLength={3}
                    placeholder="USD"
                    onChange={(e) => setCurrency(e.target.value)}
                  />
                </Field>
              ) : null}
              {usedEntity === "costs" ? (
                <Field label={t("import.validFromDefault")} htmlFor="imp-from">
                  <DateInput id="imp-from" value={validFrom} onChange={setValidFrom} />
                </Field>
              ) : null}
              {usedEntity === "stock" ? (
                <Field label={t("import.defaultBatch")} htmlFor="imp-batch">
                  <Input
                    id="imp-batch"
                    value={defaultBatch}
                    maxLength={100}
                    onChange={(e) => setDefaultBatch(e.target.value)}
                  />
                </Field>
              ) : null}
              {usedEntity === "social" ? (
                <Field label={t("import.accountRef")} htmlFor="imp-acc">
                  <Input
                    id="imp-acc"
                    value={accountRef}
                    maxLength={200}
                    onChange={(e) => setAccountRef(e.target.value)}
                  />
                </Field>
              ) : null}
              {localError ? (
                <p className="text-sm text-destructive" role="alert">
                  {localError}
                </p>
              ) : null}
              <InlineError error={error} />
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void commit(false)} loading={busy}>
                  {t("import.commit")}
                </Button>
                <Button variant="outline" onClick={() => void commit(true)} disabled={busy}>
                  <FlaskConical />
                  {t("import.dryRun")}
                </Button>
                <Button variant="outline" onClick={reset}>
                  {t("common.cancel")}
                </Button>
              </div>
            </CardContent>
          </Card>
          {preview ? (
            <div className="flex flex-col gap-3" aria-live="polite">
              <p className="text-sm font-medium">{t("import.dryRunDone")}</p>
              <Counts job={preview} />
              <Errors job={preview} />
            </div>
          ) : null}
        </div>
      ) : null}

      {step === 3 && result ? (
        <div className="flex flex-col gap-4">
          <Counts job={result} />
          <Errors job={result} />
          {result.entity === "bank" ? <BankMatches /> : null}
          <Button variant="outline" onClick={reset} className="self-start">
            <RotateCcw />
            {t("import.again")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
