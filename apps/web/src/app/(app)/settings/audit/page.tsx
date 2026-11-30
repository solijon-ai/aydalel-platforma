"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { DateText } from "@/components/data/display";
import { MemberName } from "@/components/data/refs";
import { AuditChanges } from "@/features/auditChanges";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Card, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, LoadMore, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { uz } from "@/i18n/uz";
import { useI18n } from "@/i18n/I18nProvider";

interface Filters {
  action: string;
  object_type: string;
  object_id: string;
}

const UUID_RE = /^[0-9a-f-]{36}$/i;

type Json = Record<string, unknown> | null | undefined;

/** Xom qiymatlar — tergov uchun kerak bo'lganda, yig'ilgan holda. */
function RawValues({ label, old, now }: { label: string; old: Json; now: Json }) {
  const hasOld = old && Object.keys(old).length > 0;
  const hasNew = now && Object.keys(now).length > 0;
  if (!hasOld && !hasNew) return null;
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-[11px] text-primary">{label}</summary>
      <pre className="mt-1 max-w-md overflow-x-auto whitespace-pre-wrap break-all rounded bg-muted p-2 font-mono text-[11px]">
        {JSON.stringify(hasOld ? { old, new: now } : now, null, 2)}
      </pre>
    </details>
  );
}

/** Ma'lum amallar — tarjima kalitlaridan (`audit.<obyekt>.<amal>`): filtr uchun kod yozish shart emas. */
const ACTIONS = (Object.keys(uz) as string[])
  .filter((key) => /^audit\.[a-z_]+\.[a-z_]+$/.test(key))
  .map((key) => key.slice("audit.".length))
  .sort();
/** Obyekt turlari — `auditObject.<tur>` kalitlaridan: jurnalda va filtrda kod emas, nom ko'rinadi. */
const OBJECT_TYPES = (Object.keys(uz) as string[])
  .filter((key) => key.startsWith("auditObject."))
  .map((key) => key.slice("auditObject.".length));

type Tx = (key: string, params?: Record<string, string | number>, fallback?: string) => string;

function objectLabel(tx: Tx, type: string): string {
  return tx(`auditObject.${type}`, undefined, type);
}

/** Amal nomi: maxsus tarjima bo'lsa — o'sha; bo'lmasa "<obyekt> — yaratildi/o'zgartirildi/o'chirildi". */
function actionLabel(tx: Tx, action: string): string {
  const specific = tx(`audit.${action}`, undefined, "");
  if (specific) return specific;
  const dot = action.lastIndexOf(".");
  if (dot <= 0) return action;
  const object = objectLabel(tx, action.slice(0, dot));
  return tx(`auditVerb.${action.slice(dot + 1)}`, { object }, "") || action;
}

export default function AuditPage() {
  const { t, tx } = useI18n();
  const [draft, setDraft] = React.useState<Filters>({ action: "", object_type: "", object_id: "" });
  const [applied, setApplied] = React.useState<Filters>(draft);
  const badId = applied.object_id !== "" && !UUID_RE.test(applied.object_id);

  const query = useInfiniteQuery({
    queryKey: ["audit", applied],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/api/v1/audit", {
          params: {
            query: {
              limit: 50,
              cursor: pageParam,
              action: applied.action || undefined,
              object_type: applied.object_type || undefined,
              object_id: UUID_RE.test(applied.object_id) ? applied.object_id : undefined,
            },
          },
        }),
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);
  const actionOptions = ACTIONS.map((a) => ({ value: a, label: actionLabel(tx, a) })).sort(byLabel);
  const objectOptions = OBJECT_TYPES.map((o) => ({ value: o, label: objectLabel(tx, o) })).sort(
    byLabel,
  );

  return (
    <div>
      <PageHeader title={t("nav.audit")} description={t("audit.description")} />
      <Card>
        <form
          className="flex flex-wrap items-end gap-3 border-b p-3"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(draft);
          }}
        >
          <label className="flex min-w-52 flex-col gap-1 text-xs text-muted-foreground">
            {t("audit.action")}
            <Select
              value={draft.action}
              onChange={(e) => setDraft((d) => ({ ...d, action: e.target.value }))}
            >
              <option value="">{t("audit.allActions")}</option>
              {actionOptions.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex min-w-44 flex-col gap-1 text-xs text-muted-foreground">
            {t("audit.object_type")}
            <Select
              value={draft.object_type}
              onChange={(e) => setDraft((d) => ({ ...d, object_type: e.target.value }))}
            >
              <option value="">{t("audit.allObjects")}</option>
              {objectOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex min-w-44 flex-col gap-1 text-xs text-muted-foreground">
            {t("audit.object_id")}
            <Input
              value={draft.object_id}
              aria-invalid={badId || undefined}
              onChange={(e) => setDraft((d) => ({ ...d, object_id: e.target.value.trim() }))}
            />
          </label>
          <Button type="submit" variant="outline">
            {t("common.apply")}
          </Button>
          {badId ? (
            <p role="alert" className="w-full text-xs text-destructive">
              {t("audit.badObjectId")}
            </p>
          ) : null}
        </form>
        {query.isPending ? (
          <Spinner />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>{t("field.created_at")}</TH>
                  <TH>{t("audit.actor")}</TH>
                  <TH>{t("audit.action")}</TH>
                  <TH>{t("audit.object_type")}</TH>
                  <TH>{t("audit.changes")}</TH>
                  <TH>IP</TH>
                </tr>
              </THead>
              <TBody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    <TD>
                      <DateText value={r.created_at} time />
                    </TD>
                    <TD>
                      {r.actor_membership_id ? (
                        <MemberName id={r.actor_membership_id} />
                      ) : (
                        t("audit.system")
                      )}
                    </TD>
                    <TD>
                      <span title={r.action}>{actionLabel(tx, r.action)}</span>
                    </TD>
                    <TD>
                      <span className="block">{objectLabel(tx, r.object_type)}</span>
                      {r.object_id ? (
                        <button
                          type="button"
                          className="font-mono text-[11px] text-primary hover:underline"
                          onClick={() => {
                            const next = {
                              ...draft,
                              object_type: r.object_type,
                              object_id: r.object_id ?? "",
                            };
                            setDraft(next);
                            setApplied(next);
                          }}
                        >
                          {r.object_id.slice(0, 8)}
                        </button>
                      ) : null}
                    </TD>
                    <TD className="min-w-[16rem]">
                      <AuditChanges oldValues={r.old_values} newValues={r.new_values} />
                      <RawValues label={t("audit.raw")} old={r.old_values} now={r.new_values} />
                    </TD>
                    <TD className="whitespace-nowrap font-mono text-xs">{r.ip ?? "—"}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <LoadMore
              hasNextPage={query.hasNextPage}
              isFetchingNextPage={query.isFetchingNextPage}
              fetchNextPage={query.fetchNextPage}
            />
          </>
        )}
      </Card>
    </div>
  );
}
