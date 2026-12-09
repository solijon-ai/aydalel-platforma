"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import * as React from "react";
import { request } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { KeyThumb, PublicPhotoUpload } from "@/components/data/Photos";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";

type Site = Record<string, unknown>;

/**
 * Kompaniya logotipi (`settings.site.logo_key`): panel menyusida, saytning sarlavhasi va
 * belgisida (favicon) ko'rinadi. Rasm ommaviy fayl sifatida yuklanadi; server kalit shu
 * kompaniyaniki ekanini tekshiradi. Shaffof fonli kvadrat PNG yoki WebP tavsiya etiladi.
 */
export function CompanyLogoCard() {
  const { t } = useI18n();
  const { can, reloadMe } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);
  const settings = useQuery({
    queryKey: ["tenant", "settings"],
    queryFn: () => request<Record<string, unknown>>("GET", "/tenant/settings"),
  });
  if (settings.isPending) return <Spinner />;
  if (settings.isError) {
    return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />;
  }
  const raw = settings.data.site;
  const site: Site = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Site) : {};
  const current = typeof site.logo_key === "string" ? site.logo_key : null;
  const readOnly = !can("tenant.manage");

  async function save(logoKey: string | null) {
    setBusy(true);
    setError(null);
    try {
      await request("PATCH", "/tenant/settings", {
        body: { site: { ...site, logo_key: logoKey } },
      });
      await qc.invalidateQueries({ queryKey: ["tenant"] });
      await reloadMe();
      toast.success(t("common.saved"));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="grid size-28 shrink-0 place-items-center rounded-2xl border bg-[repeating-conic-gradient(var(--color-muted)_0_25%,transparent_0_50%)] bg-[length:16px_16px] p-2">
        {current ? (
          <KeyThumb fileKey={current} className="size-full border-0 object-contain" />
        ) : (
          <span className="text-xs text-muted-foreground">{t("companyLogo.none")}</span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-sm text-muted-foreground">{t("companyLogo.hint")}</p>
        {!readOnly ? (
          <div className="flex flex-wrap items-start gap-2">
            <PublicPhotoUpload
              label={current ? t("companyLogo.replace") : t("companyLogo.upload")}
              onUploaded={(keys) => (keys[0] ? save(keys[0]) : undefined)}
            />
            {current ? (
              <Button type="button" variant="ghost" loading={busy} onClick={() => void save(null)}>
                <Trash2 />
                {t("companyLogo.remove")}
              </Button>
            ) : null}
          </div>
        ) : null}
        <InlineError error={error} />
      </div>
    </div>
  );
}
