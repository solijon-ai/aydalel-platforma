"""Mebel kalkulyatori ("Mening mebelim"): sof mantiq, bazaga va tarmoqqa tegmaydi.

Shablon (shkaf, oshxona moduli, stol...) — detallar ro'yxati. Har bir detalning eni, bo'yi va
soni umumiy o'lchamlardan formula bilan hisoblanadi:

    L — uzunlik (eni), H — balandlik, D — chuqurlik (mm, mijoz tanlaydi);
    T — asosiy plita qalinligi (mm, shablonning `main_material` idan, uslub almashtirsa — o'shaniki);
    shablon `vars` i — oraliq qiymatlar (masalan, `shelves: "max(1, floor((H - 100) / 400))"`).

Formula tili ataylab tor: sonlar, `+ - * / // %`, qavslar, `min max ceil floor round`,
`a if L <= 500 else b`. Boshqa hech narsa (atribut, indeks, import) yo'q — formula tenant
ma'lumoti, kod emas, shuning uchun `eval` ishlatilmaydi, AST qo'lda yuriladi.

Listlar soni (natija "taxminiy"):

1. Har bir material bo'yicha detallar listga "polka" (shelf, FFDH) usulida joylanadi: detal
   uzun tomoni list uzunligi bo'ylab, polka balandligi — detalning qisqa tomoni; detallar qisqa
   tomoni bo'yicha kamayish tartibida, birinchi sig'gan polkaga. Har bir o'lchamga arra izi
   (`kerf_mm`) qo'shiladi, list chetidan `trim_mm` kesib tashlanadi. Bu gilotina kesishga mos
   (sexdagi format-kesish stanogi shunday kesadi), lekin optimal emas — biroz ko'proq chiqadi.
2. Maydon bo'yicha pastki chegara: `detallar maydoni × (1 + chiqindi%) / list foydali maydoni`.
3. Natija — ikkalasining kattasi, yuqoriga yaxlitlangan. Listdan katta detal (masalan, 3 m
   stol usti) alohida ogohlantirish bilan maydon bo'yicha hisoblanadi.

Narx: `listlar × list narxi + kromka (m) × narx + furnitura` → uslub koeffitsienti →
`+ ish haqi %` → yaxlitlash qadami. Biror material narxi yo'q bo'lsa — umumiy narx
qaytarilmaydi (`price_complete = False`): menejer aniqlaydi. Pul — faqat Decimal.
"""

from __future__ import annotations

import ast
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from decimal import ROUND_CEILING, ROUND_FLOOR, ROUND_HALF_UP, Decimal, localcontext
from typing import Any

from platform_core.money import q2

DIMENSIONS = ("L", "H", "D")
RESERVED = frozenset({*DIMENSIONS, "T", "w", "h"})
MAX_EXPRESSION = 300
MAX_NODES = 80
MAX_PIECES = 600
MAX_PART_MM = 10_000
MAX_PART_COUNT = 200
_FUNCTIONS = {"min", "max", "ceil", "floor", "round"}
_HUNDRED = Decimal(100)
_MM2_IN_M2 = Decimal(1_000_000)


class FormulaError(ValueError):
    """Formula noto'g'ri yoki hisoblab bo'lmadi (nomi, sababi)."""


class CalcError(ValueError):
    """Kiritilgan qiymat yoki shablon hisobga yaroqsiz. `code` — i18n kaliti."""

    def __init__(self, code: str, **details: Any) -> None:
        self.code = code
        self.details = details
        super().__init__(code)


# --- Formula ---------------------------------------------------------------------------------


def _number(value: object) -> Decimal:
    if isinstance(value, bool) or not isinstance(value, int | float | Decimal):
        raise FormulaError("faqat son")
    return Decimal(str(value))


