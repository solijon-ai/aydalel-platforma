import { useList } from "../api/queries";
import type { Approval } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { go, Screen } from "../components/nav";
import { Badge, Empty, ErrorBox, Row, Section, Spinner } from "../components/ui";
import { useI18n, type MessageKey } from "../i18n";
import { formatDateTime } from "../lib/time";

const TONE: Record<string, "warn" | "ok" | "danger" | "default"> = {
  pending: "warn",
  approved: "ok",
  rejected: "danger",
};

/** Men so'ragan tasdiqlar (chegirma, qarz, narxdan past) va ularning holati. */
export default function Approvals() {
  const { t, lang } = useI18n();
  const { me } = useAuth();
  const list = useList<Approval>(
    "approvals",
    { requested_by: me.membership_id, limit: 50 },
    { refetchInterval: 60_000 },
  );
  const items = (list.data?.items ?? [])
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const kindLabel = (kind: string | null | undefined) => {
    const key = `approval.kind.${kind ?? "other"}` as MessageKey;
    const label = t(key);
    return label === key ? (kind ?? "") : label;
  };
  return (
    <Screen title={t("more.approvals")} back="/more">
      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox error={list.error} onRetry={() => void list.refetch()} />}
      {list.data && items.length === 0 && <Empty icon="✅" text={t("approvals.empty")} />}
      {items.length > 0 && (
        <Section>
          {items.map((a) => (
            <Row
              key={a.id}
              title={kindLabel(a.kind)}
              subtitle={[formatDateTime(a.created_at, lang), a.reason, a.decision_note]
                .filter(Boolean)
                .join(" · ")}
              right={
                <Badge tone={TONE[a.status ?? ""] ?? "default"}>
                  {t(`approval.status.${a.status ?? "pending"}` as MessageKey)}
                </Badge>
              }
              onClick={
                a.object_type === "deal" && a.object_id
                  ? () => go(`/deals/${a.object_id}`)
                  : undefined
              }
            />
          ))}
        </Section>
      )}
    </Screen>
  );
}
