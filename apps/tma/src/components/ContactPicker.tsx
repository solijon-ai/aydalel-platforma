import { useState } from "react";
import { useList } from "../api/queries";
import type { Contact } from "../api/types";
import { useI18n } from "../i18n";
import { Row, SearchInput, Spinner, useDebounced } from "./ui";

/** Mijozni qidirib tanlash (telefon yoki ism bo'yicha). */
export function ContactPicker({
  onPick,
  autoFocus,
}: {
  onPick: (contact: Contact) => void;
  autoFocus?: boolean;
}) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim());
  const res = useList<Contact>("contacts", { q: query, limit: 8 }, { enabled: query.length >= 2 });
  return (
    <div className="picker">
      <SearchInput
        value={q}
        onChange={setQ}
        placeholder={t("contacts.search")}
        autoFocus={autoFocus}
      />
      {res.isFetching && <Spinner />}
      <div className="list">
        {(res.data?.items ?? []).map((c) => (
          <Row
            key={c.id}
            title={c.full_name}
            subtitle={c.phone ?? undefined}
            onClick={() => onPick(c)}
          />
        ))}
      </div>
    </div>
  );
}
