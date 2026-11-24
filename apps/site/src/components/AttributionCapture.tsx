"use client";

import { useEffect } from "react";

import { parseCampaignParams, resolveLanding, toAttribution, visitKey } from "@/lib/attribution";
import { readAttributionState, writeAttributionState } from "@/lib/browser";
import { publicApiUrl, publicTenantSlug } from "@/lib/config";

const VISIT_KEY = "_visit";

/**
 * Kirishda UTM / click ID / `?src=` ni cookie'ga yozadi (90 kun) va kampaniya parametri bo'lsa
 * sessiyada bir marta `POST /visits` yuboradi. Hech narsa chizmaydi.
 */
export function AttributionCapture() {
  useEffect(() => {
    const previous = readAttributionState();
    const { state, campaign, changed } = resolveLanding(previous, {
      url: window.location.href,
      referrer: document.referrer,
    });
    if (changed) writeAttributionState(state);
    if (!campaign) return;

    const key = visitKey(parseCampaignParams(window.location.search));
    try {
      if (sessionStorage.getItem(VISIT_KEY) === key) return;
      sessionStorage.setItem(VISIT_KEY, key);
    } catch {
      // sessionStorage yopiq bo'lishi mumkin (maxfiy rejim) — baribir yuboramiz
    }
    void fetch(`${publicApiUrl}/api/v1/public/${encodeURIComponent(publicTenantSlug)}/visits`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attribution: toAttribution(state) }),
      credentials: "omit",
      keepalive: true,
    }).catch(() => undefined);
  }, []);

  return null;
}
