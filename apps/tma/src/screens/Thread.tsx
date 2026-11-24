import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "wouter";
import { api } from "../api/client";
import { invalidateLists, useContact, useItem, useReplyTemplates } from "../api/queries";
import type { Conversation, Message, Page } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { go, Screen } from "../components/nav";
import { useToast } from "../components/toast";
import { Button, Chip, ErrorBox, errorText, Sheet, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { formatDateTime } from "../lib/time";
import { haptic } from "../telegram/webapp";
import { WaitBadge } from "./Inbox";

function Bubble({ m, showOriginal }: { m: Message; showOriginal: boolean }) {
  const { lang } = useI18n();
  const translations = (m.translations ?? {}) as Record<string, string>;
  const translated = translations[lang];
  const outbound = m.direction === "outbound" || m.direction === "out";
  const text = !showOriginal && translated && m.language !== lang ? translated : m.body;
  return (
    <div className={`bubble ${outbound ? "bubble-out" : "bubble-in"}`}>
      <div className="bubble-text">{text}</div>
      {!showOriginal && translated && m.language !== lang && (
        <div className="bubble-original">{m.body}</div>
      )}
      <div className="bubble-meta">
        {m.author_kind === "ai" ? "AI · " : ""}
        {formatDateTime(m.sent_at ?? m.created_at, lang)}
        {m.status === "failed" ? " · ⚠" : ""}
      </div>
    </div>
  );
}

export default function Thread() {
  const { id = "" } = useParams<{ id: string }>();
  const { t, pick } = useI18n();
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState("");
  const [translate, setTranslate] = useState(true);
  const [showOriginal, setShowOriginal] = useState(false);
  const [templates, setTemplates] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const conv = useItem<Conversation>("conversations", id);
  const contact = useContact(conv.data?.contact_id);
  const canReply = can("inbox.reply");
  const tpl = useReplyTemplates(templates);

  const messagesKey = ["messages", id];
  const messages = useInfiniteQuery({
    queryKey: messagesKey,
    queryFn: ({ pageParam }) =>
      api.get<Page<Message>>(`/conversations/${id}/messages`, { cursor: pageParam, limit: 30 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    refetchInterval: 10_000,
  });
  // API eng yangisidan boshlab qaytaradi — ekranda eskisidan yangisiga.
  const ordered = useMemo(
    () => (messages.data?.pages.flatMap((p) => p.items) ?? []).slice().reverse(),
    [messages.data],
  );
  const lastId = ordered[ordered.length - 1]?.id;

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lastId]);

  const unread = conv.data?.unread_count ?? 0;
  useEffect(() => {
    if (!unread) return;
    void api.post(`/conversations/${id}/read`).then(() => invalidateLists(qc, "conversations"));
  }, [id, unread, qc]);

  const send = useMutation({
    mutationFn: (body: string) =>
      api.post<Message>(`/conversations/${id}/messages`, { text: body, translate }),
    onSuccess: () => {
      haptic.success();
      setText("");
      void qc.invalidateQueries({ queryKey: messagesKey });
      void invalidateLists(qc, "conversations");
    },
    onError: (e) => toast.show(errorText(e, t("error.generic")), "error"),
  });

  const submit = () => {
    const body = text.trim();
    if (body && !send.isPending) send.mutate(body);
  };

  const title = contact.data?.full_name ?? t("inbox.unknown_contact");

  return (
    <Screen
      title={title}
      back="/inbox"
      actions={
        conv.data?.deal_id ? (
          <button
            type="button"
            className="link-btn"
            onClick={() => go(`/deals/${conv.data!.deal_id}`)}
          >
            {t("inbox.open_deal")}
          </button>
        ) : conv.data?.contact_id ? (
          <button
            type="button"
            className="link-btn"
            onClick={() => go(`/contacts/${conv.data!.contact_id}`)}
          >
            {t("inbox.open_contact")}
          </button>
        ) : undefined
      }
    >
      <div className="thread-tools">
        <WaitBadge since={conv.data?.awaiting_since} />
        <Chip active={!showOriginal} onClick={() => setShowOriginal(!showOriginal)}>
          {showOriginal ? t("inbox.show_translation") : t("inbox.show_original")}
        </Chip>
      </div>
      {messages.hasNextPage && (
        <Button
          variant="plain"
          busy={messages.isFetchingNextPage}
          onClick={() => void messages.fetchNextPage()}
        >
          {t("inbox.older")}
        </Button>
      )}
      {messages.isLoading && <Spinner />}
      {messages.error && (
        <ErrorBox error={messages.error} onRetry={() => void messages.refetch()} />
      )}
      <div className="thread">
        {ordered.map((m) => (
          <Bubble key={m.id} m={m} showOriginal={showOriginal} />
        ))}
        <div ref={bottom} />
      </div>

      {canReply && (
        <div className="composer">
          <div className="composer-tools">
            <Chip onClick={() => setTemplates(true)}>{t("inbox.templates")}</Chip>
            <Chip active={translate} onClick={() => setTranslate(!translate)}>
              {translate ? t("inbox.translate_on") : t("inbox.translate_off")}
            </Chip>
          </div>
          <div className="composer-row">
            <textarea
              className="input composer-input"
              rows={1}
              value={text}
              placeholder={t("inbox.placeholder")}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <button
              type="button"
              className="send-btn"
              disabled={!text.trim() || send.isPending}
              onClick={submit}
              aria-label={t("inbox.send")}
            >
              ➤
            </button>
          </div>
        </div>
      )}

      {templates && (
        <Sheet open onClose={() => setTemplates(false)} title={t("inbox.templates")}>
          {tpl.isLoading && <Spinner />}
          <div className="list">
            {(tpl.data?.items ?? []).map((tp) => (
              <button
                key={tp.id}
                type="button"
                className="row row-button"
                onClick={() => {
                  const body = pick(tp.body as Record<string, string>);
                  setText((prev) => (prev ? `${prev} ${body}` : body));
                  setTemplates(false);
                }}
              >
                <span className="row-main">
                  <span className="row-title">{tp.title}</span>
                  <span className="row-sub clamp-2">{pick(tp.body as Record<string, string>)}</span>
                </span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </Screen>
  );
}
