import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, ApiError } from "../api/client";
import { invalidateLists, useInfiniteList } from "../api/queries";
import type { Contact, ContactIn } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Icon } from "../components/icons";
import { go, Screen } from "../components/nav";
import { useToast } from "../components/toast";
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  errorText,
  Field,
  Row,
  SearchInput,
  Section,
  Sheet,
  Spinner,
  useDebounced,
} from "../components/ui";
import { useI18n } from "../i18n";

function CreateContactSheet({
  onClose,
  initialQuery,
}: {
  onClose: () => void;
  initialQuery: string;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const looksLikePhone = /^[+\d\s()-]{5,}$/.test(initialQuery);
  const [name, setName] = useState(looksLikePhone ? "" : initialQuery);
  const [phone, setPhone] = useState(looksLikePhone ? initialQuery : "+998");

  const create = useMutation({
    mutationFn: (body: ContactIn) => api.post<Contact>("/contacts", body),
    onSuccess: (c) => {
      void invalidateLists(qc, "contacts");
      toast.show(t("contacts.created"));
      onClose();
      go(`/contacts/${c.id}`);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === "crm.duplicate_phone") {
        const existing = e.details.existing_id;
        toast.show(e.message || t("contacts.duplicate"), "info");
        onClose();
        if (typeof existing === "string") go(`/contacts/${existing}`);
        return;
      }
      toast.show(errorText(e, t("error.generic")), "error");
    },
  });

  const phoneValue = phone.replace(/[^\d+]/g, "");
  const submit = () => {
    if (!name.trim()) return;
    create.mutate({ full_name: name.trim(), phone: phoneValue.length > 4 ? phoneValue : null });
  };

  return (
    <Sheet open onClose={onClose} title={t("contacts.new")}>
      <Field label={t("contacts.name")}>
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t("contacts.phone")}>
        <input
          className="input"
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
      </Field>
      <Button busy={create.isPending} disabled={!name.trim()} onClick={submit}>
        {t("common.create")}
      </Button>
    </Sheet>
  );
}

export default function Contacts() {
  const { t } = useI18n();
  const { can } = useAuth();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const query = useDebounced(q.trim());
  const list = useInfiniteList<Contact>("contacts", { q: query || undefined, limit: 30 });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Screen
      title={t("tab.contacts")}
      actions={
        can("crm.manage") && (
          <button type="button" className="icon-btn accent" onClick={() => setCreating(true)}>
            <Icon name="plus" />
          </button>
        )
      }
    >
      <SearchInput value={q} onChange={setQ} placeholder={t("contacts.search")} />
      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox error={list.error} onRetry={() => void list.refetch()} />}
      {list.data && items.length === 0 && (
        <>
          <Empty text={t("contacts.empty")} />
          {query && can("crm.manage") && (
            <Button variant="secondary" onClick={() => setCreating(true)}>
              + {t("contacts.create_from_query", { q: query })}
            </Button>
          )}
        </>
      )}
      {items.length > 0 && (
        <Section>
          {items.map((c) => (
            <Row
              key={c.id}
              title={c.full_name}
              subtitle={[c.phone, c.city].filter(Boolean).join(" · ")}
              right={
                c.retention_status === "at_risk" ? (
                  <Badge tone="warn">{t("contacts.at_risk")}</Badge>
                ) : undefined
              }
              onClick={() => go(`/contacts/${c.id}`)}
              chevron
            />
          ))}
        </Section>
      )}
      {list.hasNextPage && (
        <Button
          variant="plain"
          busy={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          {t("common.load_more")}
        </Button>
      )}
      {creating && <CreateContactSheet initialQuery={query} onClose={() => setCreating(false)} />}
    </Screen>
  );
}
