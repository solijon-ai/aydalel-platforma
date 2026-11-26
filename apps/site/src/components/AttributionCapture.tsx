"use client";

import { useEffect } from "react";

import { parseCampaignParams, resolveLanding, toAttribution, visitKey } from "@/lib/attribution";
import {
  attributionPersistAllowed,
  CONSENT_EVENT,
  readAttributionState,
  writeAttributionState,
} from "@/lib/browser";
import { publicApiUrl, publicTenantSlug } from "@/lib/config";

const VISIT_KEY = "_visit";

/**
 * Kirishda UTM / click ID / `?src=` ni saqlaydi va kampaniya parametri bo'lsa sessiyada bir marta
 * `POST /visits` yuboradi. Rozilik talab qilinadigan hududda (Yevropa) "Roziman" bosilguncha manba
 * faqat joriy sessiyada turadi va tashrif yuborilmaydi; rozilik berilgach — cookie'ga ko'chadi va
 * yuboriladi. Hech narsa chizmaydi.
 */
export function AttributionCapture() {
  useEffect(() => {
    const { state, campaign, changed } = resolveLanding(readAttributionState(), {
      url: window.location.href,
      referrer: document.referrer,
    });
    if (changed) writeAttributionState(state);
    const key = campaign ? visitKey(parseCampaignParams(window.location.search)) : null;

    const sendVisit = () => {
      if (!key || !attributionPersistAllowed()) return;
      try {
        if (sessionStorage.getItem(VISIT_KEY) === key) return;
        sessionStorage.setItem(VISIT_KEY, key);
      } catch {
        // sessionStorage yopiq bo'lishi mumkin (maxfiy rejim) — baribir yuboramiz
      }
      const current = readAttributionState() ?? state;
      void fetch(`${publicApiUrl}/api/v1/public/${encodeURIComponent(publicTenantSlug)}/visits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attribution: toAttribution(current) }),
        credentials: "omit",
        keepalive: true,
      }).catch(() => undefined);
    };
    sendVisit();

    // Rozilik o'zgardi: saqlash joyi (cookie ↔ sessiya) yangilanadi; berilgan bo'lsa tashrif ketadi
    const onConsent = () => {
      writeAttributionState(readAttributionState() ?? state);
      sendVisit();
    };
    window.addEventListener(CONSENT_EVENT, onConsent);
    return () => window.removeEventListener(CONSENT_EVENT, onConsent);
  }, []);

  return null;
}
