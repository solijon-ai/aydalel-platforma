import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { keys } from "../api/queries";
import { useAuth } from "../auth/AuthProvider";
import { TotpDisable, TotpSetup } from "../auth/TwoFactor";
import { Screen } from "../components/nav";
import { useToast } from "../components/toast";
import { Button, Section } from "../components/ui";
import { useI18n } from "../i18n";

/**
 * Xavfsizlik: ikki bosqichli tasdiqlashni yoqish yoki o'chirish. Holat `me.mfa_enabled` dan;
 * eski API (maydon yo'q) bo'lsa ikkala tugma ko'rinadi.
 */
export default function Security() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useAuth();
  const enabled = (me as { mfa_enabled?: boolean }).mfa_enabled;
  const [mode, setMode] = useState<"idle" | "setup" | "disable">("idle");
  const done = async (text: string) => {
    setMode("idle");
    toast.show(text, "ok");
    await qc.invalidateQueries({ queryKey: keys.me });
  };

  return (
    <Screen title={t("mfa.title")} back="/more">
      {mode === "setup" ? (
        <Section>
          <div className="pad">
            <TotpSetup onEnabled={() => done(t("mfa.enabled"))} />
          </div>
        </Section>
      ) : mode === "disable" ? (
        <Section>
          <div className="pad">
            <TotpDisable onDisabled={() => done(t("mfa.disabled"))} />
          </div>
        </Section>
      ) : (
        <Section>
          <div className="pad notice">
            <p className="muted">{t("mfa.section_text")}</p>
            {enabled !== true && <Button onClick={() => setMode("setup")}>{t("mfa.setup")}</Button>}
            {enabled !== false && (
              <Button variant="secondary" onClick={() => setMode("disable")}>
                {t("mfa.disable")}
              </Button>
            )}
          </div>
        </Section>
      )}
      {mode !== "idle" && (
        <div className="pad">
          <Button variant="plain" onClick={() => setMode("idle")}>
            {t("common.cancel")}
          </Button>
        </div>
      )}
    </Screen>
  );
}
