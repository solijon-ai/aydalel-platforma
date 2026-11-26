"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Menu, ShieldOff, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { consumeManualLogout, consumeSessionExpired } from "@/auth/logoutIntent";
import { LanguageSwitcher } from "@/components/shell/LanguageSwitcher";
import { ThemeSwitcher } from "@/components/shell/ThemeSwitcher";
import { NotificationsBell } from "@/components/shell/NotificationsBell";
import { SidebarNav } from "@/components/shell/Sidebar";
import { UserMenu } from "@/components/shell/UserMenu";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { NAV } from "@/nav/config";
import { findNavItem, isItemVisible } from "@/nav/filter";

function RouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { access } = useAuth();
  const { t } = useI18n();
  const item = findNavItem(NAV, pathname);
  if (item && !isItemVisible(item, access)) {
    return (
      <div className="flex flex-col items-center gap-2 py-20 text-center">
        <ShieldOff className="size-10 text-muted-foreground" aria-hidden />
        <p className="font-medium">{t("error.forbidden")}</p>
        <p className="max-w-md text-sm text-muted-foreground">{t("error.forbiddenHint")}</p>
      </div>
    );
  }
  return <>{children}</>;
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

  if (status !== "authenticated") return <Spinner className="min-h-screen" />;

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
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card/80 px-3 backdrop-blur-md sm:px-5">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={t("shell.openMenu")}
            onClick={() => setMenuOpen(true)}
          >
            <Menu />
          </Button>
          <div className="flex-1" />
          <ThemeSwitcher />
          <LanguageSwitcher />
          <NotificationsBell />
          <UserMenu />
        </header>
        <main id="main" className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 p-3 sm:p-6">
          <RouteGuard>
            <React.Suspense fallback={<Spinner />}>{children}</React.Suspense>
          </RouteGuard>
        </main>
      </div>
    </div>
  );
}
