"""Mebel kalkulyatori sxemalari ("Mening mebelim")."""

from __future__ import annotations

from decimal import Decimal
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, SecretStr, StringConstraints, model_validator

from platform_core.money import Currency, Percent, PositiveMoney
from platform_core.schemas.ads import Attribution, Consent
from platform_core.schemas.common import Code, ContentLanguage, In, Localized, Name, RawPhone

MaterialKind = Literal["ldsp", "plywood", "mdf", "hdf", "chipboard", "worktop", "other"]
TemplateKind = Literal[
    "wardrobe", "kitchen", "table", "shelf", "dresser", "bed", "sofa", "armchair", "other"
]
PartRole = Literal[
    "side",
    "top",
    "bottom",
    "shelf",
    "partition",
    "door",
    "drawer",
    "back",
    "plinth",
    "rail",
    "worktop",
    "leg",
    "other",
]
PaymentMethod = Literal["cash", "uzum_nasiya", "alif_nasiya"]
NasiyaProvider = Literal["uzum_nasiya", "alif_nasiya"]
ALL_PAYMENTS: tuple[PaymentMethod, ...] = ("cash", "uzum_nasiya", "alif_nasiya")
Formula = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
VarName = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,30}$")]
Mm = Annotated[int, Field(ge=1, le=10000)]


class ParamRange(BaseModel):
    """O'lcham chegarasi (mm). Sayt slayderi shu chegarani oladi."""

    min: Mm
    max: Mm
    default: Mm
    step: Annotated[int, Field(ge=1, le=1000)] = 10

    @model_validator(mode="after")
    def _order(self) -> ParamRange:
        if not self.min <= self.default <= self.max:
            raise ValueError("min <= default <= max bo'lishi kerak")
        return self


class TemplateParams(BaseModel):
    L: ParamRange
    H: ParamRange
    D: ParamRange


class TemplateVar(BaseModel):
    name: VarName
    expr: Formula


class TemplatePart(BaseModel):
    code: Code
    name: Localized
    role: PartRole = "other"
    material: Code
    w: Formula
    h: Formula
    count: Formula = "1"
    # Kromka uzunligi (mm) — `w`, `h` (shu detal o'lchamlari) bilan: masalan "2*w + 2*h".
    edge: Formula = "0"


class TemplateExtra(BaseModel):
    """Furnitura (petlya, tutqich, yo'naltiruvchi...) — dona narxi bilan."""

    code: Code
    name: Localized
    count: Formula
    unit_price: PositiveMoney | None = None


class TemplateStyle(BaseModel):
    code: Code
    name: Localized
    # Narx koeffitsienti (1 — o'zgarmaydi) va materialni almashtirish {asl_kod: yangi_kod}.
    price_factor: Annotated[Decimal, Field(gt=0, le=10, max_digits=6, decimal_places=3)] = Decimal(
        1
    )
    materials: dict[Code, Code] = Field(default_factory=dict, max_length=20)


class FurnitureMaterialIn(In):
    code: Code
    name: Localized
    kind: MaterialKind
    length_mm: Annotated[int, Field(ge=100, le=10000)]
    width_mm: Annotated[int, Field(ge=100, le=10000)]
    thickness_mm: Annotated[Decimal, Field(gt=0, le=200, max_digits=6, decimal_places=2)]
    price: PositiveMoney | None = None
    currency: Currency | None = None
    product_sku: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] | None = (
        None
    )
    position: int = 0
    active: bool = True

    @model_validator(mode="after")
    def _currency(self) -> FurnitureMaterialIn:
        if self.price is not None and self.currency is None:
            raise ValueError("narx bilan valyuta ham kerak")
        return self


class FurnitureTemplateIn(In):
    code: Code
    kind: TemplateKind
    calc_mode: Literal["sheet", "consult"] = "sheet"
    name: Localized
    description: dict[str, Annotated[str, StringConstraints(max_length=2000)]] = Field(
        default_factory=dict, max_length=5
    )
    main_material: Code | None = None
    params: TemplateParams | None = None
    variables: list[TemplateVar] = Field(default_factory=list, max_length=30)
    parts: list[TemplatePart] = Field(default_factory=list, max_length=80)
    extras: list[TemplateExtra] = Field(default_factory=list, max_length=30)
    styles: list[TemplateStyle] = Field(default_factory=list, max_length=12)
    position: int = 0
    active: bool = True
    is_public: bool = True

    @model_validator(mode="after")
    def _sheet_needs_parts(self) -> FurnitureTemplateIn:
        if self.calc_mode == "sheet" and (
            not self.main_material or self.params is None or not self.parts
        ):
            raise ValueError("list mebel: main_material, params va parts kerak")
        return self


