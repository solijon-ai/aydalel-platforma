"use client";

import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from "lucide-react";
import * as React from "react";
import { Toaster, toast } from "sonner";
import { useI18n } from "@/i18n/I18nProvider";
import { readThemeChoice, resolveTheme, subscribeTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Bildirishnomalar — shadcn tavsiya qiladigan Sonner ustida. Eski API (`useToast().success(...)`)
 * saqlangan: 70+ joy o'zgarmaydi. Qo'shimcha: `promise` — "Saqlanmoqda… → Saqlandi" bitta toastda.
 */
interface ToastApi {
  success: (text: string, description?: string) => void;
  error: (text: string, description?: string) => void;
  info: (text: string, description?: string) => void;
  warning: (text: string, description?: string) => void;
  promise: <T>(
    work: Promise<T>,
    texts: { loading: string; success: string; error: string },
  ) => Promise<T>;
}

const API: ToastApi = {
  success: (text, description) => void toast.success(text, { description }),
  error: (text, description) => void toast.error(text, { description, duration: 7000 }),
  info: (text, description) => void toast.info(text, { description }),
  warning: (text, description) => void toast.warning(text, { description }),
  promise: (work, texts) => {
    toast.promise(work, texts);
    return work;
  },
};

function useResolvedTheme(): "light" | "dark" {
  return React.useSyncExternalStore(
    subscribeTheme,
    () =>
      resolveTheme(readThemeChoice(), window.matchMedia("(prefers-color-scheme: dark)").matches),
    () => "light",
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const theme = useResolvedTheme();
  const { t } = useI18n();
  return (
    <>
      {children}
      <Toaster
        theme={theme}
        position="bottom-right"
        richColors
        closeButton
        expand={false}
        visibleToasts={4}
        containerAriaLabel={t("toast.region")}
        icons={{
          success: <CircleCheck className="size-4" />,
          error: <CircleAlert className="size-4" />,
          info: <Info className="size-4" />,
          warning: <TriangleAlert className="size-4" />,
          loading: <LoaderCircle className="size-4 animate-spin" />,
        }}
        toastOptions={{
          classNames: {
            toast: "!rounded-xl !border !shadow-lg font-sans",
            title: "!text-sm !font-medium",
            description: "!text-xs",
          },
        }}
      />
    </>
  );
}

export function useToast(): ToastApi {
  return API;
}

/**
 * Sahifa tepasidagi ingichka yuklanish chizig'i: istalgan so'rov yoki saqlash ketayotganda.
 * Kichik kechikish bilan chiqadi — tez javoblarda miltillamaydi.
 */
export function TopProgress() {
  const fetching = useIsFetching();
  const mutating = useIsMutating();
  const busy = fetching + mutating > 0;
  // Kechikish CSS'da (transition-delay): 250 ms dan tez tugagan so'rovda chiziq ko'rinmaydi
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none fixed inset-x-0 top-0 z-[70] h-0.5 overflow-hidden transition-opacity",
        busy ? "opacity-100 delay-250 duration-200" : "opacity-0 duration-300",
      )}
    >
      {busy ? (
        <div className="h-full w-1/3 animate-[top-progress_1.1s_ease-in-out_infinite] rounded-full bg-primary" />
      ) : null}
    </div>
  );
}