def _call(name: str, args: list[Decimal]) -> Decimal:
    if name in {"min", "max"}:
        if not args:
            raise FormulaError(f"{name}: argument yo'q")
        return min(args) if name == "min" else max(args)
    if len(args) != 1:
        raise FormulaError(f"{name}: bitta argument")
    value = args[0]
    if name == "ceil":
        return value.to_integral_value(rounding=ROUND_CEILING)
    if name == "floor":
        return value.to_integral_value(rounding=ROUND_FLOOR)
    return value.to_integral_value(rounding=ROUND_HALF_UP)


def _eval(node: ast.AST, names: Mapping[str, Decimal]) -> Decimal:
    if isinstance(node, ast.Expression):
        return _eval(node.body, names)
    if isinstance(node, ast.Constant):
        return _number(node.value)
    if isinstance(node, ast.Name):
        if node.id not in names:
            raise FormulaError(f"noma'lum nom: {node.id}")
        return names[node.id]
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub | ast.UAdd):
        value = _eval(node.operand, names)
        return -value if isinstance(node.op, ast.USub) else value
    if isinstance(node, ast.BinOp):
        left, right = _eval(node.left, names), _eval(node.right, names)
        if isinstance(node.op, ast.Add):
            return left + right
        if isinstance(node.op, ast.Sub):
            return left - right
        if isinstance(node.op, ast.Mult):
            return left * right
        if isinstance(node.op, ast.Div | ast.FloorDiv | ast.Mod):
            if right == 0:
                raise FormulaError("nolga bo'lish")
            if isinstance(node.op, ast.Div):
                return left / right
            if isinstance(node.op, ast.FloorDiv):
                return (left / right).to_integral_value(rounding=ROUND_FLOOR)
            return left - right * (left / right).to_integral_value(rounding=ROUND_FLOOR)
        raise FormulaError("ruxsat etilmagan amal")
    if isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name) or node.func.id not in _FUNCTIONS or node.keywords:
            raise FormulaError("ruxsat etilmagan funksiya")
        return _call(node.func.id, [_eval(a, names) for a in node.args])
    if isinstance(node, ast.IfExp):
        return _eval(node.body if _test(node.test, names) else node.orelse, names)
    raise FormulaError(f"ruxsat etilmagan ifoda: {type(node).__name__}")


def _test(node: ast.AST, names: Mapping[str, Decimal]) -> bool:
    if not isinstance(node, ast.Compare) or len(node.ops) != 1:
        raise FormulaError("shart: bitta solishtirish")
    left, right = _eval(node.left, names), _eval(node.comparators[0], names)
    op = node.ops[0]
    checks: dict[type[ast.cmpop], bool] = {
        ast.Lt: left < right,
        ast.LtE: left <= right,
        ast.Gt: left > right,
        ast.GtE: left >= right,
        ast.Eq: left == right,
        ast.NotEq: left != right,
    }
    if type(op) not in checks:
        raise FormulaError("ruxsat etilmagan solishtirish")
    return checks[type(op)]


def parse(expression: str | int | float | Decimal) -> ast.Expression:
    """Formulani tekshiradi (sintaksis, uzunlik, murakkablik). Nomlar hisoblashda tekshiriladi."""
    text = str(expression).strip()
    if not text or len(text) > MAX_EXPRESSION:
        raise FormulaError("formula bo'sh yoki juda uzun")
    try:
        tree = ast.parse(text, mode="eval")
    except SyntaxError as exc:
        raise FormulaError("sintaksis xatosi") from exc
    if sum(1 for _ in ast.walk(tree)) > MAX_NODES:
        raise FormulaError("formula juda murakkab")
    return tree


def evaluate(expression: str | int | float | Decimal, names: Mapping[str, Decimal]) -> Decimal:
    with localcontext() as ctx:
        ctx.prec = 28
        try:
            return _eval(parse(expression), names)
        except ArithmeticError as exc:
            raise FormulaError("hisoblash xatosi") from exc


# --- Kiruvchi ma'lumot -----------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Material:
    code: str
    name: str
    kind: str
    length_mm: int
    width_mm: int
    thickness_mm: Decimal
    unit_price: Decimal | None  # bitta list narxi, hisob valyutasida; None — narx yo'q


