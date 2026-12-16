import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { can, type AccessInfo } from "@/lib/permissions";
import { NAV } from "./config";
import {
  filterNav,
  findNavItem,
  firstVisibleHref,
  isItemVisible,
  landingHref,
  searchNav,
} from "./filter";

function keys(access: AccessInfo): string[] {
  return filterNav(NAV, access).flatMap((g) => g.items.map((i) => i.key));
}

const manager: AccessInfo = {
  permissions: {
    "crm.read": "own",
    "deals.read": "own",
    "deals.manage": "own",
    "tasks.read": "own",
    "inbox.read": "own",
    "catalog.read": "all",
  },
  enabledModules: ["crm", "inbox", "finance", "analytics"],
};

describe("permission-based navigation", () => {
  it("shows only sections the role can access", () => {
    const visible = keys(manager);
    expect(visible).toContain("deals");
    expect(visible).toContain("contacts");
    expect(visible).toContain("inbox");
    expect(visible).not.toContain("dashboard");
    expect(visible).not.toContain("payments");
    expect(visible).not.toContain("members");
    expect(visible).not.toContain("product-costs");
  });

  it("hides sections of disabled modules even with permission", () => {
    const access: AccessInfo = {
      permissions: { "stock.read": "all", "ads.read": "all", "credit.read": "all" },
      enabledModules: ["crm"],
    };
    expect(keys(access)).toEqual([]);
    const enabled = keys({ ...access, enabledModules: ["crm", "warehouse", "ads"] });
    expect(enabled).toContain("stock");
    expect(enabled).toContain("ad-campaigns");
    expect(enabled).not.toContain("debts");
  });

  it("treats core modules as always enabled", () => {
    const access: AccessInfo = { permissions: { "finance.read": "all" }, enabledModules: [] };
    expect(keys(access)).toContain("payments");
  });

  it("drops empty groups and picks the first page", () => {
    const groups = filterNav(NAV, manager);
    expect(groups.every((g) => g.items.length > 0)).toBe(true);
    expect(groups.map((g) => g.key)).not.toContain("warehouse");
    expect(groups.find((g) => g.key === "money")?.items.map((i) => i.key)).toEqual(["returns"]);
    // Menejerning bosh sahifasi — bugungi vazifalar (menyu tartibi emas, ish mazmuni)
    expect(firstVisibleHref(NAV, manager)).toBe("/tasks");
    expect(firstVisibleHref(NAV, { permissions: {}, enabledModules: [] })).toBeNull();
  });

  it("matches nested routes to their section for route guarding", () => {
    expect(findNavItem(NAV, "/deals/123")?.key).toBe("deals");
    expect(findNavItem(NAV, "/catalog/products/9")?.key).toBe("products");
    expect(findNavItem(NAV, "/profile")).toBeNull();
    const item = findNavItem(NAV, "/money/payments");
    expect(item && isItemVisible(item, manager)).toBe(false);
  });

  it("gates step 6–9 sections by their modules", () => {
    const access: AccessInfo = {
      permissions: {
        "radar.read": "all",
        "export.read": "all",
        "partners.read": "all",
        "retention.read": "all",
        "sales_method.read": "all",
        "calls.read": "all",
        "visits.read": "all",
        "kpi.read": "all",
      },
      enabledModules: [],
    };
    // KPI — asosiy modul (doim yoqilgan); qolganlari modul yoqilmaguncha yashirin.
    // Rejalar sahifasi faqat reja belgilay oladiganlarga (kpi.manage)
    expect(keys(access)).toEqual(["kpi-team"]);
    expect(
      keys({ ...access, permissions: { ...access.permissions, "kpi.manage": "all" } }),
    ).toEqual(["kpi-team", "kpi-plans"]);
    const enabled = keys({ ...access, enabledModules: ["radar", "export", "telephony"] });
    expect(enabled).toContain("tenders");
    expect(enabled).toContain("export-calculator");
    expect(enabled).toContain("calls");
    expect(enabled).not.toContain("partners");
    expect(enabled).not.toContain("funnel");
    expect(enabled).not.toContain("visits");
  });

  it("guards detail routes of new sections", () => {
    expect(findNavItem(NAV, "/tenders/abc")?.key).toBe("tenders");
    expect(findNavItem(NAV, "/export/shipments/abc")?.key).toBe("export-shipments");
    expect(findNavItem(NAV, "/calls/abc")?.key).toBe("calls");
    expect(findNavItem(NAV, "/insights/abc")?.key).toBe("insights");
    expect(findNavItem(NAV, "/partners/leaderboard")?.key).toBe("partners-leaderboard");
    expect(findNavItem(NAV, "/kpi/plans")?.key).toBe("kpi-plans");
  });

  it("respects scope ranking", () => {
    const access: AccessInfo = { permissions: { "audit.read": "team" }, enabledModules: [] };
    expect(can(access, "audit.read")).toBe(true);
    expect(can(access, "audit.read", "all")).toBe(false);
    expect(can(access, "audit.read", "team")).toBe(true);
  });
});

