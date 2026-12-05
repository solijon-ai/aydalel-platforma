"""Modullar va ruxsatlar katalogi.

Har bir modul o'z manifestini shu yerda e'lon qiladi: kaliti, asosiy yoki yoqiladiganligi,
bog'liqliklari va ruxsatlari. Tenantda modul o'chirilgan bo'lsa, uning ruxsatlari ham
ishlamaydi (backend tekshiradi, frontend shunga qarab menyuni yashiradi).

Yangi modul qurilganda: manifestga ruxsatlarini qo'shing, endpointlarda
`require_permission("<modul>.<amal>")` ishlating.
"""

from __future__ import annotations

from dataclasses import dataclass

WILDCARD = "*"


@dataclass(frozen=True, slots=True)
class ModuleManifest:
    key: str
    core: bool = False
    permissions: tuple[str, ...] = ()
    depends_on: tuple[str, ...] = ()


_MANIFESTS: tuple[ModuleManifest, ...] = (
    # Platforma asosi: doim yoqilgan, tenant sozlamasida ko'rinmaydi.
    ModuleManifest(
        key="platform",
        core=True,
        permissions=(
            "tenant.read",
            "tenant.manage",
            "members.read",
            "members.manage",
            "roles.read",
            "roles.manage",
            "audit.read",
            "data.bulk_export",
            "integrations.manage",
            "billing.manage",
        ),
    ),
    # --- Asosiy 6 modul (CLAUDE.md 7.1-7.6) ---
    ModuleManifest(
        key="crm",
        core=True,
        permissions=(
            "crm.read",
            "crm.manage",
            "crm.import",
            "crm.configure",
            "deals.read",
            "deals.manage",
            "tasks.read",
            "tasks.manage",
            "catalog.read",
            "catalog.manage",
            "prices.manage",
            "approvals.read",
            "approvals.decide",
        ),
    ),
    ModuleManifest(
        key="inbox",
        core=True,
        depends_on=("crm",),
        permissions=("inbox.read", "inbox.reply", "inbox.manage"),
    ),
    ModuleManifest(
        key="ai_assistant",
        core=True,
        depends_on=("crm",),
        permissions=("ai.use", "ai.manage"),
    ),
    ModuleManifest(
        key="kpi",
        core=True,
        depends_on=("crm",),
        permissions=("kpi.read", "kpi.manage", "bonus.read", "bonus.manage"),
    ),
    ModuleManifest(
        key="finance",
        core=True,
        permissions=(
            "finance.read",
            "finance.manage",
            "finance.view_margin",
            "expenses.manage",
        ),
    ),
    ModuleManifest(
        key="analytics",
        core=True,
        permissions=("analytics.read", "analytics.director", "reports.manage"),
    ),
    # --- Yoqiladigan modullar (7.7-7.17) ---
    ModuleManifest(
        key="marketing",
        depends_on=("crm",),
        permissions=("marketing.read", "marketing.manage"),
    ),
    ModuleManifest(key="ads", depends_on=("crm",), permissions=("ads.read", "ads.manage")),
    ModuleManifest(
        key="warehouse",
        depends_on=("crm",),
        permissions=("stock.read", "stock.manage", "stock.reserve", "deliveries.manage"),
    ),
    ModuleManifest(
        key="field_sales",
        depends_on=("crm",),
        permissions=("visits.read", "visits.manage"),
    ),
    ModuleManifest(
        key="credit",
        depends_on=("crm", "finance"),
        permissions=("credit.read", "credit.manage"),
    ),
    ModuleManifest(
        key="partners",
        depends_on=("crm",),
        permissions=("partners.read", "partners.manage", "partners.payout"),
    ),
    ModuleManifest(
        key="telephony",
        depends_on=("crm",),
        permissions=("calls.read", "calls.manage"),
    ),
    ModuleManifest(key="radar", permissions=("radar.read", "radar.manage")),
    ModuleManifest(
        key="export",
        depends_on=("crm",),
        permissions=("export.read", "export.manage"),
    ),
    ModuleManifest(
        key="retention",
        depends_on=("crm",),
        permissions=("retention.read", "retention.manage"),
    ),
    ModuleManifest(
        key="sales_method",
        depends_on=("crm",),
        permissions=("sales_method.read", "sales_method.manage"),
    ),
    # --- Sohaga xos (7.18): yadroga hardcode qilinmaydi, shablon yoqadi ---
    ModuleManifest(key="stone_tools", depends_on=("warehouse",), permissions=("stone_tools.use",)),
    ModuleManifest(
        key="modular_houses",
        depends_on=("crm",),
        permissions=("houses.read", "houses.manage"),
    ),
    # "Mening mebelim": mebel shablonlari, LDSP/fanera listlari hisobi, oldindan buyurtma, Nasiya
    ModuleManifest(
        key="furniture",
        depends_on=("crm",),
        permissions=("furniture.read", "furniture.manage"),
    ),
)

MODULES: dict[str, ModuleManifest] = {m.key: m for m in _MANIFESTS}
CORE_MODULES: frozenset[str] = frozenset(m.key for m in _MANIFESTS if m.core)
_PERMISSION_MODULE: dict[str, str] = {p: m.key for m in _MANIFESTS for p in m.permissions}


def all_permissions() -> tuple[str, ...]:
    return tuple(_PERMISSION_MODULE)


def is_permission(code: str) -> bool:
    return code in _PERMISSION_MODULE


def module_of(permission: str) -> str:
    """Ruxsat qaysi modulga tegishli. Noma'lum ruxsat — dasturchi xatosi."""
    try:
        return _PERMISSION_MODULE[permission]
    except KeyError:
        raise LookupError(f"Ro'yxatda yo'q ruxsat: {permission}") from None


def missing_dependencies(enabled: set[str] | frozenset[str]) -> dict[str, list[str]]:
    """Yoqilgan, lekin bog'liqligi yoqilmagan modullar."""
    problems: dict[str, list[str]] = {}
    for key in enabled:
        missing = [dep for dep in MODULES[key].depends_on if dep not in enabled]
        if missing:
            problems[key] = missing
    return problems
