"""API sxemalari (Pydantic). OpenAPI'dan TS turlar generatsiya qilinadi."""

from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Any, Literal, Self
from uuid import UUID

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
TotpCode = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{3}\s?\d{3}$")]
RoleCode = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{1,39}$")]


def _blank_to_none(value: object) -> object:
    return None if isinstance(value, str) and not value.strip() else value


# Ixtiyoriy matn: bo'sh satr — "kiritilmagan" (None)
PersonName = Annotated[
    Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] | None,
    BeforeValidator(_blank_to_none),
]
Position = Annotated[
    Annotated[str, StringConstraints(strip_whitespace=True, max_length=150)] | None,
    BeforeValidator(_blank_to_none),
]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- Kirish ---


class TelegramLoginIn(Strict):
    init_data: str = Field(min_length=1, max_length=8192)
    tenant_id: UUID | None = None
    totp_code: TotpCode | None = None


class PasswordLoginIn(Strict):
    login: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=1024)
    tenant_id: UUID | None = None
    totp_code: TotpCode | None = None


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105 - token turi, parol emas
    expires_in: int
    tenant_id: UUID
    mfa_setup_required: bool


class TotpSetupOut(BaseModel):
    otpauth_uri: str


class TotpEnableIn(Strict):
    code: TotpCode


class TotpSetupIn(Strict):
    """Qayta tasdiqlash: joriy parol. Bo'lmasa — sessiya yaqinda ochilgan bo'lishi kerak."""

    current_password: str | None = Field(default=None, max_length=256)


class TotpDisableIn(Strict):
    current_password: str | None = Field(default=None, max_length=256)
    code: TotpCode


class PasswordChangeIn(Strict):
    current_password: str | None = Field(default=None, max_length=1024)
    new_password: str = Field(min_length=10, max_length=1024)


# --- Joriy foydalanuvchi va tenant ---


class TenantOut(BaseModel):
    id: UUID
    slug: str
    name: str
    template_key: str
    enabled_modules: list[str]
    languages: list[str]
    default_language: str
    base_currency: str
    timezone: str
    # Kompaniya logotipi (Sozlamalar → Kompaniya): ommaviy rasm havolasi, yuklanmagan bo'lsa null
    logo_url: str | None = None


class TenantPatchIn(Strict):
    name: Name | None = None
    languages: list[str] | None = Field(default=None, min_length=1, max_length=10)
    default_language: str | None = None
    timezone: str | None = Field(default=None, max_length=64)
    enabled_modules: list[str] | None = Field(default=None, max_length=64)


class ModuleOut(BaseModel):
    key: str
    core: bool
    enabled: bool
    depends_on: list[str]


class MeOut(BaseModel):
    account_id: UUID
    membership_id: UUID
    display_name: str
    locale: str
    roles: list[str]
    permissions: dict[str, str]
    mfa_setup_required: bool
    telegram_linked: bool = False
    # 2FA (TOTP) yoqilganmi — profilda "yoqish"/"o'chirish" tugmasini tanlash uchun.
    mfa_enabled: bool = False
    # Parol o'rnatilganmi — profilda "almashtirish" (joriy parol bilan) yoki "o'rnatish".
    has_password: bool = False
    # Profil rasmi: vaqtli imzolangan havola (rasm yo'q bo'lsa — null).
    avatar_url: str | None = None
    # Platforma admini (super admin): panelda "Platforma" bo'limi ko'rinadi.
    platform_admin: bool = False
    tenant: TenantOut
    # Kompaniya tarif (obuna) asosida ishlaydimi. Obunasi yo'q — shartnoma/qo'lda kelishilgan
    # rejim: panelda "Obuna" bo'limi va tarif tanlash ko'rsatilmaydi.
    has_subscription: bool = False
    # Shu foydalanuvchi menyusida ko'rsatilmaydigan bo'limlar (`settings.menu_hidden`, rol bo'yicha).
    hidden_sections: list[str] = []


class TelegramLinkOut(BaseModel):
    """Xodimlar botida ochiladigan bir martalik havola (Mini App'ga kirish uchun)."""

    url: str | None
    start_parameter: str
    expires_at: datetime


# --- Xodimlar ---