class FurniturePreorderPatch(In):
    """Menejer: holat va izoh. Hisob nusxasi va mijoz tanlovi o'zgarmaydi."""

    status: Literal["new", "in_progress", "ordered", "canceled"] = "new"
    note: Annotated[str, StringConstraints(max_length=4000)] | None = None


class FurnitureInstallmentIn(In):
    """Saytdagi "N so'm/oy" satri: muddat va ustama foizi (shartnoma bo'yicha, standart 0 %).

    Bu faqat ko'rsatish uchun: haqiqiy shartlarni Nasiya provayderi belgilaydi.
    """

    enabled: bool = True
    months: Annotated[int, Field(ge=1, le=60)] = 12
    markup_percent: Percent = Decimal(0)


class FurnitureSettingsIn(In):
    """Hisob parametrlari (tenant sozlamasi `furniture`)."""

    waste_pct: Percent = Decimal(10)
    kerf_mm: Annotated[int, Field(ge=0, le=20)] = 4
    trim_mm: Annotated[int, Field(ge=0, le=100)] = 10
    edge_price_per_m: PositiveMoney | None = None
    labour_pct: Percent = Decimal(0)
    # Natija shu qadamga yaxlitlanadi (USD: 1, UZS: 1000).
    rounding: Annotated[Decimal, Field(ge=0, le=1000000, max_digits=12, decimal_places=2)] = (
        Decimal(1)
    )
    currency: Currency | None = None
    # Mahsulot narxi qaysi narx turidan olinadi (bo'sh — standart narx turi).
    price_list: Code | None = None
    task_due_minutes: Annotated[int, Field(ge=1, le=10080)] = 15
    # Saytda taklif qilinadigan to'lov usullari (Nasiya — shartnoma bo'lsa).
    payment_methods: list[PaymentMethod] = Field(
        default_factory=lambda: list(ALL_PAYMENTS), min_length=1, max_length=3
    )
    installment: FurnitureInstallmentIn = Field(default_factory=FurnitureInstallmentIn)


class FurnitureCalcIn(In):
    template: Code
    style: Code | None = None
    L: Mm
    H: Mm
    D: Mm
    lang: Literal["uz", "ru", "en", "tr", "zh"] = "uz"


class FurniturePreorderIn(FurnitureCalcIn):
    name: Name
    phone: RawPhone
    payment: PaymentMethod = "cash"
    city: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] | None = None
    message: str | None = Field(default=None, max_length=2000)
    attribution: Attribution = Field(default_factory=Attribution)
    consent: Consent = Field(default_factory=Consent)
    # Bot tuzog'i: odam ko'rmaydigan maydon, to'ldirilsa so'rov jimgina e'tiborsiz qoladi.
    website: str | None = Field(default=None, max_length=200)


class FurniturePreorderOut(BaseModel):
    ok: bool = True
    reference: str
    total: str | None
    currency: str
    payment: PaymentMethod


class NasiyaCredentialsIn(In):
    """Merchant kalitlari (shartnomadan keyin beriladi). JSON matn: `secrets` ga shifrlanadi."""

    credentials: SecretStr = Field(max_length=8192)


class NasiyaProviderOut(BaseModel):
    provider: NasiyaProvider
    configured: bool


class FurnitureCalcOut(BaseModel):
    template: str
    style: str
    params: dict[str, int]
    approximate: bool
    currency: str
    parts: list[dict[str, Any]]
    parts_count: int
    materials: list[dict[str, Any]]
    sheets_by_kind: dict[str, int]
    edge_m: str
    edge_cost: str | None
    extras: list[dict[str, Any]]
    labour_cost: str | None
    total: str | None
    price_complete: bool
    warnings: list[dict[str, Any]]


class PublicStyleOut(BaseModel):
    code: str
    name: str


class PublicTemplateOut(BaseModel):
    code: str
    kind: str
    calc_mode: str
    name: str
    description: str
    params: dict[str, dict[str, int]] | None
    styles: list[PublicStyleOut]


class PublicFurnitureOut(BaseModel):
    currency: str
    payment_methods: list[PaymentMethod]
    templates: list[PublicTemplateOut]


# --- Katalog: xonalar, modullar, to'plamlar ---------------------------------------------------

NodeKind = Literal["room", "category"]
PhotoKey = Annotated[str, StringConstraints(min_length=10, max_length=300)]
Qty = Annotated[int, Field(ge=0, le=99)]
LocalizedText = dict[ContentLanguage, Annotated[str, StringConstraints(max_length=4000)]]
Sku = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class FurnitureNodeIn(In):
    """Xona (`room`) yoki modul (`category`): saytdagi rasmli karta."""

    kind: NodeKind
    code: Code
    name: Localized
    description: LocalizedText = Field(default_factory=dict)
    image_key: PhotoKey | None = None
    position: int = Field(default=0, ge=0, le=10000)
    active: bool = True