@dataclass(frozen=True, slots=True)
class Settings:
    waste_pct: Decimal = Decimal(10)
    kerf_mm: int = 4
    trim_mm: int = 10
    edge_price_per_m: Decimal | None = None
    labour_pct: Decimal = Decimal(0)
    rounding: Decimal = Decimal(1)


@dataclass(frozen=True, slots=True)
class Part:
    code: str
    name: str
    role: str
    material: str
    w: str
    h: str
    count: str = "1"
    edge: str = "0"


@dataclass(frozen=True, slots=True)
class Extra:
    code: str
    name: str
    count: str
    unit_price: Decimal | None


@dataclass(frozen=True, slots=True)
class Style:
    code: str
    price_factor: Decimal = Decimal(1)
    materials: Mapping[str, str] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class Template:
    code: str
    main_material: str
    params: Mapping[str, Mapping[str, int]]
    variables: Sequence[tuple[str, str]]
    parts: Sequence[Part]
    extras: Sequence[Extra] = ()
    styles: Sequence[Style] = ()


# --- Joylash ---------------------------------------------------------------------------------


def _ceil_div(numerator: Decimal, denominator: Decimal) -> int:
    return int((numerator / denominator).to_integral_value(rounding=ROUND_CEILING))


def pack_sheets(
    pieces: Sequence[tuple[int, int]], length_mm: int, width_mm: int, *, kerf_mm: int, trim_mm: int
) -> tuple[int, list[tuple[int, int]]]:
    """Detallarni listlarga polka usulida joylaydi → (listlar soni, sig'magan detallar)."""
    usable_l = max(length_mm, width_mm) - 2 * trim_mm
    usable_w = min(length_mm, width_mm) - 2 * trim_mm
    if usable_l <= 0 or usable_w <= 0:
        return 0, list(pieces)
    fitting: list[tuple[int, int]] = []
    oversize: list[tuple[int, int]] = []
    for a, b in pieces:
        long_side, short_side = max(a, b) + kerf_mm, min(a, b) + kerf_mm
        if long_side <= usable_l and short_side <= usable_w:
            fitting.append((long_side, short_side))
        else:
            oversize.append((a, b))
    fitting.sort(key=lambda p: (p[1], p[0]), reverse=True)
    # Har bir list: [band balandlik, [polka: (balandlik, band uzunlik)]]
    sheets: list[tuple[list[int], list[list[int]]]] = []
    for long_side, short_side in fitting:
        placed = False
        for used_height, shelves in sheets:
            for shelf in shelves:
                if shelf[0] >= short_side and shelf[1] + long_side <= usable_l:
                    shelf[1] += long_side
                    placed = True
                    break
            if placed:
                break
            if used_height[0] + short_side <= usable_w:
                shelves.append([short_side, long_side])
                used_height[0] += short_side
                placed = True
                break
        if not placed:
            sheets.append(([short_side], [[short_side, long_side]]))
    return len(sheets), oversize


# --- Hisob -----------------------------------------------------------------------------------


def _mm(value: Decimal, what: str) -> int:
    result = int(value.to_integral_value(rounding=ROUND_HALF_UP))
    if result <= 0 or result > MAX_PART_MM:
        raise CalcError("furniture.part_size", part=what, value=str(value))
    return result


def _count(value: Decimal, what: str) -> int:
    result = int(value.to_integral_value(rounding=ROUND_HALF_UP))
    if result < 0 or result > MAX_PART_COUNT:
        raise CalcError("furniture.part_count", part=what, value=str(value))
    return result


def _round_to(value: Decimal, step: Decimal) -> Decimal:
    if step <= 0:
        return q2(value)
    return q2((value / step).to_integral_value(rounding=ROUND_HALF_UP) * step)


