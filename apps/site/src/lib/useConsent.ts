"use client";

import { useSyncExternalStore } from "react";

import { CONSENT_EVENT, readConsent, type ConsentState } from "./browser";

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CONSENT_EVENT, onChange);
  return () => window.removeEventListener(CONSENT_EVENT, onChange);
}

/** Cookie roziligi holati. Serverda va gidratsiyagacha `"pending"` (banner ko'rsatilmaydi). */
export function useConsent(): ConsentState | "pending" {
  return useSyncExternalStore<ConsentState | "pending">(subscribe, readConsent, () => "pending");
}
