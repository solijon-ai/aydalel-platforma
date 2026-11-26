import { useMemo, useState } from "react";
import { useList } from "../api/queries";
import type { Objection } from "../api/types";
import { Screen } from "../components/nav";
import { useToast } from "../components/toast";
import { Chip, Empty, ErrorBox, SearchInput, Section, Spinner } from "../components/ui";
import { pickList, useI18n, type MessageKey } from "../i18n";

type Category = NonNullable<Objection["category"]>;

const CATEGORIES: Category[] = ["time", "money", "fit", "authority", "other"];
const CATEGORY_LABEL: Record<Category, MessageKey> = {
  time: "lost.category.time",
  money: "lost.category.money",
  fit: "lost.category.fit",
  authority: "lost.category.authority",
  other: "lost.category.other",
};

/**
 * To'siqlar kutubxonasi (7.17): mijoz e'tirozi → tayyor javoblar. Faqat o'qish; matnlarni
 * kompaniya veb-panelda sozlaydi. Javobni bosish — nusxa olish (suhbatga qo'yish uchun).
 */
export default function Objections() {
  const { t, pick, lang } = useI18n();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<Category | null>(null);
  const list = useList<Objection>(
    "objections",
    { active: true, limit: 200 },
    { staleTime: 10 * 60_000 },
  );

  const items = useMemo(
    () =>
      (list.data?.items ?? [])
        .filter((o) => o.active !== false)
        .map((o) => ({
          id: o.id,
          category: o.category ?? "other",
          position: o.position ?? 0,
          title: pick(o.title) || o.code || "",
          answers: pickList(o.responses, lang),
        }))
        .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title)),
    [list.data, pick, lang],
  );
  const present = CATEGORIES.filter((c) => items.some((o) => o.category === c));
  const needle = q.trim().toLowerCase();
  const shown = items.filter(
    (o) =>
      (!category || o.category === category) &&
      (!needle ||
        o.title.toLowerCase().includes(needle) ||
        o.answers.some((a) => a.toLowerCase().includes(needle))),
  );

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.show(t("objections.copied"));
    } catch {
      // Clipboard taqiqlangan (eski WebView) — matn ekranda turibdi, qo'lda belgilab olinadi.
    }
  };

  return (
    <Screen title={t("more.objections")} back="/more">
      <SearchInput value={q} onChange={setQ} placeholder={t("objections.search")} />
      {present.length > 1 && (
        <div className="chips scroll-x">
          <Chip active={!category} onClick={() => setCategory(null)}>
            {t("common.all")}
          </Chip>
          {present.map((c) => (
            <Chip
              key={c}
              active={category === c}
              onClick={() => setCategory(category === c ? null : c)}
            >
              {t(CATEGORY_LABEL[c])}
            </Chip>
          ))}
        </div>
      )}
      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox error={list.error} onRetry={() => void list.refetch()} />}
      {list.data && shown.length === 0 && (
        <Empty icon="💬" text={t(items.length ? "objections.empty" : "objections.none")} />
      )}
      {shown.map((o) => (
        <Section
          key={o.id}
          title={
            <span className="objection-title">
              {o.title}
              <span className="muted"> · {t(CATEGORY_LABEL[o.category])}</span>
            </span>
          }
        >
          {o.answers.length === 0 && <div className="row muted">{t("objections.no_answers")}</div>}
          {o.answers.map((answer, index) => (
            <button
              key={index}
              type="button"
              className="row row-button objection-answer"
              aria-label={`${answer}. ${t("objections.copy")}`}
              onClick={() => void copy(answer)}
            >
              {answer}
            </button>
          ))}
        </Section>
      ))}
    </Screen>
  );
}
