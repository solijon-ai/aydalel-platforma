import { useCount, useList } from "../api/queries";
import type { Approval, Notification } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Tile, type IconName, type TileColor } from "../components/icons";
import { go, Screen } from "../components/nav";
import { UserAvatar } from "../components/UserAvatar";
import { Badge, Chip, Row, Section } from "../components/ui";
import { useI18n, type MessageKey } from "../i18n";
import type { Lang } from "../lib/money";
import { useVisitQueue } from "../offline/useVisitQueue";
import { haptic } from "../telegram/webapp";

const LANGS: { code: Lang; label: string }[] = [
  { code: "uz", label: "O'zbekcha" },
  { code: "ru", label: "Русский" },
  { code: "en", label: "English" },
];

interface Item {
  to: string;
  icon: IconName;
  color: TileColor;
  label: MessageKey;
  hint: MessageKey;
  show: boolean;
  badge?: number;
}

export default function More() {
  const { t, lang, setLang } = useI18n();
  const { me, can, hasModule } = useAuth();
  const unread = useList<Notification>(
    "notifications",
    { unread: true, limit: 50 },
    { refetchInterval: 60_000 },
  );
  const queue = useVisitQueue();
  // Qaror qiluvchi uchun: kutayotgan so'rovlar soni (Tasdiqlar ekrani bilan bitta kesh).
  const canDecide = can("approvals.decide") && can("approvals.read");
  const toDecide = useList<Approval>(
    "approvals",
    { status: "pending", limit: 50 },
    { enabled: canDecide, refetchInterval: 60_000 },
  );
  // Tasdiqlar nishonida jami soni (`with_total`) — 50 ta yuklangan bilan cheklanmaydi.
  const decideTotal = useCount(
    "approvals",
    { status: "pending" },
    { enabled: canDecide, refetchInterval: 60_000 },
  );
  const unreadCount = unread.data?.items.length ?? 0;

  const work: Item[] = [
    {
      to: "/more/prices",
      icon: "tag",
      color: "blue",
      label: "more.prices",
      hint: "more.prices_hint",
      show: can("catalog.read"),
    },
    {
      to: "/more/calculator",
      icon: "calc",
      color: "orange",
      label: "more.calculator",
      hint: "more.calculator_hint",
      show: hasModule("stone_tools") && can("stone_tools.use"),
    },
    {
      to: "/more/visits",
      icon: "pin",
      color: "green",
      label: "more.visits",
      hint: "more.visits_hint",
      show: hasModule("field_sales") && can("visits.read"),
      badge: queue.items.length + queue.unknown.length,
    },
    {
      to: "/more/kpi",
      icon: "target",
      color: "purple",
      label: "more.kpi",
      hint: "more.kpi_hint",
      show: hasModule("kpi") && can("kpi.read"),
    },
    {
      to: "/more/objections",
      icon: "chat",
      color: "teal",
      label: "more.objections",
      hint: "more.objections_hint",
      show: hasModule("sales_method") && can("sales_method.read"),
    },
    {
      to: "/more/approvals",
      icon: "seal",
      color: "pink",
      label: canDecide ? "more.approvals_decide" : "more.approvals",
      hint: canDecide ? "more.approvals_decide_hint" : "more.approvals_hint",
      show: can("approvals.read"),
      badge: canDecide ? (decideTotal ?? toDecide.data?.items.length ?? 0) : undefined,
    },
  ];

  return (
    <Screen title={t("tab.more")}>
      <button
        type="button"
        className="profile-card profile-card-button"
        onClick={() => {
          haptic.select();
          go("/more/profile");
        }}
      >
        <UserAvatar name={me.display_name} url={me.avatar_url} />
        <span className="profile-text">
          <span className="profile-name">{t("profile.title")}</span>
          <span className="profile-sub">
            {me.display_name} · {t("more.profile_hint")}
          </span>
        </span>
        <span className="chevron">›</span>
      </button>

      {work.some((i) => i.show) && (
        <Section title={t("more.group.work")}>
          {work
            .filter((i) => i.show)
            .map((i) => (
              <Row
                key={i.to}
                left={<Tile icon={i.icon} color={i.color} />}
                title={t(i.label)}
                subtitle={t(i.hint)}
                right={i.badge ? <Badge tone="danger">{i.badge}</Badge> : undefined}
                onClick={() => go(i.to)}
                chevron
              />
            ))}
        </Section>
      )}

      <Section title={t("more.group.account")}>
        <Row
          left={<Tile icon="bell" color="red" />}
          title={t("more.notifications")}
          subtitle={t("more.notifications_hint")}
          right={unreadCount ? <Badge tone="danger">{unreadCount}</Badge> : undefined}
          onClick={() => go("/more/notifications")}
          chevron
        />
        <Row
          left={<Tile icon="shield" color="green" />}
          title={t("mfa.title")}
          subtitle={t("more.security_hint")}
          onClick={() => go("/more/security")}
          chevron
        />
      </Section>

      <Section title={t("more.language")}>
        <div className="chips wrap pad">
          {LANGS.map((l) => (
            <Chip key={l.code} active={lang === l.code} onClick={() => setLang(l.code)}>
              {l.label}
            </Chip>
          ))}
        </div>
      </Section>

      <div className="footer-note muted small">SIFATDEV</div>
    </Screen>
  );
}
