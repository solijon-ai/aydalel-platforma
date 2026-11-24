"use client";

import { X } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

type Tone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  tone: Tone;
  text: string;
}

interface ToastApi {
  success: (text: string) => void;
  error: (text: string) => void;
  info: (text: string) => void;
}

const ToastContext = React.createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const counter = React.useRef(0);

  const remove = React.useCallback((id: number) => {
    setItems((list) => list.filter((i) => i.id !== id));
  }, []);

  const push = React.useCallback(
    (tone: Tone, text: string) => {
      counter.current += 1;
      const id = counter.current;
      setItems((list) => [...list.slice(-3), { id, tone, text }]);
      window.setTimeout(() => remove(id), tone === "error" ? 7000 : 4000);
    },
    [remove],
  );

  const api = React.useMemo<ToastApi>(
    () => ({
      success: (text) => push("success", text),
      error: (text) => push("error", text),
      info: (text) => push("info", text),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex items-start gap-2 rounded-md border px-3 py-2 text-sm shadow-lg",
              item.tone === "success" && "border-success/40 bg-card",
              item.tone === "error" && "border-destructive/40 bg-card text-destructive",
              item.tone === "info" && "bg-card",
            )}
          >
            <span className="flex-1">{item.text}</span>
            <button
              type="button"
              onClick={() => remove(item.id)}
              className="text-muted-foreground hover:text-foreground"
              aria-label="×"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast: ToastProvider yo'q");
  return ctx;
}
