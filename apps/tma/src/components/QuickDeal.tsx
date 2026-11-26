import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import { invalidateLists } from "../api/queries";
import type { Contact, Deal, DealIn } from "../api/types";
import { useI18n } from "../i18n";
import { ContactPicker } from "./ContactPicker";
import { go } from "./nav";
import { useToast } from "./toast";
import { Button, Chip, errorText, Sheet } from "./ui";

/** Tez bitim: nom (+ ixtiyoriy mijoz) → "Yaratish". ≤ 3 bosish. */
export function QuickDealSheet({
  open,
  onClose,
  contact: initialContact,
  replace,
}: {
  open: boolean;
  onClose: () => void;
  contact?: Contact | null;
  replace?: boolean;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [title, setTitle] = useState(initialContact?.full_name ?? "");
  const [contact, setContact] = useState<Contact | null>(initialContact ?? null);
  const [picking, setPicking] = useState(false);

  const create = useMutation({
    mutationFn: (body: DealIn) => api.post<Deal>("/deals", body),
    onSuccess: (deal) => {
      void invalidateLists(qc, "deals");
      void qc.invalidateQueries({ queryKey: ["kanban"] });
      toast.show(t("deals.created"));
      onClose();
      setTitle("");
      setContact(null);
      if (replace) window.history.replaceState(null, "", "#/deals");
      go(`/deals/${deal.id}`);
    },
    onError: (e) => toast.show(errorText(e, t("error.generic")), "error"),
  });

  const submit = () => {
    const value = title.trim() || contact?.full_name || "";
    if (!value) return;
    create.mutate({ title: value, contact_id: contact?.id ?? null });
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("deals.new")} dirty={Boolean(title.trim())}>
      <input
        className="input"
        autoFocus
        placeholder={t("deals.title_placeholder")}
        aria-label={t("deals.new")}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
      />
      {contact ? (
        <div className="chips">
          <Chip active onClick={() => setContact(null)}>
            {contact.full_name} ×
          </Chip>
        </div>
      ) : picking ? (
        <ContactPicker
          onPick={(c) => {
            setContact(c);
            if (!title.trim()) setTitle(c.full_name ?? "");
            setPicking(false);
          }}
        />
      ) : (
        <Button variant="plain" onClick={() => setPicking(true)}>
          + {t("deals.attach_contact")}
        </Button>
      )}
      <Button onClick={submit} busy={create.isPending} disabled={!title.trim() && !contact}>
        {t("common.create")}
      </Button>
    </Sheet>
  );
}
