"use client";

import { ChevronDown, LogOut, UserRound } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { useRouter } from "next/navigation";
import { useAuth } from "@/auth/AuthProvider";
import { markManualLogout } from "@/auth/logoutIntent";
import { Button } from "@/components/ui/button";
import {
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
  DropdownTrigger,
} from "@/components/ui/dropdown";
import { useI18n } from "@/i18n/I18nProvider";

export function UserMenu() {
  const { me, logout } = useAuth();
  const { t, te } = useI18n();
  const router = useRouter();
  if (!me) return null;
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <Button
          variant="ghost"
          className="group h-10 max-w-60 gap-2.5 rounded-full py-1 pl-1 pr-2 hover:bg-muted data-[state=open]:bg-muted"
        >
          <Avatar name={me.display_name} className="size-8 text-[11px] ring-card" />
          <span className="hidden min-w-0 text-left leading-tight sm:block">
            <span className="block truncate text-sm font-semibold">{me.display_name}</span>
            <span className="block truncate text-[11px] font-normal text-muted-foreground">
              {me.roles.map((r) => te("role", r)).join(", ")}
            </span>
          </span>
          <ChevronDown className="hidden text-muted-foreground transition-transform group-data-[state=open]:rotate-180 sm:block" />
        </Button>
      </DropdownTrigger>
      <DropdownContent>
        <DropdownLabel>
          <span className="flex items-center gap-3 py-1">
            <Avatar name={me.display_name} className="size-10 text-sm ring-card" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-foreground">
                {me.display_name}
              </span>
              <span className="block truncate">{me.tenant.name}</span>
            </span>
          </span>
        </DropdownLabel>
        <DropdownSeparator />
        <DropdownItem onSelect={() => router.push("/profile")}>
          <UserRound />
          {t("shell.profile")}
        </DropdownItem>
        <DropdownItem
          onSelect={() => {
            markManualLogout();
            void logout().then(() => router.replace("/login"));
          }}
        >
          <LogOut />
          {t("shell.logout")}
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}
