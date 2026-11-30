"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as React from "react";
import { isApiError } from "@/api/http";
import { AuthProvider } from "@/auth/AuthProvider";
import { ToastProvider, TopProgress } from "@/components/ui/toast";
import { I18nProvider } from "@/i18n/I18nProvider";

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: false,
        retry: (count, error) => {
          // 4xx — qayta urinish foydasiz.
          if (isApiError(error) && error.status >= 400 && error.status < 500) return false;
          return count < 2;
        },
      },
    },
  });
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(makeClient);
  return (
    <QueryClientProvider client={client}>
      <I18nProvider>
        <ToastProvider>
          <TopProgress />
          <AuthProvider>{children}</AuthProvider>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
