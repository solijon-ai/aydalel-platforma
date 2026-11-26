import { Component, type ErrorInfo, type ReactNode } from "react";
import { useI18n } from "../i18n";
import { isChunkLoadError } from "../lib/errors";
import { Button, Centered } from "./ui";

function Fallback({
  chunk,
  onRetry,
  onHome,
}: {
  chunk: boolean;
  onRetry: () => void;
  onHome: () => void;
}) {
  const { t } = useI18n();
  return (
    <Centered>
      <div className="notice" role="alert">
        <div className="notice-icon" aria-hidden="true">
          {chunk ? "📡" : "⚠️"}
        </div>
        <h2>{t(chunk ? "error.load_title" : "error.crash_title")}</h2>
        <p className="muted">{t(chunk ? "error.load_text" : "error.crash_text")}</p>
        <Button onClick={onRetry}>{t("common.retry")}</Button>
        <Button variant="plain" onClick={onHome}>
          {t("error.go_home")}
        </Button>
      </div>
    </Centered>
  );
}

interface Props {
  children: ReactNode;
  /** "Bosh sahifa" bosilganda (marshrutni almashtirish) — keyin chegara tozalanadi. */
  onHome: () => void;
}

interface State {
  error: unknown;
}

/**
 * Ekran chizishda yoki bo'lagini yuklashda xato bo'lsa butun ilova oq ekran bo'lib qolmasin:
 * tushunarli xabar va "Qayta urinish". Yuklanmagan bo'lak uchun sahifa qayta yuklanadi
 * (React.lazy muvaffaqiyatsiz importni eslab qoladi — qayta chizish yetarli emas).
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error("[tma] ekran xatosi", error, info.componentStack);
  }

  private retry = (): void => {
    if (isChunkLoadError(this.state.error)) window.location.reload();
    else this.setState({ error: null });
  };

  private home = (): void => {
    this.props.onHome();
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (this.state.error === null) return this.props.children;
    return (
      <Fallback
        chunk={isChunkLoadError(this.state.error)}
        onRetry={this.retry}
        onHome={this.home}
      />
    );
  }
}
