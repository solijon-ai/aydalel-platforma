"use client";

/**
 * Egasi/administrator Telegramni ulamagan bo'lsa — kunlik hisobot va tasdiqlash tugmalari unga
 * yetib bormaydi. Panelning yuqorisida yopiladigan eslatma: "Telegramni ulash" mavjud oqimni
 * (`POST /me/telegram-link` → xodimlar boti) ishga tushiradi. "Keyinroq" — 7 kunga yashiradi.
 */
import { Send, X } from "lucide-react";
import { usePathname } from "next/navigation";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { InlineError } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";

const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
const keyFor = (accountId: string) => `panel.telegramPrompt.snoozed.${accountId}`;

function snoozedUntil(accountId: string): number {
  try {
    return Number(localStorage.getItem(keyFor(accountId)) ?? 0) || 0;
  } catch {
    return 0;
  }
}

export function TelegramLinkBanner() {
  const { me, can, reloadMe } = useAuth();
  const { t } = useI18n();
  const pathname = usePathname();
  const [hidden, setHidden] = React.useState(true);
  const [link, setLink] = React.useState<{ url: string | null; start_parameter: string } | null>(
    null,
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);
  const accountId = me?.account_id ?? "";
  // Hisobot va tasdiqlar keladiganlar: kompaniyani boshqaradigan rollar (egasi, administrator)
  const relevant = Boolean(me) && !me?.telegram_linked && can("tenant.manage");

  // localStorage faqat brauzerda (gidratsiyadan keyin) o'qiladi
  React.useEffect(() => {
    if (!relevant || !accountId) return;
    const frame = requestAnimationFrame(() => setHidden(snoozedUntil(accountId) > Date.now()));
    return () => cancelAnimationFrame(frame);
  }, [relevant, accountId]);

  // Botda ulab qaytganda (oyna yana faol bo'lganda) holat yangilanadi — eslatma o'zi yo'qoladi
  React.useEffect(() => {
    if (!link) return;
    const onFocus = () => void reloadMe().catch(() => undefined);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [link, reloadMe]);

  // Profil sahifasida o'z bo'limi bor
  if (!relevant || hidden || pathname.startsWith("/profile")) return null;

  function snooze() {
    try {
      localStorage.setItem(keyFor(accountId), String(Date.now() + SNOOZE_MS));
    } catch {
      // saqlab bo'lmasa — faqat shu sahifada yopiladi
    }
    setHidden(true);
  }

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      const out = await unwrap(api.POST("/api/v1/me/telegram-link", {}));
      setLink(out);
      if (out.url) window.open(out.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-start gap-3 rounded-2xl border border-[var(--color-tone-sky)]/40 bg-[var(--color-tone-sky)]/10 p-4 text-sm"
    >
      <Send className="mt-0.5 size-5 shrink-0 text-[var(--color-tone-sky)]" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{t("telegramPrompt.title")}</p>
        <p className="mt-0.5 text-muted-foreground">{t("telegramPrompt.text")}</p>
        {link && !link.url ? (
          <p className="mt-2">
            {t("profile.telegramSendCommand")}{" "}
            <code className="break-all rounded bg-muted px-1.5 py-0.5">
              /start {link.start_parameter}
            </code>
          </p>
        ) : null}
        <InlineError error={error} />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" loading={busy} onClick={() => void connect()}>
            <Send />
            {t("telegramPrompt.action")}
          </Button>
          <Button size="sm" variant="ghost" onClick={snooze}>
            {t("telegramPrompt.later")}
          </Button>
        </div>
      </div>
      <button
        type="button"
        onClick={snooze}
        aria-label={t("common.close")}
        className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
