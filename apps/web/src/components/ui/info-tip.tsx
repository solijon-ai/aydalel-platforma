"use client";

import * as Popover from "@radix-ui/react-popover";
import { CircleHelp } from "lucide-react";
import * as React from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { cn } from "@/lib/utils";

/**
 * "Bu nima?" — ko'rsatkich yoki blok yonidagi kichik savol belgisi. Bosilganda (yoki sichqoncha
 * ustiga kelganda) qisqa tushuntirish chiqadi. Direktor har raqam nimani anglatishini shu yerdan
 * biladi — alohida qo'llanma o'qishi shart emas.
 */
export function InfoTip({ text, className }: { text: React.ReactNode; className?: string }) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={t("common.whatIsThis")}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        className={cn(
          "inline-grid size-5 place-items-center rounded-full text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          className,
        )}
      >
        <CircleHelp className="size-3.5" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={6}
          className="z-50 max-w-72 rounded-lg border bg-card px-3 py-2 text-xs leading-relaxed text-foreground shadow-xl animate-fade-up"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
        >
          {text}
          <Popover.Arrow className="fill-card" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
