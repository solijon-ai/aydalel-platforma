"use client";

/**
 * Film tugagach — suhbat oynasi (chat): "bot" salomlashadi, 3 ta savolni birma-bir beradi (maydon,
 * qavat, muddat), javob tugmalari bitta bosish. So'ng ism va telefon. Javoblar so'rov matniga
 * qo'shiladi (`extraMessage`) — menejer qo'ng'iroqdan oldin mijoz nimani xohlashini biladi.
 *
 * Oyna o'zi bir marta ochiladi: film oxirgi bosqichi (`[data-house-end]`) ekran o'rtasiga kelganda
 * (sessiyada bir marta; yopilsa qayta ochilmaydi). Filmdagi tugma (`[data-house-chat]`) va pastdagi
 * karta ham shu oynani ochadi. Modal emas: sahifa scroll bo'laveradi, Escape yopadi.
 *
 * Telefonda o'zi ochilganda — ekranni yopmaydigan kichik karta ("peek": salom + tugma); to'liq
 * oyna faqat bosilganda. Foydalanuvchi javob bermay sahifani uzoqqa aylantirsa, karta (va javobsiz
 * oyna) o'zi yopiladi — o'qishga xalaqit bermaydi; sahifadagi karta orqali qayta ochiladi.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";

import { LeadForm } from "../LeadForm";

type Planner = Dictionary["houses"]["planner"];
type Step = "area" | "floors" | "timing";
const STEPS: Step[] = ["area", "floors", "timing"];
const SEEN_KEY = "house-chat-seen";
const TYPING_MS = 650;
/** Javobsiz oyna shuncha ekran balandligi aylantirilgach yopiladi (telefon). */
const AWAY_SCREENS = 1.2;
type Mode = "closed" | "peek" | "open";

type Item =
  | { kind: "bot"; key: string; text: string; step?: Step }
  | { kind: "user"; key: string; text: string }
  | { kind: "form"; key: string };

function conversation(
  planner: Planner,
  answers: Partial<Record<Step, string>>,
  skipped: boolean,
): Item[] {
  const items: Item[] = [{ kind: "bot", key: "greeting", text: planner.greeting }];
  for (const step of STEPS) {
    if (skipped && !answers[step]) break;
    items.push({ kind: "bot", key: `q-${step}`, text: planner.questions[step].question, step });
    const answer = answers[step];
    if (!answer) break;
    items.push({ kind: "user", key: `a-${step}`, text: answer });
  }
  if (skipped || STEPS.every((step) => answers[step])) {
    items.push({ kind: "bot", key: "thanks", text: `${planner.thanks} ${planner.formTitle}` });
    items.push({ kind: "form", key: "form" });
  }
  return items;
}