describe("platform admin section", () => {
  it("is hidden from everyone but the platform admin, whatever the tenant role", () => {
    const everything: AccessInfo = {
      permissions: Object.fromEntries(
        NAV.flatMap((g) => g.items.flatMap((i) => [...(i.anyOf ?? []), ...(i.allOf ?? [])])).map(
          (p) => [p, "all"],
        ),
      ),
      enabledModules: [],
    };
    expect(keys(everything)).not.toContain("platform-settings");
    expect(keys({ ...everything, platformAdmin: true })).toContain("platform-settings");
    // Hech qanday tenant ruxsati bo'lmasa ham — belgi yetarli (tekshiruv baribir backendda)
    expect(keys({ permissions: {}, enabledModules: [], platformAdmin: true })).toEqual([
      "platform-tenants",
      "platform-settings",
    ]);
    const item = findNavItem(NAV, "/platform/settings");
    expect(item?.key).toBe("platform-settings");
    expect(isItemVisible(item!, { permissions: {}, enabledModules: [] })).toBe(false);
  });
});

describe("landing page after login", () => {
  it("keeps `next` when the role can open it", () => {
    expect(landingHref("/deals/list?status=open", NAV, manager)).toBe("/deals/list?status=open");
  });

  it("falls back to the first visible page when `next` is closed for the role", () => {
    const first = firstVisibleHref(NAV, manager);
    expect(first).not.toBeNull();
    expect(landingHref("/money/payments", NAV, manager)).toBe(first);
    expect(landingHref("/dashboard", NAV, manager)).toBe(first);
  });

  it("uses the first visible page without `next`, and the profile when nothing is visible", () => {
    expect(landingHref(null, NAV, manager)).toBe(firstVisibleHref(NAV, manager));
    expect(landingHref(null, NAV, { permissions: {}, enabledModules: [] })).toBe("/profile");
    expect(landingHref("/profile", NAV, manager)).toBe("/profile");
  });
});

