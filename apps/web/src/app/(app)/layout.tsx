"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ChevronRight, Menu, ShieldOff, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { consumeManualLogout, consumeSessionExpired } from "@/auth/logoutIntent";
import { LanguageSwitcher } from "@/components/shell/LanguageSwitcher";
import { ThemeSwitcher } from "@/components/shell/ThemeSwitcher";
import { NotificationsBell } from "@/components/shell/NotificationsBell";
import { SidebarNav } from "@/components/shell/Sidebar";
import { TelegramLinkBanner } from "@/components/shell/TelegramLinkBanner";
import { UserMenu } from "@/components/shell/UserMenu";
import { Button } from "@/components/ui/button";
import { useDocumentTitle } from "@/components/ui/misc";
import { PageLoader } from "@/components/ui/page-loader";
import { Spinner } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { NAV } from "@/nav/config";
import { findNavItem, isItemVisible } from "@/nav/filter";
import { NavIcon } from "@/nav/icons";

/** Yuqori panelda: qaysi bo'limdasiz — "Pul › To'lovlar" (sahifa nomi menyudan). */
function Breadcrumb() {
  const pathname = usePathname();
  const { t } = useI18n();
  const group = NAV.find((g) => g.items.some((i) => i === findNavItem(NAV, pathname)));
  const item = findNavItem(NAV, pathname);
  if (pathname === "/profile" || pathname.startsWith("/profile/")) {
    return (
      <nav
        aria-label={t("shell.breadcrumb")}
        className="hidden min-w-0 items-center gap-2 text-sm md:flex"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary/15 to-[var(--color-brand)]/15 text-primary">
          <NavIcon name="userCog" className="size-4" />
        </span>
        <span className="truncate font-semibold">{t("shell.profile")}</span>
      </nav>
    );
  }
  if (!item || !group) return null;
  return (
    <nav
      aria-label={t("shell.breadcrumb")}
      className="hidden min-w-0 items-center gap-2 text-sm md:flex"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary/15 to-[var(--color-brand)]/15 text-primary">
        <NavIcon name={item.icon} className="size-4" />
      </span>
      <span className="truncate text-muted-foreground">{t(group.label)}</span>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
      <span className="truncate font-semibold">{t(item.label)}</span>
    </nav>
  );
}

function RouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { access } = useAuth();
  const item = findNavItem(NAV, pathname);
  if (item && !isItemVisible(item, access)) return <Forbidden label={item.label} />;
  return <>{children}</>;
}

function Forbidden({ label }: { label: MessageKey }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const router = useRouter();
  const page = t(label);
  useDocumentTitle(page);
  // Xodimlarni boshqaradigan (admin) odamga "administratorga murojaat qiling" demaymiz:
  // bu bo'lim egasiga tegishli yoki modul o'chirilgan.
  const hint = can("members.manage") ? t("error.forbiddenHintAdmin") : t("error.forbiddenHint");
  return (
    <div className="flex flex-col items-center gap-2 py-20 text-center">
      <ShieldOff className="size-10 text-muted-foreground" aria-hidden />
      <h1 className="font-medium">{t("error.forbiddenPage", { page })}</h1>
      <p className="max-w-md text-sm text-muted-foreground">{hint}</p>
      <Button variant="outline" size="sm" className="mt-2" onClick={() => router.back()}>
        {t("common.back")}
      </Button>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = React.useState(false);

  React.useEffect(() => {
    if (status === "anonymous" || status === "mfa_setup") {
      // O'zi chiqqan bo'lsa `next` qo'yilmaydi; sessiya tugagan bo'lsa — qaytish manzili saqlanadi.
      const expired = consumeSessionExpired() ? "&expired=1" : "";
      router.replace(
        consumeManualLogout() ? "/login" : `/login?next=${encodeURIComponent(pathname)}${expired}`,
      );
    }
  }, [status, router, pathname]);

  if (status !== "authenticated") return <PageLoader />;

  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2"
      >
        {t("shell.skipToContent")}
      </a>
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 bg-sidebar lg:block">
        <SidebarNav />
      </aside>
      <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-sidebar lg:hidden">
            <Dialog.Title className="sr-only">{t("shell.mainNav")}</Dialog.Title>
            <Dialog.Description className="sr-only">{t("shell.mainNav")}</Dialog.Description>
            <SidebarNav onNavigate={() => setMenuOpen(false)} />
            <Dialog.Close
              aria-label={t("common.close")}
              className="absolute right-2 top-3 rounded-md p-1.5 text-sidebar-foreground hover:bg-white/10 hover:text-white"
            >
              <X className="size-5" />
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="relative flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border/70 bg-background/95 px-3 sm:gap-3 sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={t("shell.openMenu")}
            onClick={() => setMenuOpen(true)}
          >
            <Menu />
          </Button>
          <Breadcrumb />
          <div className="flex-1" />
          <ThemeSwitcher className="hidden sm:inline-flex" />
          <LanguageSwitcher />
          <NotificationsBell />
          <UserMenu />
        </header>
        <main id="main" className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 p-3 sm:p-6">
          <TelegramLinkBanner />
          <RouteGuard>
            <React.Suspense fallback={<Spinner />}>{children}</React.Suspense>
          </RouteGuard>
        </main>
      </div>
    </div>
  );
}
