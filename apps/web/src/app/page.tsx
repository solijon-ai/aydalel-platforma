"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { Spinner } from "@/components/ui/states";
import { NAV } from "@/nav/config";
import { firstVisibleHref } from "@/nav/filter";

export default function Home() {
  const { status, access } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (status === "loading") return;
    if (status === "authenticated") router.replace(firstVisibleHref(NAV, access) ?? "/profile");
    else router.replace("/login");
  }, [status, access, router]);

  return <Spinner className="min-h-screen" />;
}
