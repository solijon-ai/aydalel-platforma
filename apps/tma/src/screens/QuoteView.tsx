import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "wouter";
import { api } from "../api/client";
import { keys, useItem } from "../api/queries";
import type { Quote } from "../api/types";
import { Screen } from "../components/nav";
import { useToast } from "../components/toast";
import { Badge, Button, ErrorBox, errorText, Money, Spinner } from "../components/ui";
import { useI18n } from "../i18n";

/** Narx taklifi: HTML hujjat (Bearer bilan olinadi), ulashish yoki yuklab olish. */
export default function QuoteView() {
  const { id = "" } = useParams<{ id: string }>();
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const quote = useItem<Quote>("quotes", id);
  const doc = useQuery({
    queryKey: keys.sub("quotes", id, "document"),
    queryFn: () => api.text(`/quotes/${id}/document`),
    staleTime: Infinity,
  });
  const q = quote.data;
  const fileName = `${q?.number || "quote"}.html`;

  const markSent = useMutation({
    mutationFn: () => api.post<Quote>(`/quotes/${id}/sent`, {}),
    onSuccess: (next) => {
      qc.setQueryData(keys.item("quotes", id), next);
      toast.show(t("quote.marked_sent"));
    },
    onError: (e) => toast.show(errorText(e, t("error.generic")), "error"),
  });

  const share = async () => {
    if (!doc.data) return;
    const file = new File([doc.data], fileName, { type: "text/html" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    try {
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title: q?.number ?? undefined });
        if (q?.status === "draft") markSent.mutate();
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
    }
    download();
  };

  const download = () => {
    if (!doc.data) return;
    const url = URL.createObjectURL(new Blob([doc.data], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <Screen
      title={q?.number ? `${t("quote.title")} ${q.number}` : t("quote.title")}
      back={q?.deal_id ? `/deals/${q.deal_id}` : "/deals"}
    >
      {q && (
        <div className="hero">
          <div className="hero-amount">
            <Money value={q.total} currency={q.currency} />
          </div>
          <Badge tone={q.status === "sent" ? "ok" : "default"}>
            {t(`quote.status.${q.status ?? "draft"}` as "quote.status.draft")}
          </Badge>
        </div>
      )}
      {(doc.isLoading || quote.isLoading) && <Spinner />}
      {doc.error && <ErrorBox error={doc.error} onRetry={() => void doc.refetch()} />}
      {doc.data && (
        <>
          <div className="row-actions">
            <Button onClick={() => void share()}>{t("quote.share")}</Button>
            {q?.status === "draft" && (
              <Button
                variant="secondary"
                busy={markSent.isPending}
                onClick={() => markSent.mutate()}
              >
                {t("quote.mark_sent")}
              </Button>
            )}
          </div>
          {/* sandbox="" — hujjat ichidagi skriptlar ishlamaydi */}
          <iframe className="doc-frame" title={t("quote.title")} sandbox="" srcDoc={doc.data} />
        </>
      )}
    </Screen>
  );
}
