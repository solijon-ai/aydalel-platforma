import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { Route, Router, Switch } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { go } from "./components/nav";
import { Centered, Spinner } from "./components/ui";
import { useI18n } from "./i18n";
import { startVisitSync } from "./offline/useVisitQueue";
import { Today } from "./screens/Today";
import { getInitData, webApp } from "./telegram/webapp";

// Ekranlar alohida bo'laklarda (code-split): birinchi ochilish tez bo'lsin.
const Deals = lazy(() => import("./screens/Deals"));
const DealDetail = lazy(() => import("./screens/DealDetail"));
const Contacts = lazy(() => import("./screens/Contacts"));
const ContactDetail = lazy(() => import("./screens/ContactDetail"));
const Inbox = lazy(() => import("./screens/Inbox"));
const Thread = lazy(() => import("./screens/Thread"));
const More = lazy(() => import("./screens/More"));
const PriceLookup = lazy(() => import("./screens/PriceLookup"));
const Calculator = lazy(() => import("./screens/Calculator"));
const Visits = lazy(() => import("./screens/Visits"));
const VisitForm = lazy(() => import("./screens/VisitForm"));
const Kpi = lazy(() => import("./screens/Kpi"));
const Notifications = lazy(() => import("./screens/Notifications"));
const Approvals = lazy(() => import("./screens/Approvals"));
const QuoteView = lazy(() => import("./screens/QuoteView"));

const ROUTES: [string, ComponentType][] = [
  ["/deals", Deals],
  ["/deals/new", Deals],
  ["/deals/:id", DealDetail],
  ["/contacts", Contacts],
  ["/contacts/:id", ContactDetail],
  ["/inbox", Inbox],
  ["/inbox/:id", Thread],
  ["/quotes/:id", QuoteView],
  ["/more", More],
  ["/more/prices", PriceLookup],
  ["/more/calculator", Calculator],
  ["/more/visits", Visits],
  ["/more/visits/new", VisitForm],
  ["/more/kpi", Kpi],
  ["/more/notifications", Notifications],
  ["/more/approvals", Approvals],
];

/** Bot havolasidan ochish: `startapp=deal_<id>` | `contact_<id>` | `conv_<id>` | `visit`. */
function useStartParam() {
  useEffect(() => {
    const param = webApp()?.initDataUnsafe.start_param;
    if (!param) return;
    const [kind, id] = param.split("_", 2);
    if (kind === "deal" && id) go(`/deals/${id}`);
    else if (kind === "contact" && id) go(`/contacts/${id}`);
    else if (kind === "conv" && id) go(`/inbox/${id}`);
    else if (kind === "visit") go("/more/visits/new");
  }, []);
}

function DevBanner() {
  const { t } = useI18n();
  if (!getInitData().dev) return null;
  return <div className="dev-banner">{t("dev.banner")}</div>;
}

export function App() {
  const { t } = useI18n();
  useStartParam();
  useEffect(() => startVisitSync(), []);
  return (
    <Router hook={useHashLocation}>
      <DevBanner />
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
    </Router>
  );
}
