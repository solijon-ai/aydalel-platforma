"use client";

import { ChevronDown, LogOut, UserRound } from "lucide-react";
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
        <Button variant="ghost" className="max-w-48 px-2">
          <UserRound />
          <span className="hidden truncate sm:inline">{me.display_name}</span>
          <ChevronDown className="hidden sm:block" />
        </Button>
      </DropdownTrigger>
      <DropdownContent>
        <DropdownLabel>
          <span className="block font-medium text-foreground">{me.display_name}</span>
          <span className="block">{me.roles.map((r) => te("role", r)).join(", ")}</span>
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
