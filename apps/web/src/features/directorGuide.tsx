"use client";

import {
  ArrowRight,
  BookOpen,
  CircleHelp,
  Gauge,
  Gavel,
  Kanban,
  Megaphone,
  Search,
  Settings,
  Stamp,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/misc";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { NAV } from "@/nav/config";
import { findNavItem, isItemVisible } from "@/nav/filter";

/**
 * Direktor uchun "panel bo'yicha 1 daqiqalik yo'l": birinchi kirishda o'zi ochiladi, keyin
 * "Yo'riqnoma" tugmasi bilan. Har qadam — bo'lim nima uchun kerak va bir bosishda o'tish.
 * Faqat foydalanuvchiga ko'rinadigan bo'limlar ko'rsatiladi (ruxsat va modul bo'yicha).
 * Holat brauzerda saqlanadi (faqat qulaylik — saqlanmasa yo'riqnoma yana chiqadi, xolos).
 */
const KEY = "panel.guide.director.v2";

const listeners = new Set<() => void>();
let forced = false;

function readHidden(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "hidden";
  } catch {
    return false;
  }
}

function setHidden(hidden: boolean): void {
  try {
    if (hidden) window.localStorage.setItem(KEY, "hidden");
    else window.localStorage.removeItem(KEY);
  } catch {
    // brauzer saqlashga ruxsat bermasa — faqat shu sahifada
  }
  forced = !hidden;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function useGuideOpen(): boolean {
  return React.useSyncExternalStore(
    subscribe,
    () => forced || !readHidden(),
    () => false,
  );
}

interface Step {
  href: string;
  icon: LucideIcon;
  title: MessageKey;
  text: MessageKey;
}

const STEPS: Step[] = [
  { href: "/dashboard", icon: Gauge, title: "guide.dashboard", text: "guide.dashboardText" },
  { href: "/approvals", icon: Stamp, title: "guide.approvals", text: "guide.approvalsText" },
  { href: "/deals", icon: Kanban, title: "guide.deals", text: "guide.dealsText" },
  { href: "/money/overview", icon: Wallet, title: "guide.money", text: "guide.moneyText" },
  { href: "/tenders", icon: Gavel, title: "guide.tenders", text: "guide.tendersText" },
  {
    href: "/marketing/campaigns",
    icon: Megaphone,
    title: "guide.marketing",
    text: "guide.marketingText",
  },
  {
    href: "/settings/members",
    icon: Settings,
    title: "guide.settings",
    text: "guide.settingsText",
  },
];

export function GuideButton({ variant = "default" }: { variant?: "default" | "hero" }) {
  const { t } = useI18n();
  const open = useGuideOpen();
  if (open) return null;
  if (variant === "hero") {
    // To'q qahramon bloki ustida — shishasimon tugma
    return (
      <button
        type="button"
        onClick={() => setHidden(false)}
        className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-medium text-white/80 ring-1 ring-white/15 transition-colors hover:bg-white/20 hover:text-white"
      >
        <BookOpen className="size-3.5" aria-hidden />
        {t("guide.open")}
      </button>
    );
  }
  return (
    <Button variant="outline" size="sm" onClick={() => setHidden(false)}>
      <BookOpen />
      {t("guide.open")}
    </Button>
  );
}

export function DirectorGuide() {
  const { t } = useI18n();
  const { access } = useAuth();
  const open = useGuideOpen();
  if (!open) return null;
  const steps = STEPS.filter((s) => {
    const item = findNavItem(NAV, s.href);
    return !item || isItemVisible(item, access);
  });
  return (
    <Card className="relative overflow-hidden animate-fade-up">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-primary/10 blur-3xl"
      />
      <div className="relative flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-primary">
              {t("guide.eyebrow")}
            </p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight">{t("guide.title")}</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("guide.intro")}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("guide.close")}
            onClick={() => setHidden(true)}
          >
            <X />
          </Button>
        </div>
        <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.href}>
              <Link
                href={s.href}
                className="group flex h-full gap-3 rounded-xl border bg-background/60 p-3.5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
              >
                <span className="relative grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <s.icon className="size-4" aria-hidden />
                  <span className="absolute -right-1.5 -top-1.5 grid size-4 place-items-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
                    {i + 1}
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1 text-sm font-medium">
                    {t(s.title)}
                    <ArrowRight
                      className="size-3 opacity-0 transition-opacity group-hover:opacity-100"
                      aria-hidden
                    />
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                    {t(s.text)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <CircleHelp className="size-3.5" aria-hidden />
              {t("guide.tipHelp")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Search className="size-3.5" aria-hidden />
              {t("guide.tipSearch")}
            </span>
          </span>
          <Button size="sm" onClick={() => setHidden(true)}>
            {t("guide.done")}
          </Button>
        </div>
      </div>
    </Card>
  );
}
