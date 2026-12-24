"use client";

import type { MouseEvent, ReactNode } from "react";

import { botStartLink, pageCode } from "@/lib/bot";
import { currentAttribution, readConsent } from "@/lib/browser";

/**
 * Mijozlar botiga havola (`t.me/<bot>?start=site-<sahifa>`). Bosilganda shu brauzerning anonim
 * kaliti qo'shiladi (tashriflar va reklama manbasi bot orqali kelgan mijozga bog'lanadi);
 * tashrifchi kuzatuvni rad etgan bo'lsa — qo'shilmaydi.
 */
export function TelegramBotLink({
  username,
  page,
  className,
  title,
  children,
}: {
  username: string;
  /** Sahifa kodi; berilmasa — joriy yo'ldan (`pageCode`). */
  page?: string;
  className?: string;
  /** Sichqoncha ustida ko'rinadigan izoh. */
  title?: string;
  children: ReactNode;
}) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    const code = page ?? pageCode(window.location.pathname);
    const visitor = readConsent() === "denied" ? null : currentAttribution().visitor_id;
    event.currentTarget.href = botStartLink(username, code, visitor);
  }

  return (
    <a
      href={botStartLink(username, page ?? "page")}
      target="_blank"
      rel="noopener"
      className={className}
      title={title}
      onClick={onClick}
      data-tg-hide
    >
      {children}
    </a>
  );
}

export function TelegramIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M21.9 4.3c.3-1.3-.5-1.8-1.4-1.5L2.9 9.6c-1.2.5-1.2 1.2-.2 1.5l4.5 1.4 1.7 5.3c.2.6.4.8.9.8.4 0 .6-.2.9-.4l2.2-2.1 4.6 3.4c.8.5 1.4.2 1.6-.8l2.8-14.4ZM8.6 12.2l9.6-6.1c.5-.3.9-.1.5.2l-8 7.3-.3 3.3-1.8-4.7Z" />
    </svg>
  );
}
