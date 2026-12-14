import { lazy, Suspense, useEffect, useRef, type ComponentType } from "react";
import { Route, Router, Switch } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { useAuth } from "./auth/AuthProvider";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { go, goTab } from "./components/nav";
import { Centered, Spinner } from "./components/ui";
import { useI18n } from "./i18n";
import { startVisitSync } from "./offline/useVisitQueue";
import More from "./screens/More";
import { Today } from "./screens/Today";
import VisitForm from "./screens/VisitForm";
import Visits from "./screens/Visits";
import { getInitData, webApp } from "./telegram/webapp";

// Ekranlar alohida bo'laklarda (code-split): birinchi ochilish tez bo'lsin.
// Istisno — dala tashriflari (va ularga olib boradigan "Yana"): ilova ochiq turganda internet
// uzilsa ham ishlashi shart (7.10), shuning uchun asosiy bo'lakka kiradi.
const LOADERS = {
  Deals: () => import("./screens/Deals"),
  DealDetail: () => import("./screens/DealDetail"),
  Contacts: () => import("./screens/Contacts"),
  ContactDetail: () => import("./screens/ContactDetail"),
  Inbox: () => import("./screens/Inbox"),
  Thread: () => import("./screens/Thread"),
  Warehouse: () => import("./screens/Warehouse"),
  PriceLookup: () => import("./screens/PriceLookup"),
  Calculator: () => import("./screens/Calculator"),
  Kpi: () => import("./screens/Kpi"),
  Notifications: () => import("./screens/Notifications"),
  Approvals: () => import("./screens/Approvals"),
  QuoteView: () => import("./screens/QuoteView"),
  Objections: () => import("./screens/Objections"),
  Security: () => import("./screens/Security"),
  Profile: () => import("./screens/Profile"),
};

const Deals = lazy(LOADERS.Deals);
const DealDetail = lazy(LOADERS.DealDetail);
const Contacts = lazy(LOADERS.Contacts);
const ContactDetail = lazy(LOADERS.ContactDetail);
const Inbox = lazy(LOADERS.Inbox);
const Thread = lazy(LOADERS.Thread);
const Warehouse = lazy(LOADERS.Warehouse);
const PriceLookup = lazy(LOADERS.PriceLookup);
const Calculator = lazy(LOADERS.Calculator);
const Kpi = lazy(LOADERS.Kpi);
const Notifications = lazy(LOADERS.Notifications);
const Approvals = lazy(LOADERS.Approvals);
const QuoteView = lazy(LOADERS.QuoteView);
const Objections = lazy(LOADERS.Objections);
const Security = lazy(LOADERS.Security);
const Profile = lazy(LOADERS.Profile);

/**
 * Birinchi ekran chizilgach qolgan bo'laklar fonda yuklab qo'yiladi: keyin internet uzilsa ham
 * ekranlar orasida o'tish ishlaydi. Yuklanmasa — jim (ochilganda ErrorBoundary qayta urinadi).
 */
function usePreloadScreens() {
  useEffect(() => {
    const timer = setTimeout(() => {
      if (navigator.onLine === false) return;
      for (const load of Object.values(LOADERS)) void load().catch(() => undefined);
    }, 4000);
    return () => clearTimeout(timer);
  }, []);
}

const ROUTES: [string, ComponentType][] = [
  ["/deals", Deals],
  ["/deals/new", Deals],
  ["/deals/:id", DealDetail],
  ["/contacts", Contacts],
  ["/contacts/:id", ContactDetail],
  ["/inbox", Inbox],
  ["/inbox/:id", Thread],
  ["/quotes/:id", QuoteView],
  ["/warehouse", Warehouse],
  ["/more", More],
  ["/more/prices", PriceLookup],
  ["/more/calculator", Calculator],
  ["/more/visits", Visits],
  ["/more/visits/new", VisitForm],
  ["/more/kpi", Kpi],
  ["/more/notifications", Notifications],
  ["/more/approvals", Approvals],
  ["/more/objections", Objections],
  ["/more/security", Security],
  ["/more/profile", Profile],
];

/**
 * Bot havolasidan ochish: `startapp=deal_<id>` | `contact_<id>` | `conv_<id>` | `visit`.
 * Tashrif formasi faqat `visits.manage` ruxsati bilan (forma o'zi ham tekshiradi).
 */
function useStartParam() {
  const { can } = useAuth();
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const param = webApp()?.initDataUnsafe.start_param;
    if (!param) return;
    const [kind, id] = param.split("_", 2);
    if (kind === "deal" && id) go(`/deals/${id}`);
    else if (kind === "contact" && id) go(`/contacts/${id}`);
    else if (kind === "conv" && id) go(`/inbox/${id}`);
    else if (kind === "visit" && can("visits.manage")) go("/more/visits/new");
  }, [can]);
}

function DevBanner() {
  const { t } = useI18n();
  if (!getInitData().dev) return null;
  return <div className="dev-banner">{t("dev.banner")}</div>;
}

export function App() {
  const { t } = useI18n();
  useStartParam();
  usePreloadScreens();
  useEffect(() => startVisitSync(), []);
  return (
    <Router hook={useHashLocation}>
      <DevBanner />
      <ErrorBoundary onHome={() => goTab("/")}>
        <Suspense
          fallback={
            <Centered>
              <Spinner label={t("common.loading")} />
            </Centered>
          }
        >
          <Switch>
            <Route path="/" component={Today} />
            {ROUTES.map(([path, Component]) => (
              <Route key={path} path={path} component={Component} />
            ))}
            <Route>
              <Today />
            </Route>
          </Switch>
        </Suspense>
      </ErrorBoundary>
    </Router>
  );
}