describe("role home page and menu search", () => {
  const all = ["crm", "inbox", "finance", "analytics", "warehouse", "kpi"];

  it("opens the page that matches the role's job, not the first menu entry", () => {
    const director: AccessInfo = {
      permissions: { "analytics.director": "all", "analytics.read": "all", "tasks.read": "all" },
      enabledModules: all,
    };
    expect(firstVisibleHref(NAV, director)).toBe("/dashboard");
    const analyst: AccessInfo = {
      permissions: { "analytics.read": "all", "crm.read": "all", "deals.read": "all" },
      enabledModules: all,
    };
    expect(firstVisibleHref(NAV, analyst)).toBe("/reports");
    expect(firstVisibleHref(NAV, manager)).toBe("/tasks");
    const warehouse: AccessInfo = {
      permissions: { "deals.read": "all", "stock.read": "all", "deliveries.manage": "all" },
      enabledModules: all,
    };
    expect(firstVisibleHref(NAV, warehouse)).toBe("/warehouse/deliveries");
    // Omborchi bitimni faqat ma'lumot sifatida o'qiydi — savdo bo'limlari menyusida yo'q
    const warehouseKeys = keys(warehouse);
    for (const key of ["deals", "quotes", "contracts", "appointments"]) {
      expect(warehouseKeys).not.toContain(key);
    }
    const accountant: AccessInfo = {
      permissions: {
        "analytics.read": "all",
        "finance.read": "all",
        "crm.read": "all",
        "deals.read": "all",
      },
      enabledModules: all,
    };
    expect(firstVisibleHref(NAV, accountant)).toBe("/money/overview");
    expect(keys(accountant)).toContain("deals");
    expect(keys(accountant)).toContain("contracts");
    // Sotuv jarayonining o'zi buxgalterga kerak emas
    for (const key of ["quotes", "appointments", "offers"]) {
      expect(keys(accountant)).not.toContain(key);
    }
    // Moliyani ko'rmaydigan hisobot o'quvchi (marketolog) pul oqimini ochmaydi
    expect(keys(analyst)).not.toContain("cashflow");
  });

  it("hides read-only settings from staff who cannot change them", () => {
    const visible = keys({
      permissions: { "tenant.read": "all", "members.read": "own", "radar.read": "all" },
      enabledModules: [...all, "radar"],
    });
    for (const key of ["company", "tenant-settings", "pipelines", "units", "members"]) {
      expect(visible).not.toContain(key);
    }
    expect(visible).not.toContain("tender-sources");
  });

  it("finds menu entries by item or group label", () => {
    const groups = filterNav(NAV, {
      permissions: {
        "deals.read": "all",
        "deals.manage": "all",
        "finance.read": "all",
        "credit.read": "all",
      },
      enabledModules: all,
    });
    const label = (key: string) =>
      ({ "nav.deals": "Bitimlar", "nav.group.money": "Pul" })[key] ?? key;
    const byItem = searchNav(groups, "bitim", label);
    expect(byItem.flatMap((g) => g.items.map((i) => i.key))).toEqual(["deals"]);
    const byGroup = searchNav(groups, "pul", label);
    expect(byGroup.map((g) => g.key)).toEqual(["money"]);
    expect(byGroup[0]?.items.length).toBeGreaterThan(1);
    expect(searchNav(groups, "  ", label)).toHaveLength(groups.length);
  });
});

describe("obuna bo'limi", () => {
  const owner: AccessInfo = {
    permissions: { "billing.manage": "all", "tenant.manage": "all" },
    enabledModules: ["crm", "finance"],
  };

  it("shartnoma asosidagi (obunasiz) kompaniyada menyuda ko'rinmaydi", () => {
    expect(keys(owner)).not.toContain("billing");
    expect(keys({ ...owner, hasSubscription: true })).toContain("billing");
  });

  it("sahifaning o'zi ochiladi (shartnoma haqida tushuntiradi)", () => {
    const item = findNavItem(NAV, "/settings/billing");
    expect(item && isItemVisible(item, owner)).toBe(true);
  });
});

describe("rol menyusini soddalashtirish", () => {
  const access: AccessInfo = {
    permissions: { "crm.read": "all", "deals.read": "all", "tenant.manage": "all" },
    enabledModules: ["crm"],
    hiddenSections: ["companies", "units"],
  };

  it("yashirilgan bo'lim menyuda yo'q, lekin sahifasi ochiladi", () => {
    expect(keys(access)).toContain("contacts");
    expect(keys(access)).not.toContain("companies");
    expect(keys(access)).not.toContain("units");
    const item = findNavItem(NAV, "/companies");
    expect(item && isItemVisible(item, access)).toBe(true);
  });

  it("shablondagi ro'yxat faqat mavjud bo'limlardan iborat, kundaliklar joyida", () => {
    const yaml = readFileSync(
      new URL("../../../../templates/dealer_wholesale/template.yaml", import.meta.url),
      "utf8",
    );
    const list = /menu_hidden:\s+owner:\s+\[([^\]]+)\]/.exec(yaml)?.[1];
    const hidden = (list ?? "").split(",").map((k) => k.trim());
    const known = new Set(NAV.flatMap((g) => g.items.map((i) => i.key)));
    expect(hidden).toHaveLength(60);
    expect(new Set(hidden).size).toBe(60);
    expect(hidden.filter((k) => !known.has(k))).toEqual([]);
    // Direktorga doim kerak: adminda yo'q tannarx, xodimlar, audit va asosiy ekranlar
    for (const key of ["dashboard", "approvals", "deals", "product-costs", "members", "audit"]) {
      expect(hidden).not.toContain(key);
    }
  });
});
