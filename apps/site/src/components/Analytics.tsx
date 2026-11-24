"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { useEffect, useRef } from "react";

import { useConsent } from "@/lib/useConsent";

const ID_RE = /^[A-Za-z0-9-]{4,40}$/;

/** Meta Pixel va Google Tag — faqat cookie roziligidan keyin; ID berilmagan bo'lsa yuklanmaydi. */
export function Analytics({ pixelId, gtagId }: { pixelId: string; gtagId: string }) {
  const granted = useConsent() === "granted";
  const pathname = usePathname();
  const firstPath = useRef<string | null>(null);

  // Ilova ichida sahifa almashganda PageView (birinchi sahifani skript o'zi yuboradi)
  useEffect(() => {
    if (!granted) return;
    if (firstPath.current === null) {
      firstPath.current = pathname;
      return;
    }
    const w = window as unknown as {
      fbq?: (...a: unknown[]) => void;
      gtag?: (...a: unknown[]) => void;
    };
    w.fbq?.("track", "PageView");
    w.gtag?.("event", "page_view", { page_path: pathname });
  }, [granted, pathname]);

  if (!granted) return null;
  const pixel = ID_RE.test(pixelId) ? pixelId : "";
  const gtag = ID_RE.test(gtagId) ? gtagId : "";

  return (
    <>
      {pixel ? (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixel}');fbq('track','PageView');`}
        </Script>
      ) : null}
      {gtag ? (
        <>
          <Script
            id="gtag-src"
            src={`https://www.googletagmanager.com/gtag/js?id=${gtag}`}
            strategy="afterInteractive"
          />
          <Script id="gtag-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('consent','default',{ad_storage:'granted',analytics_storage:'granted',ad_user_data:'granted',ad_personalization:'granted'});gtag('config','${gtag}');`}
          </Script>
        </>
      ) : null}
    </>
  );
}
