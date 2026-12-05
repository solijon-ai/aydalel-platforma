import { useCount, useList } from "../api/queries";
import type { Approval, Notification } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Icon, type IconName } from "../components/icons";
import { go, Screen } from "../components/nav";
import { Badge, Chip, Row, Section } from "../components/ui";
import { useI18n, type MessageKey } from "../i18n";
import type { Lang } from "../lib/money";
import { useVisitQueue } from "../offline/useVisitQueue";
import { confirmAction } from "../telegram/webapp";

const LANGS: { code: Lang; label: string }[] = [
  { code: "uz", label: "O'zbekcha" },
  { code: "ru", label: "Русский" },
  { code: "en", label: "English" },
];

export default function More() {
  const { t, tc, lang, setLang } = useI18n();
  const { me, can, hasModule, switchCompany } = useAuth();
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

  const items: { to: string; icon: IconName; label: MessageKey; show: boolean; badge?: number }[] =
    [
      { to: "/more/prices", icon: "tag", label: "more.prices", show: can("catalog.read") },
      {
        to: "/more/calculator",
        icon: "calc",
        label: "more.calculator",
        show: hasModule("stone_tools") && can("stone_tools.use"),
      },
      {
        to: "/more/visits",
        icon: "pin",
        label: "more.visits",
        show: hasModule("field_sales") && can("visits.read"),
        badge: queue.items.length + queue.unknown.length,
      },
      {
        to: "/more/kpi",
        icon: "chart",
        label: "more.kpi",
        show: hasModule("kpi") && can("kpi.read"),
      },
      {
        to: "/more/notifications",
        icon: "bell",
        label: "more.notifications",
        show: true,
        badge: unreadCount,
      },
      {
        to: "/more/objections",
        icon: "chat",
        label: "more.objections",
        show: hasModule("sales_method") && can("sales_method.read"),
      },
      {
        to: "/more/approvals",
        icon: "seal",
        label: canDecide ? "more.approvals_decide" : "more.approvals",
        show: can("approvals.read"),
        badge: canDecide ? (decideTotal ?? toDecide.data?.items.length ?? 0) : undefined,
      },
    ];

  return (
    <Screen title={t("tab.more")}>
      <div className="hero">
        <div className="hero-title">{me.display_name}</div>
        <div className="muted">{me.tenant.name}</div>
      </div>
      <Section>
        {items
          .filter((i) => i.show)
          .map((i) => (
            <Row
              key={i.to}
              left={<Icon name={i.icon} />}
              title={t(i.label)}
              right={i.badge ? <Badge tone="danger">{i.badge}</Badge> : undefined}
              onClick={() => go(i.to)}
              chevron
            />
          ))}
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
      <Section>
        <Row
          left={<Icon name="lock" />}
          title={t("mfa.title")}
          onClick={() => go("/more/security")}
          chevron
        />
        <Row
          left={<Icon name="swap" />}
          title={t("more.switch_company")}
          subtitle={me.tenant.name}
          onClick={() =>
            void confirmAction(t("more.switch_company_confirm")).then((ok) => ok && switchCompany())
          }
        />
      </Section>
      <div className="footer-note muted small">
        SIFATDEV
        {me.roles.length > 0 &&
          ` · ${t("more.roles", { roles: me.roles.map((r) => tc("role", r)).join(", ") })}`}
      </div>
    </Screen>
  );
}