class FurnitureProductLinkIn(In):
    """Katalog mahsulotini xona/modulga bog'lash."""

    node_id: UUID
    product_id: UUID
    position: int = Field(default=0, ge=0, le=10000)


class CharacteristicItem(BaseModel):
    label: Localized
    value: Localized


class CharacteristicGroup(BaseModel):
    """Xususiyatlar guruhi (Materiallar, Uslub, Kafolat...)."""

    title: Localized
    items: list[CharacteristicItem] = Field(default_factory=list, max_length=40)


class FurnitureCollectionIn(In):
    code: Code
    name: Localized
    description: LocalizedText = Field(default_factory=dict)
    room_id: UUID | None = None
    photo_keys: list[PhotoKey] = Field(default_factory=list, max_length=20)
    characteristics: list[CharacteristicGroup] = Field(default_factory=list, max_length=12)
    delivery_note: LocalizedText = Field(default_factory=dict)
    is_popular: bool = False
    is_public: bool = True
    active: bool = True
    position: int = Field(default=0, ge=0, le=10000)


class FurnitureCollectionItemIn(In):
    """To'plam tarkibi: `min_qty = 0` — ixtiyoriy (mijoz olib tashlay oladi)."""

    collection_id: UUID
    product_id: UUID
    default_qty: Qty = 1
    min_qty: Qty = 0
    max_qty: Annotated[int, Field(ge=1, le=99)] = 1
    position: int = Field(default=0, ge=0, le=10000)

    @model_validator(mode="after")
    def _bounds(self) -> FurnitureCollectionItemIn:
        if not self.min_qty <= self.default_qty <= self.max_qty:
            raise ValueError("min_qty <= default_qty <= max_qty bo'lishi kerak")
        return self


class SetLineIn(BaseModel):
    sku: Sku
    qty: Qty


class SetQuoteIn(In):
    """Tanlangan miqdorlar. Ko'rsatilmagan mahsulot — standart miqdorda (`default_qty`)."""

    items: list[SetLineIn] = Field(default_factory=list, max_length=60)
    lang: Literal["uz", "ru", "en", "tr", "zh"] = "uz"


class SetOrderIn(SetQuoteIn):
    name: Name
    phone: RawPhone
    payment: PaymentMethod = "cash"
    city: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] | None = None
    message: str | None = Field(default=None, max_length=2000)
    attribution: Attribution = Field(default_factory=Attribution)
    consent: Consent = Field(default_factory=Consent)
    website: str | None = Field(default=None, max_length=200)


class InstallmentOut(BaseModel):
    months: int
    markup_percent: str
    total: str
    monthly_payment: str


class SetQuoteLineOut(BaseModel):
    sku: str
    name: str
    qty: int
    unit_price: str | None
    line_total: str | None


class SetQuoteOut(BaseModel):
    collection: str
    currency: str
    lines: list[SetQuoteLineOut]
    items_count: int
    total: str | None
    price_complete: bool
    installment: InstallmentOut | None


class PublicNodeOut(BaseModel):
    kind: NodeKind
    code: str
    name: str
    description: str
    image: str | None
    products_count: int
    collections_count: int


class PublicFurnitureProductOut(BaseModel):
    sku: str
    name: str
    description: str
    unit: str
    photos: list[str]
    price: str | None
    currency: str


class PublicCollectionCardOut(BaseModel):
    code: str
    name: str
    room: str | None
    room_name: str | None
    photo: str | None
    photos_count: int
    items_count: int
    is_popular: bool
    price_from: str | None
    currency: str
    installment: InstallmentOut | None


class PublicNodePageOut(BaseModel):
    node: PublicNodeOut
    products: list[PublicFurnitureProductOut]
    total: int
    page: int
    page_size: int
    pages: int
    collections: list[PublicCollectionCardOut]


class PublicCollectionItemOut(BaseModel):
    sku: str
    name: str
    unit: str
    photo: str | None
    unit_price: str | None
    default_qty: int
    min_qty: int
    max_qty: int
    optional: bool


class PublicCharacteristicItemOut(BaseModel):
    label: str
    value: str


class PublicCharacteristicGroupOut(BaseModel):
    title: str
    items: list[PublicCharacteristicItemOut]


class PublicCollectionOut(PublicCollectionCardOut):
    description: str
    photos: list[str]
    characteristics: list[PublicCharacteristicGroupOut]
    delivery_note: str
    items: list[PublicCollectionItemOut]
    payment_methods: list[PaymentMethod]
    quote: SetQuoteOut