class MemberOut(BaseModel):
    id: UUID
    account_id: UUID
    display_name: str
    status: str
    roles: list[str]
    reports_to_id: UUID | None
    telegram_id: int | None
    email: str | None
    phone: str | None
    created_at: datetime
    last_name: str | None = None
    middle_name: str | None = None
    birth_date: date | None = None
    position: str | None = None
    hired_on: date | None = None
    # Taklif javobida: vaqtinchalik parol qo'yildimi. Shaxs avvaldan bor bo'lsa — yo'q
    # (uning paroli o'zgarmaydi); panel shunga qarab kirish ma'lumotini ko'rsatadi.
    password_set: bool = False


class MemberPage(BaseModel):
    items: list[MemberOut]
    next_cursor: UUID | None


class MemberProfileIn(Strict):
    """Xodim kartasi (ishga qabul buyrug'idagi ma'lumot): hammasi ixtiyoriy."""

    last_name: PersonName = None
    middle_name: PersonName = None
    birth_date: date | None = None
    position: Position = None
    hired_on: date | None = None

    @model_validator(mode="after")
    def _dates_in_range(self) -> Self:
        today = date.today()
        if self.birth_date is not None and not date(1900, 1, 1) <= self.birth_date <= today:
            raise ValueError("birth_date noto'g'ri")
        if self.hired_on is not None and not (
            date(1950, 1, 1) <= self.hired_on <= today.replace(year=today.year + 1)
        ):
            raise ValueError("hired_on noto'g'ri")
        return self


class MemberCreateIn(MemberProfileIn):
    """Shaxs kalitlari: Telegram ID, email, telefon — kamida bittasi (bir nechtasi ham mumkin)."""

    display_name: Name
    telegram_id: int | None = Field(default=None, gt=0)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=32)
    roles: list[RoleCode] = Field(min_length=1, max_length=20)
    reports_to_id: UUID | None = None
    # Vaqtinchalik parol: email/telefon bilan qo'shilgan xodim veb-panelga shu bilan kiradi va
    # profilida almashtiradi. Faqat YANGI shaxsga qo'yiladi — mavjud shaxsning (boshqa kompaniyada
    # ham bo'lishi mumkin) paroli hech qachon o'zgarmaydi.
    password: str | None = Field(default=None, min_length=10, max_length=1024)

    @model_validator(mode="after")
    def _identifier_required(self) -> Self:
        if all(v is None for v in (self.telegram_id, self.email, self.phone)):
            raise ValueError("telegram_id, email yoki phone dan kamida bittasi kerak")
        return self


class MemberContactsIn(Strict):
    """Kirish email/telefonini to'g'rilash: faqat yuborilgan maydon o'zgaradi, `null` — o'chiradi."""

    email: str | None = Field(default=None, max_length=254)
    phone: str | None = Field(default=None, max_length=32)

    @model_validator(mode="after")
    def _something_sent(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("email yoki phone kerak")
        return self


class MemberPasswordIn(Strict):
    """Admin o'rnatadigan vaqtinchalik parol (xodim keyin profilida almashtiradi)."""

    password: str = Field(min_length=10, max_length=1024)


class MemberPatchIn(MemberProfileIn):
    display_name: Name | None = None
    roles: list[RoleCode] | None = Field(default=None, min_length=1, max_length=20)
    reports_to_id: UUID | None = None


# --- Rollar ---


class GrantModel(Strict):
    permission: str = Field(max_length=100)
    scope: Literal["own", "team", "all"] = "all"


class RoleName(Strict):
    uz: Name
    ru: Name
    en: Name


class RoleOut(BaseModel):
    id: UUID
    code: str
    name: dict[str, Any]
    requires_2fa: bool
    is_system: bool
    grants: list[GrantModel]


class RoleCreateIn(Strict):
    code: RoleCode
    name: RoleName
    requires_2fa: bool = False
    grants: list[GrantModel] = Field(default_factory=list, max_length=500)


class RolePatchIn(Strict):
    name: RoleName | None = None
    requires_2fa: bool | None = None
    grants: list[GrantModel] | None = Field(default=None, max_length=500)


class PermissionOut(BaseModel):
    code: str
    module: str
    module_enabled: bool


# --- Audit ---


class AuditEntryOut(BaseModel):
    id: UUID
    created_at: datetime
    actor_account_id: UUID | None
    actor_membership_id: UUID | None
    action: str
    object_type: str
    object_id: str | None
    old_values: dict[str, Any] | None
    new_values: dict[str, Any] | None
    ip: str | None


class AuditPage(BaseModel):
    items: list[AuditEntryOut]
    next_cursor: UUID | None
