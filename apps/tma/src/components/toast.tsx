import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { haptic } from "../telegram/webapp";

type Tone = "ok" | "error" | "info";

interface ToastValue {
  show: (text: string, tone?: Tone) => void;
}

const ToastContext = createContext<ToastValue>({ show: () => undefined });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; tone: Tone; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((text: string, tone: Tone = "ok") => {
    if (tone === "ok") haptic.success();
    else if (tone === "error") haptic.error();
    if (timer.current) clearTimeout(timer.current);
    setToast({ text, tone, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), tone === "error" ? 4000 : 2200);
  }, []);
  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {toast && (
        <div key={toast.id} className={`toast toast-${toast.tone}`} role="status">
          {toast.text}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastValue {
  return useContext(ToastContext);
}
