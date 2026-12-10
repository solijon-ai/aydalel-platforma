"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bot,
  Globe,
  Camera,
  Languages,
  MessageCircle,
  MessagesSquare,
  Phone,
  PlugZap,
  Send,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useResourceAll, useResourceItem, useResourceList } from "@/api/hooks";
import type { Conversation, Message } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DateText } from "@/components/data/display";
import { RefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import { Checkbox, Select, Textarea } from "@/components/ui/input";
import { Badge, Card, PageHeader, Tabs } from "@/components/ui/misc";
import { EmptyState, ErrorState, InlineError, LoadMore, Spinner } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { cn, localized } from "@/lib/utils";

type Filter = "open" | "awaiting" | "all";

/** Kanal turi bo'yicha belgi va yumshoq rang (ro'yxatda kanalni bir qarashda ajratish uchun). */
const CHANNEL_LOOK: Record<string, { icon: LucideIcon; tone: string }> = {
  instagram: { icon: Camera, tone: "--color-tone-rose" },
  facebook: { icon: MessageCircle, tone: "--color-brand" },
  telegram: { icon: Send, tone: "--color-tone-sky" },
  whatsapp: { icon: Phone, tone: "--color-tone-teal" },
  site: { icon: Globe, tone: "--color-tone-violet" },
};

function ChannelBadge({ kind }: { kind: string | null | undefined }) {
  const look = (kind && CHANNEL_LOOK[kind]) || { icon: MessagesSquare, tone: "--color-brand" };
  const Icon = look.icon;
  return (
    <span
      aria-hidden
      className="grid size-10 shrink-0 place-items-center rounded-full text-white shadow-sm"
      style={{
        background: `linear-gradient(140deg, color-mix(in oklch, var(${look.tone}) 88%, white), color-mix(in oklch, var(${look.tone}) 78%, black))`,
      }}
    >
      <Icon className="size-4.5" />
    </span>
  );
}

function ConversationList({
  selected,
  onSelect,
}: {
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const { t, te } = useI18n();
  const { can } = useAuth();
  const [filter, setFilter] = React.useState<Filter>("open");
  const params =
    filter === "open"
      ? { status: "open" }
      : filter === "awaiting"
        ? { status: "open", awaiting_since__gte: "2000-01-01T00:00:00Z" }
        : {};
  const list = useResourceList("conversations", params, { limit: 30 });
  const channels = useResourceAll("channels");
  const channelName = (id: string | null | undefined) => channels.data?.find((c) => c.id === id);

  const refetch = list.refetch;
  React.useEffect(() => {
    const timer = window.setInterval(() => void refetch(), 20_000);
    return () => window.clearInterval(timer);
  }, [refetch]);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b p-2">
        <Tabs<Filter>
          value={filter}
          onChange={setFilter}
          items={[
            { value: "open", label: t("inbox.open") },
            { value: "awaiting", label: t("inbox.awaiting") },
            { value: "all", label: t("common.all") },
          ]}
        />
      </div>
      <div className="flex-1 overflow-y-auto">
        {list.isPending ? (
          <Spinner />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : list.items.length === 0 ? (
          channels.isSuccess && !channels.data.some((c) => c.status === "active") ? (
            // Hech bir kanal ulanmagan: "suhbat yo'q" emas, sababi va yechimi ko'rsatiladi
            <EmptyState
              icon={PlugZap}
              title={t("inbox.noChannels")}
              description={t("inbox.noChannelsHint")}
              action={
                can("inbox.manage") ? (
                  <Button size="sm" asChild>
                    <Link href="/settings/channels">
                      <PlugZap />
                      {t("inbox.connectChannel")}
                    </Link>
                  </Button>
                ) : null
              }
            />
          ) : (
            <EmptyState
              icon={MessagesSquare}
              title={t("inbox.noConversations")}
              description={t("inbox.noConversationsHint")}
            />
          )
        ) : (
          <ul>
            {list.items.map((c) => {
              const ch = channelName(c.channel_id);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(c.id)}
                    aria-current={selected === c.id ? "true" : undefined}
                    className={cn(
                      "flex w-full items-start gap-3 border-b border-l-2 border-l-transparent px-3 py-3 text-left text-sm transition-colors hover:bg-muted/70",
                      selected === c.id && "border-l-[var(--color-brand)] bg-accent",
                    )}
                  >
                    <ChannelBadge kind={ch?.kind} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-center justify-between gap-2">
                        <span
                          className={cn("truncate", (c.unread_count ?? 0) > 0 && "font-semibold")}
                        >
                          {c.contact_id ? (
                            <RefName resource="contacts" id={c.contact_id} link={false} />
                          ) : (
                            t("inbox.unknownContact")
                          )}
                        </span>
                        {(c.unread_count ?? 0) > 0 ? (
                          <Badge tone="primary">{c.unread_count}</Badge>
                        ) : null}
                      </span>
                      <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="truncate">
                          {ch ? `${ch.name} · ${te("channelKind", ch.kind)}` : "—"}
                        </span>
                        <DateText value={c.last_message_at} time />
                      </span>
                      {c.awaiting_since ? (
                        <span className="text-xs text-warning">
                          {t("inbox.awaitingSince")} <DateText value={c.awaiting_since} time />
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <LoadMore {...list} />
      </div>
    </div>
  );
}

function MessageBubble({ message, lang }: { message: Message; lang: string }) {
  const { t } = useI18n();
  const inbound = message.direction === "inbound" || message.direction === "in";
  const translated =
    message.translations &&
    typeof (message.translations as Record<string, unknown>)[lang] === "string"
      ? ((message.translations as Record<string, string>)[lang] as string)
      : null;
  return (
    <li className={cn("flex", inbound ? "justify-start" : "justify-end")}>
      <div
        className={cn(
          "max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-xs sm:max-w-[70%]",
          inbound ? "bg-card border" : "bg-primary text-primary-foreground",
          message.status === "failed" && "border border-destructive",
        )}
      >
        {message.author_kind === "ai" || message.author_kind === "bot" ? (
          <span className="mb-1 flex items-center gap-1 text-xs opacity-80">
            <Bot className="size-3" /> {t("inbox.ai")}
          </span>
        ) : null}
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{translated ?? message.body}</p>
        {translated && translated !== message.body ? (
          <p className="mt-1 whitespace-pre-wrap border-t border-current/20 pt-1 text-xs opacity-75">
            <Languages className="mr-1 inline size-3" />
            {message.body}
          </p>
        ) : null}
        <p className="mt-1 text-right text-[11px] opacity-70">
          <DateText value={message.sent_at ?? message.created_at} time />
          {message.status === "failed" ? ` · ${t("inbox.failed")}` : ""}
        </p>
      </div>
    </li>
  );
}

function Thread({ conversation, onBack }: { conversation: Conversation; onBack: () => void }) {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [text, setText] = React.useState("");
  const [translate, setTranslate] = React.useState(true);
  const templates = useResourceAll("reply-templates", {}, { enabled: can("inbox.read") });
  const bottomRef = React.useRef<HTMLDivElement>(null);
  const id = conversation.id;

  const messages = useInfiniteQuery({
    queryKey: ["messages", id],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/api/v1/conversations/{conversation_id}/messages", {
          params: { path: { conversation_id: id }, query: { limit: 50, cursor: pageParam } },
        }),
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    refetchInterval: 15_000,
  });

  const markRead = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/api/v1/conversations/{conversation_id}/read", {
          params: { path: { conversation_id: id } },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["conversations"] }),
  });
  const markReadNow = markRead.mutate;
  const unread = conversation.unread_count ?? 0;
  React.useEffect(() => {
    if (unread > 0) markReadNow();
  }, [id, unread, markReadNow]);

  const send = useMutation({
    mutationFn: (body: string) =>
      unwrap(
        api.POST("/api/v1/conversations/{conversation_id}/messages", {
          params: { path: { conversation_id: id } },
          body: { text: body, translate },
        }),
      ),
    onSuccess: async () => {
      setText("");
      await qc.invalidateQueries({ queryKey: ["messages", id] });
      await qc.invalidateQueries({ queryKey: ["conversations"] });
    },
  });

  const ordered = React.useMemo(
    () => [...(messages.data?.pages.flatMap((p) => p.items) ?? [])].reverse(),
    [messages.data],
  );

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [ordered.length]);

  const canReply = can("inbox.reply");

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label={t("common.back")}
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">
            {conversation.contact_id ? (
              <RefName resource="contacts" id={conversation.contact_id} />
            ) : (
              t("inbox.unknownContact")
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            {conversation.language ? `${t("field.language")}: ${conversation.language}` : null}
            {conversation.handler === "ai" ? ` · ${t("inbox.handledByAi")}` : null}
          </p>
        </div>
        {conversation.deal_id ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/deals/${conversation.deal_id}`}>{t("inbox.openDeal")}</Link>
          </Button>
        ) : null}
      </header>
      <div className="flex-1 overflow-y-auto bg-muted/30 p-3">
        {messages.hasNextPage ? (
          <div className="mb-2 flex justify-center">
            <Button
              size="sm"
              variant="outline"
              loading={messages.isFetchingNextPage}
              onClick={() => void messages.fetchNextPage()}
            >
              {t("inbox.older")}
            </Button>
          </div>
        ) : null}
        {messages.isPending ? (
          <Spinner />
        ) : messages.isError ? (
          <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />
        ) : ordered.length === 0 ? (
          <EmptyState title={t("inbox.noMessages")} />
        ) : (
          <ul className="flex flex-col gap-2">
            {ordered.map((m) => (
              <MessageBubble key={m.id} message={m} lang={lang} />
            ))}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>
      {canReply ? (
        <form
          className="flex flex-col gap-2 border-t p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) send.mutate(text.trim());
          }}
        >
          <InlineError error={send.error} />
          <label className="sr-only" htmlFor="reply">
            {t("inbox.reply")}
          </label>
          <Textarea
            id="reply"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("inbox.replyPlaceholder")}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) {
                e.preventDefault();
                // Yuborilayotganda qayta bosilsa mijozga ikki marta ketmasin
                if (!send.isPending) send.mutate(text.trim());
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            {(templates.data ?? []).length > 0 ? (
              <label className="flex items-center gap-1 text-sm">
                <span className="sr-only">{t("nav.replyTemplates")}</span>
                <Select
                  className="h-8 w-48 text-xs"
                  value=""
                  onChange={(e) => {
                    const tpl = templates.data?.find((x) => x.id === e.target.value);
                    if (tpl)
                      setText((prev) => (prev ? `${prev}\n` : "") + localized(tpl.body, lang, ""));
                  }}
                >
                  <option value="">{t("inbox.template")}</option>
                  {(templates.data ?? []).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.shortcut ? `/${tpl.shortcut} · ` : ""}
                      {tpl.title}
                    </option>
                  ))}
                </Select>
              </label>
            ) : null}
            <Checkbox
              checked={translate}
              onChange={(e) => setTranslate(e.target.checked)}
              label={t("inbox.translate")}
            />
            <div className="flex-1" />
            <Button type="submit" loading={send.isPending} disabled={!text.trim()}>
              <Send />
              {t("inbox.send")}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function InboxInner() {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selected = params.get("conversation");
  const conversation = useResourceItem("conversations", selected);

  const select = (id: string | null) => {
    router.replace(id ? `${pathname}?conversation=${id}` : pathname, { scroll: false });
  };

  return (
    <div>
      <PageHeader title={t("nav.inbox")} description={t("inbox.description")} />
      <Card className="grid h-[calc(100vh-13rem)] animate-fade-up rounded-2xl shadow-card min-h-[28rem] overflow-hidden lg:grid-cols-[22rem_1fr]">
        <div className={cn("min-h-0 border-r", selected && "hidden lg:block")}>
          <ConversationList selected={selected} onSelect={select} />
        </div>
        <div className={cn("min-h-0", !selected && "hidden lg:block")}>
          {!selected ? (
            <EmptyState
              icon={MessagesSquare}
              title={t("inbox.select")}
              description={t("inbox.selectHint")}
              className="h-full justify-center bg-gradient-to-b from-[var(--color-brand)]/[0.04] to-transparent"
            />
          ) : conversation.isPending ? (
            <Spinner />
          ) : conversation.isError ? (
            <ErrorState error={conversation.error} />
          ) : (
            <Thread conversation={conversation.data} onBack={() => select(null)} />
          )}
        </div>
      </Card>
    </div>
  );
}

export default function InboxPage() {
  return (
    <React.Suspense fallback={<Spinner />}>
      <InboxInner />
    </React.Suspense>
  );
}