export function HousePlanner({
  lang,
  labels,
  planner,
}: {
  lang: Locale;
  labels: Dictionary["form"];
  planner: Planner;
}) {
  const [mode, setMode] = useState<Mode>("closed");
  const open = mode === "open";
  const [answers, setAnswers] = useState<Partial<Record<Step, string>>>({});
  const [skipped, setSkipped] = useState(false);
  const [revealed, setRevealed] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const autoRef = useRef(false);

  const items = conversation(planner, answers, skipped);
  const botTotal = items.filter((item) => item.kind === "bot").length;
  const shownBots = Math.min(revealed, botTotal);
  const typing = open && shownBots < botTotal;

  // Ko'rinadigan qism: navbatdagi ochilmagan bot xabarigacha
  const visible: Item[] = [];
  let bots = 0;
  for (const item of items) {
    if (item.kind === "bot") {
      if (bots >= shownBots) break;
      bots += 1;
    }
    if (item.kind === "form" && bots < botTotal) break;
    visible.push(item);
  }
  const last = visible[visible.length - 1];
  const pending = !typing && last?.kind === "bot" && last.step ? last.step : null;

  const show = useCallback((auto = false) => {
    autoRef.current = true;
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* xususiy rejim — e'tiborsiz */
    }
    const phone = window.matchMedia("(max-width: 639px)").matches;
    setMode(auto && phone ? "peek" : "open");
  }, []);
  const answered = STEPS.some((step) => answers[step]);

  // Telefonda: javob berilmagan karta/oyna foydalanuvchi uzoqqa ketganda o'zi yopiladi
  useEffect(() => {
    if (mode === "closed" || answered) return;
    if (!window.matchMedia("(max-width: 639px)").matches) return;
    const anchor = window.scrollY;
    function onScroll() {
      if (Math.abs(window.scrollY - anchor) > window.innerHeight * AWAY_SCREENS) setMode("closed");
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [mode, answered]);

  // Oyna ochiq paytda pastki "Narxni bilish" tugmasi yashirinadi (ikkita suzuvchi blok ustma-ust)
  useEffect(() => {
    const root = document.documentElement;
    if (mode === "closed") delete root.dataset.chatOpen;
    else root.dataset.chatOpen = "";
    return () => {
      delete root.dataset.chatOpen;
    };
  }, [mode]);

  // "Bot yozmoqda…" → keyingi xabar
  useEffect(() => {
    if (!open || revealed >= botTotal) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(
      () => setRevealed((r) => Math.min(r + 1, botTotal)),
      reduced ? 0 : TYPING_MS,
    );
    return () => window.clearTimeout(timer);
  }, [open, revealed, botTotal]);

  // Yangi xabar — pastga
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [visible.length, typing, open]);

  // Film oxiri ko'ringanda bir marta o'zi ochiladi; filmdagi tugma ham ochadi
  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {
      /* sessionStorage yo'q */
    }
    // Oxirgi bosqich ekran o'rtasiga yetdi (yoki undan o'tib ketildi) → 1 s dan keyin ochiladi;
    // tez scroll'da ham o'tkazib yuborilmaydi, orqaga qaytilsa kutish bekor
    const end = document.querySelector("[data-house-end]");
    let timer = 0;
    let armed = false;
    function onScroll() {
      if (!end || autoRef.current) return;
      const r = end.getBoundingClientRect();
      const reached = r.top + r.height / 2 < window.innerHeight * 0.6;
      if (reached && !armed) {
        armed = true;
        timer = window.setTimeout(() => {
          if (!autoRef.current) show(true);
          window.removeEventListener("scroll", onScroll);
        }, 1000);
      } else if (!reached && armed) {
        armed = false;
        window.clearTimeout(timer);
      }
    }
    if (end && !seen) {
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }

    function onClick(event: MouseEvent) {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest("[data-house-chat]")) return;
      event.preventDefault();
      show();
    }
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
      document.removeEventListener("click", onClick);
    };
  }, [show]);

  // Escape yopadi
  useEffect(() => {
    if (mode === "closed") return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMode("closed");
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mode]);

  // Ochilganda fokus oynaga (o'zi ochilganda emas — o'qiyotgan odamni bezovta qilmaydi)
  const openFromClick = () => {
    show();
    window.setTimeout(() => panelRef.current?.focus(), 0);
  };

  function answer(step: Step, option: string) {
    setAnswers((prev) => ({ ...prev, [step]: option }));
  }

  function back() {
    const lastStep = [...STEPS].reverse().find((step) => answers[step]);
    if (skipped) {
      setSkipped(false);
    } else if (lastStep) {
      setAnswers((prev) => {
        const next = { ...prev };
        delete next[lastStep];
        return next;
      });
    }
    // Bitta bot xabari (keyingi savol yoki rahmat) olib tashlandi
    setRevealed((r) => Math.max(1, Math.min(r, botTotal - 1)));
  }

  const summary = STEPS.filter((step) => answers[step])
    .map((step) => `${planner.questions[step].label}: ${answers[step]}`)
    .join("; ");
  const canBack = skipped || STEPS.some((step) => answers[step]);

  return (
    <>
      {/* Sahifadagi karta — oynani ochadi */}
      <div
        id="house-planner"
        className="scroll-mt-24 overflow-hidden rounded-3xl bg-ink text-white ring-1 ring-black/5"
      >
        <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_auto] lg:gap-12">
          <div>
            <p className="eyebrow text-accent-light">{planner.eyebrow}</p>
            <h3 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              {planner.title}
            </h3>
            <p className="mt-4 max-w-xl leading-relaxed text-white/75">{planner.text}</p>
            <ul className="mt-6 hidden gap-2 text-sm text-white/80 sm:grid">
              {planner.points.map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <span
                    aria-hidden
                    className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent-light"
                  />
                  {point}
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={openFromClick}
            aria-haspopup="dialog"
            aria-expanded={open}
            className="btn-primary justify-self-start"
          >
            {planner.open} →
          </button>
        </div>
      </div>

      {mode === "peek" ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="house-peek-title"
          className="house-chat fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex items-start gap-3 rounded-2xl bg-ink p-3 pr-1.5 text-white shadow-[0_12px_32px_rgb(0_0_0/0.35)] ring-1 ring-white/10"
        >
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-full bg-accent font-display"
          >
            ⌂
          </span>
          <div className="min-w-0 flex-1">
            <p id="house-peek-title" className="text-sm font-semibold">
              {planner.chatTitle}
            </p>
            <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-white/70">
              {planner.greeting}
            </p>
            <button
              type="button"
              onClick={openFromClick}
              className="mt-2.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light"
            >
              {planner.open} →
            </button>
          </div>
          <button
            type="button"
            onClick={() => setMode("closed")}
            aria-label={planner.close}
            className="grid size-9 shrink-0 place-items-center rounded-full text-xl text-white/70 focus-visible:outline-2 focus-visible:outline-accent-light"
          >
            ×
          </button>
        </div>
      ) : null}

      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby="house-chat-title"
          tabIndex={-1}
          className="house-chat fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col overflow-hidden rounded-t-3xl bg-surface text-stone-ink shadow-[0_-12px_40px_rgb(0_0_0/0.25)] outline-none sm:inset-x-auto sm:bottom-5 sm:right-5 sm:max-h-[min(40rem,calc(100dvh-2.5rem))] sm:w-[24rem] sm:rounded-3xl sm:shadow-[0_20px_60px_rgb(0_0_0/0.3)]"
        >
          <header className="flex items-center gap-3 bg-ink px-5 py-4 text-white">
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-full bg-accent font-display text-lg"
            >
              ⌂
            </span>
            <div className="min-w-0 flex-1">
              <p id="house-chat-title" className="truncate font-semibold">
                {planner.chatTitle}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-white/65">
                <span aria-hidden className="size-1.5 rounded-full bg-whatsapp" />
                {typing ? `${planner.typing}…` : planner.chatNote}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMode("closed")}
              aria-label={planner.close}
              className="grid size-9 place-items-center rounded-full text-xl text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-light"
            >
              ×
            </button>
          </header>

          <div
            ref={listRef}
            aria-live="polite"
            className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain bg-stone-paper px-4 py-4"
          >
            {visible.map((item) =>
              item.kind === "bot" ? (
                <p
                  key={item.key}
                  className="chat-bubble max-w-[85%] rounded-2xl rounded-bl-md bg-surface px-4 py-2.5 text-[0.95rem] leading-snug shadow-sm"
                >
                  {item.text}
                </p>
              ) : item.kind === "user" ? (
                <p
                  key={item.key}
                  className="chat-bubble ml-auto max-w-[80%] rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-[0.95rem] leading-snug text-white"
                >
                  {item.text}
                </p>
              ) : (
                <div key={item.key} className="chat-bubble rounded-2xl bg-surface p-4 shadow-sm">
                  <LeadForm
                    lang={lang}
                    labels={labels}
                    kind="house_request"
                    fields={["city"]}
                    extraMessage={summary ? `${planner.messagePrefix}: ${summary}` : undefined}
                    submitLabel={planner.submit}
                  />
                </div>
              ),
            )}
            {typing ? (
              <p
                className="flex w-16 items-center justify-center gap-1 rounded-2xl rounded-bl-md bg-surface px-4 py-3 shadow-sm"
                aria-label={`${planner.typing}…`}
              >
                <span className="chat-dot" />
                <span className="chat-dot" />
                <span className="chat-dot" />
              </p>
            ) : null}
          </div>

          {pending || canBack ? (
            <div className="border-t border-stone-mid/15 bg-surface px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              {pending ? (
                <div className="flex flex-wrap gap-2">
                  {planner.questions[pending].options.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => answer(pending, option)}
                      className="rounded-full border border-accent/50 px-3.5 py-2 text-sm font-medium text-stone-ink transition hover:border-accent hover:bg-accent hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {option}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="mt-2 flex justify-between gap-3 text-xs text-stone-mid">
                {canBack ? (
                  <button type="button" onClick={back} className="hover:text-stone-ink">
                    ← {planner.back}
                  </button>
                ) : (
                  <span />
                )}
                {pending ? (
                  <button
                    type="button"
                    onClick={() => setSkipped(true)}
                    className="underline-offset-4 hover:text-stone-ink hover:underline"
                  >
                    {planner.skip}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
