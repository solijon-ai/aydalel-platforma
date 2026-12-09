"use client";

import Link from "next/link";
import { useId, useState, type FormEvent, type InputHTMLAttributes } from "react";

import { currentAttribution, readConsent, trackLead } from "@/lib/browser";
import { publicApiUrl, publicTenantSlug } from "@/lib/config";
import type { CountryOption } from "@/lib/countries";
import { format, type Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";
import {
  buildLeadPayload,
  firstInvalidField,
  submitLead,
  validateLeadForm,
  type LeadError,
  type LeadErrorField,
  type LeadFieldErrors,
  type LeadFormValues,
  type LeadKind,
} from "@/lib/leads";

export type LeadField = "email" | "company" | "country" | "city" | "message" | "quantity";

export interface LeadFormProps {
  lang: Locale;
  labels: Dictionary["form"];
  /** Bitta tur yoki tanlanadigan turlar (masalan: namuna / eksport savoli). */
  kind: LeadKind | { kind: LeadKind; label: string }[];
  fields?: LeadField[];
  /** `country` maydoni uchun tanlov ro'yxati (serverda sahifa tilida tuziladi — `countryOptions`). */
  countries?: CountryOption[];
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
  phone_invalid: "phoneInvalid",
  email_invalid: "emailInvalid",
  consent_required: "consentRequired",
  rate_limited: "rateLimited",
  invalid: "invalid",
  network: "error",
};

/** Server qaytargan xato qaysi maydonga tegishli (bo'lmasa — umumiy xabar). */
function fieldErrorsFrom(error: LeadError): LeadFieldErrors | null {
  if (error === "name_required") return { name: error };
  if (error === "contact_required" || error === "phone_invalid") return { phone: error };
  if (error === "email_invalid") return { email: error };
  if (error === "consent_required") return { consent: error };
  return null;
}

export function LeadForm({
  lang,
  labels,
  kind,
  fields = [],
  countries = [],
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
  const [errors, setErrors] = useState<LeadFieldErrors>({});
  const hasEmail = fields.includes("email");

  function focusField(form: HTMLFormElement, field: LeadErrorField) {
    const element = form.elements.namedItem(field);
    if (element instanceof HTMLElement) element.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (name: string) => {
      const v = data.get(name);
      return typeof v === "string" ? v : null;
    };
    // Bot tuzog'i to'ldirilgan bo'lsa — odatdagidek "yuborildi" deymiz, API'ga yubormaymiz
    if (value("website")) {
      setStatus({ state: "done", reference: "" });
      return;
    }
    const values: LeadFormValues = {
      name: value("name"),
      phone: value("phone"),
      email: value("email"),
      company: value("company"),
      country: value("country"),
      city: value("city"),
      message: value("message"),
      quantity: value("quantity") ?? quantity ?? null,
    };
    const processingConsent = data.get("consent") === "on";
    // Noto'g'ri telefon/email jim tashlab yuborilmaydi — maydon ostida xato ko'rsatiladi
    const invalid = validateLeadForm(values, { processingConsent });
    const first = firstInvalidField(invalid);
    setErrors(invalid);
    if (first) {
      setStatus({ state: "idle" });
      focusField(form, first);
      return;
    }
    const payload = buildLeadPayload(values, {
      kind: selectedKind,
      lang,
      attribution: currentAttribution(),
      marketingConsent: readConsent() === "granted",
      processingConsent,
      productSkus: productSkus ?? [],
      extraMessage: extraMessage ?? null,
    });
    setStatus({ state: "sending" });
    const result = await submitLead(publicApiUrl, publicTenantSlug, payload);
    if (result.ok) {
      trackLead(result.reference, selectedKind);
      setStatus({ state: "done", reference: result.reference });
      return;
    }
    const fromServer = fieldErrorsFrom(result.error);
    if (fromServer) {
      setErrors(fromServer);
      setStatus({ state: "idle" });
      const field = firstInvalidField(fromServer);
      if (field) focusField(form, field);
    } else {
      setStatus({ state: "error", error: result.error });
    }
  }

  /** Foydalanuvchi maydonni tuzata boshlasa, o'sha maydon xatosi yo'qoladi. */
  function onInput(event: FormEvent<HTMLFormElement>) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const name = target.name;
    setErrors((prev) => {
      const next = { ...prev };
      if (name === "name") delete next.name;
      if (name === "phone") delete next.phone;
      if (name === "email") {
        delete next.email;
        if (next.phone === "contact_required") delete next.phone;
      }
      if (name === "consent") delete next.consent;
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
  }

  const dark = tone === "dark";
  const labelClass = `mb-1 block text-sm font-medium ${dark ? "text-white/80" : "text-stone-dark"}`;
  const hintClass = `mt-1 text-xs ${dark ? "text-white/70" : "text-stone-mid"}`;
  const errorClass = `text-sm font-medium ${dark ? "text-danger-light" : "text-danger"}`;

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

  const noteId = `${id}-note`;
  const requiredMark = (
    <>
      <span aria-hidden="true"> *</span>
      <span className="sr-only"> ({labels.required})</span>
    </>
  );

  const input = (
    name: Exclude<LeadField, "country" | "message"> | "name" | "phone",
    type: string,
    extra: InputHTMLAttributes<HTMLInputElement>,
    options: { required?: boolean; hint?: string; error?: string | undefined; note?: boolean } = {},
  ) => {
    const hintId = options.hint ? `${id}-${name}-hint` : null;
    const errorId = options.error ? `${id}-${name}-error` : null;
    const describedBy = [errorId, hintId, options.note ? noteId : null].filter(Boolean).join(" ");
    return (
      <div>
        <label htmlFor={`${id}-${name}`} className={labelClass}>
          {labels[name]}
          {options.required ? requiredMark : null}
        </label>
        <input
          id={`${id}-${name}`}
          name={name}
          type={type}
          className="field"
          required={options.required}
          aria-invalid={options.error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...extra}
        />
        {options.hint ? (
          <p id={hintId ?? undefined} className={hintClass}>
            {options.hint}
          </p>
        ) : null}
        {options.error ? (
          <p id={errorId ?? undefined} className={`mt-1 ${errorClass}`}>
            {options.error}
          </p>
        ) : null}
      </div>
    );
  };

  const phoneError =
    errors.phone === "phone_invalid"
      ? labels.phoneInvalid
      : errors.phone === "contact_required"
        ? hasEmail
          ? labels.contactRequired
          : labels.phoneRequired
        : undefined;
  const hasFieldErrors = Object.keys(errors).length > 0;
  const formError =
    status.state === "error"
      ? labels[ERROR_KEY[status.error]]
      : hasFieldErrors
        ? labels.fixErrors
        : null;
  const consentErrorId = `${id}-consent-error`;

  return (
    // `data-configurator-hide`: forma ekranda bo'lsa pastki suzuvchi "Narxni bilish" tugmasi
    // yashirinadi — telefonda maydon va rozilik belgisini yopib qo'ymaydi
    <form
      onSubmit={onSubmit}
      onInput={onInput}
      noValidate
      className="grid gap-3"
      data-configurator-hide
    >
      {kinds ? (
        <fieldset className="flex flex-wrap gap-2">
          <legend className={`${labelClass} w-full`}>{labels.kind}</legend>
          {kinds.map((option) => (
            <label
              key={option.kind}
              className={`cursor-pointer rounded-lg border px-3 py-2 text-sm has-[:checked]:border-bronze has-[:checked]:bg-bronze has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${dark ? "border-white/30 text-white has-[:focus-visible]:outline-accent-light" : "border-stone-mid/30 has-[:focus-visible]:outline-accent"}`}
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
      {/* Nima majburiy ekani oldindan aytiladi: ism; telefon yoki email (kamida bittasi) */}
      <p id={noteId} className={`text-xs ${dark ? "text-white/70" : "text-stone-mid"}`}>
        {labels.requiredNote}
        {hasEmail ? ` ${labels.contactHint}` : null}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {input(
          "name",
          "text",
          { autoComplete: "name", maxLength: 300 },
          { required: true, error: errors.name ? labels.nameRequired : undefined },
        )}
        {input(
          "phone",
          "tel",
          { autoComplete: "tel", inputMode: "tel", maxLength: 40 },
          { required: !hasEmail, hint: labels.phoneHint, error: phoneError, note: hasEmail },
        )}
        {hasEmail
          ? input(
              "email",
              "email",
              { autoComplete: "email", inputMode: "email", maxLength: 320 },
              { error: errors.email ? labels.emailInvalid : undefined, note: true },
            )
          : null}
        {fields.includes("company")
          ? input("company", "text", { autoComplete: "organization", maxLength: 300 })
          : null}
        {fields.includes("country") && countries.length ? (
          <div>
            <label htmlFor={`${id}-country`} className={labelClass}>
              {labels.country}
            </label>
            <select
              id={`${id}-country`}
              name="country"
              autoComplete="country"
              defaultValue=""
              className="field"
            >
              <option value="">{labels.countryPlaceholder}</option>
              {countries.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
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
      {/* Shaxsiy ma'lumotni qayta ishlashga aniq rozilik: belgilanmasa so'rov yuborilmaydi */}
      <div>
        <div
          className={`flex items-start gap-2.5 text-sm ${dark ? "text-white/80" : "text-stone-dark"}`}
        >
          <input
            id={`${id}-consent`}
            type="checkbox"
            name="consent"
            required
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={errors.consent ? consentErrorId : undefined}
            className="mt-0.5 size-5 shrink-0 accent-bronze"
          />
          <span>
            <label htmlFor={`${id}-consent`} className="cursor-pointer">
              {labels.privacy}
            </label>{" "}
            <Link href={`/${lang}/privacy`} target="_blank" rel="noopener" className="underline">
              {labels.privacyLink}
            </Link>
            {requiredMark}
          </span>
        </div>
        {errors.consent ? (
          <p id={consentErrorId} className={`mt-1 ${errorClass}`}>
            {labels.consentRequired}
          </p>
        ) : null}
      </div>
      {formError ? (
        <p role="alert" className={errorClass}>
          {formError}
        </p>
      ) : null}
      <button type="submit" className="btn-primary" disabled={status.state === "sending"}>
        {status.state === "sending" ? labels.sending : (submitLabel ?? labels.submit)}
      </button>
    </form>
  );
}

/** Mijozga ko'rsatiladigan qisqa raqam (to'liq kalit Pixel/CAPI event_id sifatida qoladi). */
export function shortReference(reference: string): string {
  return reference ? `#${reference.slice(-6).toUpperCase()}` : "—";
}
