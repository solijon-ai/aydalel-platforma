"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { currentAttribution, readConsent, trackLead } from "@/lib/browser";
import { publicApiUrl, publicTenantSlug } from "@/lib/config";
import {
  buildPreorderPayload,
  fill,
  shortRef,
  submitPreorder,
  validatePreorder,
  type CalcRequest,
  type FurnitureError,
  type PaymentMethod,
  type PreorderValues,
} from "@/lib/furniture";
import type { FurnitureDictionary } from "@/lib/i18n/furniture";
import type { Locale } from "@/lib/i18n/locales";

type SubmitResult = { ok: true; reference: string } | { ok: false; error: FurnitureError };

export interface PreorderFormProps {
  lang: Locale;
  labels: FurnitureDictionary["form"];
  /** Shablon bo'yicha buyurtma (konfigurator). */
  request?: CalcRequest;
  paymentMethods: PaymentMethod[];
  /** Boshqa oqim (masalan, to'plam buyurtmasi): qiymatlarni o'zi yuboradi. */
  submit?: (values: PreorderValues) => Promise<SubmitResult>;
  /** Pixel/CAPI hodisasidagi so'rov turi. */
  trackKind?: string;
  submitLabel?: string;
  disabled?: boolean;
}

type Status =
  | { state: "idle" | "sending" }
  | { state: "done"; reference: string; nasiya: boolean }
  | { state: "error"; error: FurnitureError };

export function PreorderForm({
  lang,
  labels,
  request,
  paymentMethods,
  submit,
  trackKind = "furniture_preorder",
  submitLabel,
  disabled = false,
}: PreorderFormProps) {
  const id = useId();
  const [payment, setPayment] = useState<PaymentMethod>(paymentMethods[0] ?? "cash");
  const [errors, setErrors] = useState<FurnitureError[]>([]);
  const [status, setStatus] = useState<Status>({ state: "idle" });

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => {
      const v = data.get(name);
      return typeof v === "string" ? v : null;
    };
    const nasiya = payment !== "cash";
    if (value("website")) {
      setStatus({ state: "done", reference: "", nasiya }); // bot tuzog'i
      return;
    }
    const values = {
      name: value("name"),
      phone: value("phone"),
      city: value("city"),
      message: value("message"),
      payment,
      consent: data.get("consent") === "on",
    };
    const invalid = validatePreorder(values);
    setErrors(invalid);
    if (invalid.length) {
      const field =
        invalid[0] === "name_required"
          ? "name"
          : invalid[0] === "phone_invalid"
            ? "phone"
            : "consent";
      const element = event.currentTarget.elements.namedItem(field);
      if (element instanceof HTMLElement) element.focus();
      return;
    }
    setStatus({ state: "sending" });
    const result: SubmitResult = submit
      ? await submit(values)
      : request
        ? await submitPreorder(
            publicApiUrl,
            publicTenantSlug,
            buildPreorderPayload(request, values, {
              attribution: currentAttribution(),
              marketingConsent: readConsent() === "granted",
            }),
          )
        : { ok: false, error: "invalid" };
    if (result.ok) {
      trackLead(result.reference, trackKind);
      setStatus({ state: "done", reference: result.reference, nasiya });
    } else {
      setStatus({ state: "error", error: result.error });
    }
  }

  if (status.state === "done") {
    return (
      <div role="status" className="rounded-xl bg-surface p-5 text-stone-ink">
        <p className="font-semibold">
          {fill(status.nasiya ? labels.successNasiya : labels.success, {
            ref: shortRef(status.reference),
          })}
        </p>
      </div>
    );
  }

  const has = (error: FurnitureError) => errors.includes(error);
  const labelClass = "mb-1 block text-sm font-medium text-stone-dark";
  const errorClass = "mt-1 text-sm font-medium text-danger";
  const required = (
    <>
      <span aria-hidden="true"> *</span>
      <span className="sr-only"> ({labels.required})</span>
    </>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-name`} className={labelClass}>
            {labels.name}
            {required}
          </label>
          <input
            id={`${id}-name`}
            name="name"
            autoComplete="name"
            maxLength={300}
            required
            className="field"
            aria-invalid={has("name_required") || undefined}
            aria-describedby={has("name_required") ? `${id}-name-error` : undefined}
          />
          {has("name_required") ? (
            <p id={`${id}-name-error`} className={errorClass}>
              {labels.errors.name_required}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor={`${id}-phone`} className={labelClass}>
            {labels.phone}
            {required}
          </label>
          <input
            id={`${id}-phone`}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={40}
            required
            className="field"
            aria-invalid={has("phone_invalid") || undefined}
            aria-describedby={`${id}-phone-hint${has("phone_invalid") ? ` ${id}-phone-error` : ""}`}
          />
          <p id={`${id}-phone-hint`} className="mt-1 text-xs text-stone-mid">
            {labels.phoneHint}
          </p>
          {has("phone_invalid") ? (
            <p id={`${id}-phone-error`} className={errorClass}>
              {labels.errors.phone_invalid}
            </p>
          ) : null}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-city`} className={labelClass}>
            {labels.city}
          </label>
          <input
            id={`${id}-city`}
            name="city"
            autoComplete="address-level2"
            maxLength={300}
            className="field"
          />
        </div>
      </div>
      {paymentMethods.length > 1 ? (
        <fieldset className="grid gap-2">
          <legend className={labelClass}>{labels.payment}</legend>
          {paymentMethods.map((method) => (
            <label
              key={method}
              className="flex cursor-pointer items-center gap-3 rounded-lg border border-stone-mid/30 px-3 py-2.5 text-sm has-[:checked]:border-bronze has-[:checked]:bg-bronze/10 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
            >
              <input
                type="radio"
                name="payment"
                value={method}
                checked={payment === method}
                onChange={() => setPayment(method)}
                className="size-4 accent-bronze"
              />
              {labels.payments[method]}
            </label>
          ))}
          {payment !== "cash" ? (
            <p className="text-xs text-stone-mid">{labels.nasiyaNote}</p>
          ) : null}
        </fieldset>
      ) : null}
      <div>
        <label htmlFor={`${id}-message`} className={labelClass}>
          {labels.message}
        </label>
        <textarea id={`${id}-message`} name="message" rows={2} maxLength={2000} className="field" />
      </div>
      <div className="hp" aria-hidden="true">
        <label htmlFor={`${id}-website`}>{labels.honeypot}</label>
        <input id={`${id}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div>
        <div className="flex items-start gap-2.5 text-sm text-stone-dark">
          <input
            id={`${id}-consent`}
            type="checkbox"
            name="consent"
            required
            className="mt-0.5 size-5 shrink-0 accent-bronze"
            aria-invalid={has("consent_required") || undefined}
            aria-describedby={has("consent_required") ? `${id}-consent-error` : undefined}
          />
          <span>
            <label htmlFor={`${id}-consent`} className="cursor-pointer">
              {labels.consent}
            </label>{" "}
            <Link href={`/${lang}/privacy`} target="_blank" rel="noopener" className="underline">
              {labels.privacyLink}
            </Link>
            {required}
          </span>
        </div>
        {has("consent_required") ? (
          <p id={`${id}-consent-error`} className={errorClass}>
            {labels.errors.consent_required}
          </p>
        ) : null}
      </div>
      {status.state === "error" ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {labels.errors[status.error]}
        </p>
      ) : null}
      <button
        type="submit"
        className="btn-primary"
        disabled={disabled || status.state === "sending"}
      >
        {status.state === "sending" ? labels.sending : (submitLabel ?? labels.submit)}
      </button>
    </form>
  );
}
