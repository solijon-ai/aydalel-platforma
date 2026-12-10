"use client";

import { MoreHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownSeparator,
  DropdownTrigger,
} from "@/components/ui/dropdown";
import { useI18n } from "@/i18n/I18nProvider";

export interface RowAction {
  key: string;
  label: string;
  icon?: LucideIcon;
  /** Havola (kartaga o'tish) yoki amal — bittasi */
  href?: string;
  onSelect?: () => void;
  /** Xavfli amal (o'chirish): qizil, ro'yxat oxirida ajratib ko'rsatiladi. Tasdiqni chaqiruvchi so'raydi. */
  destructive?: boolean;
}

/**
 * Qator amallari "…" menyusida: o'chirish tugmasi har qatorda ochiq turmaydi (tasodifan bosib
 * yuborilmasin), xavfli amal menyu oxirida qizil rangda.
 */
export function RowActionsMenu({ actions }: { actions: readonly RowAction[] }) {
  const { t } = useI18n();
  if (actions.length === 0) return null;
  const safe = actions.filter((a) => !a.destructive);
  const danger = actions.filter((a) => a.destructive);
  const item = (a: RowAction) => {
    const Icon = a.icon;
    const content = (
      <>
        {Icon ? <Icon aria-hidden /> : null}
        {a.label}
      </>
    );
    if (a.href) {
      return (
        <DropdownItem key={a.key} asChild>
          <Link href={a.href}>{content}</Link>
        </DropdownItem>
      );
    }
    return (
      <DropdownItem
        key={a.key}
        onSelect={() => a.onSelect?.()}
        className={
          a.destructive
            ? "text-destructive data-[highlighted]:bg-destructive/10 [&_svg]:text-destructive"
            : undefined
        }
      >
        {content}
      </DropdownItem>
    );
  };
  return (
    <Dropdown modal={false}>
      <DropdownTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("list.moreActions")}>
          <MoreHorizontal />
        </Button>
      </DropdownTrigger>
      <DropdownContent className="min-w-44">
        {safe.map(item)}
        {safe.length > 0 && danger.length > 0 ? <DropdownSeparator /> : null}
        {danger.map(item)}
      </DropdownContent>
    </Dropdown>
  );
}
