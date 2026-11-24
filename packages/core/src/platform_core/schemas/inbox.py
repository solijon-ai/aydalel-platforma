"""Ulanishlar, kanallar, suhbatlar va xabarlar sxemalari."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, SecretStr, field_validator

from platform_core.schemas.common import In, Localized, Name, ShortText

IntegrationKind = Literal[
    "telegram_bot",
    "instagram",
    "facebook",
    "whatsapp",
    "meta_ads",
    "google_ads",
    "telephony",
    "payme",
    "click",
    "bank",
    "onec",
    "llm",
    "smtp",
    "tender_portal",
    "site",
]
_SECRET_HINTS = ("token", "secret", "password", "parol", "key", "apikey")


class IntegrationIn(In):
    kind: IntegrationKind
    name: Name
    settings: dict[str, Any] = Field(default_factory=dict, max_length=50)
    status: Literal["active", "disabled"] = "active"
    # Faqat yoziladi: `secrets` jadvaliga shifrlanib tushadi, hech qachon qaytarilmaydi.
    secret: SecretStr | None = Field(default=None, max_length=8192)

    @field_validator("settings")
    @classmethod
    def _no_secrets_in_settings(cls, value: dict[str, Any]) -> dict[str, Any]:
        for key in value:
            if any(hint in key.lower() for hint in _SECRET_HINTS):
                raise ValueError(
                    f"sir `settings` ga yozilmaydi, `secret` maydonidan foydalaning: {key}"
                )
        return value


class ChannelIn(In):
    kind: Literal["telegram", "instagram", "facebook", "whatsapp", "site", "email"]
    name: Name
    integration_id: UUID | None = None
    external_id: ShortText | None = None
    source_id: UUID | None = None
    default_owner_id: UUID | None = None
    status: Literal["active", "disabled"] = "active"
    ai_enabled: bool = False
    settings: dict[str, Any] = Field(default_factory=dict, max_length=50)


class ConversationIn(In):
    status: Literal["open", "closed"] = "open"
    assignee_id: UUID | None = None
    handler: Literal["human", "ai"] = "human"
    deal_id: UUID | None = None


class ReplyTemplateIn(In):
    title: Name
    body: Localized
    shortcut: str | None = Field(default=None, pattern=r"^/?[a-z0-9_]{1,30}$")
    attachments: list[dict[str, Any]] = Field(default_factory=list, max_length=10)


class SendMessageIn(In):
    text: str = Field(min_length=1, max_length=4000)
    translate: bool = True
    attachments: list[dict[str, Any]] = Field(default_factory=list, max_length=10)


class MessageOut(BaseModel):
    id: UUID
    conversation_id: UUID
    direction: str
    author_kind: str
    sender_membership_id: UUID | None = None
    body: str
    language: str | None = None
    translations: dict[str, Any] = Field(default_factory=dict)
    attachments: list[dict[str, Any]] = Field(default_factory=list)
    status: str
    error: str | None = None
    sent_at: datetime | None = None
    response_seconds: int | None = None
    created_at: datetime


class InboundMessage(BaseModel):
    """Kanalga bog'liq bo'lmagan kiruvchi xabar (ulagichlar shunga aylantiradi)."""

    thread_id: str
    sender_id: str
    sender_name: str | None = None
    phone: str | None = None
    text: str = ""
    language: str | None = None
    attachments: list[dict[str, Any]] = Field(default_factory=list)
    external_id: str | None = None
    sent_at: datetime | None = None
    referral: dict[str, Any] = Field(default_factory=dict)


class InboundComment(BaseModel):
    """Post/reels ostidagi izoh — kalit so'z avtojavobi uchun (7.7)."""

    account_id: str
    comment_id: str
    media_id: str
    sender_id: str
    sender_name: str | None = None
    text: str = ""