def check_params(template: Template, params: Mapping[str, int]) -> dict[str, int]:
    """O'lchamlar shablon chegarasida bo'lishi shart (sayt slayderi ham shu chegarani oladi)."""
    result: dict[str, int] = {}
    for name in DIMENSIONS:
        spec = template.params.get(name)
        if spec is None:
            raise CalcError("furniture.template_invalid", reason=f"params.{name}")
        value = params.get(name, spec["default"])
        if not isinstance(value, int) or isinstance(value, bool):
            raise CalcError("furniture.param_range", param=name)
        if value < spec["min"] or value > spec["max"]:
            raise CalcError("furniture.param_range", param=name, min=spec["min"], max=spec["max"])
        result[name] = value
    return result


def calculate(
    template: Template,
    params: Mapping[str, int],
    materials: Mapping[str, Material],
    settings: Settings,
    *,
    style_code: str | None = None,
) -> dict[str, Any]:
    """Shablon + o'lchamlar → detallar, listlar, narx. Natija JSON'ga tayyor (Decimal satr emas)."""
    dims = check_params(template, params)
    style = next((s for s in template.styles if s.code == style_code), None)
    if style_code is not None and style is None:
        raise CalcError("furniture.unknown_style", style=style_code)
    if style is None:
        style = template.styles[0] if template.styles else Style(code="default")

    def material_of(code: str) -> Material:
        resolved = style.materials.get(code, code)
        if resolved not in materials:
            raise CalcError("furniture.unknown_material", material=resolved)
        return materials[resolved]

    main = material_of(template.main_material)
    names: dict[str, Decimal] = {k: Decimal(v) for k, v in dims.items()}
    names["T"] = main.thickness_mm
    try:
        for var_name, expression in template.variables:
            names[var_name] = evaluate(expression, names)
    except FormulaError as exc:
        raise CalcError("furniture.formula", reason=str(exc)) from exc

    parts_out: list[dict[str, Any]] = []
    pieces: dict[str, list[tuple[int, int]]] = {}
    part_area: dict[str, int] = {}
    edge_mm = Decimal(0)
    total_pieces = 0
    for part in template.parts:
        try:
            count = _count(evaluate(part.count, names), part.code)
            if count == 0:
                continue
            w = _mm(evaluate(part.w, names), part.code)
            h = _mm(evaluate(part.h, names), part.code)
            edge = evaluate(part.edge, {**names, "w": Decimal(w), "h": Decimal(h)})
        except FormulaError as exc:
            raise CalcError("furniture.formula", part=part.code, reason=str(exc)) from exc
        if edge < 0:
            raise CalcError("furniture.formula", part=part.code, reason="edge < 0")
        total_pieces += count
        if total_pieces > MAX_PIECES:
            raise CalcError("furniture.too_many_parts", limit=MAX_PIECES)
        material = material_of(part.material)
        pieces.setdefault(material.code, []).extend([(w, h)] * count)
        part_area[material.code] = part_area.get(material.code, 0) + w * h * count
        edge_mm += edge * count
        parts_out.append(
            {
                "code": part.code,
                "name": part.name,
                "role": part.role,
                "material": material.code,
                "w": w,
                "h": h,
                "count": count,
            }
        )

    warnings: list[dict[str, Any]] = []
    materials_out: list[dict[str, Any]] = []
    by_kind: dict[str, int] = {}
    price_complete = True
    materials_cost = Decimal(0)
    waste = Decimal(1) + settings.waste_pct / _HUNDRED
    for code, items in pieces.items():
        material = materials[code]
        usable_l = max(material.length_mm, material.width_mm) - 2 * settings.trim_mm
        usable_w = min(material.length_mm, material.width_mm) - 2 * settings.trim_mm
        if usable_l <= 0 or usable_w <= 0:
            raise CalcError("furniture.sheet_size", material=code)
        usable_area = Decimal(usable_l * usable_w)
        packed, oversize = pack_sheets(
            items,
            material.length_mm,
            material.width_mm,
            kerf_mm=settings.kerf_mm,
            trim_mm=settings.trim_mm,
        )
        if oversize:
            warnings.append({"code": "part_too_large", "material": code, "count": len(oversize)})
            packed += _ceil_div(Decimal(sum(a * b for a, b in oversize)) * waste, usable_area)
        area = Decimal(part_area[code])
        by_area = _ceil_div(area * waste, usable_area) if area else 0
        sheets = max(packed, by_area)
        by_kind[material.kind] = by_kind.get(material.kind, 0) + sheets
        subtotal: Decimal | None = None
        if material.unit_price is None:
            price_complete = False
            warnings.append({"code": "price_missing", "material": code})
        else:
            subtotal = q2(material.unit_price * sheets)
            materials_cost += subtotal
        sheet_area = Decimal(material.length_mm * material.width_mm)
        materials_out.append(
            {
                "code": code,
                "name": material.name,
                "kind": material.kind,
                "sheet": {
                    "length_mm": material.length_mm,
                    "width_mm": material.width_mm,
                    "thickness_mm": str(material.thickness_mm.normalize()),
                },
                "sheets": sheets,
                "parts_area_m2": str((area / _MM2_IN_M2).quantize(Decimal("0.01"))),
                "utilization_pct": str(
                    (area * _HUNDRED / (sheet_area * sheets)).quantize(Decimal("0.1"))
                    if sheets
                    else Decimal(0)
                ),
                "unit_price": None if material.unit_price is None else str(material.unit_price),
                "subtotal": None if subtotal is None else str(subtotal),
            }
        )

    edge_m = (edge_mm / 1000).quantize(Decimal("0.01"), rounding=ROUND_CEILING)
    edge_cost = Decimal(0)
    if edge_m and settings.edge_price_per_m is not None:
        edge_cost = q2(edge_m * settings.edge_price_per_m)

    extras_out: list[dict[str, Any]] = []
    extras_cost = Decimal(0)
    for extra in template.extras:
        try:
            count = _count(evaluate(extra.count, names), extra.code)
        except FormulaError as exc:
            raise CalcError("furniture.formula", part=extra.code, reason=str(exc)) from exc
        if count == 0:
            continue
        line: Decimal | None = None
        if extra.unit_price is None:
            price_complete = False
            warnings.append({"code": "price_missing", "extra": extra.code})
        else:
            line = q2(extra.unit_price * count)
            extras_cost += line
        extras_out.append(
            {
                "code": extra.code,
                "name": extra.name,
                "count": count,
                "subtotal": None if line is None else str(line),
            }
        )

    subtotal_all = (materials_cost + edge_cost + extras_cost) * style.price_factor
    labour = q2(subtotal_all * settings.labour_pct / _HUNDRED)
    total = _round_to(subtotal_all + labour, settings.rounding) if price_complete else None
    return {
        "template": template.code,
        "style": style.code,
        "params": dims,
        "approximate": True,
        "parts": parts_out,
        "parts_count": sum(p["count"] for p in parts_out),
        "materials": materials_out,
        "sheets_by_kind": by_kind,
        "edge_m": str(edge_m),
        "edge_cost": str(edge_cost) if settings.edge_price_per_m is not None else None,
        "extras": extras_out,
        "labour_cost": str(labour) if price_complete else None,
        "total": None if total is None else str(total),
        "price_complete": price_complete,
        "warnings": warnings,
    }


def validate_template(template: Template, materials: Mapping[str, Material]) -> None:
    """Shablonni saqlashdan oldin: chegaralarning ikki chetida va standart qiymatda hisoblanadi."""
    for name in DIMENSIONS:
        spec = template.params.get(name)
        if spec is None or not spec["min"] <= spec["default"] <= spec["max"]:
            raise CalcError("furniture.template_invalid", reason=f"params.{name}")
    for var_name, _ in template.variables:
        if var_name in RESERVED or not var_name.isidentifier() or var_name in _FUNCTIONS:
            raise CalcError("furniture.template_invalid", reason=f"vars.{var_name}")
    styles: list[str | None] = [s.code for s in template.styles] or [None]
    for corner in ("min", "default", "max"):
        params = {n: template.params[n][corner] for n in DIMENSIONS}
        for style in styles:
            calculate(template, params, materials, Settings(), style_code=style)
