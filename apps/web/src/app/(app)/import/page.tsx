"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, RotateCcw, Upload } from "lucide-react";
import * as React from "react";
import { request } from "@/api/client";
import type { ImportJob } from "@/api/types";
import { EntityPicker } from "@/components/data/refs";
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
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = ".xlsx,.csv,.txt";

type Entity = (typeof ENUMS.importEntity)[number];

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

export default function ImportPage() {
  const { t, te, tf, tx } = useI18n();
  const qc = useQueryClient();
  const [entity, setEntity] = React.useState<Entity>("contacts");
  const [file, setFile] = React.useState<File | null>(null);
  const [job, setJob] = React.useState<ImportJob | null>(null);
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const [updateExisting, setUpdateExisting] = React.useState(false);
  const [priceList, setPriceList] = React.useState<string | null>(null);
  const [defaultUnit, setDefaultUnit] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<ImportJob | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [localError, setLocalError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const step: 1 | 2 | 3 = result ? 3 : job ? 2 : 1;

  function reset() {
    setFile(null);
    setJob(null);
    setResult(null);
    setMapping({});
    setError(null);
  }

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLocalError(null);
    if (!file) return setLocalError(t("import.chooseFile"));
    if (file.size > MAX_BYTES) return setLocalError(t("import.tooLarge", { mb: 5 }));
    const form = new FormData();
    form.set("entity", entity);
    form.set("file", file);
    setBusy(true);
    try {
      const created = await request<ImportJob>("POST", "/imports", { form });
      setJob(created);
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

  async function commit() {
    if (!job) return;
    setError(null);
    const used = Object.values(mapping).filter(Boolean);
    if (new Set(used).size !== used.length) return setLocalError(t("import.duplicateField"));
    setLocalError(null);
    const options: Record<string, string | boolean> = { update_existing: updateExisting };
    if (entity === "prices" && priceList) options.price_list = priceList;
    if (entity === "products" && defaultUnit) options.default_unit = defaultUnit;
    setBusy(true);
    try {
      const done = await request<ImportJob>("POST", `/imports/${job.id}/commit`, {
        body: {
          mapping: Object.fromEntries(Object.entries(mapping).filter(([, v]) => v)),
          options,
        },
      });
      setResult(done);
      await qc.invalidateQueries({ queryKey: [entity === "prices" ? "prices" : entity] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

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
                  {ENUMS.importEntity.map((x) => (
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
              <CardTitle className="flex items-center gap-2">
                <FileSpreadsheet className="size-4" />
                {job.filename} · {t("import.rows", { count: job.total_rows })}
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
              {entity === "prices" ? (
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
              {entity === "products" ? (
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
              {localError ? (
                <p className="text-sm text-destructive" role="alert">
                  {localError}
                </p>
              ) : null}
              <InlineError error={error} />
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void commit()} loading={busy}>
                  {t("import.commit")}
                </Button>
                <Button variant="outline" onClick={reset}>
                  {t("common.cancel")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {step === 3 && result ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: t("import.total"), value: result.total_rows },
              { label: t("import.created"), value: result.created_count },
              { label: t("import.updated"), value: result.updated_count },
              { label: t("import.skipped"), value: result.skipped_count },
            ].map((x) => (
              <Card key={x.label}>
                <CardContent className="p-3">
                  <p className="text-xs text-muted-foreground">{x.label}</p>
                  <p className="text-xl font-semibold tabular-nums">{x.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          {result.errors.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("import.errors", { count: result.errors.length })}</CardTitle>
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
                  {result.errors.slice(0, 500).map((err, i) => {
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
          ) : null}
          <Button variant="outline" onClick={reset} className="self-start">
            <RotateCcw />
            {t("import.again")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
