"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle } from "lucide-react";
import Link from "next/link";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/components/ui/misc";
import { ErrorState, Spinner } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { NAV } from "@/nav/config";
import { findNavItem, isItemVisible } from "@/nav/filter";

type StepCode = "template" | "products" | "contacts_import" | "channels" | "team" | "site_contacts";

/** Har bir qadam uchun bo'lim (ruxsat bo'lsa — havola). */
const STEP_HREF: Record<StepCode, string> = {
  template: "/settings/company",
  products: "/catalog/products",
  contacts_import: "/import",
  channels: "/settings/channels",
  team: "/settings/members",
  site_contacts: "/settings/company#site-contacts",
};

export default function OnboardingPage() {
  const { t } = useI18n();
  const { access } = useAuth();
  const status = useQuery({
    queryKey: ["onboarding"],
    queryFn: () => unwrap(api.GET("/api/v1/onboarding")),
  });
  const data = status.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.onboarding")} description={t("page.onboarding.description")} />
      <Card>
        <CardHeader>
          <CardTitle>{t("page.onboarding.progress")}</CardTitle>
          {data ? (
            <span className="text-sm tabular-nums text-muted-foreground">
              {data.done}/{data.total}
            </span>
          ) : null}
        </CardHeader>
        <CardContent>
          {status.isPending ? (
            <Spinner />
          ) : status.isError ? (
            <ErrorState error={status.error} onRetry={() => void status.refetch()} />
          ) : data ? (
            <ol className="flex flex-col gap-3">
              {data.steps.map((step) => {
                const href = STEP_HREF[step.code];
                const item = findNavItem(NAV, href);
                const reachable = item ? isItemVisible(item, access) : false;
                return (
                  <li key={step.code} className="flex items-start gap-3">
                    {step.done ? (
                      <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
                    ) : (
                      <Circle
                        className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                    )}
                    <div className="flex flex-col gap-0.5 text-sm">
                      <span
                        className={step.done ? "text-muted-foreground line-through" : "font-medium"}
                      >
                        {t(`onboarding.${step.code}` as const)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {t(`onboarding.${step.code}.hint` as const)}
                      </span>
                      {!step.done && reachable ? (
                        <Link href={href} className="text-xs text-primary hover:underline">
                          {t("page.onboarding.open")}
                        </Link>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
