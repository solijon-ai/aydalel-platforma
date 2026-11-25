"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { currentAttribution, readConsent, trackLead } from "@/lib/browser";
import { publicApiUrl, publicTenantSlug } from "@/lib/config";
import { format, type Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";
import { buildLeadPayload, submitLead, type LeadError, type LeadKind } from "@/lib/leads";

export type LeadField = "email" | "company" | "country" | "city" | "message" | "quantity";

export interface LeadFormProps {
  lang: Locale;
  labels: Dictionary["form"];
  /** Bitta tur yoki tanlanadigan turlar (masalan: namuna / eksport savoli). */
  kind: LeadKind | { kind: LeadKind; label: string }[];
  fields?: LeadField[];
  productSkus?: string[];
  /** Tizim qo'shadigan matn (kalkulyator natijasi). */
  extraMessage?: string;
  quantity?: string;
  submitLabel?: string;
  /** Muvaffaqiyatdan keyin ko'rsatiladigan havola (masalan, katalog PDF). */
  successLink?: { href: string; label: string };
  tone?: "light" | "dark";
}

type Status =
  | { state: "idle" | "sending" }
  | { state: "done"; reference: string }
  | {
      state: "error";
      error: LeadError;
    };

const ERROR_KEY: Record<LeadError, keyof Dictionary["form"]> = {
  name_required: "nameRequired",
  contact_required: "contactRequired",
  rate_limited: "rateLimited",
  invalid: "invalid",
  network: "error",
};

export function LeadForm({
  lang,
  labels,
  kind,
  fields = [],
  productSkus,
  extraMessage,
  quantity,
  submitLabel,
  successLink,
  tone = "light",
}: LeadFormProps) {
  const id = useId();
  const kinds = Array.isArray(kind) ? kind : null;
  const [selectedKind, setSelectedKind] = useState<LeadKind>(
    Array.isArray(kind) ? (kind[0]?.kind ?? "price_request") : kind,
  );
  const [status, setStatus] = useState<Status>({ state: "idle" });

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => {
      const v = data.get(name);
      return typeof v === "string" ? v : null;
    };
    // Bot tuzog'i to'ldirilgan bo'lsa — odatdagidek "yuborildi" deymiz, API'ga yubormaymiz
    if (value("website")) {
      setStatus({ state: "done", reference: "" });
      return;
    }
    const payload = buildLeadPayload(
      {
        name: value("name"),
        phone: value("phone"),
        email: value("email"),
        company: value("company"),
        country: value("country"),
        city: value("city"),
        message: value("message"),
        quantity: value("quantity") ?? quantity ?? null,
      },
      {
        kind: selectedKind,
        lang,
        attribution: currentAttribution(),
        marketingConsent: readConsent() === "granted",
        productSkus: productSkus ?? [],
        extraMessage: extraMessage ?? null,
      },
    );
    setStatus({ state: "sending" });
    const result = await submitLead(publicApiUrl, publicTenantSlug, payload);
    if (result.ok) {
      trackLead(result.reference, selectedKind);
      setStatus({ state: "done", reference: result.reference });
    } else {
      setStatus({ state: "error", error: result.error });
    }
  }

  const dark = tone === "dark";
  const labelClass = `mb-1 block text-sm font-medium ${dark ? "text-white/80" : "text-stone-dark"}`;

  if (status.state === "done") {
    return (
      <div
        role="status"
        className={`rounded-xl p-5 ${dark ? "bg-white/10 text-white" : "bg-surface text-stone-ink"}`}
      >
        <p className="font-semibold">
          {format(labels.success, { ref: shortReference(status.reference) })}
        </p>
        {successLink ? (
          <a href={successLink.href} target="_blank" rel="noopener" className="btn-primary mt-4">
            {successLink.label}
          </a>
        ) : null}
      </div>
    );
  }

  const input = (name: LeadField | "name" | "phone", type = "text", extra = {}) => (
    <div>
      <label htmlFor={`${id}-${name}`} className={labelClass}>
        {labels[name]}
      </label>
      <input id={`${id}-${name}`} name={name} type={type} className="field" {...extra} />
    </div>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-3">
      {kinds ? (
        <fieldset className="flex flex-wrap gap-2">
          <legend className={`${labelClass} w-full`}>{labels.kind}</legend>
          {kinds.map((option) => (
            <label
              key={option.kind}
              className={`cursor-pointer rounded-lg border px-3 py-2 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-white ${dark ? "border-white/30 text-white" : "border-stone-mid/30"}`}
            >
              <input
                type="radio"
                name="kind"
                value={option.kind}
                checked={selectedKind === option.kind}
                onChange={() => setSelectedKind(option.kind)}
                className="sr-only"
              />
              {option.label}
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {input("name", "text", { autoComplete: "name", required: true, maxLength: 300 })}
        {input("phone", "tel", { autoComplete: "tel", inputMode: "tel", maxLength: 40 })}
        {fields.includes("email")
          ? input("email", "email", { autoComplete: "email", maxLength: 320 })
          : null}
        {fields.includes("company")
          ? input("company", "text", { autoComplete: "organization", maxLength: 300 })
          : null}
        {fields.includes("country")
          ? input("country", "text", {
              autoComplete: "country",
              maxLength: 2,
              pattern: "[A-Za-z]{2}",
            })
          : null}
        {fields.includes("city")
          ? input("city", "text", { autoComplete: "address-level2", maxLength: 300 })
          : null}
        {fields.includes("quantity")
          ? input("quantity", "text", { inputMode: "decimal", maxLength: 40 })
          : null}
      </div>
      {fields.includes("message") ? (
        <div>
          <label htmlFor={`${id}-message`} className={labelClass}>
            {labels.message}
          </label>
          <textarea
            id={`${id}-message`}
            name="message"
            rows={3}
            maxLength={3000}
            className="field"
          />
        </div>
      ) : null}
      {/* Bot tuzog'i (honeypot) — odamlar ko'rmaydi */}
      <div className="hp" aria-hidden="true">
        <label htmlFor={`${id}-website`}>{labels.honeypot}</label>
        <input
          id={`${id}-website`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
        />
      </div>
      {status.state === "error" ? (
        <p role="alert" className="text-sm font-medium text-red-600">
          {labels[ERROR_KEY[status.error]]}
        </p>
      ) : null}
      <button type="submit" className="btn-primary" disabled={status.state === "sending"}>
        {status.state === "sending" ? labels.sending : (submitLabel ?? labels.submit)}
      </button>
      <p className={`text-xs ${dark ? "text-white/60" : "text-stone-mid"}`}>
        {labels.privacy}{" "}
        <Link href={`/${lang}/privacy`} className="underline">
          {labels.privacyLink}
        </Link>
      </p>
    </form>
  );
}

/** Mijozga ko'rsatiladigan qisqa raqam (to'liq kalit Pixel/CAPI event_id sifatida qoladi). */
export function shortReference(reference: string): string {
  return reference ? `#${reference.slice(-6).toUpperCase()}` : "—";
}
