import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ApiError } from "./api/client";
import { App } from "./App";
import "./auth/session";
import { AuthProvider } from "./auth/AuthProvider";
import { ToastProvider } from "./components/toast";
import { I18nProvider, normalizeLang } from "./i18n";
import "./styles.css";
import { registerServiceWorker } from "./offline/serviceWorker";
import { initTelegram, telegramLanguage } from "./telegram/webapp";

initTelegram();
registerServiceWorker();

// Telegram boshlang'ich parametrlarni hash'da beradi (#tgWebAppData=...). SDK ularni
// allaqachon o'qib oldi — marshrutlash uchun hash'ni tozalaymiz.
if (window.location.hash.startsWith("#tgWebApp") || !window.location.hash) {
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/`);
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: true,
      retry: (count, error) =>
        count < 2 && (!(error instanceof ApiError) || error.isNetwork || error.status >= 500),
    },
    mutations: { retry: false },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider initial={normalizeLang(telegramLanguage())}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </I18nProvider>
  </StrictMode>,
);
