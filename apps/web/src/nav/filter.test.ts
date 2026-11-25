import { describe, expect, it } from "vitest";
import { can, type AccessInfo } from "@/lib/permissions";
import { NAV } from "./config";
import { filterNav, findNavItem, firstVisibleHref, isItemVisible } from "./filter";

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
    expect(firstVisibleHref(NAV, manager)).toBe("/inbox");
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
    expect(keys(access)).toEqual(["kpi-team", "kpi-plans"]);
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
