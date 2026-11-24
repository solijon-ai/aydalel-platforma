import { useList } from "./queries";
import type { Conversation } from "./types";

export const INBOX_QUERY = { status: "open", limit: 100 } as const;

/** Mening ochiq suhbatlarim (backend `inbox.read` doirasi bo'yicha filtrlaydi). */
export function useConversations(enabled = true) {
  return useList<Conversation>("conversations", INBOX_QUERY, {
    enabled,
    refetchInterval: 30_000,
  });
}

export function useInboxUnread(enabled: boolean): number {
  const { data } = useConversations(enabled);
  return (data?.items ?? []).reduce((sum, c) => sum + (c.unread_count ?? 0), 0);
}

/** Avval o'qilmaganlar, keyin eng uzoq kutayotganlar, keyin oxirgi xabar bo'yicha. */
export function sortConversations(items: Conversation[]): Conversation[] {
  const time = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);
  return [...items].sort((a, b) => {
    const ua = (a.unread_count ?? 0) > 0 ? 1 : 0;
    const ub = (b.unread_count ?? 0) > 0 ? 1 : 0;
    if (ua !== ub) return ub - ua;
    const wa = a.awaiting_since ? time(a.awaiting_since) : Infinity;
    const wb = b.awaiting_since ? time(b.awaiting_since) : Infinity;
    if (wa !== wb) return wa - wb;
    return time(b.last_message_at) - time(a.last_message_at);
  });
}
